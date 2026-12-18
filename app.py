import hmac
import html
import os
import re
import random
import time
from datetime import timedelta
from functools import wraps
from flask import Flask, request, jsonify, render_template, session, send_from_directory, send_file
from werkzeug.middleware.proxy_fix import ProxyFix
try:
    from flask_cors import CORS
except ImportError:
    CORS = None
from config import SECRET_KEY, PORT, HOST, DEBUG, DATA_DIR, ADMIN_USERNAME, ADMIN_PASSWORD_FROM_ENV
from database import init_db
from models import UserModel, VocabListModel, WordModel, StatsModel, AdminModel, ClassModel, TrackingModel, HubModel, SecurityModel, RESERVED_USERNAMES
from question_engine import generate_quiz_round, DEFAULT_DISTRACTORS
from story_engine import generate_absurd_story
from security import (
    rate_limiter,
    get_client_ip,
    parse_device_label,
    verify_csrf_request,
    apply_security_headers,
    validate_binary_upload,
    minimize_user_payload,
    detect_ai_signature,
    detect_scanner_user_agent,
    detect_attack_payload,
    build_neon_easter_egg,
    NEON_SIGNATURE,
)

app = Flask(__name__)
app.secret_key = SECRET_KEY
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
app.config.update(
    SESSION_COOKIE_HTTPONLY=True,
    SESSION_COOKIE_SAMESITE='Lax',
    SESSION_COOKIE_SECURE=os.environ.get('SESSION_COOKIE_SECURE', 'False').lower() == 'true',
    PERMANENT_SESSION_LIFETIME=timedelta(days=14),
    MAX_CONTENT_LENGTH=12 * 1024 * 1024,  # 12 MB hard payload limit (supports 10 MB class file pushes)
)

# Restrict CORS strictly to explicitly configured origins (same-origin by default)
allowed_origins = [o.strip() for o in os.environ.get('ALLOWED_ORIGINS', '').split(',') if o.strip()]
if CORS and allowed_origins:
    CORS(app, origins=allowed_origins, supports_credentials=True)

# Initialize database tables on startup
init_db()


@app.before_request
def _enforce_csrf_guard():
    # Global automated scanner (sqlmap/nikto/nuclei) & URL query/path SQLi WAF
    ua = request.headers.get('User-Agent', '')
    scanner = detect_scanner_user_agent(ua)
    if scanner:
        ip = get_client_ip(request)
        try:
            AdminModel.record_login_log(None, f'scanner:{scanner}', 'hack_attempt', ip, parse_device_label(ua), ua, success=False)
        except Exception:
            pass
        return _neon_json_response(
            {'success': False, 'error': '检测到自动化漏洞扫描工具，连接已被安全防火墙拦截'},
            403,
            f'Automated Scanner Blocked ({scanner})',
            ua,
        )
    raw_qs = request.query_string.decode('utf-8', errors='ignore') if request.query_string else ''
    if raw_qs or (request.path and len(request.path) > 1):
        from urllib.parse import unquote
        decoded_target = unquote(unquote(f'{request.path} {raw_qs}'))
        url_attack = detect_attack_payload(decoded_target)
        if url_attack:
            ip = get_client_ip(request)
            try:
                AdminModel.record_login_log(None, f'waf:{(request.path or "/")[:32]}', 'hack_attempt', ip, parse_device_label(ua), ua, success=False)
            except Exception:
                pass
            return _neon_json_response(
                {'success': False, 'error': '检测到恶意注入载荷，请求已被安全防火墙拦截'},
                403,
                f'{url_attack} (URL)',
                decoded_target,
            )

    if request.path.startswith('/api/'):
        if not (session.get('is_admin') and request.path.startswith('/api/admin/security')):
            ip = get_client_ip(request)
            blocked, block_reason = SecurityModel.is_ip_blocked(ip)
            if blocked:
                return jsonify({'success': False, 'error': block_reason}), 403
        ok, err_msg = verify_csrf_request(request)
        if not ok:
            return jsonify({'success': False, 'error': err_msg}), 403


@app.after_request
def _attach_security_headers(response):
    return apply_security_headers(response, request)


@app.errorhandler(413)
def _handle_payload_too_large(_err):
    return jsonify({'success': False, 'error': '上传或请求体过大（上限 10 MB）'}), 413


@app.errorhandler(500)
def _handle_internal_error(_err):
    # Never leak stack traces or SQL errors in production responses
    return jsonify({'success': False, 'error': '服务器内部错误，请稍后重试'}), 500


def login_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'success': False, 'error': '请先登录账号'}), 401
        user = UserModel.get_by_id(user_id)
        if not user:
            session.pop('user_id', None)
            session.pop('username', None)
            session.pop('is_admin', None)
            return jsonify({'success': False, 'error': '账号登录状态已失效或被停用'}), 401
        return f(*args, **kwargs)
    return decorated


def _neon_json_response(base_payload: dict, status_code: int, reason: str, inspect_text: str = ''):
    ua = request.headers.get('User-Agent', '')
    ai_name = detect_ai_signature(inspect_text, ua)
    egg = build_neon_easter_egg(reason=reason, ai_name=ai_name)
    merged = {**base_payload, **egg}
    resp = jsonify(merged)
    resp.headers['X-Neon-Signature'] = NEON_SIGNATURE
    return resp, status_code


def _neon_html_page(egg: dict) -> str:
    msg = html.escape(str(egg.get('easter_egg_message') or 'good try, but u r not as good as neon'))
    sig = html.escape(str(egg.get('signature') or NEON_SIGNATURE))
    reason = html.escape(str(egg.get('reason') or 'Intrusion Attempt'))
    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Neon Shield · Access Denied</title>
<style>
  body{{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#070b11;color:#e2f8f5;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;padding:24px}}
  .box{{max-width:560px;width:100%;background:#0c131d;border:1px solid #22d3ee;box-shadow:0 0 42px rgba(34,211,238,.22);border-radius:12px;padding:30px}}
  .kicker{{font-size:12px;letter-spacing:.14em;color:#22d3ee;font-weight:700;margin-bottom:14px}}
  h1{{margin:0 0 14px;font-size:26px;line-height:1.3;color:#ffffff}}
  .meta{{font-size:13px;color:#94a3b8;background:#080d14;border:1px solid #1e293b;border-radius:8px;padding:12px 14px;margin-bottom:18px}}
  .sig{{display:flex;justify-content:space-between;align-items:center;border-top:1px solid #1e293b;padding-top:14px;font-size:13px;color:#34d399;font-weight:700}}
</style>
</head>
<body>
  <div class="box">
    <div class="kicker">⚡ NEON SHIELD · INTRUSION INTERCEPTED</div>
    <h1>{msg}</h1>
    <div class="meta">Trigger: {reason}<br>Server-side zero-trust defense is active.</div>
    <div class="sig"><span>SIGNATURE</span><span>{sig}</span></div>
  </div>
</body>
</html>"""


@app.route('/.env')
@app.route('/wp-admin')
@app.route('/wp-login.php')
@app.route('/phpmyadmin')
@app.route('/admin.php')
@app.route('/.git/config')
@app.route('/shell')
@app.route('/backup.sql')
def neon_honeypot_trap():
    ip = get_client_ip(request)
    ua = request.headers.get('User-Agent', '')
    q = request.query_string.decode('utf-8', errors='ignore')
    ai_name = detect_ai_signature(f'{request.path} {q}', ua)
    AdminModel.record_login_log(None, f'probe:{request.path[:40]}', 'hack_attempt', ip, parse_device_label(ua), ua, success=False)
    egg = build_neon_easter_egg(f'Honeypot Probe ({request.path})', ai_name)
    accept = request.headers.get('Accept', '')
    if 'application/json' in accept or request.headers.get('X-Requested-With'):
        resp = jsonify({'success': False, 'error': egg['easter_egg_message'], **egg})
        resp.headers['X-Neon-Signature'] = NEON_SIGNATURE
        return resp, 403
    from flask import Response
    resp = Response(_neon_html_page(egg), status=403, mimetype='text/html')
    resp.headers['X-Neon-Signature'] = NEON_SIGNATURE
    return resp


def admin_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'success': False, 'error': '请先登录管理员账号'}), 401
        user = UserModel.get_by_id(user_id)
        if not user or not user.get('is_admin'):
            return _neon_json_response(
                {'success': False, 'error': '权限不足：仅管理员可访问此功能'},
                403,
                reason='Unauthorized Admin Escalation',
                inspect_text=request.path,
            )
        return f(*args, **kwargs)
    return decorated


def teacher_required(f):
    @wraps(f)
    def decorated(*args, **kwargs):
        user_id = session.get('user_id')
        if not user_id:
            return jsonify({'success': False, 'error': '请先登录教师账号'}), 401
        user = UserModel.get_by_id(user_id)
        if not user or not user.get('is_teacher'):
            return _neon_json_response(
                {'success': False, 'error': '权限不足：仅教师账号可访问教师工作台'},
                403,
                reason='Unauthorized Teacher Console Escalation',
                inspect_text=request.path,
            )
        return f(*args, **kwargs)
    return decorated


# ----------------- Auth Endpoints -----------------
@app.route('/api/auth/status', methods=['GET'])
def api_auth_status():
    user_id = session.get('user_id')
    user = UserModel.get_by_id(user_id) if user_id else None
    if not user:
        session.pop('user_id', None)
        session.pop('username', None)
        session.pop('is_admin', None)
        return jsonify({'success': True, 'logged_in': False, 'user': None})
    active_ban = TrackingModel.get_active_anti_addiction_ban(user['id'])
    if active_ban:
        session.clear()
        return jsonify({'success': True, 'logged_in': False, 'user': None, 'anti_addiction_banned': True, **active_ban})
    if not request.args.get('light') and not user.get('is_admin') and not user.get('is_teacher'):
        now_ts = time.time()
        last_seen_ts = max(float(session.get('last_login_ts') or 0), float(session.get('last_resume_log_ts') or 0))
        if last_seen_ts > 0 and (now_ts - last_seen_ts) >= 900:
            ip = get_client_ip(request)
            ua = request.headers.get('User-Agent', '')
            AdminModel.record_login_log(
                user_id=user['id'],
                username=user['username'],
                event_type='session_resume',
                ip_address=ip,
                device_label=parse_device_label(ua),
                user_agent=ua,
                success=True,
            )
            session['last_resume_log_ts'] = now_ts
        elif last_seen_ts == 0:
            session['last_resume_log_ts'] = now_ts
    return jsonify({'success': True, 'logged_in': True, 'user': minimize_user_payload(user)})


@app.route('/api/auth/reg_policy', methods=['GET'])
def api_auth_reg_policy():
    pol = SecurityModel.get_policy()
    return jsonify({
        'success': True,
        'registration_locked': bool(pol['registration_locked']),
        'invite_required': bool(pol['invite_code']),
    })


@app.route('/api/auth/register', methods=['POST'])
def api_auth_register():
    ip = get_client_ip(request)
    pol = SecurityModel.get_policy()
    if pol['registration_locked']:
        return jsonify({'success': False, 'error': '管理员已开启注册锁定，当前暂停新同学自主注册，请联系老师或管理员开通'}), 403
    allowed, retry_after = rate_limiter.check(f'register:{ip}', limit=10, window_seconds=900)
    if not allowed:
        resp = jsonify({'success': False, 'error': f'注册请求过于频繁，请在 {retry_after} 秒后再试'})
        resp.headers['Retry-After'] = str(retry_after)
        return resp, 429

    data = request.get_json(silent=True) or {}
    if pol['invite_code']:
        provided = str(data.get('invite_code', '')).strip()
        if not hmac.compare_digest(provided, pol['invite_code']):
            ua = request.headers.get('User-Agent', '')
            AdminModel.record_login_log(None, f"reg:{str(data.get('username', ''))[:30]}", 'failed', ip, parse_device_label(ua), ua, success=False)
            return jsonify({'success': False, 'error': '校园注册邀请码错误，请向任课教师或管理员获取'}), 403
    username = str(data.get('username', '')).strip()
    password = str(data.get('password', ''))
    email = str(data.get('email', '')).strip()
    if re.search(r'[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\ufeff]', username):
        return jsonify({'success': False, 'error': '用户名包含非法隐藏控制字符'}), 400
    uname_low = username.lower()
    if uname_low in RESERVED_USERNAMES or uname_low.startswith('admin_') or uname_low.startswith('sys_'):
        return jsonify({'success': False, 'error': '该用户名为系统保留名称，不可注册'}), 400
    raw_blob = f'{username}\n{email}\n{password}'
    attack_reason = detect_attack_payload(raw_blob)
    if attack_reason:
        ua = request.headers.get('User-Agent', '')
        AdminModel.record_login_log(None, username[:40] or 'attacker', 'hack_attempt', ip, parse_device_label(ua), ua, success=False)
        return _neon_json_response(
            {'success': False, 'error': '检测到非法注入字符，请求已被拦截'},
            400,
            reason=attack_reason,
            inspect_text=raw_blob,
        )
    try:
        user = UserModel.register(username, password, email)
        ua = request.headers.get('User-Agent', '')
        AdminModel.record_login_log(
            user_id=user['id'],
            username=user['username'],
            event_type='register',
            ip_address=ip,
            device_label=parse_device_label(ua),
            user_agent=ua,
            success=True,
        )
        session.clear()
        session.permanent = True
        session['user_id'] = user['id']
        session['username'] = user['username']
        session['is_admin'] = False
        session['last_login_ts'] = time.time()
        return jsonify({
            'success': True,
            'logged_in': True,
            'user': minimize_user_payload(user),
            'message': '注册成功，已自动为您导入基础词库！'
        })
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/auth/login', methods=['POST'])
def api_auth_login():
    ip = get_client_ip(request)
    ua = request.headers.get('User-Agent', '')
    device_label = parse_device_label(ua)
    data = request.get_json(silent=True) or {}
    username = str(data.get('username', '')).strip()
    password = str(data.get('password', ''))

    ip_ok, ip_retry = rate_limiter.check(f'login_ip:{ip}', limit=20, window_seconds=300)
    if not ip_ok:
        resp = jsonify({'success': False, 'error': f'登录尝试过多，请在 {ip_retry} 秒后重试'})
        resp.headers['Retry-After'] = str(ip_retry)
        return resp, 429

    user_key = f'login_u:{ip}:{username.lower()}'
    u_ok, u_retry = rate_limiter.check(user_key, limit=8, window_seconds=300)
    if not u_ok:
        resp = jsonify({'success': False, 'error': f'该账号短时间尝试次数过多，请在 {u_retry} 秒后重试'})
        resp.headers['Retry-After'] = str(u_retry)
        return resp, 429

    raw_blob = f'{username}\n{password}'
    attack_reason = detect_attack_payload(raw_blob)
    if attack_reason:
        AdminModel.record_login_log(None, username[:40] or 'attacker', 'hack_attempt', ip, device_label, ua, success=False)
        return _neon_json_response(
            {'success': False, 'error': '用户名或密码错误'},
            401,
            reason=attack_reason,
            inspect_text=raw_blob,
        )

    try:
        user = UserModel.authenticate(username, password)
    except PermissionError as e:
        AdminModel.record_login_log(None, username, 'disabled', ip, device_label, ua, success=False)
        return jsonify({'success': False, 'error': str(e)}), 403
    if not user:
        if username:
            AdminModel.record_login_log(None, username, 'failed', ip, device_label, ua, success=False)
        return jsonify({'success': False, 'error': '用户名或密码错误'}), 401

    active_ban = TrackingModel.get_active_anti_addiction_ban(user['id'])
    if active_ban:
        rem = active_ban['remaining_seconds']
        rem_txt = f"{rem // 60} 分 {rem % 60} 秒" if rem >= 60 else f"{rem} 秒"
        return jsonify({
            'success': False,
            'anti_addiction_banned': True,
            'ban_until': active_ban['ban_until'],
            'remaining_seconds': rem,
            'error': f'防沉迷冷却中：上次 30 分钟复习抽测未达 80%，请休息 {rem_txt} 后再登录！',
        }), 403

    rate_limiter.reset(user_key)
    AdminModel.record_login_log(
        user_id=user['id'],
        username=user['username'],
        event_type='login',
        ip_address=ip,
        device_label=device_label,
        user_agent=ua,
        success=True,
    )
    session.clear()
    session.permanent = True
    session['user_id'] = user['id']
    session['username'] = user['username']
    session['is_admin'] = bool(user.get('is_admin'))
    session['role'] = user.get('role', 'student')
    session['last_login_ts'] = time.time()
    welcome_msg = (
        f"欢迎回来，{user['username']}（管理员）！" if user.get('is_admin')
        else (f"欢迎回来，{user['username']}（教师）！" if user.get('is_teacher') else f"欢迎回来，{user['username']}！")
    )
    return jsonify({
        'success': True,
        'logged_in': True,
        'user': minimize_user_payload(user),
        'message': welcome_msg
    })


@app.route('/api/auth/logout', methods=['POST'])
def api_auth_logout():
    session.clear()
    return jsonify({'success': True, 'logged_in': False, 'message': '已退出登录'})


# ----------------- Page Route -----------------
@app.route('/')
def index():
    return render_template('index.html')


@app.route('/favicon.ico')
def favicon():
    return send_from_directory(os.path.join(app.root_path, 'static', 'img'), 'favicon.ico', mimetype='image/vnd.microsoft.icon')


# ----------------- Vocab Lists Endpoints -----------------
@app.route('/api/lists', methods=['GET'])
@login_required
def api_get_lists():
    lists = VocabListModel.get_all_lists(session['user_id'])
    return jsonify({'success': True, 'lists': lists})


@app.route('/api/lists', methods=['POST'])
@login_required
def api_create_list():
    data = request.get_json() or {}
    name = data.get('name', '').strip()
    description = data.get('description', '').strip()
    try:
        list_id = VocabListModel.create(session['user_id'], name, description)
        return jsonify({'success': True, 'list_id': list_id, 'message': '词库创建成功'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/lists/<int:list_id>', methods=['DELETE'])
@login_required
def api_delete_list(list_id):
    deleted = VocabListModel.delete(session['user_id'], list_id)
    if deleted:
        return jsonify({'success': True, 'message': '词库已删除'})
    return jsonify({'success': False, 'error': '删除失败或词库不存在'}), 400


# ----------------- Words Endpoints -----------------
@app.route('/api/lists/<int:list_id>/words', methods=['GET'])
@login_required
def api_get_words(list_id):
    words = WordModel.get_words_by_list(session['user_id'], list_id)
    return jsonify({'success': True, 'words': words})


@app.route('/api/lists/<int:list_id>/words', methods=['POST'])
@login_required
def api_add_word(list_id):
    data = request.get_json() or {}
    word = data.get('word', '').strip()
    meaning = data.get('meaning', '').strip()
    phonetic = data.get('phonetic', '').strip()
    example_en = data.get('example_en', '').strip()
    example_cn = data.get('example_cn', '').strip()
    synonyms = data.get('synonyms', '').strip()
    antonyms = data.get('antonyms', '').strip()

    try:
        word_id = WordModel.add_word(
            session['user_id'], list_id, word, meaning, phonetic, example_en, example_cn, synonyms, antonyms
        )
        return jsonify({'success': True, 'word_id': word_id, 'message': '单词添加成功'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/lists/<int:list_id>/words/batch', methods=['POST'])
@login_required
def api_batch_add_words(list_id):
    data = request.get_json() or {}
    text_content = data.get('text', '')
    parsed_items = []

    lines = text_content.strip().split('\n')
    for line in lines:
        line = line.strip()
        if not line:
            continue
        w = ''
        m = ''
        syn = ''
        ant = ''
        if '|' in line:
            parts = [p.strip() for p in line.split('|')]
            if len(parts) >= 2:
                w, m = parts[0], parts[1]
                if len(parts) >= 3:
                    syn = parts[2]
                if len(parts) >= 4:
                    ant = parts[3]
        elif '\t' in line:
            parts = [p.strip() for p in line.split('\t', 1)]
            if len(parts) >= 2:
                w, m = parts[0], parts[1]
        else:
            sep_match = re.match(r'^(.+?)(?:\s+[-—]+\s+|\s*[：:,]\s*|\s{2,})(.+)$', line)
            if sep_match:
                w, m = sep_match.group(1).strip(), sep_match.group(2).strip()
            else:
                space_parts = line.split(' ', 1)
                if len(space_parts) == 2:
                    w, m = space_parts[0].strip(), space_parts[1].strip()
        if w and m:
            parsed_items.append({'word': w, 'meaning': m, 'synonyms': syn, 'antonyms': ant})

    raw_items = data.get('items')
    if isinstance(raw_items, list):
        for item in raw_items:
            w = item.get('word', '').strip()
            m = item.get('meaning', '').strip()
            if w and m:
                parsed_items.append(item)

    if not parsed_items:
        return jsonify({'success': False, 'error': '未解析到有效的单词内容，请检查格式'}), 400

    try:
        added_count = WordModel.batch_add_words(session['user_id'], list_id, parsed_items)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400

    return jsonify({
        'success': True,
        'added_count': added_count,
        'message': f'成功录入 {added_count} 个单词！'
    })


@app.route('/api/words/<int:word_id>', methods=['DELETE'])
@login_required
def api_delete_word(word_id):
    deleted = WordModel.delete_word(session['user_id'], word_id)
    if deleted:
        return jsonify({'success': True, 'message': '单词已删除'})
    return jsonify({'success': False, 'error': '删除失败'}), 400


# ----------------- Quiz Endpoints -----------------
@app.route('/api/quiz/start', methods=['POST'])
@login_required
def api_quiz_start():
    user_id = session['user_id']
    data = request.get_json() or {}
    list_id = data.get('list_id')
    if not list_id:
        return jsonify({'success': False, 'error': '请选择要训练的词库'}), 400

    words = WordModel.get_words_by_list(user_id, list_id)
    if not words:
        return jsonify({'success': False, 'error': '当前词库暂无单词，请先录入或导入单词！'}), 400

    all_words = WordModel.get_extra_random_words(user_id, exclude_words=[], count=100)
    questions = generate_quiz_round(words, all_words, user_key=user_id)

    return jsonify({
        'success': True,
        'round_number': 1,
        'total_questions': len(questions),
        'questions': questions
    })


@app.route('/api/quiz/start_custom', methods=['POST'])
@login_required
def api_quiz_start_custom():
    user_id = session['user_id']
    data = request.get_json() or {}
    raw_ids = data.get('list_ids') or []
    clean_ids = []
    for x in raw_ids:
        try:
            cid = int(x)
            if cid > 0 and cid not in clean_ids:
                clean_ids.append(cid)
        except (TypeError, ValueError):
            continue
    if not clean_ids:
        return jsonify({'success': False, 'error': '请至少勾选 1 个考查词库单元'}), 400

    # Aggregate & deduplicate words across selected lists strictly owned by current user
    dedup_map = {}
    for cid in clean_ids:
        for w in WordModel.get_words_by_list(user_id, cid):
            key = (w.get('word') or '').strip().lower()
            if not key:
                continue
            prev = dedup_map.get(key)
            if not prev or int(w.get('wrong_count') or 0) > int(prev.get('wrong_count') or 0):
                dedup_map[key] = w

    pool = list(dedup_map.values())
    if not pool:
        return jsonify({'success': False, 'error': '所选词池中暂无单词，请先录入或选择其他单元'}), 400

    prioritize_weak = bool(data.get('prioritize_weak', False))
    raw_count = data.get('question_count')
    if raw_count in (None, '', 'all', 0, '0'):
        target_count = len(pool)
    else:
        try:
            target_count = max(1, min(int(raw_count), len(pool)))
        except (TypeError, ValueError):
            target_count = min(20, len(pool))

    if prioritize_weak:
        weak = [w for w in pool if int(w.get('wrong_count') or 0) > 0 or not int(w.get('mastered') or 0)]
        strong = [w for w in pool if w not in weak]
        random.shuffle(weak)
        random.shuffle(strong)
        weak.sort(key=lambda w: -int(w.get('wrong_count') or 0))
        chosen = (weak + strong)[:target_count]
    else:
        random.shuffle(pool)
        chosen = pool[:target_count]

    all_words = WordModel.get_extra_random_words(user_id, exclude_words=[], count=120)
    questions = generate_quiz_round(chosen, all_words, user_key=user_id)
    return jsonify({
        'success': True,
        'mode': 'selftest',
        'round_number': 1,
        'pool_size': len(pool),
        'total_questions': len(questions),
        'questions': questions
    })


_velocity_windows = {}  # { (user_id, kind): [timestamps...] }
_velocity_alerted_at = {}  # { (user_id, kind): last_alert_ts }


def _check_answer_velocity(user_id, username, kind='vocab'):
    now_ts = time.time()
    key = (int(user_id), kind)
    win = [t for t in _velocity_windows.get(key, []) if (now_ts - t) <= 300]
    win.append(now_ts)
    _velocity_windows[key] = win[-150:]
    count_5m = len(win)
    hard_cap = 90 if kind == 'vocab' else 70
    soft_cap = 45 if kind == 'vocab' else 35
    ip = get_client_ip(request)
    ua = request.headers.get('User-Agent', '')
    if count_5m > hard_cap:
        AdminModel.record_login_log(user_id, username, 'hack_attempt', ip, parse_device_label(ua), ua, success=False)
        return False
    if count_5m >= soft_cap and (now_ts - _velocity_alerted_at.get(key, 0)) >= 300:
        _velocity_alerted_at[key] = now_ts
        AdminModel.record_login_log(user_id, username, 'speed_anomaly', ip, parse_device_label(ua), ua, success=False)
    return True


@app.route('/api/quiz/submit_answer', methods=['POST'])
@login_required
def api_quiz_submit_answer():
    user_id = session['user_id']
    if not _check_answer_velocity(user_id, session.get('username', ''), 'vocab'):
        return jsonify({'success': False, 'error': '检测到异常刷题速率，请求已被安全策略拦截'}), 429
    data = request.get_json() or {}
    word_id = data.get('word_id')
    is_correct = bool(data.get('is_correct'))

    if word_id:
        WordModel.record_answer_stat(user_id, word_id, is_correct)
    StatsModel.record_vocab_attempt(user_id, is_correct)

    return jsonify({
        'success': True,
        'is_correct': is_correct
    })


@app.route('/api/quiz/round_complete', methods=['POST'])
@login_required
def api_round_complete():
    data = request.get_json() or {}
    round_number = int(data.get('round_number', 1))
    mistakes = data.get('mistakes', [])

    story_data = None
    all_correct = len(mistakes) == 0

    if round_number == 1 and not all_correct:
        story_words = [{'word': m['word'], 'meaning': m['correct_meaning']} for m in mistakes]
        story_data = generate_absurd_story(story_words)

    return jsonify({
        'success': True,
        'round_number': round_number,
        'all_correct': all_correct,
        'mistakes_count': len(mistakes),
        'mistakes': mistakes,
        'story': story_data
    })


@app.route('/api/story/generate', methods=['POST'])
@login_required
def api_generate_story():
    data = request.get_json() or {}
    words = data.get('words', [])
    theme_id = data.get('theme_id')
    if not words:
        return jsonify({'success': False, 'error': '没有可用于生成故事的词汇'}), 400
    story_data = generate_absurd_story(words, theme_id=theme_id)
    return jsonify({'success': True, 'story': story_data})


@app.route('/api/quiz/next_round', methods=['POST'])
@login_required
def api_next_round():
    user_id = session['user_id']
    data = request.get_json() or {}
    list_id = data.get('list_id')
    round_number = int(data.get('round_number', 2))
    mistake_words = data.get('mistake_words', [])

    if not mistake_words:
        return jsonify({'success': False, 'error': '没有需要强化的错词'}), 400

    seen = set()
    deduped_errors = []
    for item in mistake_words:
        w_lower = item['word'].strip().lower()
        if w_lower and w_lower not in seen:
            seen.add(w_lower)
            deduped_errors.append(dict(item))

    db_words_map = WordModel.get_words_by_ids(user_id, [item.get('id') for item in deduped_errors])
    for item in deduped_errors:
        wid = item.get('id')
        if wid and wid in db_words_map:
            db_w = db_words_map[wid]
            item.setdefault('example_en', db_w.get('example_en', ''))
            item.setdefault('example_cn', db_w.get('example_cn', ''))
            item.setdefault('synonyms', db_w.get('synonyms', ''))
            item.setdefault('antonyms', db_w.get('antonyms', ''))

    mistakes_count = len(deduped_errors)
    # Round 1 mistakes do NOT trigger +2 penalty; Round 2 only retests Round 1 mistakes.
    # +2 random extra words per mistake only applies from Round 2 mistakes onward (Round 3+).
    needed_extra_count = 0 if round_number <= 2 else mistakes_count * 2

    exclude_set = {w['word'].strip().lower() for w in deduped_errors}
    extra_words = WordModel.get_extra_random_words(user_id, exclude_set, count=needed_extra_count) if needed_extra_count > 0 else []

    if needed_extra_count > 0 and len(extra_words) < needed_extra_count:
        shuffled_defaults = list(DEFAULT_DISTRACTORS)
        random.shuffle(shuffled_defaults)
        existing_extra_lower = {ew['word'].strip().lower() for ew in extra_words}
        for d in shuffled_defaults:
            d_lower = d['word'].lower()
            if d_lower not in exclude_set and d_lower not in existing_extra_lower:
                existing_extra_lower.add(d_lower)
                extra_words.append({
                    'id': None,
                    'word': d['word'],
                    'meaning': d['meaning'],
                    'example_en': '',
                    'example_cn': ''
                })
            if len(extra_words) >= needed_extra_count:
                break

    next_round_pool = list(deduped_errors) + list(extra_words)
    all_words = WordModel.get_words_by_list(user_id, list_id) if list_id else []
    questions = generate_quiz_round(next_round_pool, all_words, user_key=user_id)

    return jsonify({
        'success': True,
        'round_number': round_number,
        'total_questions': len(questions),
        'base_error_count': mistakes_count,
        'penalty_added_count': len(extra_words),
        'questions': questions
    })


# ----------------- Grammar Progress & School Ranking Endpoints -----------------
@app.route('/api/health', methods=['GET'])
def api_health():
    lb = StatsModel.get_leaderboard(sort_by='total', limit=1)
    return jsonify({
        'status': 'ok',
        'mode': 'server',
        'registered_students': lb['total_students'],
    })


@app.route('/api/grammar/record', methods=['POST'])
@login_required
def api_grammar_record():
    user_id = session['user_id']
    if not _check_answer_velocity(user_id, session.get('username', ''), 'grammar'):
        return jsonify({'success': False, 'error': '检测到异常刷题速率，请求已被安全策略拦截'}), 429
    data = request.get_json() or {}
    question_id = data.get('question_id', '')
    topic_id = data.get('topic_id', '')
    is_correct = bool(data.get('is_correct'))
    StatsModel.record_grammar_attempt(user_id, question_id, topic_id, is_correct)
    summary = StatsModel.get_user_summary(user_id)
    return jsonify({'success': True, 'summary': summary})


@app.route('/api/stats/me', methods=['GET'])
@login_required
def api_stats_me():
    summary = StatsModel.get_user_summary(session['user_id'])
    return jsonify({'success': True, 'summary': summary})


@app.route('/api/leaderboard', methods=['GET'])
@login_required
def api_leaderboard():
    sort_by = request.args.get('sort', 'total')
    scope = request.args.get('scope', 'school')
    user = UserModel.get_by_id(session['user_id'])
    is_staff = bool(user and (user.get('is_admin') or user.get('is_teacher')))
    class_id = None
    class_name = ''
    if scope == 'class' and user and user.get('class_id'):
        class_id = user['class_id']
        class_name = user.get('class_name', '')
    data = StatsModel.get_leaderboard(
        sort_by=sort_by,
        current_user_id=session['user_id'],
        limit=360,
        class_id=class_id,
        top3_plus_self=(not is_staff),
    )
    return jsonify({'success': True, 'scope': 'class' if class_id else 'school', 'class_name': class_name, **data})


@app.route('/api/student/announcements', methods=['GET'])
@login_required
def api_student_announcements():
    data = ClassModel.get_student_announcements(session['user_id'])
    return jsonify({'success': True, **data})


# ----------------- School Admin Console Endpoints -----------------
def _parse_batch_text(raw_text):
    items = []
    for line in (raw_text or '').splitlines():
        line = line.strip()
        if not line:
            continue
        if '|' in line:
            parts = [p.strip() for p in line.split('|')]
        elif '\t' in line:
            parts = [p.strip() for p in line.split('\t')]
        elif ' - ' in line:
            parts = [p.strip() for p in line.split(' - ', 1)]
        else:
            parts = re.split(r'\s{2,}', line)
            if len(parts) == 1:
                m = re.match(r'^([a-zA-Z\s\-\']+)\s+(.+)$', line)
                if m:
                    parts = [m.group(1).strip(), m.group(2).strip()]
        if len(parts) >= 2 and parts[0] and parts[1]:
            items.append({
                'word': parts[0],
                'meaning': parts[1],
                'example_en': parts[2] if len(parts) >= 3 else '',
                'example_cn': parts[3] if len(parts) >= 4 else '',
            })
    return items


@app.route('/api/admin/overview', methods=['GET'])
@admin_required
def api_admin_overview():
    return jsonify({'success': True, **AdminModel.get_overview()})


@app.route('/api/admin/login_logs', methods=['GET'])
@admin_required
def api_admin_login_logs():
    username_filter = request.args.get('username', '').strip()
    limit = request.args.get('limit', 150, type=int) or 150
    logs = AdminModel.get_login_logs(username_filter=username_filter, limit=limit)
    return jsonify({'success': True, 'logs': logs})


@app.route('/api/admin/users/<int:target_user_id>/reset_password', methods=['POST'])
@admin_required
def api_admin_reset_password(target_user_id):
    data = request.get_json() or {}
    try:
        AdminModel.reset_password(target_user_id, data.get('new_password', ''))
        return jsonify({'success': True, 'message': '密码已重置'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/users/<int:target_user_id>/toggle_status', methods=['POST'])
@admin_required
def api_admin_toggle_status(target_user_id):
    try:
        disabled = AdminModel.toggle_disabled(target_user_id)
        return jsonify({'success': True, 'is_disabled': disabled, 'message': '账号已停用' if disabled else '账号已恢复启用'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/users/<int:target_user_id>/reset_stats', methods=['POST'])
@admin_required
def api_admin_reset_stats(target_user_id):
    AdminModel.reset_user_stats(target_user_id)
    return jsonify({'success': True, 'message': '该同学的刷题统计已清零'})


@app.route('/api/admin/users/<int:target_user_id>', methods=['DELETE'])
@admin_required
def api_admin_delete_user(target_user_id):
    try:
        AdminModel.delete_user(target_user_id)
        return jsonify({'success': True, 'message': '账号已永久删除'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks', methods=['GET'])
@admin_required
def api_admin_get_wordbanks():
    scope = request.args.get('scope', 'template')
    try:
        lists = AdminModel.get_wordbanks(scope)
        return jsonify({'success': True, 'scope': scope, 'lists': lists})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks', methods=['POST'])
@admin_required
def api_admin_create_wordbank():
    data = request.get_json() or {}
    scope = data.get('scope', 'template')
    name = data.get('name', '').strip()
    description = data.get('description', '').strip()
    push_to_all = bool(data.get('push_to_all', False))
    words_items = data.get('words')
    if not isinstance(words_items, list):
        words_items = _parse_batch_text(data.get('batch_text', ''))
    try:
        res = AdminModel.create_wordbank(scope, name, description, words_items, push_to_all=push_to_all)
        msg = f"词库单元「{name}」已创建（含 {len(words_items)} 词）"
        if res['pushed_students'] > 0:
            msg += f"，并已下发给 {res['pushed_students']} 位学生！"
        return jsonify({'success': True, **res, 'message': msg})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks/<int:list_id>', methods=['DELETE'])
@admin_required
def api_admin_delete_wordbank(list_id):
    scope = request.args.get('scope', 'template')
    try:
        AdminModel.delete_wordbank(scope, list_id)
        return jsonify({'success': True, 'message': '词库单元已删除'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks/<int:list_id>/words', methods=['GET'])
@admin_required
def api_admin_get_bank_words(list_id):
    scope = request.args.get('scope', 'template')
    try:
        words = AdminModel.get_words_in_bank(scope, list_id)
        return jsonify({'success': True, 'words': words})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks/<int:list_id>/words', methods=['POST'])
@admin_required
def api_admin_add_bank_words(list_id):
    data = request.get_json() or {}
    scope = data.get('scope', 'template')
    sync_all = bool(data.get('sync_all', False))
    words_items = data.get('words')
    if not isinstance(words_items, list):
        words_items = _parse_batch_text(data.get('batch_text', ''))
    if not words_items and data.get('word') and data.get('meaning'):
        words_items = [{
            'word': data.get('word', ''),
            'meaning': data.get('meaning', ''),
            'example_en': data.get('example_en', ''),
            'example_cn': data.get('example_cn', ''),
        }]
    if not words_items:
        return jsonify({'success': False, 'error': '未解析到有效词汇，请使用「单词 | 释义」格式'}), 400
    try:
        res = AdminModel.add_words_to_bank(scope, list_id, words_items, sync_all=sync_all)
        msg = f"已录入 {res['added']} 个词汇"
        if res['pushed_students'] > 0:
            msg += f"，并同步下发给 {res['pushed_students']} 位学生"
        return jsonify({'success': True, **res, 'message': msg})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks/<int:list_id>/words/<int:word_id>', methods=['DELETE'])
@admin_required
def api_admin_delete_bank_word(list_id, word_id):
    scope = request.args.get('scope', 'template')
    try:
        AdminModel.delete_word_from_bank(scope, list_id, word_id)
        return jsonify({'success': True, 'message': '词汇已移除'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks/<int:list_id>/import_file', methods=['POST'])
@admin_required
def api_admin_import_bank_file(list_id):
    """Secure file upload import with extension, size, NUL-byte & binary magic-byte validation."""
    scope = request.form.get('scope', 'template')
    sync_all = str(request.form.get('sync_all', 'false')).lower() in ('1', 'true', 'yes', 'on')
    upload = request.files.get('file')
    if not upload:
        return jsonify({'success': False, 'error': '请选择要上传的 .txt 或 .csv 词库文件'}), 400

    raw_bytes = upload.read(2 * 1024 * 1024 + 1)
    ok, validated, status_code, err_msg = validate_binary_upload(
        upload.filename or '',
        raw_bytes,
        allowed_kinds=('text',),
        max_bytes=2 * 1024 * 1024,
    )
    if not ok:
        return jsonify({'success': False, 'error': err_msg}), status_code

    words_items = _parse_batch_text(validated['text'])
    if not words_items:
        return jsonify({'success': False, 'error': '文件中未解析到有效词汇（每行格式：单词 | 中文释义）'}), 400
    try:
        res = AdminModel.add_words_to_bank(scope, list_id, words_items, sync_all=sync_all)
        msg = f"安全校验通过，已从 {validated['filename']} 导入 {res['added']} 个词汇"
        if res['pushed_students'] > 0:
            msg += f"，并同步下发给 {res['pushed_students']} 位学生"
        return jsonify({'success': True, **res, 'message': msg})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/wordbanks/<int:list_id>/broadcast', methods=['POST'])
@admin_required
def api_admin_broadcast_bank(list_id):
    data = request.get_json(silent=True) or {}
    scope = data.get('scope', 'template')
    try:
        pushed = AdminModel.broadcast_existing_bank(scope, list_id)
        return jsonify({'success': True, 'pushed_students': pushed, 'message': f'已将该词库单元推送同步至全校 {pushed} 位学生账号！'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


# ----------------- Admin Class & Teacher Grouping Endpoints -----------------
@app.route('/api/admin/classes', methods=['GET'])
@admin_required
def api_admin_get_classes():
    return jsonify({'success': True, **ClassModel.get_admin_classes_overview()})


@app.route('/api/admin/classes', methods=['POST'])
@admin_required
def api_admin_create_class():
    data = request.get_json(silent=True) or {}
    try:
        cid = ClassModel.create_class(data.get('name', ''), data.get('teacher_id'))
        return jsonify({'success': True, 'class_id': cid, 'message': '班级创建成功'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/classes/rename', methods=['POST'])
@admin_required
def api_admin_rename_class():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.rename_class(data.get('class_id'), data.get('name', ''))
        return jsonify({'success': True, **res, 'message': f"班级已重命名为「{res['name']}」"})
    except (ValueError, TypeError) as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/classes/assign_teacher', methods=['POST'])
@admin_required
def api_admin_assign_teacher():
    data = request.get_json(silent=True) or {}
    try:
        ClassModel.assign_teacher(data.get('class_id'), data.get('teacher_id'))
        return jsonify({'success': True, 'message': '任课教师已更新'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/classes/<int:class_id>', methods=['DELETE'])
@admin_required
def api_admin_delete_class(class_id):
    try:
        ClassModel.delete_class(class_id)
        return jsonify({'success': True, 'message': '班级已删除（学生账号已保留）'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/classes/assign_student', methods=['POST'])
@admin_required
def api_admin_assign_student():
    data = request.get_json(silent=True) or {}
    try:
        ClassModel.assign_student(data.get('student_id'), data.get('class_id'))
        return jsonify({'success': True, 'message': '学生班级分组已保存'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/teachers', methods=['POST'])
@admin_required
def api_admin_create_teacher():
    data = request.get_json(silent=True) or {}
    try:
        t = ClassModel.create_teacher(data.get('username', ''), data.get('password', ''), data.get('class_id'))
        return jsonify({'success': True, 'teacher': t, 'message': f"教师账号「{t['username']}」创建成功"})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


# ----------------- Teacher Console Endpoints (Scoped Strictly to Teacher's Classes) -----------------
@app.route('/api/teacher/overview', methods=['GET'])
@teacher_required
def api_teacher_overview():
    class_id = request.args.get('class_id')
    try:
        res = ClassModel.get_teacher_overview(session['user_id'], class_id)
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class Teacher Access Denied', inspect_text=request.path)


@app.route('/api/teacher/leaderboard', methods=['GET'])
@teacher_required
def api_teacher_leaderboard():
    class_id = request.args.get('class_id')
    sort_by = request.args.get('sort', 'total')
    try:
        res = ClassModel.get_teacher_leaderboard(session['user_id'], class_id, sort_by)
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class Leaderboard Access Denied', inspect_text=request.path)


@app.route('/api/teacher/student_action', methods=['POST'])
@teacher_required
def api_teacher_student_action():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.teacher_student_action(
            session['user_id'],
            data.get('target_id'),
            data.get('action', ''),
            data.get('new_password', ''),
        )
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class Student Control Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/announcements', methods=['GET'])
@teacher_required
def api_teacher_get_announcements():
    class_id = request.args.get('class_id')
    try:
        res = ClassModel.get_teacher_announcements(session['user_id'], class_id)
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return jsonify({'success': False, 'error': str(e)}), 403


@app.route('/api/teacher/announcements', methods=['POST'])
@teacher_required
def api_teacher_create_announcement():
    data = request.get_json(silent=True) or {}
    try:
        aid = ClassModel.create_announcement(
            session['user_id'],
            data.get('class_id'),
            session.get('username', 'teacher'),
            data.get('title', ''),
            data.get('content', ''),
            data.get('due_note', ''),
        )
        return jsonify({'success': True, 'announcement_id': aid, 'message': '班级作业公告已发布'})
    except PermissionError as e:
        return jsonify({'success': False, 'error': str(e)}), 403
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/announcements/<int:ann_id>', methods=['DELETE'])
@teacher_required
def api_teacher_delete_announcement(ann_id):
    try:
        ClassModel.delete_announcement(session['user_id'], ann_id)
        return jsonify({'success': True, 'message': '公告已删除'})
    except PermissionError as e:
        return jsonify({'success': False, 'error': str(e)}), 403
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/student_pool', methods=['GET'])
@teacher_required
def api_teacher_student_pool():
    class_id = request.args.get('class_id')
    try:
        res = ClassModel.get_teacher_student_pool(session['user_id'], class_id)
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class Student Pool Access Denied', inspect_text=request.path)


@app.route('/api/teacher/claim_student', methods=['POST'])
@teacher_required
def api_teacher_claim_student():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.claim_student(session['user_id'], data.get('class_id'), data.get('student_id'))
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return jsonify({'success': False, 'error': str(e)}), 403
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/release_student', methods=['POST'])
@teacher_required
def api_teacher_release_student():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.release_student(session['user_id'], data.get('student_id'))
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class Student Release Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/transfer_requests', methods=['POST'])
@teacher_required
def api_teacher_create_transfer_request():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.create_transfer_request(
            session['user_id'],
            data.get('class_id'),
            data.get('student_id'),
            data.get('reason', ''),
        )
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return jsonify({'success': False, 'error': str(e)}), 403
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/transfer_requests/respond', methods=['POST'])
@teacher_required
def api_teacher_respond_transfer_request():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.respond_transfer_request(
            session['user_id'],
            session.get('username', 'teacher'),
            data.get('request_id'),
            data.get('decision', ''),
            data.get('response_note', ''),
        )
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Unauthorized Transfer Approval Attempt', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/teacher/transfer_requests/cancel', methods=['POST'])
@teacher_required
def api_teacher_cancel_transfer_request():
    data = request.get_json(silent=True) or {}
    try:
        res = ClassModel.cancel_transfer_request(session['user_id'], data.get('request_id'))
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Unauthorized Transfer Cancel Attempt', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/student/anti_addiction', methods=['POST'])
@login_required
def api_student_anti_addiction():
    data = request.get_json(silent=True) or {}
    ip = get_client_ip(request)
    ua = request.headers.get('User-Agent', '')
    res = TrackingModel.record_anti_addiction(
        session['user_id'],
        session.get('username', ''),
        data.get('action', 'fail_ban'),
        data.get('score', 0),
        data.get('total', 10),
        ip_address=ip,
        device_label=parse_device_label(ua),
        user_agent=ua,
    )
    if res.get('banned'):
        session.clear()
    return jsonify({'success': True, **res})


@app.route('/api/student/question_log', methods=['POST'])
@login_required
def api_student_record_question_log():
    data = request.get_json(silent=True) or {}
    TrackingModel.record_question_log(session['user_id'], data)
    return jsonify({'success': True})


@app.route('/api/student/wrong_question', methods=['POST'])
@login_required
def api_student_record_wrong():
    data = request.get_json(silent=True) or {}
    TrackingModel.record_wrong_question(session['user_id'], data)
    return jsonify({'success': True})


@app.route('/api/student/activity', methods=['POST'])
@login_required
def api_student_record_activity():
    data = request.get_json(silent=True) or {}
    prev_reason = TrackingModel.record_activity_session(session['user_id'], data)
    reason = str(data.get('reason') or '')
    web_sec = int(data.get('web_seconds') or 0)
    if reason in ('manual_logout', 'idle_timeout_15m'):
        ip = get_client_ip(request)
        ua = request.headers.get('User-Agent', '')
        AdminModel.record_login_log(
            user_id=session['user_id'],
            username=session.get('username', ''),
            event_type='idle_timeout' if reason == 'idle_timeout_15m' else 'logout',
            ip_address=ip,
            device_label=parse_device_label(ua),
            user_agent=ua,
            success=True,
        )
    elif reason == 'tab_close' and web_sec >= 5 and prev_reason not in ('tab_close', 'manual_logout', 'idle_timeout_15m'):
        ip = get_client_ip(request)
        ua = request.headers.get('User-Agent', '')
        AdminModel.record_login_log(
            user_id=session['user_id'],
            username=session.get('username', ''),
            event_type='tab_close',
            ip_address=ip,
            device_label=parse_device_label(ua),
            user_agent=ua,
            success=True,
        )
    return jsonify({'success': True})


@app.route('/api/admin/student_tracking', methods=['GET'])
@admin_required
def api_admin_student_tracking():
    target = request.args.get('username', '').strip()
    if not target:
        return jsonify({'success': False, 'error': '缺少目标学生参数'}), 400
    res = TrackingModel.get_student_tracking(target)
    if not res:
        return jsonify({'success': False, 'error': '目标账号不存在'}), 404
    return jsonify({'success': True, **res})


@app.route('/api/teacher/student_tracking', methods=['GET'])
@teacher_required
def api_teacher_student_tracking():
    target = request.args.get('username', '').strip()
    if not target:
        return jsonify({'success': False, 'error': '缺少目标学生参数'}), 400
    res = TrackingModel.get_student_tracking(target)
    owned_ids = [c['id'] for c in ClassModel.get_teacher_classes(session['user_id'])]
    if not res or res.get('role') == 'teacher' or res.get('class_id') not in owned_ids:
        return _neon_json_response({'success': False, 'error': '无权查看非本班学生学情'}, 403, reason='Cross-Class Tracking Denied', inspect_text=request.path)
    return jsonify({'success': True, **res})


# ----------------- Class File Push & Student-Teacher/Admin Messaging Hub -----------------
def _current_hub_role():
    if session.get('is_admin'):
        return 'admin'
    if session.get('is_teacher') or session.get('role') == 'teacher':
        return 'teacher'
    return 'student'


@app.route('/api/hub/files', methods=['GET'])
@login_required
def api_hub_list_files():
    role = _current_hub_role()
    class_id = request.args.get('class_id')
    try:
        files = HubModel.list_files(session['user_id'], role, class_id)
        return jsonify({'success': True, 'files': files})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class File List Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/hub/files', methods=['POST'])
@login_required
def api_hub_upload_file():
    role = _current_hub_role()
    if role not in ('admin', 'teacher'):
        return _neon_json_response({'success': False, 'error': '仅教师和管理员可推送班级文件'}, 403, reason='Unauthorized File Push Attempt', inspect_text=request.path)
    upload = request.files.get('file')
    if not upload or not (upload.filename or '').strip():
        return jsonify({'success': False, 'error': '请选择要推送的文件'}), 400
    raw_bytes = upload.read(10 * 1024 * 1024 + 1)
    if len(raw_bytes) > 10 * 1024 * 1024:
        return jsonify({'success': False, 'error': '文件大小不能超过 10 MB'}), 413
    try:
        res = HubModel.upload_file(
            session['user_id'],
            session.get('username', role),
            role,
            request.form.get('target_scope', 'class'),
            request.form.get('class_id'),
            request.form.get('title', ''),
            request.form.get('description', ''),
            upload.filename or '',
            raw_bytes,
        )
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class File Push Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/hub/files/<int:file_id>/download', methods=['GET'])
@login_required
def api_hub_download_file(file_id):
    role = _current_hub_role()
    try:
        info = HubModel.get_file_for_download(file_id, session['user_id'], role)
        return send_file(
            info['path'],
            mimetype=info['mime_type'],
            as_attachment=True,
            download_name=info['original_filename'],
        )
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class File Download Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 404


@app.route('/api/hub/files/<int:file_id>', methods=['DELETE'])
@login_required
def api_hub_delete_file(file_id):
    role = _current_hub_role()
    if role not in ('admin', 'teacher'):
        return _neon_json_response({'success': False, 'error': '权限不足'}, 403, reason='Unauthorized File Delete Attempt', inspect_text=request.path)
    try:
        res = HubModel.delete_file(file_id, session['user_id'], role)
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Class File Delete Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 404


@app.route('/api/hub/messages', methods=['GET'])
@login_required
def api_hub_list_messages():
    role = _current_hub_role()
    msgs, unreplied = HubModel.list_messages(session['user_id'], role)
    payload = {'success': True, 'messages': msgs, 'unreplied_count': unreplied}
    if role == 'student':
        payload['recipients'] = HubModel.get_student_recipients(session['user_id'])
    return jsonify(payload)


@app.route('/api/hub/messages', methods=['POST'])
@login_required
def api_hub_create_message():
    role = _current_hub_role()
    if role != 'student':
        return jsonify({'success': False, 'error': '仅学生账号可在此发送师生留言'}), 403
    data = request.get_json(silent=True) or {}
    try:
        res = HubModel.create_message(
            session['user_id'],
            session.get('username', 'student'),
            data.get('recipient_type', ''),
            data.get('recipient_id', ''),
            data.get('subject', ''),
            data.get('content', ''),
        )
        return jsonify({'success': True, **res})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/hub/messages/<int:msg_id>/reply', methods=['POST'])
@login_required
def api_hub_reply_message(msg_id):
    role = _current_hub_role()
    if role not in ('admin', 'teacher'):
        return _neon_json_response({'success': False, 'error': '仅教师或管理员可回复留言'}, 403, reason='Unauthorized Message Reply Attempt', inspect_text=request.path)
    data = request.get_json(silent=True) or {}
    try:
        res = HubModel.reply_message(
            msg_id,
            session['user_id'],
            session.get('username', role),
            role,
            data.get('content', ''),
        )
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Cross-Teacher Message Reply Denied', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/hub/messages/<int:msg_id>', methods=['DELETE'])
@login_required
def api_hub_delete_message(msg_id):
    role = _current_hub_role()
    try:
        res = HubModel.delete_message(msg_id, session['user_id'], role)
        return jsonify({'success': True, **res})
    except PermissionError as e:
        return _neon_json_response({'success': False, 'error': str(e)}, 403, reason='Unauthorized Message Delete Attempt', inspect_text=request.path)
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 404


# ----------------- Admin Security Shield Endpoints -----------------
@app.route('/api/admin/security', methods=['GET'])
@admin_required
def api_admin_get_security():
    pol = SecurityModel.get_policy()
    return jsonify({
        'success': True,
        'policy': pol,
        'current_admin_ip': get_client_ip(request),
    })


@app.route('/api/admin/security/policy', methods=['POST'])
@admin_required
def api_admin_update_security_policy():
    data = request.get_json(silent=True) or {}
    reg_locked = data.get('registration_locked') if 'registration_locked' in data else None
    invite_code = data.get('invite_code') if 'invite_code' in data else None
    pol = SecurityModel.update_policy(reg_locked, invite_code)
    msg = '已开启注册锁定：外部无法新注册任何账号' if pol['registration_locked'] else (
        '已开启校园邀请码保护注册' if pol['invite_code'] else '安全策略已保存'
    )
    return jsonify({'success': True, 'policy': pol, 'message': msg})


@app.route('/api/admin/security/block_ip', methods=['POST'])
@admin_required
def api_admin_block_ip():
    data = request.get_json(silent=True) or {}
    target_ip = str(data.get('ip', '')).strip()
    reason = str(data.get('reason', '管理员手动封禁')).strip()
    if target_ip == get_client_ip(request):
        return jsonify({'success': False, 'error': '安全保护：不能封禁您当前正在使用的管理员 IP'}), 400
    try:
        pol = SecurityModel.block_ip(target_ip, reason, session.get('username', 'admin'))
        return jsonify({'success': True, 'policy': pol, 'message': f'已封禁 IP「{target_ip}」'})
    except ValueError as e:
        return jsonify({'success': False, 'error': str(e)}), 400


@app.route('/api/admin/security/unblock_ip', methods=['POST'])
@admin_required
def api_admin_unblock_ip():
    data = request.get_json(silent=True) or {}
    target_ip = str(data.get('ip', '')).strip()
    pol = SecurityModel.unblock_ip(target_ip)
    return jsonify({'success': True, 'policy': pol, 'message': f'已解除 IP「{target_ip}」的封禁'})


if __name__ == '__main__':
    print(f"Server running on http://{HOST}:{PORT}")
    if not ADMIN_PASSWORD_FROM_ENV:
        pw_file = os.path.join(DATA_DIR, '.admin_password')
        print(f"[Security] Admin account '{ADMIN_USERNAME}' bootstrap password stored privately in: {pw_file}")
    app.run(host=HOST, port=PORT, debug=DEBUG)
