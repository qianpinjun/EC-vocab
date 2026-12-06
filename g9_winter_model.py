# -*- coding: utf-8 -*-
import json
import re
from werkzeug.security import generate_password_hash
from database import db_cursor

VALID_CATEGORIES = {
    'reading_practice': 'Reading Practice',
    'map_mock': 'MAP 风格模拟题',
    'sat_vocab_read_lang': 'SAT（词汇、阅读、语用）',
    'zhongkao': '中考英语',
}
VALID_TIERS = {'S', 'S+1', 'S+2', 'H'}
VALID_TARGET_MODES = {'all', 'classes', 'tiers'}


TIER_CLASS_PREFIX = '__TIER__:'


def _split_combined_class_tier(raw_class, raw_tier=''):
    """Parse either separate ('9-6', 'S+1') or combined ('9-6 S+1(Mr. Wang)', '9-5 H') cleanly."""
    c_str = str(raw_class or '').strip()
    t_str = str(raw_tier or '').strip()
    # Strip trailing parenthetical teacher note e.g. "(Mr. Wang)" or "（王老师）"
    c_clean = re.sub(r'[\(（][^\)）]*[\)）]\s*$', '', c_str).strip()
    m = re.match(r'^((?:G?9[-\s]?\d+|九[\(（]?\d+[\)）]?班?))\s+(S\s*[+＋]\s*[12]|S\s*[+＋]|H|S)$', c_clean, re.IGNORECASE)
    if m:
        base_cls = re.sub(r'\s+', '', m.group(1)).upper().replace('G9', '9')
        if not t_str:
            t_str = m.group(2)
        c_clean = base_cls
    # Normalize 9-1 ~ 9-6 shorthand spacing
    m_num = re.match(r'^G?9[\s\-_]+(\d+)$', c_clean, re.IGNORECASE)
    if m_num:
        c_clean = f"9-{m_num.group(1)}"
    return c_clean[:60], _norm_tier(t_str)


def _norm_tier(raw):
    t = str(raw or '').strip().upper().replace('＋', '+').replace('班', '').replace(' ', '')
    t = re.sub(r'[\(（][^\)）]*[\)）]', '', t)
    if t in ('S+2', 'SPLUS2', 'S_PLUS_2', 'S+2CLASS'):
        return 'S+2'
    if t in ('S+1', 'SPLUS1', 'S_PLUS_1', 'S+1CLASS', 'S+', 'SPLUS', 'S_PLUS'):
        return 'S+1'
    if t == 'H':
        return 'H'
    return 'S'


def _norm_questions(raw_qs):
    if not isinstance(raw_qs, list):
        return [], 0
    cleaned = []
    total_score = 0
    for idx, q in enumerate(raw_qs[:100]):
        if not isinstance(q, dict):
            continue
        qtype = str(q.get('type') or 'mcq').strip().lower()
        if qtype not in ('mcq', 'multi', 'fill', 'short'):
            qtype = 'mcq'
        stem = str(q.get('stem') or '').strip()[:2000]
        if not stem:
            continue
        qid = str(q.get('id') or f'q{idx + 1}').strip()[:40]
        passage = str(q.get('passage') or '').strip()[:8000]
        tag = str(q.get('tag') or '').strip()[:80]
        explanation = str(q.get('explanation') or '').strip()[:2000]
        try:
            score = max(1, min(100, int(q.get('score') or 5)))
        except (TypeError, ValueError):
            score = 5

        opts = []
        raw_opts = q.get('options') or []
        if isinstance(raw_opts, list):
            default_keys = ['A', 'B', 'C', 'D', 'E', 'F']
            for oi, o in enumerate(raw_opts[:6]):
                if isinstance(o, dict):
                    ok = str(o.get('key') or default_keys[oi]).strip().upper()[:4]
                    ot = str(o.get('text') or '').strip()[:600]
                else:
                    ok = default_keys[oi]
                    ot = str(o or '').strip()[:600]
                if ot:
                    opts.append({'key': ok, 'text': ot})

        raw_ans = q.get('answer')
        if qtype == 'multi':
            if isinstance(raw_ans, list):
                ans_list = sorted({str(x).strip().upper() for x in raw_ans if str(x).strip()})
            else:
                ans_list = sorted({x.strip().upper() for x in re.split(r'[,，;\s/]+', str(raw_ans or '')) if x.strip()})
            answer = ans_list
        else:
            answer = str(raw_ans or '').strip()[:400]
            if qtype == 'mcq':
                answer = answer.upper()

        cleaned.append({
            'id': qid,
            'type': qtype,
            'tag': tag,
            'passage': passage,
            'stem': stem,
            'options': opts,
            'answer': answer,
            'score': score,
            'explanation': explanation,
        })
        total_score += score
    return cleaned, total_score


def grade_g9_submission(questions, answers):
    ans_map = answers if isinstance(answers, dict) else {}
    grading = []
    auto_score = 0
    max_score = 0

    for q in (questions or []):
        qid = str(q.get('id') or '')
        qtype = str(q.get('type') or 'mcq').lower()
        qscore = int(q.get('score') or 5)
        correct_ans = q.get('answer')
        stu_raw = ans_map.get(qid)
        is_correct = False
        is_objective = qtype in ('mcq', 'multi', 'fill')

        if qtype == 'mcq':
            stu_norm = str(stu_raw or '').strip().upper()
            corr_norm = str(correct_ans or '').strip().upper()
            is_correct = bool(corr_norm) and (stu_norm == corr_norm)
            stu_display = stu_norm
            corr_display = corr_norm
        elif qtype == 'multi':
            if isinstance(stu_raw, list):
                stu_set = sorted({str(x).strip().upper() for x in stu_raw if str(x).strip()})
            else:
                stu_set = sorted({x.strip().upper() for x in re.split(r'[,，;\s/]+', str(stu_raw or '')) if x.strip()})
            corr_set = sorted({str(x).strip().upper() for x in (correct_ans if isinstance(correct_ans, list) else []) if str(x).strip()})
            is_correct = bool(corr_set) and (stu_set == corr_set)
            stu_display = ', '.join(stu_set)
            corr_display = ', '.join(corr_set)
        elif qtype == 'fill':
            stu_norm = re.sub(r'\s+', ' ', str(stu_raw or '').strip()).lower()
            accepted = [
                re.sub(r'\s+', ' ', a.strip()).lower()
                for a in str(correct_ans or '').split('|')
                if a.strip()
            ]
            is_correct = bool(accepted) and (stu_norm in accepted)
            stu_display = str(stu_raw or '').strip()
            corr_display = ' / '.join(a.strip() for a in str(correct_ans or '').split('|') if a.strip())
        else:
            # Subjective short answer: recorded cleanly; auto-graded as pending unless exact match
            stu_display = str(stu_raw or '').strip()
            corr_display = str(correct_ans or '').strip()
            is_correct = bool(stu_display and corr_display and stu_display.lower() == corr_display.lower())

        earned = qscore if is_correct else 0
        if is_objective or is_correct:
            auto_score += earned
        max_score += qscore

        grading.append({
            'qid': qid,
            'type': qtype,
            'tag': q.get('tag') or '',
            'is_objective': is_objective,
            'is_correct': is_correct,
            'earned': earned,
            'max': qscore,
            'student_ans': stu_display,
            'correct_ans': corr_display,
            'explanation': q.get('explanation') or '',
        })

    acc_pct = round((auto_score / max_score) * 100) if max_score > 0 else 0
    return auto_score, max_score, acc_pct, grading


class G9WinterModel:
    @staticmethod
    def get_full_state():
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT id, name, COALESCE(teacher_username, '') AS teacher_username, created_at FROM g9_classes ORDER BY id ASC")
            raw_classes = [dict(r) for r in cur.fetchall()]
            tier_teachers = {'S+1': '', 'S+2': ''}
            classes = []
            for r in raw_classes:
                nm = str(r.get('name') or '').strip()
                if nm.startswith(TIER_CLASS_PREFIX):
                    tk = _norm_tier(nm[len(TIER_CLASS_PREFIX):])
                    tier_teachers[tk] = str(r.get('teacher_username') or '').strip()
                elif nm.upper() in ('S+1', 'S+2'):
                    tk = _norm_tier(nm)
                    if not tier_teachers.get(tk):
                        tier_teachers[tk] = str(r.get('teacher_username') or '').strip()
                else:
                    classes.append(r)
            class_map = {c['id']: c['name'] for c in raw_classes}

            cur.execute("""
                SELECT id, username, COALESCE(display_name, '') AS display_name,
                       COALESCE(assigned_class_ids_json, '[]') AS assigned_class_ids_json,
                       COALESCE(created_by, 'Ms. Monica') AS created_by, created_at
                FROM g9_teachers ORDER BY id ASC
            """)
            teachers = []
            for r in cur.fetchall():
                try:
                    cids = [int(x) for x in json.loads(r['assigned_class_ids_json'] or '[]')]
                except Exception:
                    cids = []
                teachers.append({
                    'id': r['id'],
                    'username': r['username'],
                    'display_name': r['display_name'] or r['username'],
                    'assigned_class_ids': cids,
                    'assigned_class_names': [class_map[cid] for cid in cids if cid in class_map],
                    'created_by': r['created_by'],
                    'created_at': r['created_at'] or '',
                })

            cur.execute("""
                SELECT id, student_no, name, class_id, COALESCE(tier, 'S') AS tier, created_at
                FROM g9_students ORDER BY class_id ASC, student_no ASC
            """)
            students = []
            for r in cur.fetchall():
                students.append({
                    'id': r['id'],
                    'student_no': r['student_no'],
                    'name': r['name'],
                    'class_id': r['class_id'],
                    'class_name': class_map.get(r['class_id'], ''),
                    'tier': _norm_tier(r['tier']),
                    'created_at': r['created_at'] or '',
                })

            cur.execute("""
                SELECT id, title, category, COALESCE(category_sub, '') AS category_sub,
                       target_mode, COALESCE(target_classes_json, '[]') AS target_classes_json,
                       COALESCE(target_tiers_json, '[]') AS target_tiers_json,
                       COALESCE(due_date, '') AS due_date, COALESCE(instructions, '') AS instructions,
                       COALESCE(questions_json, '[]') AS questions_json,
                       COALESCE(total_score, 0) AS total_score,
                       COALESCE(status, 'published') AS status,
                       COALESCE(created_by, 'Ms. Monica') AS created_by,
                       created_at, updated_at
                FROM g9_assignments ORDER BY id DESC
            """)
            assignments = []
            for r in cur.fetchall():
                try:
                    tc = [int(x) for x in json.loads(r['target_classes_json'] or '[]')]
                except Exception:
                    tc = []
                try:
                    tt = [_norm_tier(x) for x in json.loads(r['target_tiers_json'] or '[]')]
                except Exception:
                    tt = []
                try:
                    qs = json.loads(r['questions_json'] or '[]')
                except Exception:
                    qs = []
                assignments.append({
                    'id': r['id'],
                    'title': r['title'],
                    'category': r['category'],
                    'category_label': VALID_CATEGORIES.get(r['category'], r['category']),
                    'category_sub': r['category_sub'],
                    'target_mode': r['target_mode'],
                    'target_classes': tc,
                    'target_tiers': tt,
                    'due_date': r['due_date'],
                    'instructions': r['instructions'],
                    'questions': qs,
                    'question_count': len(qs),
                    'total_score': int(r['total_score'] or 0),
                    'status': r['status'],
                    'created_by': r['created_by'],
                    'created_at': r['created_at'] or '',
                    'updated_at': r['updated_at'] or '',
                })

            cur.execute("""
                SELECT id, assignment_id, student_no, COALESCE(answers_json, '{}') AS answers_json,
                       status, COALESCE(auto_score, 0) AS auto_score,
                       COALESCE(max_score, 0) AS max_score,
                       COALESCE(accuracy_pct, 0) AS accuracy_pct,
                       COALESCE(grading_json, '[]') AS grading_json,
                       saved_at, submitted_at
                FROM g9_submissions ORDER BY id DESC
            """)
            submissions = []
            for r in cur.fetchall():
                try:
                    ans = json.loads(r['answers_json'] or '{}')
                except Exception:
                    ans = {}
                try:
                    grd = json.loads(r['grading_json'] or '[]')
                except Exception:
                    grd = []
                submissions.append({
                    'id': r['id'],
                    'assignment_id': r['assignment_id'],
                    'student_no': r['student_no'],
                    'answers': ans,
                    'status': r['status'],
                    'auto_score': int(r['auto_score'] or 0),
                    'max_score': int(r['max_score'] or 0),
                    'accuracy_pct': int(r['accuracy_pct'] or 0),
                    'grading': grd,
                    'saved_at': r['saved_at'] or '',
                    'submitted_at': r['submitted_at'] or '',
                })

        return {
            'visibility': 'admin_secret',
            'admin_lead': 'Ms. Monica (xie) & qpj',
            'classes': classes,
            'tier_teachers': tier_teachers,
            'teachers': teachers,
            'students': students,
            'assignments': assignments,
            'submissions': submissions,
        }

    @staticmethod
    def create_class(name, teacher_name=''):
        cname = str(name or '').strip()[:60]
        tname = str(teacher_name or '').strip()[:60]
        if not cname:
            raise ValueError("班级名称不能为空")
        with db_cursor() as cur:
            cur.execute("SELECT id FROM g9_classes WHERE LOWER(name) = LOWER(?)", (cname,))
            if cur.fetchone():
                raise ValueError("该九年级班级名称已存在")
            cur.execute("INSERT INTO g9_classes (name, teacher_username) VALUES (?, ?)", (cname, tname))
            cid = cur.lastrowid
        return cid

    @staticmethod
    def set_class_teacher_name(class_id=None, class_name='', teacher_name=''):
        tname = str(teacher_name or '').strip()[:60]
        cname = str(class_name or '').strip()[:60]
        with db_cursor() as cur:
            if class_id not in (None, '', 0, '0'):
                cid = int(class_id)
                cur.execute("UPDATE g9_classes SET teacher_username = ? WHERE id = ?", (tname, cid))
                if cur.rowcount == 0:
                    raise ValueError("班级不存在")
                return cid
            if not cname:
                raise ValueError("班级名称不能为空")
            # Store S+1 / S+2 tier teachers under __TIER__:S+1 / __TIER__:S+2 so administrative 9-1~9-6 classes stay clean
            if cname.upper() in ('S+1', 'S+2'):
                cname = f"{TIER_CLASS_PREFIX}{cname.upper()}"
            cur.execute("SELECT id FROM g9_classes WHERE LOWER(name) = LOWER(?)", (cname,))
            row = cur.fetchone()
            if row:
                cur.execute("UPDATE g9_classes SET teacher_username = ? WHERE id = ?", (tname, row['id']))
                return row['id']
            cur.execute("INSERT INTO g9_classes (name, teacher_username) VALUES (?, ?)", (cname, tname))
            return cur.lastrowid

    @staticmethod
    def seed_default_classes():
        created = 0
        with db_cursor() as cur:
            cur.execute("SELECT LOWER(name) AS ln FROM g9_classes")
            existing = {r['ln'] for r in cur.fetchall()}
            for n in range(1, 7):
                cname = f"9-{n}"
                if cname.lower() not in existing:
                    cur.execute("INSERT INTO g9_classes (name, teacher_username) VALUES (?, '')", (cname,))
                    created += 1
        return created

    @staticmethod
    def delete_class(class_id):
        cid = int(class_id)
        with db_cursor() as cur:
            cur.execute("DELETE FROM g9_classes WHERE id = ?", (cid,))
            if cur.rowcount == 0:
                raise ValueError("班级不存在")
            # Remove deleted class_id from any teacher assignments
            cur.execute("SELECT id, assigned_class_ids_json FROM g9_teachers")
            for r in cur.fetchall():
                try:
                    arr = [int(x) for x in json.loads(r['assigned_class_ids_json'] or '[]') if int(x) != cid]
                except Exception:
                    arr = []
                cur.execute("UPDATE g9_teachers SET assigned_class_ids_json = ? WHERE id = ?", (json.dumps(arr), r['id']))

    @staticmethod
    def manage_teacher(payload):
        action = str((payload or {}).get('action') or 'create').strip().lower()
        with db_cursor() as cur:
            if action == 'create':
                uname = str(payload.get('username') or '').strip()[:40]
                dname = str(payload.get('display_name') or uname).strip()[:60]
                pw = str(payload.get('password') or '').strip()
                raw_cids = payload.get('class_ids') or []
                cids = sorted({int(x) for x in raw_cids if str(x).isdigit()})
                if len(uname) < 2:
                    raise ValueError("教师账号名至少 2 个字符")
                if len(pw) < 4:
                    raise ValueError("初始密码至少 4 个字符")
                cur.execute("SELECT id FROM g9_teachers WHERE LOWER(username) = LOWER(?)", (uname,))
                if cur.fetchone():
                    raise ValueError("该九年级教师账号已存在")
                pw_hash = generate_password_hash(pw)
                cur.execute("""
                    INSERT INTO g9_teachers (username, display_name, password_hash, assigned_class_ids_json, created_by)
                    VALUES (?, ?, ?, ?, 'Ms. Monica')
                """, (uname, dname, pw_hash, json.dumps(cids)))
                for cid in cids:
                    cur.execute("UPDATE g9_classes SET teacher_username = ? WHERE id = ?", (uname, cid))
                return f"已为任课老师「{dname}」开设账号（{uname}）"

            tid = int(payload.get('teacher_id') or 0)
            cur.execute("SELECT id, username, display_name FROM g9_teachers WHERE id = ?", (tid,))
            trow = cur.fetchone()
            if not trow:
                raise ValueError("目标教师账号不存在")

            if action == 'assign_classes':
                raw_cids = payload.get('class_ids') or []
                cids = sorted({int(x) for x in raw_cids if str(x).isdigit()})
                cur.execute("UPDATE g9_teachers SET assigned_class_ids_json = ? WHERE id = ?", (json.dumps(cids), tid))
                cur.execute("UPDATE g9_classes SET teacher_username = '' WHERE LOWER(teacher_username) = LOWER(?)", (trow['username'],))
                for cid in cids:
                    cur.execute("UPDATE g9_classes SET teacher_username = ? WHERE id = ?", (trow['username'], cid))
                return f"已更新「{trow['display_name'] or trow['username']}」的授课班级"

            if action == 'reset_password':
                npw = str(payload.get('new_password') or '').strip()
                if len(npw) < 4:
                    raise ValueError("新密码至少 4 个字符")
                cur.execute("UPDATE g9_teachers SET password_hash = ? WHERE id = ?", (generate_password_hash(npw), tid))
                return f"已重置「{trow['display_name'] or trow['username']}」的密码"

            if action == 'delete':
                cur.execute("UPDATE g9_classes SET teacher_username = '' WHERE LOWER(teacher_username) = LOWER(?)", (trow['username'],))
                cur.execute("DELETE FROM g9_teachers WHERE id = ?", (tid,))
                return f"已删除教师账号「{trow['username']}」"

            raise ValueError("不支持的教师操作")

    @staticmethod
    def import_students(rows):
        if not isinstance(rows, list) or not rows:
            raise ValueError("未检测到可导入的学生名单数据")
        imported = 0
        updated = 0
        classes_created = 0
        with db_cursor() as cur:
            cur.execute("SELECT id, name FROM g9_classes")
            cls_by_lower = {r['name'].strip().lower(): r['id'] for r in cur.fetchall()}

            for item in rows[:1000]:
                if not isinstance(item, dict):
                    continue
                sno = str(item.get('student_no') or '').strip()[:40]
                sname = str(item.get('name') or '').strip()[:60]
                cname, tier = _split_combined_class_tier(item.get('class_name'), item.get('tier'))
                if not sno or not sname:
                    continue

                cid = None
                if cname:
                    ckey = cname.lower()
                    if ckey in cls_by_lower:
                        cid = cls_by_lower[ckey]
                    else:
                        cur.execute("INSERT INTO g9_classes (name) VALUES (?)", (cname,))
                        cid = cur.lastrowid
                        cls_by_lower[ckey] = cid
                        classes_created += 1

                cur.execute("SELECT id FROM g9_students WHERE LOWER(student_no) = LOWER(?)", (sno,))
                ex = cur.fetchone()
                if ex:
                    cur.execute(
                        "UPDATE g9_students SET name = ?, class_id = ?, tier = ? WHERE id = ?",
                        (sname, cid, tier, ex['id'])
                    )
                    updated += 1
                else:
                    pw_hash = generate_password_hash(sno)
                    cur.execute(
                        "INSERT INTO g9_students (student_no, name, class_id, tier, password_hash) VALUES (?, ?, ?, ?, ?)",
                        (sno, sname, cid, tier, pw_hash)
                    )
                    imported += 1

        if imported == 0 and updated == 0:
            raise ValueError("名单中没有同时包含「学号」和「姓名」的有效行")
        return {'imported_count': imported, 'updated_count': updated, 'classes_created': classes_created}

    @staticmethod
    def update_student(student_no, class_id=None, tier=None):
        sno = str(student_no or '').strip()
        with db_cursor() as cur:
            cur.execute("SELECT id, class_id, tier FROM g9_students WHERE student_no = ?", (sno,))
            row = cur.fetchone()
            if not row:
                raise ValueError("学生学号不存在")
            next_cid = int(class_id) if class_id not in (None, '', 0, '0') else None
            next_tier = _norm_tier(tier) if tier else row['tier']
            cur.execute("UPDATE g9_students SET class_id = ?, tier = ? WHERE id = ?", (next_cid, next_tier, row['id']))

    @staticmethod
    def delete_student(student_no):
        sno = str(student_no or '').strip()
        with db_cursor() as cur:
            cur.execute("DELETE FROM g9_students WHERE student_no = ?", (sno,))
            if cur.rowcount == 0:
                raise ValueError("学生学号不存在")

    @staticmethod
    def save_assignment(payload):
        title = str((payload or {}).get('title') or '').strip()[:150]
        if not title:
            raise ValueError("作业标题不能为空")
        category = str(payload.get('category') or 'reading_practice').strip()
        if category not in VALID_CATEGORIES:
            category = 'reading_practice'
        category_sub = str(payload.get('category_sub') or '').strip()[:80]
        target_mode = str(payload.get('target_mode') or 'all').strip().lower()
        if target_mode not in VALID_TARGET_MODES:
            target_mode = 'all'
        target_classes = sorted({int(x) for x in (payload.get('target_classes') or []) if str(x).isdigit()})
        target_tiers = sorted({_norm_tier(x) for x in (payload.get('target_tiers') or []) if str(x).strip()})
        due_date = str(payload.get('due_date') or '').strip()[:80]
        instructions = str(payload.get('instructions') or '').strip()[:2000]
        status = 'draft' if str(payload.get('status') or '').lower() == 'draft' else 'published'

        questions, total_score = _norm_questions(payload.get('questions') or [])
        if not questions:
            raise ValueError("请至少添加 1 道题目后再发布作业")

        asgn_id = payload.get('id')
        with db_cursor() as cur:
            if asgn_id:
                aid = int(asgn_id)
                cur.execute("""
                    UPDATE g9_assignments
                    SET title = ?, category = ?, category_sub = ?, target_mode = ?,
                        target_classes_json = ?, target_tiers_json = ?, due_date = ?,
                        instructions = ?, questions_json = ?, total_score = ?, status = ?,
                        updated_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                """, (
                    title, category, category_sub, target_mode,
                    json.dumps(target_classes), json.dumps(target_tiers), due_date,
                    instructions, json.dumps(questions, ensure_ascii=False), total_score, status, aid
                ))
                if cur.rowcount == 0:
                    raise ValueError("目标作业不存在")
                return aid
            else:
                cur.execute("""
                    INSERT INTO g9_assignments (
                        title, category, category_sub, target_mode, target_classes_json,
                        target_tiers_json, due_date, instructions, questions_json,
                        total_score, status, created_by
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Ms. Monica')
                """, (
                    title, category, category_sub, target_mode,
                    json.dumps(target_classes), json.dumps(target_tiers), due_date,
                    instructions, json.dumps(questions, ensure_ascii=False), total_score, status
                ))
                return cur.lastrowid

    @staticmethod
    def delete_assignment(assignment_id):
        aid = int(assignment_id)
        with db_cursor() as cur:
            cur.execute("DELETE FROM g9_assignments WHERE id = ?", (aid,))
            if cur.rowcount == 0:
                raise ValueError("作业不存在")

    @staticmethod
    def save_submission(assignment_id, student_no, answers, submit=False):
        aid = int(assignment_id)
        sno = str(student_no or '').strip()
        if not sno:
            raise ValueError("请先输入或选择学生学号")
        ans_obj = answers if isinstance(answers, dict) else {}

        with db_cursor() as cur:
            cur.execute("SELECT id, questions_json, total_score FROM g9_assignments WHERE id = ?", (aid,))
            arow = cur.fetchone()
            if not arow:
                raise ValueError("作业不存在")
            cur.execute("SELECT student_no FROM g9_students WHERE student_no = ?", (sno,))
            if not cur.fetchone():
                raise ValueError("该学号尚未导入九年级学生名单")

            questions = json.loads(arow['questions_json'] or '[]')
            if submit:
                auto_score, max_score, acc_pct, grading = grade_g9_submission(questions, ans_obj)
                cur.execute("""
                    INSERT INTO g9_submissions (
                        assignment_id, student_no, answers_json, status,
                        auto_score, max_score, accuracy_pct, grading_json, saved_at, submitted_at
                    ) VALUES (?, ?, ?, 'submitted', ?, ?, ?, ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                    ON CONFLICT(assignment_id, student_no) DO UPDATE SET
                        answers_json = excluded.answers_json,
                        status = 'submitted',
                        auto_score = excluded.auto_score,
                        max_score = excluded.max_score,
                        accuracy_pct = excluded.accuracy_pct,
                        grading_json = excluded.grading_json,
                        saved_at = CURRENT_TIMESTAMP,
                        submitted_at = CURRENT_TIMESTAMP
                """, (aid, sno, json.dumps(ans_obj, ensure_ascii=False), auto_score, max_score, acc_pct, json.dumps(grading, ensure_ascii=False)))
                return {
                    'status': 'submitted',
                    'auto_score': auto_score,
                    'max_score': max_score,
                    'accuracy_pct': acc_pct,
                    'grading': grading,
                }
            else:
                cur.execute("""
                    INSERT INTO g9_submissions (
                        assignment_id, student_no, answers_json, status, saved_at
                    ) VALUES (?, ?, ?, 'in_progress', CURRENT_TIMESTAMP)
                    ON CONFLICT(assignment_id, student_no) DO UPDATE SET
                        answers_json = excluded.answers_json,
                        status = CASE WHEN g9_submissions.status = 'submitted' THEN 'submitted' ELSE 'in_progress' END,
                        saved_at = CURRENT_TIMESTAMP
                """, (aid, sno, json.dumps(ans_obj, ensure_ascii=False)))
                return {'status': 'in_progress'}
