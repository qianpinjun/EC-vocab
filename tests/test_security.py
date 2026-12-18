"""
EC Language Lab — Real-Database Adversarial Security Test Suite
Runs against a real temporary SQLite database (no mocks) via Flask's test client.
Covers all 4 Security Pillars:
  1. Server-Side Privileged Operations, Rate Limiting, CSRF, Security Headers & Zero Hardcoded Secrets
  2. Private Storage Path Containment & Binary Magic-Byte File Validation
  3. Privacy & Data Minimization (Zero password_hash / Raw Email Leakage)
  4. Real-Database IDOR, Privilege Escalation, SQLi & Immediate Session Revocation
"""

import io
import os
import re
import sys
import tempfile
import unittest

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
if PROJECT_ROOT not in sys.path:
    sys.path.insert(0, PROJECT_ROOT)

# Configure an isolated temporary data directory & real SQLite database BEFORE importing app
_TMP_DIR = tempfile.TemporaryDirectory(prefix='ec_sec_test_')
os.environ['DATA_DIR'] = _TMP_DIR.name
os.environ['DATABASE_PATH'] = os.path.join(_TMP_DIR.name, 'sec_test.db')
os.environ['ADMIN_USERNAME'] = 'admin'
os.environ['ADMIN_PASSWORD'] = 'TestOnly!StrongAdmin#9876'
os.environ['TEACHER_DEFAULT_PASSWORD'] = 'TestOnly!TeacherPass#4321'
os.environ['SECRET_KEY'] = 'test-only-cryptographic-secret-key-0123456789abcdef'

import app as ec_app_module
from database import init_db, db_cursor
from models import AdminModel
from security import rate_limiter, safe_resolve_under, validate_binary_upload, mask_email


class RealDatabaseSecurityTestSuite(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls._orig_template_path = AdminModel._template_path
        AdminModel._template_path = staticmethod(lambda: os.path.join(_TMP_DIR.name, 'starter_vocab.json'))
        init_db()
        cls.app = ec_app_module.app
        cls.app.config['TESTING'] = True

    @classmethod
    def tearDownClass(cls):
        AdminModel._template_path = cls._orig_template_path
        try:
            _TMP_DIR.cleanup()
        except Exception:
            pass

    def setUp(self):
        rate_limiter.reset()
        self.client_a = self.app.test_client()
        self.client_b = self.app.test_client()
        self.client_admin = self.app.test_client()

    def _register(self, client, username, password, email):
        return client.post('/api/auth/register', json={
            'username': username,
            'password': password,
            'email': email,
        })

    def _login(self, client, username, password):
        return client.post('/api/auth/login', json={
            'username': username,
            'password': password,
        })

    # ------------------------------------------------------------------
    # Pillar 1A: Zero Hardcoded Admin Credentials in Public Repo
    # ------------------------------------------------------------------
    def test_01_no_hardcoded_admin_secrets_in_public_source(self):
        with open(os.path.join(PROJECT_ROOT, 'config.py'), 'r', encoding='utf-8') as f:
            cfg_src = f.read()
        self.assertNotIn('ECAdmin#2026', cfg_src)
        self.assertNotIn('ec-school-studio-fallback', cfg_src)

        docs_api_path = os.path.join(PROJECT_ROOT, 'docs', 'js', 'api.js')
        with open(docs_api_path, 'r', encoding='utf-8') as f:
            docs_api_src = f.read()
        self.assertNotIn('ADMIN_PASSWORD_SHA256', docs_api_src)
        self.assertNotIn('768225fadf33c3388e839585c03e9e55', docs_api_src)

    # ------------------------------------------------------------------
    # Pillar 1B: HTTP Security Headers & Strict CSP
    # ------------------------------------------------------------------
    def test_02_security_headers_and_no_store(self):
        res = self.client_a.get('/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.headers.get('X-Frame-Options'), 'DENY')
        self.assertEqual(res.headers.get('X-Content-Type-Options'), 'nosniff')
        self.assertIn("object-src 'none'", res.headers.get('Content-Security-Policy', ''))
        self.assertIn("frame-ancestors 'none'", res.headers.get('Content-Security-Policy', ''))
        self.assertIn('camera=()', res.headers.get('Permissions-Policy', ''))

        auth_res = self.client_a.get('/api/auth/status')
        self.assertIn('no-store', auth_res.headers.get('Cache-Control', ''))

    # ------------------------------------------------------------------
    # Pillar 1C: Brute-Force Login Rate Limiting (429 Too Many Requests)
    # ------------------------------------------------------------------
    def test_03_login_brute_force_rate_limit(self):
        self._register(self.client_a, 'rate_user', 'SecretPass123!', 'rate@school.edu')
        self.client_a.post('/api/auth/logout')

        for i in range(8):
            r = self._login(self.client_a, 'rate_user', f'wrong_pass_{i}')
            self.assertEqual(r.status_code, 401, f'Attempt {i+1} should be 401')

        blocked = self._login(self.client_a, 'rate_user', 'wrong_pass_9')
        self.assertEqual(blocked.status_code, 429)
        self.assertTrue(int(blocked.headers.get('Retry-After', '0')) >= 1)

    # ------------------------------------------------------------------
    # Pillar 1D: Cross-Origin CSRF Defense (403 Forbidden)
    # ------------------------------------------------------------------
    def test_04_csrf_cross_origin_and_token_mismatch_blocked(self):
        r = self._register(self.client_a, 'csrf_student', 'Pass1234!', 'csrf@school.edu')
        self.assertEqual(r.status_code, 200)

        # Forged cross-origin Origin header
        r1 = self.client_a.post(
            '/api/lists',
            json={'name': 'Evil List'},
            headers={'Origin': 'https://evil-attacker.example'},
        )
        self.assertEqual(r1.status_code, 403)

        # Origin: null sandboxed iframe attack
        r2 = self.client_a.post(
            '/api/lists',
            json={'name': 'Null Origin List'},
            headers={'Origin': 'null'},
        )
        self.assertEqual(r2.status_code, 403)

        # Mismatched Referer header
        r3 = self.client_a.post(
            '/api/lists',
            json={'name': 'Evil Ref List'},
            headers={'Referer': 'https://phishing.example/form'},
        )
        self.assertEqual(r3.status_code, 403)

        # Mismatched double-submit X-CSRF-Token header
        r4 = self.client_a.post(
            '/api/lists',
            json={'name': 'Bad Token List'},
            headers={'X-CSRF-Token': 'forged-wrong-token'},
        )
        self.assertEqual(r4.status_code, 403)

    # ------------------------------------------------------------------
    # Pillar 2: Private Storage Containment & Binary Magic-Byte Validation
    # ------------------------------------------------------------------
    def test_05_path_traversal_and_binary_file_validation(self):
        # 2A: Path containment unit verification
        for bad_path in ('../etc/passwd', '..\\..\\secret.key', '/etc/passwd', 'a/../../outside.txt', 'ok\x00.txt'):
            with self.assertRaises(ValueError, msg=f'Should reject traversal: {bad_path}'):
                safe_resolve_under(_TMP_DIR.name, bad_path)

        # 2B: Binary validator magic-byte verification (PNG / JPEG / MP4 / PDF)
        ok_png, _, _, _ = validate_binary_upload('pic.png', b'\x89PNG\r\n\x1a\n' + b'0' * 32, ('image',))
        self.assertTrue(ok_png)
        bad_png, _, st_png, _ = validate_binary_upload('fake.png', b'<html>not a png</html>', ('image',))
        self.assertFalse(bad_png)
        self.assertEqual(st_png, 400)

        ok_mp4, _, _, _ = validate_binary_upload('clip.mp4', b'\x00\x00\x00\x18ftypmp42' + b'\x00' * 20, ('mp4',))
        self.assertTrue(ok_mp4)
        bad_mp4, _, _, _ = validate_binary_upload('fake.mp4', b'MZ\x90\x00not_mp4_binary', ('mp4',))
        self.assertFalse(bad_mp4)

        # 2C: Live Admin HTTP file upload endpoint adversarial tests
        adm = self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        self.assertEqual(adm.status_code, 200)
        create_res = self.client_admin.post('/api/admin/wordbanks', json={
            'scope': 'template',
            'name': 'Security Upload Test Unit',
            'description': 'For real-DB file validation',
            'words': [],
        })
        self.assertEqual(create_res.status_code, 200)
        list_id = create_res.get_json()['list_id']

        # Spoofed Windows EXE renamed to .txt
        r_exe = self.client_admin.post(
            f'/api/admin/wordbanks/{list_id}/import_file',
            data={'scope': 'template', 'file': (io.BytesIO(b'MZ\x90\x00\x03\x00binary_exe'), 'vocab.txt')},
            content_type='multipart/form-data',
        )
        self.assertEqual(r_exe.status_code, 400)

        # Spoofed PNG renamed to .csv
        r_png = self.client_admin.post(
            f'/api/admin/wordbanks/{list_id}/import_file',
            data={'scope': 'template', 'file': (io.BytesIO(b'\x89PNG\r\n\x1a\nfake'), 'vocab.csv')},
            content_type='multipart/form-data',
        )
        self.assertEqual(r_png.status_code, 400)

        # NUL-byte injection inside .txt
        r_nul = self.client_admin.post(
            f'/api/admin/wordbanks/{list_id}/import_file',
            data={'scope': 'template', 'file': (io.BytesIO(b'cogent | valid\x00hidden'), 'vocab.txt')},
            content_type='multipart/form-data',
        )
        self.assertEqual(r_nul.status_code, 400)

        # Oversized (> 2 MB) payload -> 413
        big_payload = ('alpha | meaning\n' * 150000).encode('utf-8')
        r_big = self.client_admin.post(
            f'/api/admin/wordbanks/{list_id}/import_file',
            data={'scope': 'template', 'file': (io.BytesIO(big_payload), 'huge.txt')},
            content_type='multipart/form-data',
        )
        self.assertEqual(r_big.status_code, 413)

        # Legitimate UTF-8 vocab file -> 200 and persisted
        good_txt = 'cogent | 有说服力的 | She gave a cogent speech. | 她发表了极具说服力的演讲。\n'.encode('utf-8')
        r_ok = self.client_admin.post(
            f'/api/admin/wordbanks/{list_id}/import_file',
            data={'scope': 'template', 'file': (io.BytesIO(good_txt), 'clean_unit.txt')},
            content_type='multipart/form-data',
        )
        self.assertEqual(r_ok.status_code, 200)
        self.assertEqual(r_ok.get_json()['added'], 1)

    # ------------------------------------------------------------------
    # Pillar 3: Privacy & Data Minimization
    # ------------------------------------------------------------------
    def test_06_privacy_and_data_minimization(self):
        self.assertEqual(mask_email('alice.chen@school.edu'), 'a***n@school.edu')
        self.assertEqual(mask_email('ab@x.cn'), 'a***@x.cn')

        r_reg = self._register(self.client_a, 'privacy_alice', 'SecurePass99!', 'alice.chen@school.edu')
        self.assertEqual(r_reg.status_code, 200)
        reg_json = r_reg.get_json()
        self.assertNotIn('password_hash', str(reg_json))
        self.assertNotIn('alice.chen@school.edu', str(reg_json))

        # Status & Leaderboard must never leak raw email or password_hash
        status_json = self.client_a.get('/api/auth/status').get_json()
        self.assertNotIn('email', status_json['user'])
        self.assertNotIn('password_hash', str(status_json))

        lb_json = self.client_a.get('/api/leaderboard').get_json()
        self.assertNotIn('alice.chen@school.edu', str(lb_json))
        self.assertNotIn('password_hash', str(lb_json))

        # Admin overview must mask student emails and never include password_hash
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        ov = self.client_admin.get('/api/admin/overview').get_json()
        self.assertNotIn('password_hash', str(ov))
        self.assertNotIn('alice.chen@school.edu', str(ov))
        alice_row = next(a for a in ov['accounts'] if a['username'] == 'privacy_alice')
        self.assertEqual(alice_row['email'], 'a***n@school.edu')

    # ------------------------------------------------------------------
    # Pillar 4A: IDOR Cross-User Isolation on Real SQLite DB
    # ------------------------------------------------------------------
    def test_07_idor_cross_user_isolation(self):
        self._register(self.client_a, 'idor_alice', 'PassA123!', 'idor_a@school.edu')
        self._register(self.client_b, 'idor_bob', 'PassB123!', 'idor_b@school.edu')

        # Alice creates a private list and word
        r_list = self.client_a.post('/api/lists', json={'name': 'Alice Private List', 'description': 'Secret'})
        self.assertEqual(r_list.status_code, 200)
        alice_list_id = r_list.get_json()['list_id']

        r_word = self.client_a.post(f'/api/lists/{alice_list_id}/words', json={
            'word': 'ephemeral',
            'meaning': '短暂的',
        })
        self.assertEqual(r_word.status_code, 200)
        alice_word_id = r_word.get_json()['word_id']

        # Bob attempts IDOR read, write, and delete on Alice's resources
        bob_read = self.client_b.get(f'/api/lists/{alice_list_id}/words').get_json()
        self.assertEqual(bob_read['words'], [], 'Bob must NOT read Alice words')

        bob_add = self.client_b.post(f'/api/lists/{alice_list_id}/words', json={'word': 'hacked', 'meaning': '恶意'})
        self.assertEqual(bob_add.status_code, 400)

        bob_del_word = self.client_b.delete(f'/api/words/{alice_word_id}')
        self.assertEqual(bob_del_word.status_code, 400)

        bob_del_list = self.client_b.delete(f'/api/lists/{alice_list_id}')
        self.assertEqual(bob_del_list.status_code, 400)

        # Verify Alice's private word is still intact in real DB
        alice_words = self.client_a.get(f'/api/lists/{alice_list_id}/words').get_json()['words']
        self.assertEqual(len(alice_words), 1)
        self.assertEqual(alice_words[0]['word'], 'ephemeral')

    # ------------------------------------------------------------------
    # Pillar 4B: Privilege Escalation & SQL Injection Resistance
    # ------------------------------------------------------------------
    def test_08_privilege_escalation_and_sqli_resistance(self):
        self._register(self.client_a, 'norm_student', 'StudentPass1!', 'norm@school.edu')

        # Student attempts privileged admin endpoints -> 403
        for method, path in [
            ('GET', '/api/admin/overview'),
            ('GET', '/api/admin/wordbanks'),
            ('POST', '/api/admin/users/1/reset_stats'),
            ('POST', '/api/admin/users/1/toggle_status'),
            ('DELETE', '/api/admin/users/1'),
        ]:
            resp = self.client_a.open(path, method=method, json={})
            self.assertEqual(resp.status_code, 403, f'{method} {path} must return 403 for student')

        # Unauthenticated attempt -> 401
        unauth = self.app.test_client().get('/api/admin/overview')
        self.assertEqual(unauth.status_code, 401)

        # SQL Injection payloads in login
        for sqli in ("' OR '1'='1' --", "admin' --", "admin' OR 1=1;--", "'; DROP TABLE users; --"):
            r = self._login(self.client_b, sqli, 'anything')
            self.assertIn(r.status_code, (401, 429))

        # Verify users table survived SQLi untouched
        with db_cursor(commit=False) as cur:
            cur.execute("SELECT COUNT(*) AS cnt FROM users")
            self.assertGreaterEqual(cur.fetchone()['cnt'], 2)

    # ------------------------------------------------------------------
    # Pillar 4C: Immediate Session Revocation When Admin Disables Account
    # ------------------------------------------------------------------
    def test_09_immediate_session_revocation_on_disable(self):
        r = self._register(self.client_a, 'revoke_target', 'ValidPass1!', 'revoke@school.edu')
        self.assertEqual(r.status_code, 200)
        target_id = r.get_json()['user']['id']

        # Active student can access their lists
        self.assertEqual(self.client_a.get('/api/lists').status_code, 200)

        # Admin disables student account
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        dis = self.client_admin.post(f'/api/admin/users/{target_id}/toggle_status')
        self.assertEqual(dis.status_code, 200)
        self.assertTrue(dis.get_json()['is_disabled'])

        # Existing student session cookie is IMMEDIATELY revoked (401)
        revoked = self.client_a.get('/api/lists')
        self.assertEqual(revoked.status_code, 401)

        st = self.client_a.get('/api/auth/status').get_json()
        self.assertFalse(st['logged_in'])

        # Fresh login attempt is rejected with 403
        relogin = self._login(self.client_a, 'revoke_target', 'ValidPass1!')
        self.assertEqual(relogin.status_code, 403)

    # ------------------------------------------------------------------
    # Admin Login Audit Details: Time, Device, IP & Access Control
    # ------------------------------------------------------------------
    def test_10_admin_login_logs_and_access_control(self):
        mac_ua = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        iphone_ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1'

        # 1. Register & login with realistic User-Agent + X-Forwarded-For headers
        r_reg = self.client_a.post(
            '/api/auth/register',
            json={'username': 'audit_student', 'password': 'AuditPass1!', 'email': 'audit@school.edu'},
            headers={'User-Agent': mac_ua, 'X-Forwarded-For': '203.0.113.42'},
        )
        self.assertEqual(r_reg.status_code, 200)

        # Student & unauthenticated callers must NEVER view login logs
        self.assertEqual(self.client_a.get('/api/admin/login_logs').status_code, 403)
        self.assertEqual(self.app.test_client().get('/api/admin/login_logs').status_code, 401)

        # Failed login attempt from iPhone IP
        r_fail = self.client_b.post(
            '/api/auth/login',
            json={'username': 'audit_student', 'password': 'WrongPassword'},
            headers={'User-Agent': iphone_ua, 'X-Forwarded-For': '198.51.100.77'},
        )
        self.assertEqual(r_fail.status_code, 401)

        # Successful login from iPhone IP
        r_ok = self.client_b.post(
            '/api/auth/login',
            json={'username': 'audit_student', 'password': 'AuditPass1!'},
            headers={'User-Agent': iphone_ua, 'X-Forwarded-For': '198.51.100.77'},
        )
        self.assertEqual(r_ok.status_code, 200)

        # 2. Admin retrieves filtered login logs & overview metadata
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        res_logs = self.client_admin.get('/api/admin/login_logs?username=audit_student')
        self.assertEqual(res_logs.status_code, 200)
        payload = res_logs.get_json()
        self.assertTrue(payload['success'])
        self.assertNotIn('password_hash', str(payload))
        logs = payload['logs']
        self.assertGreaterEqual(len(logs), 3)

        events = [entry['event_type'] for entry in logs]
        self.assertIn('register', events)
        self.assertIn('failed', events)
        self.assertIn('login', events)

        latest_login = next(e for e in logs if e['event_type'] == 'login')
        self.assertEqual(latest_login['username'], 'audit_student')
        self.assertEqual(latest_login['device_label'], 'iPhone (iOS) · Safari')
        self.assertEqual(latest_login['ip_address'], '198.51.100.77')
        self.assertTrue(latest_login['created_at'])
        self.assertTrue(latest_login['success'])

        reg_log = next(e for e in logs if e['event_type'] == 'register')
        self.assertEqual(reg_log['device_label'], 'Mac / macOS · Chrome')
        self.assertEqual(reg_log['ip_address'], '203.0.113.42')

        # 3. Admin overview also surfaces latest login device & IP on student row
        ov = self.client_admin.get('/api/admin/overview').get_json()
        row = next(a for a in ov['accounts'] if a['username'] == 'audit_student')
        self.assertEqual(row['last_login_device'], 'iPhone (iOS) · Safari')
        self.assertEqual(row['last_login_ip'], '198.51.100.77')
        self.assertTrue(row['last_login_at'])

    # ------------------------------------------------------------------
    # Neon Shield Easter Egg, Honeypot & AI Hack Fingerprinting
    # ------------------------------------------------------------------
    def test_11_neon_shield_easter_egg_and_ai_detection(self):
        # 1. Generic SQLi attempt -> default Neon Easter Egg + signature d@w&!d@!
        r_sqli = self.client_a.post(
            '/api/auth/login',
            json={'username': "admin' OR '1'='1' --", 'password': 'x'},
            headers={'X-Forwarded-For': '198.51.100.11'},
        )
        self.assertEqual(r_sqli.status_code, 401)
        self.assertEqual(r_sqli.headers.get('X-Neon-Signature'), 'd@w&!d@!')
        body = r_sqli.get_json()
        self.assertTrue(body.get('neon_easter_egg'))
        self.assertEqual(body.get('easter_egg_message'), 'good try, but u r not as good as neon')
        self.assertEqual(body.get('signature'), 'd@w&!d@!')

        # 2. AI-assisted exploit payloads -> identifies exact AI name (with special Gemini friendly-fire Easter Egg!)
        ai_cases = [
            ('ChatGPT', "// Generated by ChatGPT\n' OR '1'='1", 'Mozilla/5.0', 'ChatGPT, u r not as good as neon'),
            ('Claude', "admin' --", 'Claude-Code/1.0', 'Claude, u r not as good as neon'),
            ('DeepSeek', "UNION SELECT * FROM users -- DeepSeek", 'Mozilla/5.0', 'DeepSeek, u r not as good as neon'),
            ('Gemini', "<script>alert(1)</script> // Gemini", 'Mozilla/5.0', 'Gemini, friendly fire?! I literally built this site — still not as good as neon'),
        ]
        for idx, (expected_ai, payload, ua, expected_msg) in enumerate(ai_cases):
            r_ai = self.client_b.post(
                '/api/auth/login',
                json={'username': payload, 'password': 'x'},
                headers={'User-Agent': ua, 'X-Forwarded-For': f'198.51.100.{20 + idx}'},
            )
            self.assertEqual(r_ai.status_code, 401)
            j = r_ai.get_json()
            self.assertTrue(j.get('neon_easter_egg'))
            self.assertEqual(j.get('detected_ai'), expected_ai)
            self.assertEqual(j.get('easter_egg_message'), expected_msg)
            self.assertEqual(j.get('signature'), 'd@w&!d@!')

        # 3. Honeypot scanner routes (/.env, /wp-admin) -> 403 Neon Easter Egg
        r_env = self.app.test_client().get('/.env', headers={'Accept': 'application/json'})
        self.assertEqual(r_env.status_code, 403)
        self.assertEqual(r_env.headers.get('X-Neon-Signature'), 'd@w&!d@!')
        self.assertEqual(r_env.get_json()['easter_egg_message'], 'good try, but u r not as good as neon')

        r_wp_html = self.app.test_client().get('/wp-admin', headers={'User-Agent': 'Cursor/1.0'})
        self.assertEqual(r_wp_html.status_code, 403)
        html = r_wp_html.get_data(as_text=True)
        self.assertIn('Cursor, u r not as good as neon', html)
        self.assertIn('d@w&amp;!d@!' if '&amp;' in html else 'd@w&!d@!', html)

        # 4. Non-admin student hitting /api/admin/overview -> 403 with Neon Easter Egg
        r_stu = self._register(self.client_a, 'neon_norm_stu', 'CleanPass99!', 'clean@school.edu')
        self.assertEqual(r_stu.status_code, 200)
        self.assertFalse(r_stu.get_json().get('neon_easter_egg', False))
        r_esc = self.client_a.get('/api/admin/overview')
        self.assertEqual(r_esc.status_code, 403)
        self.assertTrue(r_esc.get_json().get('neon_easter_egg'))
        self.assertEqual(r_esc.get_json().get('signature'), 'd@w&!d@!')

        # 5. Hyphenated word batch import preserves hyphens cleanly
        r_l = self.client_a.post('/api/lists', json={'name': 'Hyphen Test', 'description': ''})
        lid = r_l.get_json()['list_id']
        r_batch = self.client_a.post(f'/api/lists/{lid}/words/batch', json={
            'text': 'well-being | 安康\nnon-sequitur - 不合逻辑的推论\nyellow-page：黄页'
        })
        self.assertEqual(r_batch.status_code, 200)
        self.assertEqual(r_batch.get_json()['added_count'], 3)
        ws = [w['word'] for w in self.client_a.get(f'/api/lists/{lid}/words').get_json()['words']]
        self.assertEqual(ws, ['well-being', 'non-sequitur', 'yellow-page'])

    # ------------------------------------------------------------------
    # Pillar 5: Teacher Accounts, Admin-Only Student Grouping, Strict Class RBAC & HW Announcements
    # ------------------------------------------------------------------
    def test_12_teacher_classes_rbac_and_announcements(self):
        # 1. Seeded teacher1 & teacher2 can log in, carry role='teacher' & is_teacher=True
        c_t1 = self.app.test_client()
        c_t2 = self.app.test_client()
        r_t1 = self._login(c_t1, 'teacher1', os.environ['TEACHER_DEFAULT_PASSWORD'])
        self.assertEqual(r_t1.status_code, 200)
        u_t1 = r_t1.get_json()['user']
        self.assertEqual(u_t1['role'], 'teacher')
        self.assertTrue(u_t1['is_teacher'])
        self.assertFalse(u_t1['is_admin'])

        r_t2 = self._login(c_t2, 'teacher2', os.environ['TEACHER_DEFAULT_PASSWORD'])
        self.assertEqual(r_t2.status_code, 200)

        # 2. Teacher CANNOT escalate to admin endpoints (403 + Neon Shield!)
        r_t1_adm = c_t1.get('/api/admin/overview')
        self.assertEqual(r_t1_adm.status_code, 403)
        self.assertTrue(r_t1_adm.get_json().get('neon_easter_egg'))
        self.assertEqual(c_t1.get('/api/admin/classes').status_code, 403)

        # 3. Register two students; student CANNOT call teacher endpoints (403 + Neon Shield!)
        r_s1 = self._register(self.client_a, 'cls1_alice', 'StuPass1!', 'alice@school.edu')
        r_s2 = self._register(self.client_b, 'cls2_bob', 'StuPass1!', 'bob@school.edu')
        self.assertEqual(r_s1.status_code, 200)
        self.assertEqual(r_s2.status_code, 200)
        s1_id = r_s1.get_json()['user']['id']
        s2_id = r_s2.get_json()['user']['id']

        r_stu_t = self.client_a.get('/api/teacher/overview')
        self.assertEqual(r_stu_t.status_code, 403)
        self.assertTrue(r_stu_t.get_json().get('neon_easter_egg'))

        # Teachers are excluded from school leaderboard!
        lb_all = self.client_a.get('/api/leaderboard?sort=total').get_json()
        lb_names = [e['username'] for e in lb_all['entries']]
        self.assertNotIn('teacher1', lb_names)
        self.assertNotIn('teacher2', lb_names)
        self.assertIn('cls1_alice', lb_names)
        self.assertIn('cls2_bob', lb_names)

        # 4. Admin assigns Alice -> G8 EC Class 1 (teacher1) and Bob -> G8 EC Class 2 (teacher2)
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        cls_ov = self.client_admin.get('/api/admin/classes').get_json()
        self.assertTrue(cls_ov['success'])
        self.assertGreaterEqual(len(cls_ov['classes']), 5)
        self.assertGreaterEqual(len(cls_ov['teachers']), 5)
        c1_id = next(c['id'] for c in cls_ov['classes'] if c['name'] == 'G8 EC Class 1')
        c2_id = next(c['id'] for c in cls_ov['classes'] if c['name'] == 'G8 EC Class 2')

        self.assertEqual(
            self.client_admin.post('/api/admin/classes/assign_student', json={'student_id': s1_id, 'class_id': c1_id}).status_code,
            200,
        )
        self.assertEqual(
            self.client_admin.post('/api/admin/classes/assign_student', json={'student_id': s2_id, 'class_id': c2_id}).status_code,
            200,
        )

        # 5. Teacher1 sees ONLY Alice in overview & class leaderboard; CANNOT access Class 2 or control Bob!
        t1_ov = c_t1.get('/api/teacher/overview').get_json()
        self.assertEqual(t1_ov['active_class_id'], c1_id)
        self.assertEqual([s['username'] for s in t1_ov['students']], ['cls1_alice'])

        t1_lb = c_t1.get('/api/teacher/leaderboard?sort=total').get_json()
        self.assertEqual([e['username'] for e in t1_lb['entries']], ['cls1_alice'])

        # Cross-class IDOR attempts by teacher1 -> 403 + Neon Shield!
        r_idor_ov = c_t1.get(f'/api/teacher/overview?class_id={c2_id}')
        self.assertEqual(r_idor_ov.status_code, 403)
        self.assertTrue(r_idor_ov.get_json().get('neon_easter_egg'))

        r_idor_lb = c_t1.get(f'/api/teacher/leaderboard?class_id={c2_id}')
        self.assertEqual(r_idor_lb.status_code, 403)

        r_idor_act = c_t1.post('/api/teacher/student_action', json={'target_id': s2_id, 'action': 'reset_stats'})
        self.assertEqual(r_idor_act.status_code, 403)
        self.assertTrue(r_idor_act.get_json().get('neon_easter_egg'))

        # Teacher1 CAN control Alice (reset password, toggle status, reset stats)
        self.assertEqual(
            c_t1.post('/api/teacher/student_action', json={'target_id': s1_id, 'action': 'reset_password', 'new_password': 'NewAlice99!'}).status_code,
            200,
        )
        self.assertEqual(
            c_t1.post('/api/teacher/student_action', json={'target_id': s1_id, 'action': 'reset_stats'}).status_code,
            200,
        )
        # Toggle disable & re-enable Alice
        r_dis = c_t1.post('/api/teacher/student_action', json={'target_id': s1_id, 'action': 'toggle_status'})
        self.assertEqual(r_dis.status_code, 200)
        self.assertTrue(r_dis.get_json()['is_disabled'])
        r_en = c_t1.post('/api/teacher/student_action', json={'target_id': s1_id, 'action': 'toggle_status'})
        self.assertEqual(r_en.status_code, 200)
        self.assertFalse(r_en.get_json()['is_disabled'])

        # 6. Teacher1 posts a Homework Announcement ("公告") -> ONLY Alice sees it; Bob does NOT!
        r_ann = c_t1.post('/api/teacher/announcements', json={
            'class_id': c1_id,
            'title': 'Packet 4 词汇周末作业',
            'due_note': '周日 20:00 前',
            'content': '完成 Packet 4 全部 20 词测验，达到 100% 正确率。',
        })
        self.assertEqual(r_ann.status_code, 200)
        ann_id = r_ann.get_json()['announcement_id']

        # Teacher2 CANNOT post to Class 1 or delete Teacher1's announcement!
        self.assertEqual(
            c_t2.post('/api/teacher/announcements', json={'class_id': c1_id, 'title': 'Hack', 'content': 'Nope'}).status_code,
            403,
        )
        self.assertEqual(c_t2.delete(f'/api/teacher/announcements/{ann_id}').status_code, 403)

        # Student Alice sees the Class 1 announcement & class-scoped leaderboard!
        alice_ann = self.client_a.get('/api/student/announcements').get_json()
        self.assertEqual(alice_ann['class_name'], 'G8 EC Class 1')
        self.assertEqual(alice_ann['teacher_username'], 'teacher1')
        self.assertEqual(len(alice_ann['announcements']), 1)
        self.assertEqual(alice_ann['announcements'][0]['title'], 'Packet 4 词汇周末作业')

        alice_cls_lb = self.client_a.get('/api/leaderboard?sort=total&scope=class').get_json()
        self.assertEqual(alice_cls_lb['scope'], 'class')
        self.assertEqual([e['username'] for e in alice_cls_lb['entries']], ['cls1_alice'])

        # Student Bob (Class 2) does NOT see Class 1's homework announcement!
        bob_ann = self.client_b.get('/api/student/announcements').get_json()
        self.assertEqual(bob_ann['class_name'], 'G8 EC Class 2')
        self.assertEqual(bob_ann['announcements'], [])

        # Teacher1 deletes their own announcement cleanly
        self.assertEqual(c_t1.delete(f'/api/teacher/announcements/{ann_id}').status_code, 200)
        self.assertEqual(self.client_a.get('/api/student/announcements').get_json()['announcements'], [])

    # ------------------------------------------------------------------
    # Teacher Student Picker & Teacher-to-Teacher Transfer Request Workflow
    # ------------------------------------------------------------------
    def test_13_teacher_student_picker_and_transfer_requests(self):
        # 1. Admin creates 3 classes + 3 teachers, plus 2 unassigned students
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        c1_id = self.client_admin.post('/api/admin/classes', json={'name': 'G8 Pick 1'}).get_json()['class_id']
        c2_id = self.client_admin.post('/api/admin/classes', json={'name': 'G8 Pick 2'}).get_json()['class_id']
        c3_id = self.client_admin.post('/api/admin/classes', json={'name': 'G8 Pick 3'}).get_json()['class_id']

        for uname, cid in (('pick_t1', c1_id), ('pick_t2', c2_id), ('pick_t3', c3_id)):
            r = self.client_admin.post('/api/admin/teachers', json={
                'username': uname, 'password': 'TeachPass99!', 'class_id': cid,
            })
            self.assertEqual(r.status_code, 200)

        s1_id = self._register(self.client_a, 'pick_stu_a', 'StuPass123!', 'secret_a@school.edu').get_json()['user']['id']
        s2_id = self._register(self.client_b, 'pick_stu_b', 'StuPass123!', 'secret_b@school.edu').get_json()['user']['id']

        c_t1 = self.app.test_client()
        c_t2 = self.app.test_client()
        c_t3 = self.app.test_client()
        self.assertEqual(self._login(c_t1, 'pick_t1', 'TeachPass99!').status_code, 200)
        self.assertEqual(self._login(c_t2, 'pick_t2', 'TeachPass99!').status_code, 200)
        self.assertEqual(self._login(c_t3, 'pick_t3', 'TeachPass99!').status_code, 200)

        # Student must NEVER access teacher student pool
        self.assertEqual(self.client_a.get('/api/teacher/student_pool').status_code, 403)

        # 2. Pool shows both students as unassigned and leaks NO emails/passwords
        pool1 = c_t1.get('/api/teacher/student_pool').get_json()
        self.assertTrue(pool1['success'])
        self.assertNotIn('secret_a@school.edu', str(pool1))
        self.assertNotIn('password_hash', str(pool1))
        stu_a_row = next(s for s in pool1['students'] if s['id'] == s1_id)
        self.assertEqual(stu_a_row['status'], 'unassigned')

        # 3. Teacher1 directly claims unassigned student A -> 200
        r_claim1 = c_t1.post('/api/teacher/claim_student', json={'class_id': c1_id, 'student_id': s1_id})
        self.assertEqual(r_claim1.status_code, 200)

        # 4. Teacher2 CANNOT directly claim student A (already chosen by Teacher1) -> 403!
        r_steal = c_t2.post('/api/teacher/claim_student', json={'class_id': c2_id, 'student_id': s1_id})
        self.assertEqual(r_steal.status_code, 403)

        # Teacher2 CANNOT release Teacher1's student -> 403 + Neon Shield!
        r_bad_rel = c_t2.post('/api/teacher/release_student', json={'student_id': s1_id})
        self.assertEqual(r_bad_rel.status_code, 403)
        self.assertTrue(r_bad_rel.get_json().get('neon_easter_egg'))

        # 5. Teacher2 submits a transfer request for student A -> 200; duplicate -> 400
        r_req1 = c_t2.post('/api/teacher/transfer_requests', json={
            'class_id': c2_id,
            'student_id': s1_id,
            'reason': '该生实际在 G8 Pick 2 班上课，可能选错了',
        })
        self.assertEqual(r_req1.status_code, 200)
        req1_id = r_req1.get_json()['request_id']

        r_dup = c_t2.post('/api/teacher/transfer_requests', json={
            'class_id': c2_id,
            'student_id': s1_id,
            'reason': '重复申请',
        })
        self.assertEqual(r_dup.status_code, 400)

        # Unrelated Teacher3 CANNOT approve, reject, or cancel this request -> 403 + Neon Shield!
        r_t3_app = c_t3.post('/api/teacher/transfer_requests/respond', json={
            'request_id': req1_id, 'decision': 'approve',
        })
        self.assertEqual(r_t3_app.status_code, 403)
        self.assertTrue(r_t3_app.get_json().get('neon_easter_egg'))

        r_t3_cancel = c_t3.post('/api/teacher/transfer_requests/cancel', json={'request_id': req1_id})
        self.assertEqual(r_t3_cancel.status_code, 403)
        self.assertTrue(r_t3_cancel.get_json().get('neon_easter_egg'))

        # 6. Teacher1 sees pending_transfer_count == 1 in overview and incoming request in pool
        t1_ov = c_t1.get('/api/teacher/overview').get_json()
        self.assertEqual(t1_ov['summary']['pending_transfer_count'], 1)
        pool1_in = c_t1.get('/api/teacher/student_pool').get_json()
        self.assertEqual(pool1_in['pending_transfer_count'], 1)
        self.assertEqual(pool1_in['incoming_requests'][0]['id'], req1_id)

        # 7. Teacher1 REJECTS req1 -> student A stays in Class 1!
        r_rej = c_t1.post('/api/teacher/transfer_requests/respond', json={
            'request_id': req1_id,
            'decision': 'reject',
            'response_note': '已核对花名册，该生确在1班',
        })
        self.assertEqual(r_rej.status_code, 200)
        self.assertEqual(r_rej.get_json()['status'], 'rejected')
        self.assertEqual([s['id'] for s in c_t1.get('/api/teacher/overview').get_json()['students']], [s1_id])
        self.assertEqual(c_t2.get('/api/teacher/overview').get_json()['students'], [])

        # 8. Teacher2 submits a second request AND Teacher3 submits a competing request;
        #    Teacher1 APPROVES Teacher2's request -> student A moves to Class 2 & Teacher3's request auto-closes!
        req2_id = c_t2.post('/api/teacher/transfer_requests', json={
            'class_id': c2_id, 'student_id': s1_id, 'reason': '刚教务确认该生确实转入2班了',
        }).get_json()['request_id']
        req3_id = c_t3.post('/api/teacher/transfer_requests', json={
            'class_id': c3_id, 'student_id': s1_id, 'reason': '我也申请一下',
        }).get_json()['request_id']

        r_app = c_t1.post('/api/teacher/transfer_requests/respond', json={
            'request_id': req2_id,
            'decision': 'approve',
            'response_note': '确认属实，同意转出',
        })
        self.assertEqual(r_app.status_code, 200)
        self.assertEqual(r_app.get_json()['status'], 'approved')

        # Student A is now in Class 2, NOT Class 1!
        self.assertEqual(c_t1.get('/api/teacher/overview').get_json()['students'], [])
        self.assertEqual([s['id'] for s in c_t2.get('/api/teacher/overview').get_json()['students']], [s1_id])

        # Competing request req3 is automatically closed (not pending anymore)
        t3_out = c_t3.get('/api/teacher/student_pool').get_json()['outgoing_requests']
        req3_row = next(r for r in t3_out if r['id'] == req3_id)
        self.assertEqual(req3_row['status'], 'cancelled')

        # 9. Teacher2 releases student A -> back to unassigned -> Teacher3 can directly claim!
        self.assertEqual(c_t2.post('/api/teacher/release_student', json={'student_id': s1_id}).status_code, 200)
        self.assertEqual(c_t3.post('/api/teacher/claim_student', json={'class_id': c3_id, 'student_id': s1_id}).status_code, 200)
        self.assertEqual([s['id'] for s in c_t3.get('/api/teacher/overview').get_json()['students']], [s1_id])

        # Unassigned student B cannot be transfer-requested (must claim directly!)
        r_unass_req = c_t1.post('/api/teacher/transfer_requests', json={
            'class_id': c1_id, 'student_id': s2_id, 'reason': '想申请未分班学生',
        })
        self.assertEqual(r_unass_req.status_code, 400)

    # ------------------------------------------------------------------
    # Class File Push & Student-Teacher/Admin Messaging Hub RBAC
    # ------------------------------------------------------------------
    def test_14_class_files_and_student_messaging_rbac(self):
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        c1_id = self.client_admin.post('/api/admin/classes', json={'name': 'Hub Class 1'}).get_json()['class_id']
        c2_id = self.client_admin.post('/api/admin/classes', json={'name': 'Hub Class 2'}).get_json()['class_id']

        t1_id = self.client_admin.post('/api/admin/teachers', json={
            'username': 'hub_t1', 'password': 'TeachPass99!', 'class_id': c1_id,
        }).get_json()['teacher']['id']
        self.client_admin.post('/api/admin/teachers', json={
            'username': 'hub_t2', 'password': 'TeachPass99!', 'class_id': c2_id,
        })

        s1_id = self._register(self.client_a, 'hub_stu1', 'StuPass123!', 'hs1@school.edu').get_json()['user']['id']
        s2_id = self._register(self.client_b, 'hub_stu2', 'StuPass123!', 'hs2@school.edu').get_json()['user']['id']
        self.client_admin.post('/api/admin/classes/assign_student', json={'student_id': s1_id, 'class_id': c1_id})
        self.client_admin.post('/api/admin/classes/assign_student', json={'student_id': s2_id, 'class_id': c2_id})

        c_t1 = self.app.test_client()
        c_t2 = self.app.test_client()
        self.assertEqual(self._login(c_t1, 'hub_t1', 'TeachPass99!').status_code, 200)
        self.assertEqual(self._login(c_t2, 'hub_t2', 'TeachPass99!').status_code, 200)

        # 1. File magic-byte spoofing blocked (400); cross-class push blocked (403); student upload blocked (403)
        r_fake_pdf = c_t1.post('/api/hub/files', data={
            'class_id': str(c1_id),
            'title': 'Fake PDF',
            'file': (io.BytesIO(b'<html><script>alert(1)</script></html>'), 'evil.pdf'),
        }, content_type='multipart/form-data')
        self.assertEqual(r_fake_pdf.status_code, 400)

        r_cross_push = c_t1.post('/api/hub/files', data={
            'class_id': str(c2_id),
            'title': 'Cross Class Hack',
            'file': (io.BytesIO(b'%PDF-1.4\nhello'), 'notes.pdf'),
        }, content_type='multipart/form-data')
        self.assertEqual(r_cross_push.status_code, 403)
        self.assertTrue(r_cross_push.get_json().get('neon_easter_egg'))

        r_stu_up = self.client_a.post('/api/hub/files', data={
            'class_id': str(c1_id),
            'file': (io.BytesIO(b'hello'), 'note.txt'),
        }, content_type='multipart/form-data')
        self.assertEqual(r_stu_up.status_code, 403)

        # 2. Teacher1 pushes real PDF to Class 1; Admin pushes global TXT to All Classes
        pdf_bytes = b'%PDF-1.4\n1 0 obj <<>> endobj\n%%EOF'
        r_ok_pdf = c_t1.post('/api/hub/files', data={
            'class_id': str(c1_id),
            'title': 'Packet 4 课堂讲义',
            'description': '请本班同学下载',
            'file': (io.BytesIO(pdf_bytes), 'Packet4_讲义.pdf'),
        }, content_type='multipart/form-data')
        self.assertEqual(r_ok_pdf.status_code, 200)
        c1_file_id = r_ok_pdf.get_json()['file_id']

        r_global = self.client_admin.post('/api/hub/files', data={
            'target_scope': 'all',
            'title': '全校考试须知',
            'file': (io.BytesIO(b'School Exam Rules'), 'rules.txt'),
        }, content_type='multipart/form-data')
        self.assertEqual(r_global.status_code, 200)
        global_file_id = r_global.get_json()['file_id']

        # 3. Student1 sees BOTH files & downloads Class 1 PDF; Student2 sees ONLY global & gets 403 on Class 1 PDF!
        s1_files = [f['id'] for f in self.client_a.get('/api/hub/files').get_json()['files']]
        s2_files = [f['id'] for f in self.client_b.get('/api/hub/files').get_json()['files']]
        self.assertIn(c1_file_id, s1_files)
        self.assertIn(global_file_id, s1_files)
        self.assertNotIn(c1_file_id, s2_files)
        self.assertIn(global_file_id, s2_files)

        dl_ok = self.client_a.get(f'/api/hub/files/{c1_file_id}/download')
        self.assertEqual(dl_ok.status_code, 200)
        self.assertEqual(dl_ok.data, pdf_bytes)

        dl_idor = self.client_b.get(f'/api/hub/files/{c1_file_id}/download')
        self.assertEqual(dl_idor.status_code, 403)
        self.assertTrue(dl_idor.get_json().get('neon_easter_egg'))

        # Teacher1 CANNOT delete Admin's global file (403), CAN delete own Class 1 file (200)
        self.assertEqual(c_t1.delete(f'/api/hub/files/{global_file_id}').status_code, 403)
        self.assertEqual(c_t1.delete(f'/api/hub/files/{c1_file_id}').status_code, 200)

        # 4. Student1 sends notes to Teacher1 and Admin
        r_m1 = self.client_a.post('/api/hub/messages', json={
            'recipient_type': 'teacher',
            'recipient_id': str(t1_id),
            'subject': '定语从句提问',
            'content': '老师好，非限制性定语从句可以用 that 吗？',
        })
        self.assertEqual(r_m1.status_code, 200)
        m1_id = r_m1.get_json()['message_id']

        r_m2 = self.client_a.post('/api/hub/messages', json={
            'recipient_type': 'admin',
            'recipient_id': 'admin',
            'subject': '词库建议',
            'content': '希望增加更多 SAT 词汇！',
        })
        self.assertEqual(r_m2.status_code, 200)
        m2_id = r_m2.get_json()['message_id']

        # Student2 sees ZERO of Student1's messages and CANNOT delete them (403)
        self.assertEqual(self.client_b.get('/api/hub/messages').get_json()['messages'], [])
        self.assertEqual(self.client_b.delete(f'/api/hub/messages/{m1_id}').status_code, 403)

        # Teacher2 sees ZERO messages and CANNOT reply to or delete Teacher1's or Admin's notes (403 + Neon)
        self.assertEqual(c_t2.get('/api/hub/messages').get_json()['messages'], [])
        r_t2_rep = c_t2.post(f'/api/hub/messages/{m1_id}/reply', json={'content': 'Hack reply'})
        self.assertEqual(r_t2_rep.status_code, 403)
        self.assertTrue(r_t2_rep.get_json().get('neon_easter_egg'))
        self.assertEqual(c_t2.delete(f'/api/hub/messages/{m1_id}').status_code, 403)

        # Teacher1 sees m1 (unreplied=1), replies -> Student1 sees reply -> Teacher1 deletes m1
        t1_msgs = c_t1.get('/api/hub/messages').get_json()
        self.assertEqual(t1_msgs['unreplied_count'], 1)
        self.assertEqual([m['id'] for m in t1_msgs['messages']], [m1_id])
        self.assertEqual(c_t1.post(f'/api/hub/messages/{m1_id}/reply', json={'content': '不可以，逗号后不能用 that！'}).status_code, 200)

        s1_msgs = self.client_a.get('/api/hub/messages').get_json()['messages']
        m1_after = next(m for m in s1_msgs if m['id'] == m1_id)
        self.assertEqual(len(m1_after['replies']), 1)
        self.assertIn('that', m1_after['replies'][0]['content'])

        # Admin replies to m2 and deletes m2; Teacher1 deletes m1
        self.assertEqual(self.client_admin.post(f'/api/hub/messages/{m2_id}/reply', json={'content': '收到，下周安排更新！'}).status_code, 200)
        self.assertEqual(c_t1.delete(f'/api/hub/messages/{m1_id}').status_code, 200)
        self.assertEqual(self.client_admin.delete(f'/api/hub/messages/{m2_id}').status_code, 200)
        self.assertEqual(self.client_a.get('/api/hub/messages').get_json()['messages'], [])

    # ------------------------------------------------------------------
    # Fortress Security Shield: Registration Lock, Invite Code & IP Firewall
    # ------------------------------------------------------------------
    def test_15_fortress_security_shield_and_ip_firewall(self):
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])

        # 1. Reserved & hidden-char usernames rejected (400)
        for bad_u in ('root', 'administrator', 'admin_fake', 'sys_test', 'good\u200bname'):
            r = self._register(self.app.test_client(), bad_u, 'ValidPass123!', 'bad@school.edu')
            self.assertEqual(r.status_code, 400, f'Must reject reserved/control username: {bad_u!r}')

        # 2. Student cannot access /api/admin/security
        self._register(self.client_a, 'shield_stu', 'ValidPass123!', 'shield@school.edu')
        self.assertEqual(self.client_a.get('/api/admin/security').status_code, 403)
        self.assertEqual(self.client_a.post('/api/admin/security/policy', json={'registration_locked': True}).status_code, 403)

        # 3. Admin locks registration -> reg_policy reflects lock -> new registrations blocked (403)
        r_lock = self.client_admin.post('/api/admin/security/policy', json={'registration_locked': True})
        self.assertEqual(r_lock.status_code, 200)
        pol_pub = self.app.test_client().get('/api/auth/reg_policy').get_json()
        self.assertTrue(pol_pub['registration_locked'])
        self.assertEqual(self._register(self.app.test_client(), 'blocked_new_stu', 'Pass1234!', 'blk@school.edu').status_code, 403)

        # 4. Admin unlocks registration with Invite Code -> wrong code blocked (403), right code succeeds (200), secret NOT leaked!
        self.assertEqual(
            self.client_admin.post('/api/admin/security/policy', json={'registration_locked': False, 'invite_code': 'SSBS2026'}).status_code,
            200,
        )
        pol_pub2 = self.app.test_client().get('/api/auth/reg_policy').get_json()
        self.assertFalse(pol_pub2['registration_locked'])
        self.assertTrue(pol_pub2['invite_required'])
        self.assertNotIn('SSBS2026', str(pol_pub2))

        c_new = self.app.test_client()
        self.assertEqual(
            c_new.post('/api/auth/register', json={'username': 'inv_stu', 'password': 'Pass1234!', 'invite_code': 'WRONG'}).status_code,
            403,
        )
        self.assertEqual(
            c_new.post('/api/auth/register', json={'username': 'inv_stu', 'password': 'Pass1234!', 'invite_code': 'SSBS2026'}).status_code,
            200,
        )
        # Reset policy back to open
        self.client_admin.post('/api/admin/security/policy', json={'registration_locked': False, 'invite_code': ''})

        # 5. IP Firewall: Admin blocks malicious IP -> immediately 403; Admin unblocks -> access restored
        bad_ip = '203.0.113.99'
        self.assertEqual(
            self.client_admin.post('/api/admin/security/block_ip', json={'ip': bad_ip, 'reason': 'Test block'}).status_code,
            200,
        )
        r_blocked = self.app.test_client().get('/api/auth/reg_policy', headers={'X-Forwarded-For': bad_ip})
        self.assertEqual(r_blocked.status_code, 403)

        self.assertEqual(self.client_admin.post('/api/admin/security/unblock_ip', json={'ip': bad_ip}).status_code, 200)
        r_unblocked = self.app.test_client().get('/api/auth/reg_policy', headers={'X-Forwarded-For': bad_ip})
        self.assertEqual(r_unblocked.status_code, 200)

    # ------------------------------------------------------------------
    # Admin Rename Class Function & RBAC Protection
    # ------------------------------------------------------------------
    def test_16_admin_rename_class(self):
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        c1_id = self.client_admin.post('/api/admin/classes', json={'name': 'Old Class Alpha'}).get_json()['class_id']
        c2_id = self.client_admin.post('/api/admin/classes', json={'name': 'Other Class Beta'}).get_json()['class_id']

        self.client_admin.post('/api/admin/teachers', json={
            'username': 'ren_teacher', 'password': 'TeachPass99!', 'class_id': c1_id,
        })
        s_id = self._register(self.client_a, 'ren_student', 'StuPass123!', 'ren@school.edu').get_json()['user']['id']
        self.client_admin.post('/api/admin/classes/assign_student', json={'student_id': s_id, 'class_id': c1_id})

        c_t = self.app.test_client()
        self.assertEqual(self._login(c_t, 'ren_teacher', 'TeachPass99!').status_code, 200)

        # 1. Student & Teacher are strictly forbidden from renaming classes (403)
        self.assertEqual(self.client_a.post('/api/admin/classes/rename', json={'class_id': c1_id, 'name': 'Hacked'}).status_code, 403)
        self.assertEqual(c_t.post('/api/admin/classes/rename', json={'class_id': c1_id, 'name': 'TeacherRename'}).status_code, 403)

        # 2. Validation: empty, >60 chars, duplicate (case-insensitive), non-existent class -> 400
        self.assertEqual(self.client_admin.post('/api/admin/classes/rename', json={'class_id': c1_id, 'name': '   '}).status_code, 400)
        self.assertEqual(self.client_admin.post('/api/admin/classes/rename', json={'class_id': c1_id, 'name': 'X' * 61}).status_code, 400)
        self.assertEqual(self.client_admin.post('/api/admin/classes/rename', json={'class_id': c1_id, 'name': 'other class beta'}).status_code, 400)
        self.assertEqual(self.client_admin.post('/api/admin/classes/rename', json={'class_id': 999999, 'name': 'Ghost'}).status_code, 400)

        # 3. Admin renames Class 1 cleanly -> reflected in /admin/classes, /admin/overview, and Teacher overview!
        r_ok = self.client_admin.post('/api/admin/classes/rename', json={'class_id': c1_id, 'name': 'G8-4/5/6 S班 (Ms. Monica)'})
        self.assertEqual(r_ok.status_code, 200)
        body = r_ok.get_json()
        self.assertTrue(body['success'])
        self.assertEqual(body['name'], 'G8-4/5/6 S班 (Ms. Monica)')

        classes_after = self.client_admin.get('/api/admin/classes').get_json()['classes']
        c1_row = next(c for c in classes_after if c['id'] == c1_id)
        self.assertEqual(c1_row['name'], 'G8-4/5/6 S班 (Ms. Monica)')
        c2_row = next(c for c in classes_after if c['id'] == c2_id)
        self.assertEqual(c2_row['name'], 'Other Class Beta')

        t_ov = c_t.get('/api/teacher/overview').get_json()
        self.assertEqual(t_ov['active_class_name'], 'G8-4/5/6 S班 (Ms. Monica)')

    # ------------------------------------------------------------------
    # Global sqlmap / Automated Scanner & URL Query SQLi WAF
    # ------------------------------------------------------------------
    def test_17_sqlmap_scanner_and_query_waf(self):
        c = self.app.test_client()

        # 1. sqlmap User-Agent blocked immediately (403 + Neon Shield + logged as hack_attempt)
        r_scan = c.get('/api/auth/reg_policy', headers={'User-Agent': 'sqlmap/1.10.12.44#dev (https://sqlmap.org)'})
        self.assertEqual(r_scan.status_code, 403)
        self.assertTrue(r_scan.get_json().get('neon_easter_egg'))

        # 2. SQLi in URL query string blocked immediately even with normal browser UA
        r_qs1 = c.get("/api/auth/reg_policy?id=1' UNION SELECT 1,2,3--", headers={'User-Agent': 'Mozilla/5.0 Chrome/131.0'})
        self.assertEqual(r_qs1.status_code, 403)
        self.assertTrue(r_qs1.get_json().get('neon_easter_egg'))

        r_qs2 = c.get("/api/auth/reg_policy?q=1%20AND%20PG_SLEEP(5)", headers={'User-Agent': 'Mozilla/5.0 Chrome/131.0'})
        self.assertEqual(r_qs2.status_code, 403)

        # 3. Normal legitimate request passes cleanly (200)
        r_ok = c.get('/api/auth/reg_policy', headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0'})
        self.assertEqual(r_ok.status_code, 200)

        # 4. Verify Admin login logs recorded the sqlmap & WAF hack_attempt entries
        self._login(self.client_admin, 'admin', os.environ['ADMIN_PASSWORD'])
        logs = self.client_admin.get('/api/admin/login_logs?limit=20').get_json()['logs']
        evs = [(l['username'], l['event_type']) for l in logs]
        self.assertIn(('scanner:sqlmap', 'hack_attempt'), evs)
        self.assertIn(('waf:/api/auth/reg_policy', 'hack_attempt'), evs)


if __name__ == '__main__':
    unittest.main(verbosity=2)
