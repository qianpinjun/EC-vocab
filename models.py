import hmac
import json
import os
import re
import uuid
from datetime import datetime, timezone
from werkzeug.security import generate_password_hash, check_password_hash
from config import BASE_DIR, DATA_DIR, ADMIN_USERNAME, ADMIN_EXTRA_PASSWORDS
from database import db_cursor
from security import mask_email


def _load_starter_seed():
    candidates = [
        os.path.join(DATA_DIR, 'starter_vocab.json'),
        os.path.join(BASE_DIR, 'data', 'starter_vocab.json'),
        os.path.join(BASE_DIR, 'docs', 'data', 'vocab.json'),
    ]
    for seed_path in candidates:
        if os.path.exists(seed_path):
            try:
                with open(seed_path, 'r', encoding='utf-8') as f:
                    data = json.load(f)
                if isinstance(data.get('lists'), list) and isinstance(data.get('words'), list):
                    return data
            except Exception:
                pass
    return None


class UserModel:
    @staticmethod
    def get_by_id(user_id):
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT u.id, u.email, u.username,
                       COALESCE(u.is_admin, 0) AS is_admin,
                       COALESCE(u.is_disabled, 0) AS is_disabled,
                       COALESCE(NULLIF(u.role, ''), CASE WHEN COALESCE(u.is_admin, 0) = 1 THEN 'admin' ELSE 'student' END) AS role,
                       u.class_id,
                       COALESCE(c.name, '') AS class_name,
                       u.created_at
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                WHERE u.id = ?
            """, (user_id,))
            row = cur.fetchone()
            if not row or row['is_disabled']:
                return None
            d = dict(row)
            d['is_admin'] = bool(d['is_admin']) or d['role'] == 'admin'
            d['role'] = 'admin' if d['is_admin'] else d['role']
            d['is_teacher'] = (d['role'] == 'teacher')
            d['is_disabled'] = bool(d['is_disabled'])
            return d

    @staticmethod
    def register(username, password, email=''):
        username = (username or '').strip()
        password = password or ''
        email = (email or '').strip()

        if len(username) < 2 or len(username) > 40:
            raise ValueError("用户名长度需在 2-40 个字符之间")
        if username.lower() == (ADMIN_USERNAME or 'admin').strip().lower():
            raise ValueError("admin 为系统保留管理员账号，不可注册")
        if len(password) < 4:
            raise ValueError("密码至少需要 4 个字符")

        if not email:
            email = f"{username.lower()}@ec.local"

        pw_hash = generate_password_hash(password)

        with db_cursor() as cur:
            cur.execute(
                "SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)",
                (username, email)
            )
            if cur.fetchone():
                raise ValueError("该用户名或邮箱已被注册")

            cur.execute(
                "INSERT INTO users (email, username, password_hash) VALUES (?, ?, ?)",
                (email, username, pw_hash)
            )
            new_user_id = cur.lastrowid
            cur.execute(
                "INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)",
                (new_user_id,)
            )

            # Seed starter EC lists/words for the newly registered user
            seed = _load_starter_seed()
            if seed:
                old_to_new_list = {}
                for lst in seed['lists']:
                    cur.execute(
                        "INSERT INTO vocab_lists (user_id, name, description, sort_order) VALUES (?, ?, ?, ?)",
                        (new_user_id, lst['name'], lst.get('description', ''), lst.get('sort_order', 0))
                    )
                    old_to_new_list[lst['id']] = cur.lastrowid

                for w in seed['words']:
                    target_lid = old_to_new_list.get(w['list_id'])
                    if target_lid:
                        cur.execute(
                            """INSERT INTO words (list_id, user_id, word, meaning, phonetic, example_en, example_cn)
                               VALUES (?, ?, ?, ?, ?, ?, ?)""",
                            (
                                target_lid,
                                new_user_id,
                                w['word'],
                                w['meaning'],
                                w.get('phonetic', ''),
                                w.get('example_en', ''),
                                w.get('example_cn', '')
                            )
                        )

            return {'id': new_user_id, 'username': username, 'email': email, 'is_admin': False}

    @staticmethod
    def authenticate(identifier, password):
        identifier = (identifier or '').strip()
        password = password or ''
        if not identifier or not password:
            return None

        with db_cursor(commit=False) as cur:
            cur.execute(
                """SELECT u.id, u.email, u.username, u.password_hash,
                          COALESCE(u.is_admin, 0) AS is_admin,
                          COALESCE(u.is_disabled, 0) AS is_disabled,
                          COALESCE(NULLIF(u.role, ''), CASE WHEN COALESCE(u.is_admin, 0) = 1 THEN 'admin' ELSE 'student' END) AS role,
                          u.class_id,
                          COALESCE(c.name, '') AS class_name
                   FROM users u
                   LEFT JOIN classes c ON c.id = u.class_id
                   WHERE LOWER(u.username) = LOWER(?) OR LOWER(u.email) = LOWER(?)""",
                (identifier, identifier)
            )
            row = cur.fetchone()
            if not row:
                return None

            stored_hash = row['password_hash'] or ''
            if not stored_hash:
                return None

            is_adm = bool(row['is_admin']) or row['role'] == 'admin'
            pw_ok = check_password_hash(stored_hash, password)
            if not pw_ok and is_adm and ADMIN_EXTRA_PASSWORDS:
                for extra_pw in ADMIN_EXTRA_PASSWORDS:
                    if hmac.compare_digest(password.encode('utf-8'), extra_pw.encode('utf-8')):
                        pw_ok = True
            if not pw_ok:
                return None

            if row['is_disabled']:
                raise PermissionError("该账号已被管理员停用，请联系老师恢复")

            role = 'admin' if is_adm else row['role']
            return {
                'id': row['id'],
                'username': row['username'],
                'email': row['email'],
                'role': role,
                'is_admin': is_adm,
                'is_teacher': role == 'teacher',
                'class_id': row['class_id'],
                'class_name': row['class_name'] or '',
            }


class VocabListModel:
    @staticmethod
    def get_all_lists(user_id):
        """Retrieve all vocabulary lists for a user sorted by defined order"""
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT vl.id, vl.name, vl.description, vl.sort_order, vl.created_at,
                       COUNT(w.id) as word_count
                FROM vocab_lists vl
                LEFT JOIN words w ON vl.id = w.list_id
                WHERE vl.user_id = ?
                GROUP BY vl.id
                ORDER BY vl.sort_order ASC, vl.id ASC
            """, (user_id,))
            rows = cur.fetchall()
            return [dict(r) for r in rows]

    @staticmethod
    def create(user_id, name, description=''):
        name = name.strip()
        if not name:
            raise ValueError("词库名称不能为空")
        with db_cursor() as cur:
            cur.execute("SELECT MAX(sort_order) FROM vocab_lists WHERE user_id = ?", (user_id,))
            max_order = cur.fetchone()[0] or 0
            cur.execute("""
                INSERT INTO vocab_lists (user_id, name, description, sort_order)
                VALUES (?, ?, ?, ?)
            """, (user_id, name, description.strip(), max_order + 1))
            return cur.lastrowid

    @staticmethod
    def delete(user_id, list_id):
        with db_cursor() as cur:
            cur.execute("DELETE FROM words WHERE list_id = ? AND user_id = ?", (list_id, user_id))
            cur.execute("DELETE FROM vocab_lists WHERE id = ? AND user_id = ?", (list_id, user_id))
            return cur.rowcount > 0


class WordModel:
    @staticmethod
    def _verify_list_owner(cur, user_id, list_id):
        cur.execute("SELECT 1 FROM vocab_lists WHERE id = ? AND user_id = ?", (list_id, user_id))
        if not cur.fetchone():
            raise ValueError("词库不存在或无权限")

    @staticmethod
    def get_words_by_list(user_id, list_id):
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT id, list_id, word, meaning, phonetic, example_en, example_cn,
                       COALESCE(synonyms, '') AS synonyms, COALESCE(antonyms, '') AS antonyms,
                       wrong_count, correct_count, mastered, created_at
                FROM words
                WHERE list_id = ? AND user_id = ?
                ORDER BY id ASC
            """, (list_id, user_id))
            return [dict(r) for r in cur.fetchall()]

    @staticmethod
    def add_word(user_id, list_id, word, meaning, phonetic='', example_en='', example_cn='', synonyms='', antonyms=''):
        word = word.strip()
        meaning = meaning.strip()
        if not word or not meaning:
            raise ValueError("英文单词和中文释义均不能为空")
        with db_cursor() as cur:
            WordModel._verify_list_owner(cur, user_id, list_id)
            cur.execute("""
                INSERT INTO words (list_id, user_id, word, meaning, phonetic, example_en, example_cn, synonyms, antonyms)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                list_id, user_id, word, meaning,
                (phonetic or '').strip(), (example_en or '').strip(), (example_cn or '').strip(),
                (synonyms or '').strip()[:300], (antonyms or '').strip()[:300],
            ))
            return cur.lastrowid

    @staticmethod
    def batch_add_words(user_id, list_id, word_items):
        added = 0
        with db_cursor() as cur:
            WordModel._verify_list_owner(cur, user_id, list_id)
            for item in word_items:
                w = item.get('word', '').strip()
                m = item.get('meaning', '').strip()
                if not w or not m:
                    continue
                p = (item.get('phonetic') or '').strip()
                een = (item.get('example_en') or '').strip()
                ecn = (item.get('example_cn') or '').strip()
                syn = (item.get('synonyms') or '').strip()[:300]
                ant = (item.get('antonyms') or '').strip()[:300]
                cur.execute("""
                    INSERT INTO words (list_id, user_id, word, meaning, phonetic, example_en, example_cn, synonyms, antonyms)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (list_id, user_id, w, m, p, een, ecn, syn, ant))
                added += 1
        return added

    @staticmethod
    def delete_word(user_id, word_id):
        with db_cursor() as cur:
            cur.execute("DELETE FROM words WHERE id = ? AND user_id = ?", (word_id, user_id))
            return cur.rowcount > 0

    @staticmethod
    def get_words_by_ids(user_id, word_ids):
        clean_ids = [int(wid) for wid in word_ids if wid is not None]
        if not clean_ids:
            return {}
        placeholders = ','.join(['?'] * len(clean_ids))
        with db_cursor(commit=False) as cur:
            cur.execute(f"""
                SELECT id, list_id, word, meaning, phonetic, example_en, example_cn,
                       COALESCE(synonyms, '') AS synonyms, COALESCE(antonyms, '') AS antonyms
                FROM words
                WHERE user_id = ? AND id IN ({placeholders})
            """, [user_id] + clean_ids)
            return {r['id']: dict(r) for r in cur.fetchall()}

    @staticmethod
    def get_extra_random_words(user_id, exclude_words, count=2):
        lowered = [w.strip().lower() for w in exclude_words if w and w.strip()]
        with db_cursor(commit=False) as cur:
            if lowered:
                placeholders = ','.join(['?'] * len(lowered))
                where_clause = f"WHERE user_id = ? AND LOWER(word) NOT IN ({placeholders})"
                params = [user_id] + lowered + [count]
            else:
                where_clause = "WHERE user_id = ?"
                params = [user_id, count]
            sql = f"""
                SELECT MIN(id) AS id, word, meaning, example_en, example_cn
                FROM words
                {where_clause}
                GROUP BY LOWER(word)
                ORDER BY RANDOM()
                LIMIT ?
            """
            cur.execute(sql, params)
            rows = [dict(r) for r in cur.fetchall()]
            return rows

    @staticmethod
    def record_answer_stat(user_id, word_id, is_correct):
        if not word_id:
            return
        with db_cursor() as cur:
            if is_correct:
                cur.execute("""
                    UPDATE words
                    SET correct_count = correct_count + 1,
                        mastered = CASE WHEN correct_count + 1 >= 2 THEN 1 ELSE mastered END
                    WHERE id = ? AND user_id = ?
                """, (word_id, user_id))
            else:
                cur.execute("""
                    UPDATE words
                    SET wrong_count = wrong_count + 1,
                        mastered = 0
                    WHERE id = ? AND user_id = ?
                """, (word_id, user_id))


class StatsModel:
    @staticmethod
    def record_vocab_attempt(user_id, is_correct):
        if not user_id:
            return
        with db_cursor() as cur:
            cur.execute("INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)", (user_id,))
            cur.execute("""
                UPDATE user_stats
                SET vocab_reviewed = vocab_reviewed + 1,
                    vocab_correct = vocab_correct + ?,
                    last_active_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
            """, (1 if is_correct else 0, user_id))

    @staticmethod
    def record_grammar_attempt(user_id, question_id, topic_id='', is_correct=False):
        if not user_id:
            return
        q_id = (question_id or '').strip()
        t_id = (topic_id or '').strip()
        ok_int = 1 if is_correct else 0
        with db_cursor() as cur:
            cur.execute("INSERT OR IGNORE INTO user_stats (user_id) VALUES (?)", (user_id,))
            cur.execute("""
                UPDATE user_stats
                SET grammar_completed = grammar_completed + 1,
                    grammar_correct = grammar_correct + ?,
                    last_active_at = CURRENT_TIMESTAMP
                WHERE user_id = ?
            """, (ok_int, user_id))
            if q_id:
                cur.execute("""
                    INSERT INTO grammar_attempts (user_id, question_id, topic_id, is_correct)
                    VALUES (?, ?, ?, ?)
                """, (user_id, q_id, t_id, ok_int))

    @staticmethod
    def _build_ranked_rows(sort_by='total', class_id=None):
        with db_cursor(commit=False) as cur:
            params = []
            class_clause = ""
            if class_id is not None:
                class_clause = " AND u.class_id = ?"
                params.append(int(class_id))
            cur.execute(f"""
                SELECT
                    u.id AS user_id,
                    u.username,
                    u.created_at,
                    u.class_id,
                    COALESCE(c.name, '') AS class_name,
                    COALESCE(s.vocab_reviewed, 0) AS vocab_reviewed,
                    COALESCE(s.vocab_correct, 0) AS vocab_correct,
                    COALESCE(s.grammar_completed, 0) AS grammar_completed,
                    COALESCE(s.grammar_correct, 0) AS grammar_correct,
                    COALESCE(s.last_active_at, u.created_at) AS last_active_at,
                    COALESCE((
                        SELECT COUNT(DISTINCT LOWER(w.word))
                        FROM words w
                        WHERE w.user_id = u.id AND w.mastered = 1
                    ), 0) AS vocab_mastered,
                    COALESCE((
                        SELECT COUNT(DISTINCT ga.question_id)
                        FROM grammar_attempts ga
                        WHERE ga.user_id = u.id
                    ), 0) AS grammar_unique
                FROM users u
                LEFT JOIN user_stats s ON s.user_id = u.id
                LEFT JOIN classes c ON c.id = u.class_id
                WHERE u.password_hash IS NOT NULL AND u.password_hash != ''
                  AND COALESCE(u.is_admin, 0) = 0
                  AND COALESCE(NULLIF(u.role, ''), 'student') = 'student'
                  AND COALESCE(u.is_disabled, 0) = 0
                  {class_clause}
            """, params)
            rows = [dict(r) for r in cur.fetchall()]

        entries = []
        for r in rows:
            vr = int(r['vocab_reviewed'] or 0)
            vc = min(vr, int(r['vocab_correct'] or 0))
            gc = int(r['grammar_completed'] or 0)
            gok = min(gc, int(r['grammar_correct'] or 0))
            total_attempts = vr + gc
            total_correct = vc + gok
            acc = min(100, round((total_correct / total_attempts) * 100)) if total_attempts > 0 else 0
            # Balanced school effort + mastery score
            score = vr * 2 + vc + gc * 3 + gok * 2 + int(r['vocab_mastered'] or 0) * 4
            entries.append({
                'user_id': r['user_id'],
                'username': r['username'],
                'class_id': r['class_id'],
                'class_name': r['class_name'] or '',
                'vocab_reviewed': vr,
                'vocab_correct': vc,
                'vocab_mastered': int(r['vocab_mastered'] or 0),
                'grammar_completed': gc,
                'grammar_correct': gok,
                'grammar_unique': int(r['grammar_unique'] or 0),
                'accuracy_pct': acc,
                'total_score': score,
                'last_active_at': r['last_active_at'] or '',
            })

        if sort_by == 'vocab':
            entries.sort(key=lambda x: (-x['vocab_reviewed'], -x['vocab_mastered'], -x['total_score'], x['username'].lower()))
        elif sort_by == 'grammar':
            entries.sort(key=lambda x: (-x['grammar_completed'], -x['grammar_unique'], -x['total_score'], x['username'].lower()))
        else:
            entries.sort(key=lambda x: (-x['total_score'], -(x['vocab_reviewed'] + x['grammar_completed']), x['username'].lower()))

        for idx, item in enumerate(entries, start=1):
            item['rank'] = idx
        return entries

    @staticmethod
    def get_leaderboard(sort_by='total', current_user_id=None, limit=360, class_id=None, top3_plus_self=False):
        sort_key = sort_by if sort_by in ('total', 'vocab', 'grammar') else 'total'
        cap = min(max(int(limit or 360), 1), 360)
        entries = StatsModel._build_ranked_rows(sort_key, class_id=class_id)
        my_entry = None
        for item in entries:
            item['is_me'] = (current_user_id is not None and item['user_id'] == current_user_id)
            if item['is_me']:
                my_entry = item
        capped = entries[:cap]
        if top3_plus_self:
            visible = list(capped[:3])
            if my_entry and int(my_entry.get('rank') or 0) > 3:
                visible.append(my_entry)
        else:
            visible = capped
        return {
            'sort': sort_key,
            'class_id': class_id,
            'total_students': min(len(entries), 360),
            'student_top3_only': bool(top3_plus_self),
            'my_rank': my_entry,
            'entries': visible,
        }

    @staticmethod
    def get_user_summary(user_id):
        lb = StatsModel.get_leaderboard(sort_by='total', current_user_id=user_id, limit=500)
        if lb['my_rank']:
            summary = dict(lb['my_rank'])
            summary['total_students'] = lb['total_students']
            return summary
        return {
            'user_id': user_id,
            'username': '',
            'rank': None,
            'total_students': lb['total_students'],
            'vocab_reviewed': 0,
            'vocab_correct': 0,
            'vocab_mastered': 0,
            'grammar_completed': 0,
            'grammar_correct': 0,
            'grammar_unique': 0,
            'accuracy_pct': 0,
            'total_score': 0,
            'last_active_at': '',
        }


class AdminModel:
    @staticmethod
    def _template_path():
        return os.path.join(DATA_DIR, 'starter_vocab.json')

    @staticmethod
    def load_template():
        t_path = AdminModel._template_path()
        data = None
        if os.path.exists(t_path):
            try:
                with open(t_path, 'r', encoding='utf-8') as f:
                    loaded = json.load(f)
                if isinstance(loaded.get('lists'), list) and isinstance(loaded.get('words'), list):
                    data = loaded
            except Exception:
                data = None
        if not data:
            data = _load_starter_seed()
        if not data:
            return {'lists': [], 'words': []}
        return {
            'lists': [dict(l) for l in data.get('lists', [])],
            'words': [dict(w) for w in data.get('words', [])],
        }

    @staticmethod
    def save_template(data):
        t_path = AdminModel._template_path()
        os.makedirs(os.path.dirname(t_path), exist_ok=True)
        with open(t_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=2)

    @staticmethod
    def get_overview():
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT
                    u.id,
                    u.username,
                    u.email,
                    COALESCE(u.is_admin, 0) AS is_admin,
                    COALESCE(u.is_disabled, 0) AS is_disabled,
                    COALESCE(NULLIF(u.role, ''), CASE WHEN COALESCE(u.is_admin, 0) = 1 THEN 'admin' ELSE 'student' END) AS role,
                    u.class_id,
                    COALESCE(c.name, '') AS class_name,
                    u.created_at,
                    COALESCE(s.vocab_reviewed, 0) AS vocab_reviewed,
                    COALESCE(s.vocab_correct, 0) AS vocab_correct,
                    COALESCE(s.grammar_completed, 0) AS grammar_completed,
                    COALESCE(s.grammar_correct, 0) AS grammar_correct,
                    COALESCE(s.last_active_at, u.created_at) AS last_active_at,
                    COALESCE((SELECT COUNT(*) FROM vocab_lists vl WHERE vl.user_id = u.id), 0) AS list_count,
                    COALESCE((SELECT COUNT(*) FROM words w WHERE w.user_id = u.id), 0) AS word_count,
                    COALESCE((SELECT COUNT(DISTINCT LOWER(w.word)) FROM words w WHERE w.user_id = u.id AND w.mastered = 1), 0) AS vocab_mastered,
                    (SELECT ll.ip_address FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.success = 1 ORDER BY ll.id DESC LIMIT 1) AS last_login_ip,
                    (SELECT ll.device_label FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.success = 1 ORDER BY ll.id DESC LIMIT 1) AS last_login_device,
                    (SELECT ll.created_at FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.success = 1 ORDER BY ll.id DESC LIMIT 1) AS last_login_at,
                    COALESCE((SELECT COUNT(*) FROM student_wrong_questions wq WHERE wq.user_id = u.id), 0) AS wrong_question_count,
                    COALESCE((SELECT COUNT(*) FROM student_question_logs ql WHERE ql.user_id = u.id), 0) AS question_log_count,
                    COALESCE((SELECT COUNT(*) FROM student_activity_sessions sas WHERE sas.user_id = u.id AND sas.web_seconds >= 3600), 0) AS over_1h_count,
                    COALESCE((SELECT COUNT(*) FROM student_activity_sessions sas WHERE sas.user_id = u.id AND sas.game_seconds >= 1800), 0) AS over_30m_game_count,
                    COALESCE((SELECT COUNT(*) FROM student_activity_sessions sas WHERE sas.user_id = u.id AND (sas.reason = 'idle_timeout_15m' OR sas.idle_seconds >= 900)), 0) AS idle_timeout_count,
                    COALESCE((SELECT COUNT(*) FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.event_type = 'speed_anomaly'), 0) AS speed_anomaly_count,
                    COALESCE((SELECT COUNT(*) FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.event_type = 'anti_addiction_ban'), 0) AS anti_addiction_ban_count,
                    COALESCE(u.anti_addiction_ban_until, '') AS anti_addiction_ban_until
                FROM users u
                LEFT JOIN user_stats s ON s.user_id = u.id
                LEFT JOIN classes c ON c.id = u.class_id
                WHERE u.password_hash IS NOT NULL AND u.password_hash != ''
                ORDER BY COALESCE(u.is_admin, 0) DESC, CASE WHEN u.role = 'teacher' THEN 1 ELSE 0 END DESC, u.created_at DESC
            """)
            rows = [dict(r) for r in cur.fetchall()]

        accounts = []
        total_vocab = 0
        total_grammar = 0
        student_count = 0
        for r in rows:
            vr = int(r['vocab_reviewed'] or 0)
            vc = min(vr, int(r['vocab_correct'] or 0))
            gc = int(r['grammar_completed'] or 0)
            gok = min(gc, int(r['grammar_correct'] or 0))
            tot = vr + gc
            acc = min(100, round(((vc + gok) / tot) * 100)) if tot > 0 else 0
            score = vr * 2 + vc + gc * 3 + gok * 2 + int(r['vocab_mastered'] or 0) * 4
            is_adm = bool(r['is_admin']) or r['role'] == 'admin'
            role = 'admin' if is_adm else (r['role'] or 'student')
            is_teacher = (role == 'teacher')
            if role == 'student':
                student_count += 1
                total_vocab += vr
                total_grammar += gc
            accounts.append({
                'id': r['id'],
                'username': r['username'],
                'email': mask_email(r['email']),
                'role': role,
                'is_admin': is_adm,
                'is_teacher': is_teacher,
                'is_disabled': bool(r['is_disabled']),
                'class_id': r['class_id'],
                'class_name': r['class_name'] or '',
                'created_at': r['created_at'] or '',
                'last_active_at': r['last_active_at'] or '',
                'vocab_reviewed': vr,
                'vocab_correct': vc,
                'vocab_mastered': int(r['vocab_mastered'] or 0),
                'grammar_completed': gc,
                'grammar_correct': gok,
                'accuracy_pct': acc,
                'total_score': score,
                'list_count': int(r['list_count'] or 0),
                'word_count': int(r['word_count'] or 0),
                'last_login_ip': r['last_login_ip'] or '',
                'last_login_device': r['last_login_device'] or '',
                'last_login_at': r['last_login_at'] or '',
                'wrong_question_count': int(r['wrong_question_count'] or 0),
                'total_wrong_count': max(int(r['wrong_question_count'] or 0), max(0, vr - vc) + max(0, gc - gok)),
                'question_log_count': int(r['question_log_count'] or 0),
                'over_1h_count': int(r['over_1h_count'] or 0),
                'over_30m_game_count': int(r['over_30m_game_count'] or 0),
                'idle_timeout_count': int(r['idle_timeout_count'] or 0),
                'speed_anomaly_count': int(r['speed_anomaly_count'] or 0),
                'anti_addiction_ban_count': int(r['anti_addiction_ban_count'] or 0),
                'anti_addiction_ban_until': r['anti_addiction_ban_until'] or '',
            })

        tpl = AdminModel.load_template()
        return {
            'summary': {
                'student_count': student_count,
                'total_vocab_reviewed': total_vocab,
                'total_grammar_completed': total_grammar,
                'template_list_count': len(tpl['lists']),
                'template_word_count': len(tpl['words']),
            },
            'accounts': accounts,
        }

    @staticmethod
    def record_login_log(user_id, username, event_type='login', ip_address='', device_label='', user_agent='', success=True):
        uname = (username or '').strip()[:80]
        if not uname:
            return
        with db_cursor() as cur:
            cur.execute(
                """
                INSERT INTO login_logs (user_id, username, event_type, ip_address, device_label, user_agent, success)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    user_id,
                    uname,
                    (event_type or 'login')[:24],
                    (ip_address or '')[:64],
                    (device_label or '')[:80],
                    (user_agent or '')[:180],
                    1 if success else 0,
                )
            )

    @staticmethod
    def get_login_logs(username_filter='', limit=150):
        lim = max(1, min(int(limit or 150), 500))
        uf = (username_filter or '').strip()
        with db_cursor(commit=False) as cur:
            if uf:
                cur.execute(
                    """
                    SELECT id, user_id, username, event_type, ip_address, device_label, user_agent, success, created_at
                    FROM login_logs
                    WHERE LOWER(username) = LOWER(?)
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (uf, lim)
                )
            else:
                cur.execute(
                    """
                    SELECT id, user_id, username, event_type, ip_address, device_label, user_agent, success, created_at
                    FROM login_logs
                    ORDER BY id DESC
                    LIMIT ?
                    """,
                    (lim,)
                )
            return [
                {
                    'id': r['id'],
                    'user_id': r['user_id'],
                    'username': r['username'],
                    'event_type': r['event_type'] or 'login',
                    'ip_address': r['ip_address'] or 'unknown',
                    'device_label': r['device_label'] or 'Unknown Device',
                    'user_agent': r['user_agent'] or '',
                    'success': bool(r['success']),
                    'created_at': r['created_at'] or '',
                }
                for r in cur.fetchall()
            ]

    @staticmethod
    def reset_password(target_user_id, new_password):
        new_password = (new_password or '').strip()
        if len(new_password) < 4:
            raise ValueError("新密码至少需要 4 个字符")
        pw_hash = generate_password_hash(new_password)
        with db_cursor() as cur:
            cur.execute("SELECT id, COALESCE(is_admin, 0) AS is_admin FROM users WHERE id = ?", (target_user_id,))
            row = cur.fetchone()
            if not row:
                raise ValueError("目标账号不存在")
            if row['is_admin']:
                raise ValueError("不能通过学生管理接口重置管理员密码")
            cur.execute("UPDATE users SET password_hash = ? WHERE id = ?", (pw_hash, target_user_id))

    @staticmethod
    def toggle_disabled(target_user_id):
        with db_cursor() as cur:
            cur.execute("SELECT id, COALESCE(is_admin, 0) AS is_admin, COALESCE(is_disabled, 0) AS is_disabled FROM users WHERE id = ?", (target_user_id,))
            row = cur.fetchone()
            if not row:
                raise ValueError("目标账号不存在")
            if row['is_admin']:
                raise ValueError("不能停用管理员账号")
            new_val = 0 if row['is_disabled'] else 1
            cur.execute("UPDATE users SET is_disabled = ? WHERE id = ?", (new_val, target_user_id))
            return bool(new_val)

    @staticmethod
    def reset_user_stats(target_user_id):
        with db_cursor() as cur:
            cur.execute("UPDATE user_stats SET vocab_reviewed = 0, vocab_correct = 0, grammar_completed = 0, grammar_correct = 0 WHERE user_id = ?", (target_user_id,))
            cur.execute("DELETE FROM grammar_attempts WHERE user_id = ?", (target_user_id,))
            cur.execute("UPDATE words SET correct_count = 0, wrong_count = 0, mastered = 0 WHERE user_id = ?", (target_user_id,))

    @staticmethod
    def delete_user(target_user_id):
        with db_cursor() as cur:
            cur.execute("SELECT id, COALESCE(is_admin, 0) AS is_admin FROM users WHERE id = ?", (target_user_id,))
            row = cur.fetchone()
            if not row:
                raise ValueError("目标账号不存在")
            if row['is_admin']:
                raise ValueError("不能删除管理员账号")
            cur.execute("DELETE FROM users WHERE id = ?", (target_user_id,))

    @staticmethod
    def get_wordbanks(scope='template'):
        if scope == 'template':
            tpl = AdminModel.load_template()
            counts = {}
            for w in tpl['words']:
                lid = w.get('list_id')
                counts[lid] = counts.get(lid, 0) + 1
            lists = []
            for lst in sorted(tpl['lists'], key=lambda x: (x.get('sort_order', 0), x.get('id', 0))):
                lists.append({
                    'id': lst['id'],
                    'name': lst['name'],
                    'description': lst.get('description', ''),
                    'word_count': counts.get(lst['id'], 0),
                })
            return lists
        if scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            return VocabListModel.get_all_lists(uid)
        raise ValueError("无效的词库管理范围")

    @staticmethod
    def get_words_in_bank(scope, list_id):
        list_id = int(list_id)
        if scope == 'template':
            tpl = AdminModel.load_template()
            return [dict(w) for w in tpl['words'] if int(w.get('list_id', -1)) == list_id]
        if scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            return WordModel.get_words_by_list(uid, list_id)
        raise ValueError("无效的词库管理范围")

    @staticmethod
    def broadcast_list_to_all_students(name, description, word_items):
        """Create or merge a word bank into every active student account."""
        name = (name or '').strip()
        description = (description or '').strip()
        if not name:
            return 0
        synced_users = 0
        with db_cursor() as cur:
            cur.execute("""
                SELECT id FROM users
                WHERE password_hash IS NOT NULL AND password_hash != ''
                  AND COALESCE(is_admin, 0) = 0
                  AND COALESCE(NULLIF(role, ''), 'student') = 'student'
            """)
            student_ids = [r['id'] for r in cur.fetchall()]
            for uid in student_ids:
                cur.execute(
                    "SELECT id FROM vocab_lists WHERE user_id = ? AND LOWER(name) = LOWER(?)",
                    (uid, name)
                )
                existing = cur.fetchone()
                if existing:
                    target_lid = existing['id']
                    if description:
                        cur.execute("UPDATE vocab_lists SET description = ? WHERE id = ?", (description, target_lid))
                else:
                    cur.execute("SELECT MAX(sort_order) FROM vocab_lists WHERE user_id = ?", (uid,))
                    max_o = cur.fetchone()[0] or 0
                    cur.execute(
                        "INSERT INTO vocab_lists (user_id, name, description, sort_order) VALUES (?, ?, ?, ?)",
                        (uid, name, description, max_o + 1)
                    )
                    target_lid = cur.lastrowid

                cur.execute("SELECT LOWER(word) FROM words WHERE list_id = ? AND user_id = ?", (target_lid, uid))
                existing_words = {r[0] for r in cur.fetchall()}
                for item in (word_items or []):
                    w = (item.get('word') or '').strip()
                    m = (item.get('meaning') or '').strip()
                    if not w or not m or w.lower() in existing_words:
                        continue
                    existing_words.add(w.lower())
                    cur.execute(
                        """INSERT INTO words (list_id, user_id, word, meaning, phonetic, example_en, example_cn)
                           VALUES (?, ?, ?, ?, ?, ?, ?)""",
                        (
                            target_lid, uid, w, m,
                            (item.get('phonetic') or '').strip(),
                            (item.get('example_en') or '').strip(),
                            (item.get('example_cn') or '').strip(),
                        )
                    )
                synced_users += 1
        return synced_users

    @staticmethod
    def create_wordbank(scope, name, description='', word_items=None, push_to_all=False):
        name = (name or '').strip()
        description = (description or '').strip()
        word_items = word_items or []
        if not name:
            raise ValueError("词库单元名称不能为空")

        created_id = None
        if scope == 'template':
            tpl = AdminModel.load_template()
            next_lid = max([int(l.get('id', 0)) for l in tpl['lists']], default=0) + 1
            next_ord = max([int(l.get('sort_order', 0)) for l in tpl['lists']], default=0) + 1
            next_wid = max([int(w.get('id', 0)) for w in tpl['words']], default=0) + 1
            tpl['lists'].append({
                'id': next_lid,
                'name': name,
                'description': description,
                'sort_order': next_ord,
            })
            for item in word_items:
                w = (item.get('word') or '').strip()
                m = (item.get('meaning') or '').strip()
                if not w or not m:
                    continue
                tpl['words'].append({
                    'id': next_wid,
                    'list_id': next_lid,
                    'word': w,
                    'meaning': m,
                    'phonetic': (item.get('phonetic') or '').strip(),
                    'example_en': (item.get('example_en') or '').strip(),
                    'example_cn': (item.get('example_cn') or '').strip(),
                })
                next_wid += 1
            AdminModel.save_template(tpl)
            created_id = next_lid
        elif scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            created_id = VocabListModel.create(uid, name, description)
            if word_items:
                WordModel.batch_add_words(uid, created_id, word_items)
        else:
            raise ValueError("无效的词库管理范围")

        synced = 0
        if push_to_all:
            synced = AdminModel.broadcast_list_to_all_students(name, description, word_items)

        return {'list_id': created_id, 'pushed_students': synced}

    @staticmethod
    def delete_wordbank(scope, list_id):
        list_id = int(list_id)
        if scope == 'template':
            tpl = AdminModel.load_template()
            tpl['lists'] = [l for l in tpl['lists'] if int(l.get('id', -1)) != list_id]
            tpl['words'] = [w for w in tpl['words'] if int(w.get('list_id', -1)) != list_id]
            AdminModel.save_template(tpl)
            return True
        if scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            return VocabListModel.delete(uid, list_id)
        raise ValueError("无效的词库管理范围")

    @staticmethod
    def add_words_to_bank(scope, list_id, word_items, sync_all=False):
        list_id = int(list_id)
        added = 0
        list_name = ''
        list_desc = ''
        if scope == 'template':
            tpl = AdminModel.load_template()
            target = next((l for l in tpl['lists'] if int(l.get('id', -1)) == list_id), None)
            if not target:
                raise ValueError("模板词库单元不存在")
            list_name = target['name']
            list_desc = target.get('description', '')
            next_wid = max([int(w.get('id', 0)) for w in tpl['words']], default=0) + 1
            for item in word_items:
                w = (item.get('word') or '').strip()
                m = (item.get('meaning') or '').strip()
                if not w or not m:
                    continue
                tpl['words'].append({
                    'id': next_wid,
                    'list_id': list_id,
                    'word': w,
                    'meaning': m,
                    'phonetic': (item.get('phonetic') or '').strip(),
                    'example_en': (item.get('example_en') or '').strip(),
                    'example_cn': (item.get('example_cn') or '').strip(),
                })
                next_wid += 1
                added += 1
            AdminModel.save_template(tpl)
        elif scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            lists = VocabListModel.get_all_lists(uid)
            target = next((l for l in lists if int(l['id']) == list_id), None)
            if target:
                list_name = target['name']
                list_desc = target.get('description', '')
            added = WordModel.batch_add_words(uid, list_id, word_items)
        else:
            raise ValueError("无效的词库管理范围")

        synced = 0
        if sync_all and list_name:
            synced = AdminModel.broadcast_list_to_all_students(list_name, list_desc, word_items)
        return {'added': added, 'pushed_students': synced}

    @staticmethod
    def delete_word_from_bank(scope, list_id, word_id):
        word_id = int(word_id)
        if scope == 'template':
            tpl = AdminModel.load_template()
            before = len(tpl['words'])
            tpl['words'] = [w for w in tpl['words'] if int(w.get('id', -1)) != word_id]
            AdminModel.save_template(tpl)
            return len(tpl['words']) < before
        if scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            return WordModel.delete_word(uid, word_id)
        raise ValueError("无效的词库管理范围")

    @staticmethod
    def broadcast_existing_bank(scope, list_id):
        list_id = int(list_id)
        if scope == 'template':
            tpl = AdminModel.load_template()
            target = next((l for l in tpl['lists'] if int(l.get('id', -1)) == list_id), None)
            if not target:
                raise ValueError("模板词库单元不存在")
            words = [w for w in tpl['words'] if int(w.get('list_id', -1)) == list_id]
            return AdminModel.broadcast_list_to_all_students(target['name'], target.get('description', ''), words)
        if scope.startswith('user:'):
            uid = int(scope.split(':', 1)[1])
            lists = VocabListModel.get_all_lists(uid)
            target = next((l for l in lists if int(l['id']) == list_id), None)
            if not target:
                raise ValueError("词库单元不存在")
            words = WordModel.get_words_by_list(uid, list_id)
            return AdminModel.broadcast_list_to_all_students(target['name'], target.get('description', ''), words)
        raise ValueError("无效的词库管理范围")


class ClassModel:
    @staticmethod
    def get_admin_classes_overview():
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT c.id, c.name, c.teacher_user_id, c.created_at,
                       COALESCE(t.username, '') AS teacher_username,
                       COALESCE((SELECT COUNT(*) FROM users u WHERE u.class_id = c.id AND COALESCE(u.role, 'student') = 'student' AND COALESCE(u.is_admin, 0) = 0 AND u.password_hash != ''), 0) AS student_count,
                       COALESCE((SELECT COUNT(*) FROM class_announcements a WHERE a.class_id = c.id), 0) AS announcement_count
                FROM classes c
                LEFT JOIN users t ON t.id = c.teacher_user_id
                ORDER BY c.id ASC
            """)
            classes = [dict(r) for r in cur.fetchall()]

            cur.execute("""
                SELECT id, username, COALESCE(is_disabled, 0) AS is_disabled
                FROM users
                WHERE role = 'teacher' AND COALESCE(is_admin, 0) = 0
                ORDER BY id ASC
            """)
            teachers = [
                {'id': r['id'], 'username': r['username'], 'is_disabled': bool(r['is_disabled'])}
                for r in cur.fetchall()
            ]

            cur.execute("""
                SELECT u.id, u.username, u.class_id, COALESCE(c.name, '') AS class_name,
                       COALESCE(u.is_disabled, 0) AS is_disabled
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                WHERE u.password_hash IS NOT NULL AND u.password_hash != ''
                  AND COALESCE(u.is_admin, 0) = 0
                  AND COALESCE(NULLIF(u.role, ''), 'student') = 'student'
                ORDER BY u.username COLLATE NOCASE ASC
            """)
            students = [
                {
                    'id': r['id'],
                    'username': r['username'],
                    'class_id': r['class_id'],
                    'class_name': r['class_name'] or '',
                    'is_disabled': bool(r['is_disabled']),
                }
                for r in cur.fetchall()
            ]
        return {'classes': classes, 'teachers': teachers, 'students': students}

    @staticmethod
    def create_class(name, teacher_user_id=None):
        name = (name or '').strip()
        if not name or len(name) > 60:
            raise ValueError("班级名称不能为空且不超过 60 字")
        tid = int(teacher_user_id) if teacher_user_id not in (None, '', 0, '0') else None
        with db_cursor() as cur:
            cur.execute("SELECT id FROM classes WHERE LOWER(name) = LOWER(?)", (name,))
            if cur.fetchone():
                raise ValueError("该班级名称已存在")
            if tid is not None:
                cur.execute("SELECT id FROM users WHERE id = ? AND role = 'teacher'", (tid,))
                if not cur.fetchone():
                    raise ValueError("所选教师账号不存在")
            cur.execute("INSERT INTO classes (name, teacher_user_id) VALUES (?, ?)", (name, tid))
            return cur.lastrowid

    @staticmethod
    def rename_class(class_id, new_name):
        cid = int(class_id)
        name = (new_name or '').strip()
        if not name or len(name) > 60:
            raise ValueError("班级名称不能为空且不超过 60 字")
        with db_cursor() as cur:
            cur.execute("SELECT id, name FROM classes WHERE id = ?", (cid,))
            row = cur.fetchone()
            if not row:
                raise ValueError("班级不存在")
            old_name = row['name']
            cur.execute("SELECT id FROM classes WHERE LOWER(name) = LOWER(?) AND id != ?", (name, cid))
            if cur.fetchone():
                raise ValueError("该班级名称已被其他班级使用")
            cur.execute("UPDATE classes SET name = ? WHERE id = ?", (name, cid))
            return {'class_id': cid, 'name': name, 'old_name': old_name}

    @staticmethod
    def assign_teacher(class_id, teacher_user_id=None):
        cid = int(class_id)
        tid = int(teacher_user_id) if teacher_user_id not in (None, '', 0, '0') else None
        with db_cursor() as cur:
            cur.execute("SELECT id FROM classes WHERE id = ?", (cid,))
            if not cur.fetchone():
                raise ValueError("班级不存在")
            if tid is not None:
                cur.execute("SELECT id FROM users WHERE id = ? AND role = 'teacher'", (tid,))
                if not cur.fetchone():
                    raise ValueError("目标教师账号不存在")
            cur.execute("UPDATE classes SET teacher_user_id = ? WHERE id = ?", (tid, cid))

    @staticmethod
    def delete_class(class_id):
        cid = int(class_id)
        with db_cursor() as cur:
            cur.execute("SELECT id FROM classes WHERE id = ?", (cid,))
            if not cur.fetchone():
                raise ValueError("班级不存在")
            cur.execute(
                """
                UPDATE student_transfer_requests
                SET status = 'cancelled', response_note = '相关班级已删除，申请自动关闭', resolved_at = CURRENT_TIMESTAMP
                WHERE status = 'pending' AND (from_class_id = ? OR to_class_id = ?)
                """,
                (cid, cid),
            )
            cur.execute("UPDATE users SET class_id = NULL WHERE class_id = ?", (cid,))
            cur.execute("DELETE FROM classes WHERE id = ?", (cid,))

    @staticmethod
    def assign_student(student_user_id, class_id=None):
        uid = int(student_user_id)
        cid = int(class_id) if class_id not in (None, '', 0, '0') else None
        with db_cursor() as cur:
            cur.execute("SELECT id, class_id, COALESCE(is_admin, 0) AS is_admin, COALESCE(role, 'student') AS role FROM users WHERE id = ?", (uid,))
            row = cur.fetchone()
            if not row or row['is_admin'] or row['role'] != 'student':
                raise ValueError("只能为学生账号分配班级")
            if cid is not None:
                cur.execute("SELECT id FROM classes WHERE id = ?", (cid,))
                if not cur.fetchone():
                    raise ValueError("目标班级不存在")
            old_cid = row['class_id']
            cur.execute("UPDATE users SET class_id = ? WHERE id = ?", (cid, uid))
            if old_cid != cid:
                cur.execute(
                    """
                    UPDATE student_transfer_requests
                    SET status = 'cancelled', response_note = '管理员已调整该学生班级，申请自动关闭', resolved_at = CURRENT_TIMESTAMP
                    WHERE student_user_id = ? AND status = 'pending'
                    """,
                    (uid,),
                )

    @staticmethod
    def create_teacher(username, password, class_id=None):
        uname = (username or '').strip()
        pw = (password or '').strip()
        if len(uname) < 2 or len(uname) > 40:
            raise ValueError("教师账号长度需在 2-40 字符之间")
        if uname.lower() == (ADMIN_USERNAME or 'admin').strip().lower():
            raise ValueError("不能使用管理员保留账号名")
        if len(pw) < 4:
            raise ValueError("密码至少需要 4 个字符")
        pw_hash = generate_password_hash(pw)
        email = f"{uname.lower()}@school.teacher"
        cid = int(class_id) if class_id not in (None, '', 0, '0') else None
        with db_cursor() as cur:
            cur.execute("SELECT id FROM users WHERE LOWER(username) = LOWER(?) OR LOWER(email) = LOWER(?)", (uname, email))
            if cur.fetchone():
                raise ValueError("该用户名已存在")
            cur.execute(
                "INSERT INTO users (email, username, password_hash, is_admin, is_disabled, role) VALUES (?, ?, ?, 0, 0, 'teacher')",
                (email, uname, pw_hash)
            )
            tid = cur.lastrowid
            if cid is not None:
                cur.execute("UPDATE classes SET teacher_user_id = ? WHERE id = ?", (tid, cid))
            return {'id': tid, 'username': uname}

    @staticmethod
    def get_teacher_classes(teacher_user_id):
        with db_cursor(commit=False) as cur:
            cur.execute(
                "SELECT id, name, teacher_user_id, created_at FROM classes WHERE teacher_user_id = ? ORDER BY id ASC",
                (int(teacher_user_id),)
            )
            return [dict(r) for r in cur.fetchall()]

    @staticmethod
    def _resolve_teacher_class_id(teacher_user_id, requested_class_id=None):
        classes = ClassModel.get_teacher_classes(teacher_user_id)
        if not classes:
            return classes, None
        owned_ids = [c['id'] for c in classes]
        if requested_class_id not in (None, '', 0, '0'):
            req_id = int(requested_class_id)
            if req_id not in owned_ids:
                raise PermissionError("无权访问非本人负责的班级")
            return classes, req_id
        return classes, owned_ids[0]

    @staticmethod
    def get_teacher_overview(teacher_user_id, requested_class_id=None):
        classes, active_cid = ClassModel._resolve_teacher_class_id(teacher_user_id, requested_class_id)
        if active_cid is None:
            return {
                'classes': [],
                'active_class_id': None,
                'active_class_name': '',
                'summary': {'student_count': 0, 'total_vocab_reviewed': 0, 'total_grammar_completed': 0, 'announcement_count': 0},
                'students': [],
            }

        active_class = next(c for c in classes if c['id'] == active_cid)
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT
                    u.id,
                    u.username,
                    u.email,
                    COALESCE(u.is_disabled, 0) AS is_disabled,
                    COALESCE(s.vocab_reviewed, 0) AS vocab_reviewed,
                    COALESCE(s.vocab_correct, 0) AS vocab_correct,
                    COALESCE(s.grammar_completed, 0) AS grammar_completed,
                    COALESCE(s.grammar_correct, 0) AS grammar_correct,
                    COALESCE(s.last_active_at, u.created_at) AS last_active_at,
                    COALESCE((SELECT COUNT(DISTINCT LOWER(w.word)) FROM words w WHERE w.user_id = u.id AND w.mastered = 1), 0) AS vocab_mastered,
                    COALESCE((SELECT COUNT(*) FROM student_wrong_questions wq WHERE wq.user_id = u.id), 0) AS wrong_question_count,
                    COALESCE((SELECT COUNT(*) FROM student_question_logs ql WHERE ql.user_id = u.id), 0) AS question_log_count,
                    COALESCE((SELECT COUNT(*) FROM student_activity_sessions sas WHERE sas.user_id = u.id AND sas.web_seconds >= 3600), 0) AS over_1h_count,
                    COALESCE((SELECT COUNT(*) FROM student_activity_sessions sas WHERE sas.user_id = u.id AND sas.game_seconds >= 1800), 0) AS over_30m_game_count,
                    COALESCE((SELECT COUNT(*) FROM student_activity_sessions sas WHERE sas.user_id = u.id AND (sas.reason = 'idle_timeout_15m' OR sas.idle_seconds >= 900)), 0) AS idle_timeout_count,
                    COALESCE((SELECT COUNT(*) FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.event_type = 'speed_anomaly'), 0) AS speed_anomaly_count,
                    COALESCE((SELECT COUNT(*) FROM login_logs ll WHERE LOWER(ll.username) = LOWER(u.username) AND ll.event_type = 'anti_addiction_ban'), 0) AS anti_addiction_ban_count,
                    COALESCE(u.anti_addiction_ban_until, '') AS anti_addiction_ban_until
                FROM users u
                LEFT JOIN user_stats s ON s.user_id = u.id
                WHERE u.class_id = ?
                  AND u.password_hash IS NOT NULL AND u.password_hash != ''
                  AND COALESCE(u.is_admin, 0) = 0
                  AND COALESCE(NULLIF(u.role, ''), 'student') = 'student'
                ORDER BY u.username COLLATE NOCASE ASC
            """, (active_cid,))
            rows = [dict(r) for r in cur.fetchall()]
            cur.execute("SELECT COUNT(*) FROM class_announcements WHERE class_id = ?", (active_cid,))
            ann_cnt = int(cur.fetchone()[0] or 0)
            owned_ids = [c['id'] for c in classes]
            placeholders = ','.join('?' for _ in owned_ids)
            cur.execute(f"""
                SELECT COUNT(*)
                FROM student_transfer_requests r
                JOIN users u ON u.id = r.student_user_id
                WHERE r.status = 'pending'
                  AND r.from_class_id IN ({placeholders})
                  AND u.class_id = r.from_class_id
            """, tuple(owned_ids))
            pending_transfer_cnt = int(cur.fetchone()[0] or 0)

        students = []
        tot_v = 0
        tot_g = 0
        for r in rows:
            vr = int(r['vocab_reviewed'] or 0)
            vc = min(vr, int(r['vocab_correct'] or 0))
            gc = int(r['grammar_completed'] or 0)
            gok = min(gc, int(r['grammar_correct'] or 0))
            tot = vr + gc
            acc = min(100, round(((vc + gok) / tot) * 100)) if tot > 0 else 0
            score = vr * 2 + vc + gc * 3 + gok * 2 + int(r['vocab_mastered'] or 0) * 4
            tot_v += vr
            tot_g += gc
            students.append({
                'id': r['id'],
                'username': r['username'],
                'email': mask_email(r['email']),
                'is_disabled': bool(r['is_disabled']),
                'vocab_reviewed': vr,
                'vocab_correct': vc,
                'vocab_mastered': int(r['vocab_mastered'] or 0),
                'grammar_completed': gc,
                'grammar_correct': gok,
                'accuracy_pct': acc,
                'total_score': score,
                'last_active_at': r['last_active_at'] or '',
                'wrong_question_count': int(r['wrong_question_count'] or 0),
                'total_wrong_count': max(int(r['wrong_question_count'] or 0), max(0, vr - vc) + max(0, gc - gok)),
                'question_log_count': int(r['question_log_count'] or 0),
                'over_1h_count': int(r['over_1h_count'] or 0),
                'over_30m_game_count': int(r['over_30m_game_count'] or 0),
                'idle_timeout_count': int(r['idle_timeout_count'] or 0),
                'speed_anomaly_count': int(r['speed_anomaly_count'] or 0),
                'anti_addiction_ban_count': int(r['anti_addiction_ban_count'] or 0),
                'anti_addiction_ban_until': r['anti_addiction_ban_until'] or '',
            })
        students.sort(key=lambda x: (-x['total_score'], x['username'].lower()))
        return {
            'classes': classes,
            'active_class_id': active_cid,
            'active_class_name': active_class['name'],
            'summary': {
                'student_count': len(students),
                'total_vocab_reviewed': tot_v,
                'total_grammar_completed': tot_g,
                'announcement_count': ann_cnt,
                'pending_transfer_count': pending_transfer_cnt,
            },
            'students': students,
        }

    @staticmethod
    def get_teacher_student_pool(teacher_user_id, requested_class_id=None):
        tid = int(teacher_user_id)
        classes, active_cid = ClassModel._resolve_teacher_class_id(tid, requested_class_id)
        if active_cid is None:
            return {
                'classes': [],
                'active_class_id': None,
                'active_class_name': '',
                'students': [],
                'incoming_requests': [],
                'outgoing_requests': [],
                'pending_transfer_count': 0,
            }
        owned_ids = [c['id'] for c in classes]
        active_class = next(c for c in classes if c['id'] == active_cid)

        with db_cursor(commit=False) as cur:
            # All students (strictly data-minimized: no emails, passwords, or cross-class study stats)
            cur.execute("""
                SELECT
                    u.id,
                    u.username,
                    u.class_id,
                    COALESCE(u.is_disabled, 0) AS is_disabled,
                    COALESCE(c.name, '') AS class_name,
                    c.teacher_user_id,
                    COALESCE(t.username, '') AS teacher_username
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                LEFT JOIN users t ON t.id = c.teacher_user_id
                WHERE u.password_hash IS NOT NULL AND u.password_hash != ''
                  AND COALESCE(u.is_admin, 0) = 0
                  AND COALESCE(NULLIF(u.role, ''), 'student') = 'student'
                ORDER BY u.username COLLATE NOCASE ASC
            """)
            stu_rows = [dict(r) for r in cur.fetchall()]

            placeholders = ','.join('?' for _ in owned_ids)
            cur.execute(f"""
                SELECT
                    r.id,
                    r.student_user_id AS student_id,
                    COALESCE(su.username, '') AS student_username,
                    r.from_class_id,
                    COALESCE(fc.name, '') AS from_class_name,
                    r.from_teacher_user_id AS from_teacher_id,
                    COALESCE(ft.username, '') AS from_teacher_username,
                    r.to_class_id,
                    COALESCE(tc.name, '') AS to_class_name,
                    r.to_teacher_user_id AS to_teacher_id,
                    COALESCE(tt.username, '') AS to_teacher_username,
                    r.reason,
                    r.status,
                    r.response_note,
                    r.resolved_by,
                    r.created_at,
                    r.resolved_at,
                    su.class_id AS current_student_class_id
                FROM student_transfer_requests r
                LEFT JOIN users su ON su.id = r.student_user_id
                LEFT JOIN classes fc ON fc.id = r.from_class_id
                LEFT JOIN users ft ON ft.id = r.from_teacher_user_id
                LEFT JOIN classes tc ON tc.id = r.to_class_id
                LEFT JOIN users tt ON tt.id = r.to_teacher_user_id
                WHERE r.from_class_id IN ({placeholders})
                   OR r.to_teacher_user_id = ?
                ORDER BY CASE WHEN r.status = 'pending' THEN 0 ELSE 1 END, r.id DESC
                LIMIT 120
            """, tuple(owned_ids) + (tid,))
            req_rows = [dict(r) for r in cur.fetchall()]

        incoming_requests = []
        outgoing_requests = []
        pending_by_me_map = {}  # student_id -> request_id (for active_cid)

        for r in req_rows:
            is_stale_pending = (r['status'] == 'pending' and r['current_student_class_id'] != r['from_class_id'])
            item = {
                'id': r['id'],
                'student_id': r['student_id'],
                'student_username': r['student_username'],
                'from_class_id': r['from_class_id'],
                'from_class_name': r['from_class_name'],
                'from_teacher_id': r['from_teacher_id'],
                'from_teacher_username': r['from_teacher_username'],
                'to_class_id': r['to_class_id'],
                'to_class_name': r['to_class_name'],
                'to_teacher_id': r['to_teacher_id'],
                'to_teacher_username': r['to_teacher_username'],
                'reason': r['reason'] or '',
                'status': 'cancelled' if is_stale_pending else r['status'],
                'response_note': r['response_note'] or '',
                'resolved_by': r['resolved_by'] or '',
                'created_at': r['created_at'] or '',
                'resolved_at': r['resolved_at'] or '',
            }
            if r['from_class_id'] in owned_ids and r['to_teacher_id'] != tid:
                incoming_requests.append(item)
            if r['to_teacher_id'] == tid:
                outgoing_requests.append(item)
                if item['status'] == 'pending' and int(r['to_class_id']) == int(active_cid):
                    pending_by_me_map[int(r['student_id'])] = r['id']

        students = []
        for s in stu_rows:
            cid = s['class_id']
            has_valid_class = bool(cid and s['class_name'])
            owner_tid = s['teacher_user_id']
            if has_valid_class and int(cid) == int(active_cid):
                status = 'in_active_class'
            elif has_valid_class and int(cid) in owned_ids:
                status = 'my_other_class'
            elif has_valid_class and owner_tid is not None and int(owner_tid) != tid:
                status = 'other_teacher'
            else:
                status = 'unassigned'
            students.append({
                'id': s['id'],
                'username': s['username'],
                'is_disabled': bool(s['is_disabled']),
                'class_id': cid if has_valid_class else None,
                'class_name': s['class_name'] if has_valid_class else '',
                'teacher_id': owner_tid if has_valid_class else None,
                'teacher_username': s['teacher_username'] if has_valid_class else '',
                'status': status,
                'pending_by_me_request_id': pending_by_me_map.get(int(s['id']), None),
            })

        pending_cnt = sum(1 for r in incoming_requests if r['status'] == 'pending')
        return {
            'classes': classes,
            'active_class_id': active_cid,
            'active_class_name': active_class['name'],
            'students': students,
            'incoming_requests': incoming_requests[:40],
            'outgoing_requests': outgoing_requests[:40],
            'pending_transfer_count': pending_cnt,
        }

    @staticmethod
    def claim_student(teacher_user_id, requested_class_id, student_user_id):
        tid = int(teacher_user_id)
        classes, active_cid = ClassModel._resolve_teacher_class_id(tid, requested_class_id)
        if active_cid is None:
            raise PermissionError("您当前尚未被管理员分配任何班级")
        owned_ids = [c['id'] for c in classes]
        active_class = next(c for c in classes if c['id'] == active_cid)
        try:
            sid = int(student_user_id)
        except (TypeError, ValueError):
            raise ValueError("无效的学生 ID")

        with db_cursor() as cur:
            cur.execute("""
                SELECT
                    u.id,
                    u.username,
                    u.class_id,
                    COALESCE(u.is_admin, 0) AS is_admin,
                    COALESCE(NULLIF(u.role, ''), 'student') AS role,
                    c.name AS class_name,
                    c.teacher_user_id,
                    COALESCE(t.username, '') AS teacher_username
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                LEFT JOIN users t ON t.id = c.teacher_user_id
                WHERE u.id = ?
            """, (sid,))
            row = cur.fetchone()
            if not row or row['is_admin'] or row['role'] != 'student':
                raise ValueError("只能选择学生账号加入班级")

            cur_cid = row['class_id']
            cur_owner = row['teacher_user_id']
            if cur_cid is not None and int(cur_cid) == int(active_cid):
                return {'message': f"学生「{row['username']}」已经在本班中", 'class_id': active_cid}

            # STRICT RULE: Cannot directly choose a student already chosen by another teacher!
            if cur_cid is not None and row['class_name'] and cur_owner is not None and int(cur_owner) != tid:
                raise PermissionError(
                    f"无法直接选择：学生「{row['username']}」已在「{row['class_name']}」（{row['teacher_username'] or '其他老师'}）名下，如有误选请向对方老师提交转班申请。"
                )

            cur.execute("UPDATE users SET class_id = ? WHERE id = ?", (active_cid, sid))
            if cur_cid is not None and int(cur_cid) in owned_ids:
                # Moving between the same teacher's own classes: close stale pending requests from old class
                cur.execute(
                    """
                    UPDATE student_transfer_requests
                    SET status = 'cancelled', response_note = '任课教师已将该学生调整至名下其他班级', resolved_at = CURRENT_TIMESTAMP
                    WHERE student_user_id = ? AND status = 'pending'
                    """,
                    (sid,),
                )
            return {
                'message': f"已将学生「{row['username']}」加入「{active_class['name']}」",
                'class_id': active_cid,
            }

    @staticmethod
    def release_student(teacher_user_id, student_user_id):
        tid = int(teacher_user_id)
        owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(tid)]
        if not owned_ids:
            raise PermissionError("您当前尚未被管理员分配任何班级")
        try:
            sid = int(student_user_id)
        except (TypeError, ValueError):
            raise ValueError("无效的学生 ID")

        with db_cursor() as cur:
            cur.execute(
                "SELECT id, username, class_id, COALESCE(is_admin, 0) AS is_admin, COALESCE(NULLIF(role, ''), 'student') AS role FROM users WHERE id = ?",
                (sid,),
            )
            row = cur.fetchone()
            if not row or row['is_admin'] or row['role'] != 'student':
                raise ValueError("无效的学生账号")
            if row['class_id'] not in owned_ids:
                raise PermissionError("权限不足：只能移出您本人负责班级的学生")
            cur.execute("UPDATE users SET class_id = NULL WHERE id = ?", (sid,))
            cur.execute(
                """
                UPDATE student_transfer_requests
                SET status = 'cancelled', response_note = '原任课教师已将该学生移出班级，可直接认领', resolved_at = CURRENT_TIMESTAMP
                WHERE student_user_id = ? AND status = 'pending'
                """,
                (sid,),
            )
            return {'message': f"已将学生「{row['username']}」移出本班（现为未分班状态）"}

    @staticmethod
    def create_transfer_request(teacher_user_id, requested_class_id, student_user_id, reason=''):
        tid = int(teacher_user_id)
        classes, to_cid = ClassModel._resolve_teacher_class_id(tid, requested_class_id)
        if to_cid is None:
            raise PermissionError("您当前尚未被管理员分配任何班级")
        owned_ids = [c['id'] for c in classes]
        try:
            sid = int(student_user_id)
        except (TypeError, ValueError):
            raise ValueError("无效的学生 ID")
        clean_reason = (reason or '').strip()[:300]
        if len(clean_reason) < 2:
            raise ValueError("请填写至少 2 个字的转班/纠错理由，方便对方老师核实")

        with db_cursor() as cur:
            cur.execute("""
                SELECT
                    u.id,
                    u.username,
                    u.class_id,
                    COALESCE(u.is_admin, 0) AS is_admin,
                    COALESCE(NULLIF(u.role, ''), 'student') AS role,
                    c.name AS class_name,
                    c.teacher_user_id,
                    COALESCE(t.username, '') AS teacher_username
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                LEFT JOIN users t ON t.id = c.teacher_user_id
                WHERE u.id = ?
            """, (sid,))
            row = cur.fetchone()
            if not row or row['is_admin'] or row['role'] != 'student':
                raise ValueError("只能对学生账号提交转班申请")

            from_cid = row['class_id']
            from_tid = row['teacher_user_id']
            if from_cid is None or not row['class_name'] or from_tid is None:
                raise ValueError("该学生当前未被其他老师认领，您可以直接点击「加入本班」选择，无需提交申请")
            if int(from_cid) == int(to_cid):
                raise ValueError("该学生已经在本班中")
            if int(from_cid) in owned_ids or int(from_tid) == tid:
                raise ValueError("该学生就在您负责的其他班级中，可直接调入本班，无需提交申请")

            cur.execute("""
                SELECT id FROM student_transfer_requests
                WHERE student_user_id = ? AND to_class_id = ? AND to_teacher_user_id = ? AND status = 'pending'
            """, (sid, to_cid, tid))
            if cur.fetchone():
                raise ValueError("您已对该学生提交过待审批的转班申请，请等待对方老师审核")

            cur.execute("""
                INSERT INTO student_transfer_requests
                    (student_user_id, from_class_id, from_teacher_user_id, to_class_id, to_teacher_user_id, reason, status)
                VALUES (?, ?, ?, ?, ?, ?, 'pending')
            """, (sid, int(from_cid), int(from_tid), int(to_cid), tid, clean_reason))
            req_id = cur.lastrowid
            return {
                'request_id': req_id,
                'message': f"已向「{row['teacher_username'] or '对方老师'}」提交学生「{row['username']}」的转班纠错申请，请等待对方核实审批。",
            }

    @staticmethod
    def respond_transfer_request(teacher_user_id, teacher_username, request_id, decision, response_note=''):
        tid = int(teacher_user_id)
        owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(tid)]
        try:
            rid = int(request_id)
        except (TypeError, ValueError):
            raise ValueError("无效的申请 ID")
        dec = (decision or '').strip().lower()
        if dec not in ('approve', 'reject'):
            raise ValueError("无效的审批操作（仅支持 approve 或 reject）")
        note = (response_note or '').strip()[:300]

        with db_cursor() as cur:
            cur.execute("""
                SELECT
                    r.*,
                    su.username AS student_username,
                    su.class_id AS current_student_class_id,
                    tc.name AS to_class_name,
                    tc.teacher_user_id AS current_to_teacher_id
                FROM student_transfer_requests r
                LEFT JOIN users su ON su.id = r.student_user_id
                LEFT JOIN classes tc ON tc.id = r.to_class_id
                WHERE r.id = ?
            """, (rid,))
            req = cur.fetchone()
            if not req:
                raise ValueError("该转班申请不存在")

            # STRICT RBAC: Only the current teacher owning from_class_id can approve/reject!
            if not owned_ids or int(req['from_class_id']) not in owned_ids:
                raise PermissionError("权限不足：仅该学生当前所属班级的任课教师有权审批此申请")

            if req['status'] != 'pending':
                raise ValueError("该申请已被处理，请刷新列表")

            # Stale guard: student already left from_class_id (e.g. admin moved or released)
            if req['current_student_class_id'] is None or int(req['current_student_class_id']) != int(req['from_class_id']):
                cur.execute(
                    """
                    UPDATE student_transfer_requests
                    SET status = 'cancelled', response_note = '该学生已不在原班级，申请自动失效', resolved_by = ?, resolved_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """,
                    (teacher_username, rid),
                )
                raise ValueError("该学生当前已不在本班，此申请已自动关闭")

            if dec == 'reject':
                cur.execute(
                    """
                    UPDATE student_transfer_requests
                    SET status = 'rejected', response_note = ?, resolved_by = ?, resolved_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """,
                    (note or '经核实该生确为本班学生', teacher_username, rid),
                )
                return {
                    'status': 'rejected',
                    'message': f"已拒绝学生「{req['student_username']}」的转出申请，该生继续保留在本班。",
                }

            # Approve path: verify target class still exists
            if not req['to_class_name']:
                cur.execute(
                    """
                    UPDATE student_transfer_requests
                    SET status = 'cancelled', response_note = '目标班级已不存在，申请自动失效', resolved_by = ?, resolved_at = CURRENT_TIMESTAMP
                    WHERE id = ?
                    """,
                    (teacher_username, rid),
                )
                raise ValueError("目标班级已不存在，无法完成转班")

            cur.execute("UPDATE users SET class_id = ? WHERE id = ?", (int(req['to_class_id']), int(req['student_user_id'])))
            cur.execute(
                """
                UPDATE student_transfer_requests
                SET status = 'approved', response_note = ?, resolved_by = ?, resolved_at = CURRENT_TIMESTAMP
                WHERE id = ?
                """,
                (note or '核实属实，已同意转出', teacher_username, rid),
            )
            # Auto-close any other conflicting pending requests for the same student
            cur.execute(
                """
                UPDATE student_transfer_requests
                SET status = 'cancelled', response_note = '该学生已转入其他班级，申请自动关闭', resolved_by = ?, resolved_at = CURRENT_TIMESTAMP
                WHERE student_user_id = ? AND status = 'pending' AND id != ?
                """,
                (teacher_username, int(req['student_user_id']), rid),
            )
            return {
                'status': 'approved',
                'message': f"已同意转出：学生「{req['student_username']}」已正式移入「{req['to_class_name']}」。",
            }

    @staticmethod
    def cancel_transfer_request(teacher_user_id, request_id):
        tid = int(teacher_user_id)
        try:
            rid = int(request_id)
        except (TypeError, ValueError):
            raise ValueError("无效的申请 ID")
        with db_cursor() as cur:
            cur.execute("SELECT id, to_teacher_user_id, status FROM student_transfer_requests WHERE id = ?", (rid,))
            req = cur.fetchone()
            if not req:
                raise ValueError("申请不存在")
            if int(req['to_teacher_user_id']) != tid:
                raise PermissionError("无权撤回其他教师提交的申请")
            if req['status'] != 'pending':
                raise ValueError("只能撤回待审批状态的申请")
            cur.execute(
                "UPDATE student_transfer_requests SET status = 'cancelled', response_note = '申请人主动撤回', resolved_at = CURRENT_TIMESTAMP WHERE id = ?",
                (rid,),
            )
            return {'message': '已撤回该转班申请'}

    @staticmethod
    def get_teacher_leaderboard(teacher_user_id, requested_class_id=None, sort_by='total'):
        classes, active_cid = ClassModel._resolve_teacher_class_id(teacher_user_id, requested_class_id)
        if active_cid is None:
            return {'classes': [], 'active_class_id': None, 'active_class_name': '', 'sort': sort_by, 'total_students': 0, 'entries': []}
        active_class = next(c for c in classes if c['id'] == active_cid)
        lb = StatsModel.get_leaderboard(sort_by=sort_by, current_user_id=None, limit=200, class_id=active_cid)
        return {
            'classes': classes,
            'active_class_id': active_cid,
            'active_class_name': active_class['name'],
            **lb,
        }

    @staticmethod
    def teacher_student_action(teacher_user_id, target_user_id, action, new_password=''):
        owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(teacher_user_id)]
        if not owned_ids:
            raise PermissionError("您当前尚未被管理员分配任何班级")
        uid = int(target_user_id)
        with db_cursor(commit=False) as cur:
            cur.execute(
                "SELECT id, class_id, COALESCE(is_admin, 0) AS is_admin, COALESCE(role, 'student') AS role FROM users WHERE id = ?",
                (uid,)
            )
            row = cur.fetchone()
        if not row or row['is_admin'] or row['role'] != 'student':
            raise PermissionError("无权操作非本班学生账号")
        if row['class_id'] not in owned_ids:
            raise PermissionError("权限不足：该学生不属于您负责的班级")

        if action == 'reset_password':
            AdminModel.reset_password(uid, new_password)
            return {'message': '本班学生密码已重置'}
        if action == 'toggle_status':
            disabled = AdminModel.toggle_disabled(uid)
            return {'is_disabled': disabled, 'message': '已停用该学生账号' if disabled else '已恢复该学生账号'}
        if action == 'reset_stats':
            AdminModel.reset_user_stats(uid)
            return {'message': '该学生的刷题统计已清零'}
        raise ValueError("不支持的操作类型")

    @staticmethod
    def get_class_announcements(class_id):
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT id, class_id, author_username, title, content, due_note, created_at
                FROM class_announcements
                WHERE class_id = ?
                ORDER BY id DESC
                LIMIT 50
            """, (int(class_id),))
            return [dict(r) for r in cur.fetchall()]

    @staticmethod
    def get_teacher_announcements(teacher_user_id, requested_class_id=None):
        classes, active_cid = ClassModel._resolve_teacher_class_id(teacher_user_id, requested_class_id)
        if active_cid is None:
            return {'classes': [], 'active_class_id': None, 'active_class_name': '', 'announcements': []}
        active_class = next(c for c in classes if c['id'] == active_cid)
        return {
            'classes': classes,
            'active_class_id': active_cid,
            'active_class_name': active_class['name'],
            'announcements': ClassModel.get_class_announcements(active_cid),
        }

    @staticmethod
    def create_announcement(teacher_user_id, class_id, author_username, title, content, due_note=''):
        classes, active_cid = ClassModel._resolve_teacher_class_id(teacher_user_id, class_id)
        if active_cid is None:
            raise PermissionError("您当前尚未被管理员分配任何班级")
        t = (title or '').strip()
        c = (content or '').strip()
        d = (due_note or '').strip()[:80]
        if not t or len(t) > 120:
            raise ValueError("公告标题不能为空且不超过 120 字")
        if not c or len(c) > 2000:
            raise ValueError("公告内容不能为空且不超过 2000 字")
        with db_cursor() as cur:
            cur.execute(
                "INSERT INTO class_announcements (class_id, author_username, title, content, due_note) VALUES (?, ?, ?, ?, ?)",
                (active_cid, author_username, t, c, d)
            )
            return cur.lastrowid

    @staticmethod
    def delete_announcement(teacher_user_id, announcement_id):
        owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(teacher_user_id)]
        with db_cursor() as cur:
            cur.execute("SELECT id, class_id FROM class_announcements WHERE id = ?", (int(announcement_id),))
            row = cur.fetchone()
            if not row:
                raise ValueError("公告不存在")
            if row['class_id'] not in owned_ids:
                raise PermissionError("无权删除其他班级的公告")
            cur.execute("DELETE FROM class_announcements WHERE id = ?", (int(announcement_id),))

    @staticmethod
    def get_student_announcements(user_id):
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT u.class_id, COALESCE(c.name, '') AS class_name, COALESCE(t.username, '') AS teacher_username
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                LEFT JOIN users t ON t.id = c.teacher_user_id
                WHERE u.id = ?
            """, (int(user_id),))
            row = cur.fetchone()
        if not row or not row['class_id']:
            return {'class_id': None, 'class_name': '', 'teacher_username': '', 'announcements': []}
        return {
            'class_id': row['class_id'],
            'class_name': row['class_name'] or '',
            'teacher_username': row['teacher_username'] or '',
            'announcements': ClassModel.get_class_announcements(row['class_id']),
        }


class TrackingModel:
    @staticmethod
    def get_active_anti_addiction_ban(user_id):
        from datetime import datetime, timezone
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT COALESCE(role, 'student') AS role, COALESCE(is_admin, 0) AS is_admin, COALESCE(anti_addiction_ban_until, '') AS ban_until FROM users WHERE id = ?", (int(user_id),))
            r = cur.fetchone()
        if not r or r['is_admin'] or r['role'] == 'teacher':
            return None
        raw = str(r['ban_until'] or '').strip()
        if not raw:
            return None
        try:
            dt = datetime.fromisoformat(raw.replace('Z', '+00:00'))
            now = datetime.now(timezone.utc)
            rem = int((dt - now).total_seconds())
            if rem > 0:
                return {'ban_until': dt.isoformat().replace('+00:00', 'Z'), 'remaining_seconds': rem}
        except Exception:
            pass
        return None

    @staticmethod
    def record_anti_addiction(user_id, username, action, score, total, ip_address='', device_label='', user_agent=''):
        from datetime import datetime, timedelta, timezone
        score = max(0, min(100, int(score or 0)))
        total = max(1, min(100, int(total or 10)))
        pct = round((score / total) * 100)
        passed = (str(action) == 'pass') and pct >= 80
        if passed:
            AdminModel.record_login_log(user_id, username, 'anti_addiction_pass', ip_address, device_label, user_agent, success=True)
            return {'banned': False, 'score': score, 'total': total, 'pct': pct}
        ban_until = (datetime.now(timezone.utc) + timedelta(minutes=10)).isoformat().replace('+00:00', 'Z')
        with db_cursor() as cur:
            cur.execute("UPDATE users SET anti_addiction_ban_until = ? WHERE id = ?", (ban_until, int(user_id)))
        AdminModel.record_login_log(user_id, username, 'anti_addiction_ban', ip_address, device_label, user_agent, success=False)
        return {'banned': True, 'ban_until': ban_until, 'remaining_seconds': 600, 'score': score, 'total': total, 'pct': pct}

    @staticmethod
    def record_question_log(user_id, data):
        q_type = str(data.get('type') or 'vocab')
        if q_type not in ('vocab', 'vocab_game', 'grammar'):
            q_type = 'vocab'
        is_ok = 1 if bool(data.get('is_correct')) else 0
        with db_cursor() as cur:
            cur.execute("""
                INSERT INTO student_question_logs
                    (user_id, q_type, word, meaning, prompt, chosen, correct, is_correct, diagnosis, mode)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                int(user_id),
                q_type,
                str(data.get('word') or '')[:120],
                str(data.get('meaning') or '')[:200],
                str(data.get('prompt') or '')[:320],
                str(data.get('chosen') or '')[:200],
                str(data.get('correct') or '')[:200],
                is_ok,
                str(data.get('diagnosis') or '')[:260],
                str(data.get('mode') or '')[:80],
            ))
        if not is_ok:
            TrackingModel.record_wrong_question(user_id, data)

    @staticmethod
    def record_wrong_question(user_id, data):
        q_type = str(data.get('type') or 'vocab')
        if q_type not in ('vocab', 'vocab_game', 'grammar'):
            q_type = 'vocab'
        with db_cursor() as cur:
            cur.execute("""
                INSERT INTO student_wrong_questions (user_id, q_type, word, meaning, prompt, chosen, correct, diagnosis, mode)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                int(user_id),
                q_type,
                str(data.get('word') or '')[:120],
                str(data.get('meaning') or '')[:240],
                str(data.get('prompt') or '')[:360],
                str(data.get('chosen') or '')[:240],
                str(data.get('correct') or '')[:240],
                str(data.get('diagnosis') or '')[:300],
                str(data.get('mode') or '')[:80],
            ))

    @staticmethod
    def record_activity_session(user_id, data):
        session_id = str(data.get('session_id') or '').strip()[:64] or f"sess_{int(user_id)}"
        started_at = str(data.get('started_at') or '')[:40]
        logout_at = str(data.get('logout_at') or '')[:40]
        reason = str(data.get('reason') or 'active_checkpoint')[:40]
        web_sec = max(0, min(86400, int(data.get('web_seconds') or 0)))
        active_sec = max(0, min(86400, int(data.get('active_seconds') or 0)))
        idle_sec = max(0, min(86400, int(data.get('idle_seconds') or 0)))
        game_sec = max(0, min(86400, int(data.get('game_seconds') or 0)))
        raw_alerts = data.get('alerts') if isinstance(data.get('alerts'), list) else []
        alerts = sorted({str(a) for a in raw_alerts if str(a) in ('over_1h_web', 'over_30m_games', 'idle_timeout_15m')})
        if web_sec >= 3600 and 'over_1h_web' not in alerts:
            alerts.append('over_1h_web')
        if game_sec >= 1800 and 'over_30m_games' not in alerts:
            alerts.append('over_30m_games')
        if (reason == 'idle_timeout_15m' or idle_sec >= 900) and 'idle_timeout_15m' not in alerts:
            alerts.append('idle_timeout_15m')

        with db_cursor() as cur:
            cur.execute("""
                SELECT reason, web_seconds, active_seconds, idle_seconds, game_seconds, logout_at, alerts_json
                FROM student_activity_sessions
                WHERE user_id = ? AND session_id = ?
            """, (int(user_id), session_id))
            ex = cur.fetchone()
            prev_reason = str(ex['reason'] or '') if ex else ''
            if ex:
                try:
                    prev_alerts = json.loads(ex['alerts_json'] or '[]')
                except Exception:
                    prev_alerts = []
                merged_alerts = sorted(set(prev_alerts) | set(alerts))
                cur.execute("""
                    UPDATE student_activity_sessions
                    SET logout_at = ?, reason = ?, web_seconds = ?, active_seconds = ?, idle_seconds = ?,
                        game_seconds = ?, alerts_json = ?, updated_at = CURRENT_TIMESTAMP
                    WHERE user_id = ? AND session_id = ?
                """, (
                    logout_at or ex['logout_at'] or '',
                    reason,
                    max(web_sec, int(ex['web_seconds'] or 0)),
                    max(active_sec, int(ex['active_seconds'] or 0)),
                    max(idle_sec, int(ex['idle_seconds'] or 0)),
                    max(game_sec, int(ex['game_seconds'] or 0)),
                    json.dumps(merged_alerts),
                    int(user_id),
                    session_id,
                ))
            else:
                cur.execute("""
                    INSERT INTO student_activity_sessions
                        (user_id, session_id, started_at, logout_at, reason, web_seconds, active_seconds, idle_seconds, game_seconds, alerts_json)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """, (
                    int(user_id), session_id, started_at, logout_at, reason,
                    web_sec, active_sec, idle_sec, game_sec, json.dumps(alerts),
                ))
        return prev_reason

    @staticmethod
    def get_student_tracking(target_identifier):
        with db_cursor(commit=False) as cur:
            if str(target_identifier).isdigit():
                cur.execute("SELECT id, username, class_id, role FROM users WHERE id = ?", (int(target_identifier),))
            else:
                cur.execute("SELECT id, username, class_id, role FROM users WHERE LOWER(username) = LOWER(?)", (str(target_identifier).strip(),))
            u = cur.fetchone()
            if not u:
                return None
            uid = u['id']
            cur.execute("""
                SELECT q_type AS type, word, meaning, prompt, chosen, correct, diagnosis, mode, created_at
                FROM student_wrong_questions
                WHERE user_id = ?
                ORDER BY id DESC LIMIT 250
            """, (uid,))
            wrongs = [dict(r) for r in cur.fetchall()]
            cur.execute("""
                SELECT q_type AS type, word, meaning, prompt, chosen, correct, is_correct, diagnosis, mode, created_at
                FROM student_question_logs
                WHERE user_id = ?
                ORDER BY id DESC LIMIT 500
            """, (uid,))
            q_logs = []
            for r in cur.fetchall():
                item = dict(r)
                item['is_correct'] = bool(item.get('is_correct'))
                q_logs.append(item)
            cur.execute("""
                SELECT session_id, started_at, logout_at, reason, web_seconds, active_seconds, idle_seconds, game_seconds, alerts_json, updated_at
                FROM student_activity_sessions
                WHERE user_id = ?
                ORDER BY id DESC LIMIT 40
            """, (uid,))
            sessions = []
            for r in cur.fetchall():
                d = dict(r)
                try:
                    d['alerts'] = json.loads(d.pop('alerts_json', '[]') or '[]')
                except Exception:
                    d['alerts'] = []
                sessions.append(d)
            cur.execute("""
                SELECT event_type, created_at FROM login_logs
                WHERE LOWER(username) = LOWER(?) AND event_type IN ('speed_anomaly', 'anti_addiction_ban', 'anti_addiction_pass')
                ORDER BY id DESC LIMIT 40
            """, (u['username'],))
            alert_rows = [dict(r) for r in cur.fetchall()]
            speed_alerts = [{'code': r['event_type'], 'created_at': r['created_at'] or ''} for r in alert_rows]
            aa_ban_cnt = sum(1 for r in alert_rows if r['event_type'] == 'anti_addiction_ban')
            speed_cnt = sum(1 for r in alert_rows if r['event_type'] == 'speed_anomaly')

            cur.execute("""
                SELECT event_type, ip_address, device_label, success, created_at
                FROM login_logs
                WHERE LOWER(username) = LOWER(?)
                ORDER BY id DESC LIMIT 20
            """, (u['username'],))
            login_hist = [
                {
                    'event_type': r['event_type'] or 'login',
                    'ip_address': r['ip_address'] or '',
                    'device_label': r['device_label'] or 'Unknown Device',
                    'success': bool(r['success']),
                    'created_at': r['created_at'] or '',
                }
                for r in cur.fetchall()
            ]

            cur.execute("""
                SELECT COALESCE(vocab_reviewed, 0) AS vr, COALESCE(vocab_correct, 0) AS vc,
                       COALESCE(grammar_completed, 0) AS gc, COALESCE(grammar_correct, 0) AS gok,
                       COALESCE(last_active_at, '') AS last_active_at
                FROM user_stats WHERE user_id = ?
            """, (uid,))
            st_row = cur.fetchone()
            cur.execute("""
                SELECT word, meaning, SUM(COALESCE(wrong_count, 0)) AS ww,
                       SUM(COALESCE(correct_count, 0)) AS wc, MAX(COALESCE(mastered, 0)) AS m
                FROM words
                WHERE user_id = ? AND (COALESCE(wrong_count, 0) > 0 OR COALESCE(correct_count, 0) > 0)
                GROUP BY LOWER(word)
                ORDER BY ww DESC, word COLLATE NOCASE ASC
            """, (uid,))
            practiced_rows = [dict(r) for r in cur.fetchall()]

        vr = int(st_row['vr']) if st_row else 0
        vc = min(vr, int(st_row['vc'])) if st_row else 0
        gc = int(st_row['gc']) if st_row else 0
        gok = min(gc, int(st_row['gok'])) if st_row else 0
        hist_practiced_words = [
            {
                'word': r['word'],
                'meaning': r['meaning'] or '',
                'wrong_count': int(r['ww'] or 0),
                'correct_count': int(r['wc'] or 0),
                'mastered': bool(r['m']),
            }
            for r in practiced_rows
        ][:200]
        hist_wrong_words = [w for w in hist_practiced_words if w['wrong_count'] > 0][:150]
        historical_stats = {
            'vocab_reviewed': vr,
            'vocab_correct': vc,
            'vocab_wrong': max(0, vr - vc),
            'vocab_mastered': sum(1 for r in practiced_rows if int(r['m'] or 0) > 0),
            'grammar_completed': gc,
            'grammar_correct': gok,
            'grammar_wrong': max(0, gc - gok),
            'total_questions': vr + gc,
            'total_wrong': max(0, vr - vc) + max(0, gc - gok),
            'practiced_word_count': len(practiced_rows),
            'wrong_word_count': len(hist_wrong_words),
            'last_active_at': st_row['last_active_at'] if st_row else '',
            'historical_practiced_words': hist_practiced_words,
            'historical_wrong_words': hist_wrong_words,
            'historical_grammar_ids': [],
        }

        total_web = sum(int(s.get('web_seconds') or 0) for s in sessions)
        total_game = sum(int(s.get('game_seconds') or 0) for s in sessions)
        last_logout = next((s['logout_at'] for s in sessions if s.get('logout_at')), '')
        over_1h = sum(1 for s in sessions if int(s.get('web_seconds') or 0) >= 3600 or 'over_1h_web' in s.get('alerts', []))
        over_30m = sum(1 for s in sessions if int(s.get('game_seconds') or 0) >= 1800 or 'over_30m_games' in s.get('alerts', []))
        idle_15 = sum(1 for s in sessions if s.get('reason') == 'idle_timeout_15m' or int(s.get('idle_seconds') or 0) >= 900)
        return {
            'user_id': uid,
            'username': u['username'],
            'class_id': u['class_id'],
            'role': u['role'],
            'summary': {
                'wrong_question_count': len(wrongs),
                'total_wrong_count': max(len(wrongs), historical_stats['total_wrong']),
                'question_log_count': len(q_logs),
                'total_web_seconds': total_web,
                'total_game_seconds': total_game,
                'last_logout_at': last_logout,
                'over_1h_count': over_1h,
                'over_30m_game_count': over_30m,
                'idle_timeout_count': idle_15,
                'speed_anomaly_count': speed_cnt,
                'anti_addiction_ban_count': aa_ban_cnt,
            },
            'historical_stats': historical_stats,
            'wrong_questions': wrongs,
            'question_logs': q_logs,
            'activity_sessions': sessions,
            'activity_alerts': speed_alerts,
            'login_history': login_hist,
        }


HUB_ALLOWED_EXTS = {
    '.pdf': 'application/pdf',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.txt': 'text/plain; charset=utf-8',
    '.csv': 'text/csv; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.zip': 'application/zip',
}
HUB_MAX_FILE_BYTES = 10 * 1024 * 1024  # 10 MB


class HubModel:
    @staticmethod
    def _files_dir():
        d = os.path.join(DATA_DIR, 'class_files')
        os.makedirs(d, exist_ok=True)
        return d

    @staticmethod
    def validate_file(filename, raw_bytes):
        orig = os.path.basename(str(filename or '').replace('\\', '/')).strip()
        orig = re.sub(r'[\x00-\x1f\x7f<>:"/\\|?*]', '_', orig).strip('. ')
        if not orig or len(orig) > 160:
            raise ValueError("文件名无效或过长")
        _, ext = os.path.splitext(orig)
        ext = ext.lower()
        if ext not in HUB_ALLOWED_EXTS:
            raise ValueError("不支持的文件类型（允许：PDF, DOCX, PPTX, XLSX, TXT, CSV, PNG, JPG, MP3, MP4, ZIP）")
        if not raw_bytes or len(raw_bytes) == 0:
            raise ValueError("上传的文件为空")
        if len(raw_bytes) > HUB_MAX_FILE_BYTES:
            raise ValueError("文件大小不能超过 10 MB")

        # Strict binary magic-byte verification
        head = raw_bytes[:16]
        if ext == '.pdf' and not head.startswith(b'%PDF-'):
            raise ValueError("PDF 文件格式校验失败（文件头不匹配）")
        if ext in ('.docx', '.pptx', '.xlsx', '.zip') and not (head.startswith(b'PK\x03\x04') or head.startswith(b'PK\x05\x06')):
            raise ValueError(f"{ext.upper()} 文件格式校验失败（文件头不匹配）")
        if ext == '.png' and not head.startswith(b'\x89PNG\r\n\x1a\n'):
            raise ValueError("PNG 图片文件头校验失败")
        if ext in ('.jpg', '.jpeg') and not head.startswith(b'\xff\xd8\xff'):
            raise ValueError("JPEG 图片文件头校验失败")
        if ext == '.mp4' and (len(head) < 8 or head[4:8] != b'ftyp'):
            raise ValueError("MP4 视频文件头校验失败")
        if ext == '.mp3' and not (head.startswith(b'ID3') or (len(head) >= 2 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0)):
            raise ValueError("MP3 音频文件头校验失败")
        if ext in ('.txt', '.csv') and b'\x00' in raw_bytes:
            raise ValueError("文本文件包含非法二进制空字节，已拦截")

        return orig, ext, HUB_ALLOWED_EXTS[ext]

    @staticmethod
    def list_files(user_id, role, requested_class_id=None):
        uid = int(user_id)
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT id, name FROM classes ORDER BY id ASC")
            cls_map = {int(r['id']): r['name'] for r in cur.fetchall()}

            if role == 'admin':
                if requested_class_id not in (None, '', 'all_filter'):
                    if str(requested_class_id) == 'global':
                        cur.execute("SELECT * FROM class_files WHERE target_scope = 'all' ORDER BY id DESC LIMIT 120")
                    else:
                        cid = int(requested_class_id)
                        cur.execute("SELECT * FROM class_files WHERE class_id = ? ORDER BY id DESC LIMIT 120", (cid,))
                else:
                    cur.execute("SELECT * FROM class_files ORDER BY id DESC LIMIT 150")
                rows = [dict(r) for r in cur.fetchall()]
            elif role == 'teacher':
                classes = ClassModel.get_teacher_classes(uid)
                owned_ids = [c['id'] for c in classes]
                if not owned_ids:
                    rows = []
                else:
                    if requested_class_id not in (None, '', 0, '0'):
                        cid = int(requested_class_id)
                        if cid not in owned_ids:
                            raise PermissionError("无权查看非本人负责班级的资料")
                        cur.execute(
                            "SELECT * FROM class_files WHERE class_id = ? OR target_scope = 'all' ORDER BY id DESC LIMIT 120",
                            (cid,),
                        )
                    else:
                        ph = ','.join('?' for _ in owned_ids)
                        cur.execute(
                            f"SELECT * FROM class_files WHERE class_id IN ({ph}) OR target_scope = 'all' ORDER BY id DESC LIMIT 120",
                            tuple(owned_ids),
                        )
                    rows = [dict(r) for r in cur.fetchall()]
            else:
                # Student: ONLY files pushed to their own class OR global ('all')
                cur.execute("SELECT class_id FROM users WHERE id = ?", (uid,))
                u = cur.fetchone()
                stu_cid = u['class_id'] if u else None
                if stu_cid:
                    cur.execute(
                        "SELECT * FROM class_files WHERE target_scope = 'all' OR class_id = ? ORDER BY id DESC LIMIT 100",
                        (int(stu_cid),),
                    )
                else:
                    cur.execute("SELECT * FROM class_files WHERE target_scope = 'all' ORDER BY id DESC LIMIT 100")
                rows = [dict(r) for r in cur.fetchall()]

        files = []
        for r in rows:
            cid = r['class_id']
            scope = r['target_scope'] or ('all' if cid is None else 'class')
            can_delete = (role == 'admin') or (role == 'teacher' and scope == 'class' and cid is not None)
            files.append({
                'id': r['id'],
                'class_id': cid,
                'class_name': '全校所有班级' if scope == 'all' else cls_map.get(int(cid), '') if cid else '',
                'target_scope': scope,
                'title': r['title'],
                'description': r['description'] or '',
                'original_filename': r['original_filename'],
                'mime_type': r['mime_type'] or 'application/octet-stream',
                'size_bytes': int(r['size_bytes'] or 0),
                'uploader_username': r['uploader_username'],
                'uploader_role': r['uploader_role'] or 'teacher',
                'can_delete': can_delete,
                'created_at': r['created_at'] or '',
            })
        return files

    @staticmethod
    def upload_file(uploader_user_id, uploader_username, uploader_role, target_scope, class_id, title, description, orig_filename, raw_bytes):
        if uploader_role not in ('admin', 'teacher'):
            raise PermissionError("仅教师和管理员可推送班级文件")
        orig, ext, mime = HubModel.validate_file(orig_filename, raw_bytes)
        clean_title = (title or '').strip()[:120] or os.path.splitext(orig)[0][:120]
        clean_desc = (description or '').strip()[:400]

        scope = 'class'
        target_cid = None
        if uploader_role == 'admin':
            if str(target_scope or '').strip().lower() == 'all' or str(class_id or '').strip().lower() in ('', 'all', '0', 'none'):
                scope = 'all'
                target_cid = None
            else:
                target_cid = int(class_id)
                with db_cursor(commit=False) as cur:
                    cur.execute("SELECT id FROM classes WHERE id = ?", (target_cid,))
                    if not cur.fetchone():
                        raise ValueError("目标班级不存在")
        else:
            # Teacher: strictly scoped to owned classes only!
            classes, active_cid = ClassModel._resolve_teacher_class_id(int(uploader_user_id), class_id)
            if active_cid is None:
                raise PermissionError("您当前尚未被管理员分配任何班级")
            scope = 'class'
            target_cid = active_cid

        stored_name = f"{int(datetime.now(timezone.utc).timestamp())}_{uuid.uuid4().hex[:10]}{ext}"
        full_path = os.path.join(HubModel._files_dir(), stored_name)
        with open(full_path, 'wb') as f:
            f.write(raw_bytes)

        with db_cursor() as cur:
            cur.execute("""
                INSERT INTO class_files
                    (class_id, target_scope, title, description, original_filename, stored_filename, mime_type, size_bytes, uploader_user_id, uploader_username, uploader_role)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """, (
                target_cid, scope, clean_title, clean_desc, orig, stored_name,
                mime, len(raw_bytes), int(uploader_user_id), uploader_username, uploader_role
            ))
            fid = cur.lastrowid
        return {
            'file_id': fid,
            'message': f"文件「{clean_title}」已推送至{'全校所有班级' if scope == 'all' else '目标班级'}",
        }

    @staticmethod
    def get_file_for_download(file_id, user_id, role):
        fid = int(file_id)
        uid = int(user_id)
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT * FROM class_files WHERE id = ?", (fid,))
            row = cur.fetchone()
            if not row:
                raise ValueError("文件不存在或已被删除")
            scope = row['target_scope'] or 'class'
            cid = row['class_id']

            if role == 'admin':
                pass
            elif role == 'teacher':
                owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(uid)]
                if scope != 'all' and cid not in owned_ids:
                    raise PermissionError("权限不足：无权下载非本班资料")
            else:
                cur.execute("SELECT class_id FROM users WHERE id = ?", (uid,))
                u = cur.fetchone()
                stu_cid = u['class_id'] if u else None
                if scope != 'all' and (stu_cid is None or int(stu_cid) != int(cid or 0)):
                    raise PermissionError("权限不足：该资料属于其他班级，无法下载")

        full_path = os.path.join(HubModel._files_dir(), row['stored_filename'])
        if not os.path.exists(full_path):
            raise ValueError("文件实体已丢失，请联系老师重新上传")
        return {
            'path': full_path,
            'original_filename': row['original_filename'],
            'mime_type': row['mime_type'] or 'application/octet-stream',
        }

    @staticmethod
    def delete_file(file_id, user_id, role):
        if role not in ('admin', 'teacher'):
            raise PermissionError("权限不足")
        fid = int(file_id)
        uid = int(user_id)
        with db_cursor() as cur:
            cur.execute("SELECT * FROM class_files WHERE id = ?", (fid,))
            row = cur.fetchone()
            if not row:
                raise ValueError("文件不存在")
            if role == 'teacher':
                owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(uid)]
                if (row['target_scope'] or 'class') == 'all' or row['class_id'] not in owned_ids:
                    raise PermissionError("权限不足：教师仅可删除本人负责班级内的资料")
            cur.execute("DELETE FROM class_files WHERE id = ?", (fid,))
        try:
            p = os.path.join(HubModel._files_dir(), row['stored_filename'])
            if os.path.exists(p):
                os.remove(p)
        except OSError:
            pass
        return {'message': f"已删除资料「{row['title']}」"}

    @staticmethod
    def get_student_recipients(student_user_id):
        uid = int(student_user_id)
        with db_cursor(commit=False) as cur:
            cur.execute("""
                SELECT u.class_id, c.teacher_user_id AS my_teacher_id
                FROM users u
                LEFT JOIN classes c ON c.id = u.class_id
                WHERE u.id = ?
            """, (uid,))
            me = cur.fetchone()
            my_tid = me['my_teacher_id'] if me else None

            cur.execute("""
                SELECT u.id, u.username,
                       GROUP_CONCAT(c.name, ' / ') AS class_names
                FROM users u
                LEFT JOIN classes c ON c.teacher_user_id = u.id
                WHERE u.role = 'teacher' AND COALESCE(u.is_disabled, 0) = 0
                GROUP BY u.id
                ORDER BY u.username COLLATE NOCASE ASC
            """)
            teachers = [dict(r) for r in cur.fetchall()]

        recipients = []
        # Put student's own class teacher first if assigned
        for t in teachers:
            if my_tid is not None and int(t['id']) == int(my_tid):
                recipients.append({
                    'recipient_type': 'teacher',
                    'recipient_id': str(t['id']),
                    'label': f"本班教师 · {t['username']}" + (f"（{t['class_names']}）" if t['class_names'] else ''),
                    'is_my_teacher': True,
                })
        recipients.append({
            'recipient_type': 'admin',
            'recipient_id': 'admin',
            'label': '学校管理员（Admin）',
            'is_my_teacher': False,
        })
        for t in teachers:
            if my_tid is None or int(t['id']) != int(my_tid):
                recipients.append({
                    'recipient_type': 'teacher',
                    'recipient_id': str(t['id']),
                    'label': f"教师 · {t['username']}" + (f"（{t['class_names']}）" if t['class_names'] else ''),
                    'is_my_teacher': False,
                })
        return recipients

    @staticmethod
    def list_messages(user_id, role):
        uid = int(user_id)
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT id, name FROM classes")
            cls_map = {int(r['id']): r['name'] for r in cur.fetchall()}

            if role == 'admin':
                cur.execute("SELECT * FROM student_messages ORDER BY id DESC LIMIT 150")
            elif role == 'teacher':
                cur.execute(
                    "SELECT * FROM student_messages WHERE recipient_type = 'teacher' AND recipient_user_id = ? ORDER BY id DESC LIMIT 120",
                    (uid,),
                )
            else:
                cur.execute(
                    "SELECT * FROM student_messages WHERE student_user_id = ? ORDER BY id DESC LIMIT 80",
                    (uid,),
                )
            rows = [dict(r) for r in cur.fetchall()]

        msgs = []
        unreplied = 0
        for r in rows:
            try:
                replies = json.loads(r['replies_json'] or '[]')
                if not isinstance(replies, list):
                    replies = []
            except Exception:
                replies = []
            if len(replies) == 0:
                if role == 'admin' and r['recipient_type'] == 'admin':
                    unreplied += 1
                elif role == 'teacher':
                    unreplied += 1
            scid = r['student_class_id']
            msgs.append({
                'id': r['id'],
                'student_id': r['student_user_id'],
                'student_username': r['student_username'],
                'student_class_id': scid,
                'student_class_name': cls_map.get(int(scid), '') if scid else '',
                'recipient_type': r['recipient_type'],
                'recipient_id': 'admin' if r['recipient_type'] == 'admin' else str(r['recipient_user_id'] or ''),
                'recipient_username': r['recipient_username'],
                'subject': r['subject'] or '',
                'content': r['content'],
                'replies': replies,
                'created_at': r['created_at'] or '',
                'updated_at': r['updated_at'] or '',
            })
        return msgs, unreplied

    @staticmethod
    def create_message(student_user_id, student_username, recipient_type, recipient_id, subject, content):
        uid = int(student_user_id)
        rtype = (recipient_type or '').strip().lower()
        if rtype not in ('admin', 'teacher'):
            raise ValueError("请选择正确的收件人（管理员或任课教师）")
        clean_sub = (subject or '').strip()[:100]
        clean_body = (content or '').strip()[:1500]
        if len(clean_body) < 2:
            raise ValueError("留言内容至少需要 2 个字")

        with db_cursor() as cur:
            cur.execute("SELECT class_id FROM users WHERE id = ?", (uid,))
            me = cur.fetchone()
            scid = me['class_id'] if me else None

            rec_uid = None
            rec_name = '学校管理员'
            if rtype == 'teacher':
                try:
                    rec_uid = int(recipient_id)
                except (TypeError, ValueError):
                    raise ValueError("目标教师无效")
                cur.execute("SELECT id, username FROM users WHERE id = ? AND role = 'teacher' AND COALESCE(is_disabled, 0) = 0", (rec_uid,))
                trow = cur.fetchone()
                if not trow:
                    raise ValueError("所选教师账号不存在")
                rec_name = trow['username']

            cur.execute("""
                INSERT INTO student_messages
                    (student_user_id, student_username, student_class_id, recipient_type, recipient_user_id, recipient_username, subject, content, replies_json)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]')
            """, (uid, student_username, scid, rtype, rec_uid, rec_name, clean_sub, clean_body))
            mid = cur.lastrowid
        return {
            'message_id': mid,
            'message': f"留言已成功发送给「{rec_name}」",
        }

    @staticmethod
    def reply_message(msg_id, author_user_id, author_username, author_role, content):
        if author_role not in ('admin', 'teacher'):
            raise PermissionError("仅教师或管理员可回复留言")
        mid = int(msg_id)
        uid = int(author_user_id)
        clean_reply = (content or '').strip()[:1500]
        if len(clean_reply) < 1:
            raise ValueError("回复内容不能为空")

        with db_cursor() as cur:
            cur.execute("SELECT * FROM student_messages WHERE id = ?", (mid,))
            row = cur.fetchone()
            if not row:
                raise ValueError("该留言不存在或已被删除")
            if author_role == 'teacher':
                if row['recipient_type'] != 'teacher' or int(row['recipient_user_id'] or 0) != uid:
                    raise PermissionError("权限不足：仅可回复发给您本人的学生留言")

            try:
                replies = json.loads(row['replies_json'] or '[]')
                if not isinstance(replies, list):
                    replies = []
            except Exception:
                replies = []

            now_iso = datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
            replies.append({
                'id': f"rep_{uuid.uuid4().hex[:8]}",
                'author_id': 'admin' if author_role == 'admin' else str(uid),
                'author_username': '学校管理员' if author_role == 'admin' else author_username,
                'author_role': author_role,
                'content': clean_reply,
                'created_at': now_iso,
            })
            cur.execute(
                "UPDATE student_messages SET replies_json = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?",
                (json.dumps(replies[-20:], ensure_ascii=False), mid),
            )
        return {'message': '回复已发送', 'replies': replies[-20:]}

    @staticmethod
    def delete_message(msg_id, user_id, role):
        mid = int(msg_id)
        uid = int(user_id)
        with db_cursor() as cur:
            cur.execute("SELECT * FROM student_messages WHERE id = ?", (mid,))
            row = cur.fetchone()
            if not row:
                raise ValueError("该留言不存在或已被删除")
            if role == 'admin':
                pass
            elif role == 'teacher':
                if row['recipient_type'] != 'teacher' or int(row['recipient_user_id'] or 0) != uid:
                    raise PermissionError("权限不足：仅可删除发给您本人的学生留言")
            else:
                if int(row['student_user_id']) != uid:
                    raise PermissionError("权限不足：只能删除自己发出的留言")
            cur.execute("DELETE FROM student_messages WHERE id = ?", (mid,))
        return {'message': '留言已删除'}


RESERVED_USERNAMES = frozenset({
    'admin', 'administrator', 'root', 'system', 'sysadmin', 'moderator', 'superuser', 'support', 'security'
})


class SecurityModel:
    @staticmethod
    def get_policy():
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT key, value FROM security_policy")
            kv = {r['key']: r['value'] for r in cur.fetchall()}
            cur.execute("SELECT ip, reason, blocked_by, blocked_at FROM blocked_ips ORDER BY blocked_at DESC LIMIT 200")
            blocked = [dict(r) for r in cur.fetchall()]
        return {
            'registration_locked': kv.get('registration_locked', '0') == '1',
            'invite_code': (kv.get('invite_code') or '').strip(),
            'blocked_ips': blocked,
        }

    @staticmethod
    def update_policy(registration_locked=None, invite_code=None):
        with db_cursor() as cur:
            if registration_locked is not None:
                cur.execute(
                    "INSERT INTO security_policy (key, value) VALUES ('registration_locked', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    ('1' if bool(registration_locked) else '0',),
                )
            if invite_code is not None:
                cur.execute(
                    "INSERT INTO security_policy (key, value) VALUES ('invite_code', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                    (str(invite_code).strip()[:64],),
                )
        return SecurityModel.get_policy()

    @staticmethod
    def is_ip_blocked(ip):
        clean_ip = (ip or '').strip()
        if not clean_ip or clean_ip == 'unknown':
            return False, ''
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT reason FROM blocked_ips WHERE ip = ?", (clean_ip,))
            row = cur.fetchone()
            if row:
                return True, '您的网络 IP 已被管理员列入安全封禁名单，禁止访问'
            if clean_ip not in ('127.0.0.1', '::1', 'localhost'):
                cur.execute("""
                    SELECT COUNT(*) FROM login_logs
                    WHERE ip_address = ? AND event_type = 'hack_attempt'
                      AND created_at >= datetime('now', '-15 minutes')
                """, (clean_ip,))
                cnt = int(cur.fetchone()[0] or 0)
                if cnt >= 5:
                    return True, '该网络触发多次安全入侵拦截，已被防火墙自动封锁'
        return False, ''

    @staticmethod
    def block_ip(ip, reason='管理员手动封禁', actor='admin'):
        clean_ip = (ip or '').strip()[:64]
        if not clean_ip or not re.match(r'^[0-9a-fA-F.:]+$', clean_ip):
            raise ValueError("无效的 IP 地址格式")
        clean_reason = (reason or '管理员手动封禁').strip()[:160]
        with db_cursor() as cur:
            cur.execute("""
                INSERT INTO blocked_ips (ip, reason, blocked_by, blocked_at)
                VALUES (?, ?, ?, CURRENT_TIMESTAMP)
                ON CONFLICT(ip) DO UPDATE SET reason = excluded.reason, blocked_by = excluded.blocked_by, blocked_at = CURRENT_TIMESTAMP
            """, (clean_ip, clean_reason, actor))
        return SecurityModel.get_policy()

    @staticmethod
    def unblock_ip(ip):
        clean_ip = (ip or '').strip()[:64]
        with db_cursor() as cur:
            cur.execute("DELETE FROM blocked_ips WHERE ip = ?", (clean_ip,))
        return SecurityModel.get_policy()
