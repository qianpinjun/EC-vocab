import sqlite3
from contextlib import contextmanager
from werkzeug.security import generate_password_hash
from config import DATABASE_PATH, ADMIN_USERNAME, ADMIN_PASSWORD, TEACHER_DEFAULT_PASSWORD


def get_db():
    conn = sqlite3.connect(DATABASE_PATH, timeout=15, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 5000")
    return conn


@contextmanager
def db_cursor(commit=True):
    conn = get_db()
    cursor = conn.cursor()
    try:
        yield cursor
        if commit:
            conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db():
    with db_cursor() as cur:
        # Enable WAL mode for safe multi-student concurrent access on a server
        cur.execute("PRAGMA journal_mode = WAL")
        cur.execute("PRAGMA synchronous = NORMAL")

        # Users table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                email TEXT UNIQUE NOT NULL,
                username TEXT NOT NULL,
                password_hash TEXT NOT NULL,
                is_admin INTEGER DEFAULT 0,
                is_disabled INTEGER DEFAULT 0,
                coins INTEGER DEFAULT 50,
                words_mastered INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        for col_sql in (
            "ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0",
            "ALTER TABLE users ADD COLUMN is_disabled INTEGER DEFAULT 0",
            "ALTER TABLE users ADD COLUMN role TEXT DEFAULT 'student'",
            "ALTER TABLE users ADD COLUMN class_id INTEGER",
            "ALTER TABLE users ADD COLUMN anti_addiction_ban_until TEXT DEFAULT ''",
        ):
            try:
                cur.execute(col_sql)
            except sqlite3.OperationalError:
                pass

        # Classes table (Admin assigns teachers & students to classes)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS classes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT UNIQUE NOT NULL,
                teacher_user_id INTEGER,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (teacher_user_id) REFERENCES users (id) ON DELETE SET NULL
            )
        """)

        # Class homework announcements ("公告") posted by assigned teachers
        cur.execute("""
            CREATE TABLE IF NOT EXISTS class_announcements (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                class_id INTEGER NOT NULL,
                author_username TEXT NOT NULL,
                title TEXT NOT NULL,
                content TEXT NOT NULL,
                due_note TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_announcements_class ON class_announcements (class_id, created_at DESC)")

        # Teacher-to-teacher student transfer / correction requests
        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_transfer_requests (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_user_id INTEGER NOT NULL,
                from_class_id INTEGER NOT NULL,
                from_teacher_user_id INTEGER NOT NULL,
                to_class_id INTEGER NOT NULL,
                to_teacher_user_id INTEGER NOT NULL,
                reason TEXT DEFAULT '',
                status TEXT DEFAULT 'pending',
                response_note TEXT DEFAULT '',
                resolved_by TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                resolved_at TIMESTAMP DEFAULT '',
                FOREIGN KEY (student_user_id) REFERENCES users (id) ON DELETE CASCADE,
                FOREIGN KEY (from_class_id) REFERENCES classes (id) ON DELETE CASCADE,
                FOREIGN KEY (to_class_id) REFERENCES classes (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_transfer_req_student ON student_transfer_requests (student_user_id, status)")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_transfer_req_from_teacher ON student_transfer_requests (from_teacher_user_id, status)")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_transfer_req_to_teacher ON student_transfer_requests (to_teacher_user_id, status)")

        # Class files pushed by teachers (to their own classes) or admins (to any class or all classes)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS class_files (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                class_id INTEGER,
                target_scope TEXT DEFAULT 'class',
                title TEXT NOT NULL,
                description TEXT DEFAULT '',
                original_filename TEXT NOT NULL,
                stored_filename TEXT NOT NULL,
                mime_type TEXT DEFAULT 'application/octet-stream',
                size_bytes INTEGER DEFAULT 0,
                uploader_user_id INTEGER,
                uploader_username TEXT NOT NULL,
                uploader_role TEXT DEFAULT 'teacher',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (class_id) REFERENCES classes (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_class_files_scope ON class_files (target_scope, class_id, id DESC)")

        # Student messages/notes sent to Admin or Teachers, with threaded replies
        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                student_user_id INTEGER NOT NULL,
                student_username TEXT NOT NULL,
                student_class_id INTEGER,
                recipient_type TEXT NOT NULL,
                recipient_user_id INTEGER,
                recipient_username TEXT NOT NULL,
                subject TEXT DEFAULT '',
                content TEXT NOT NULL,
                replies_json TEXT DEFAULT '[]',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (student_user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_stu_msgs_student ON student_messages (student_user_id, id DESC)")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_stu_msgs_recipient ON student_messages (recipient_type, recipient_user_id, id DESC)")

        # Persistent security policy & IP firewall blocklist (Admin Security Shield)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS security_policy (
                key TEXT PRIMARY KEY,
                value TEXT DEFAULT ''
            )
        """)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS blocked_ips (
                ip TEXT PRIMARY KEY,
                reason TEXT DEFAULT '',
                blocked_by TEXT DEFAULT 'admin',
                blocked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # Vocab Lists table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS vocab_lists (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                sort_order INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)

        try:
            cur.execute("ALTER TABLE vocab_lists ADD COLUMN sort_order INTEGER DEFAULT 0")
        except sqlite3.OperationalError:
            pass

        # Words table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS words (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                list_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                word TEXT NOT NULL,
                meaning TEXT NOT NULL,
                phonetic TEXT DEFAULT '',
                example_en TEXT DEFAULT '',
                example_cn TEXT DEFAULT '',
                synonyms TEXT DEFAULT '',
                antonyms TEXT DEFAULT '',
                wrong_count INTEGER DEFAULT 0,
                correct_count INTEGER DEFAULT 0,
                mastered INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (list_id) REFERENCES vocab_lists (id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)

        for col_sql in (
            "ALTER TABLE words ADD COLUMN synonyms TEXT DEFAULT ''",
            "ALTER TABLE words ADD COLUMN antonyms TEXT DEFAULT ''",
        ):
            try:
                cur.execute(col_sql)
            except sqlite3.OperationalError:
                pass

        # Per-user cumulative study statistics (powers the online school ranking system)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS user_stats (
                user_id INTEGER PRIMARY KEY,
                vocab_reviewed INTEGER DEFAULT 0,
                vocab_correct INTEGER DEFAULT 0,
                grammar_completed INTEGER DEFAULT 0,
                grammar_correct INTEGER DEFAULT 0,
                last_active_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)

        # Per-question grammar attempt log (tracks unique grammar questions gone through + accuracy)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS grammar_attempts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                question_id TEXT NOT NULL,
                topic_id TEXT DEFAULT '',
                is_correct INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_grammar_attempts_user ON grammar_attempts (user_id, question_id)")

        # Pets table (legacy compatibility)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS pets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER UNIQUE NOT NULL,
                name TEXT DEFAULT '旺财',
                level INTEGER DEFAULT 1,
                exp INTEGER DEFAULT 0,
                hunger INTEGER DEFAULT 80,
                happiness INTEGER DEFAULT 80,
                hat TEXT DEFAULT 'none',
                glasses TEXT DEFAULT 'none',
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)

        # Mistake logs table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS mistake_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                list_id INTEGER,
                word TEXT NOT NULL,
                correct_meaning TEXT NOT NULL,
                chosen_wrong_word TEXT NOT NULL,
                chosen_wrong_meaning TEXT NOT NULL,
                context_question TEXT DEFAULT '',
                round_number INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)

        # Quiz history records table
        cur.execute("""
            CREATE TABLE IF NOT EXISTS quiz_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                list_id INTEGER NOT NULL,
                rounds_count INTEGER DEFAULT 1,
                total_mistakes INTEGER DEFAULT 0,
                coins_earned INTEGER DEFAULT 0,
                completed_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)

        # Login audit logs (Admin-only visibility: time, device, IP address, status)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS login_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER,
                username TEXT NOT NULL,
                event_type TEXT DEFAULT 'login',
                ip_address TEXT DEFAULT '',
                device_label TEXT DEFAULT '',
                user_agent TEXT DEFAULT '',
                success INTEGER DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_login_logs_created ON login_logs (created_at DESC)")
        cur.execute("CREATE INDEX IF NOT EXISTS idx_login_logs_user ON login_logs (LOWER(username))")

        # Comprehensive wrong-question archive (vocab, flashcards/games, grammar)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_wrong_questions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                q_type TEXT DEFAULT 'vocab',
                word TEXT DEFAULT '',
                meaning TEXT DEFAULT '',
                prompt TEXT DEFAULT '',
                chosen TEXT DEFAULT '',
                correct TEXT DEFAULT '',
                diagnosis TEXT DEFAULT '',
                mode TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_swq_user ON student_wrong_questions (user_id, id DESC)")

        # Full chronological question-attempt log (all questions gone over, both correct & wrong)
        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_question_logs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                q_type TEXT DEFAULT 'vocab',
                word TEXT DEFAULT '',
                meaning TEXT DEFAULT '',
                prompt TEXT DEFAULT '',
                chosen TEXT DEFAULT '',
                correct TEXT DEFAULT '',
                is_correct INTEGER DEFAULT 0,
                diagnosis TEXT DEFAULT '',
                mode TEXT DEFAULT '',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_sql_user ON student_question_logs (user_id, id DESC)")

        # Student activity, logout, 15m inactivity, >1h web & >30m game overtime sessions
        cur.execute("""
            CREATE TABLE IF NOT EXISTS student_activity_sessions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                session_id TEXT NOT NULL,
                started_at TEXT DEFAULT '',
                logout_at TEXT DEFAULT '',
                reason TEXT DEFAULT 'active_checkpoint',
                web_seconds INTEGER DEFAULT 0,
                active_seconds INTEGER DEFAULT 0,
                idle_seconds INTEGER DEFAULT 0,
                game_seconds INTEGER DEFAULT 0,
                alerts_json TEXT DEFAULT '[]',
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(user_id, session_id),
                FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
            )
        """)
        cur.execute("CREATE INDEX IF NOT EXISTS idx_sas_user ON student_activity_sessions (user_id, id DESC)")

        # Ensure default local seed user (id=1) exists
        cur.execute("""
            INSERT OR IGNORE INTO users (id, email, username, password_hash)
            VALUES (1, 'default@local', 'default', '')
        """)

        # Ensure dedicated school Admin account exists with configured credentials
        admin_uname = (ADMIN_USERNAME or 'admin').strip()
        admin_email = f"{admin_uname.lower()}@school.admin"
        admin_pw_hash = generate_password_hash(ADMIN_PASSWORD)
        cur.execute("SELECT id FROM users WHERE LOWER(username) = LOWER(?)", (admin_uname,))
        admin_row = cur.fetchone()
        if not admin_row:
            cur.execute(
                "INSERT INTO users (email, username, password_hash, is_admin, is_disabled, role) VALUES (?, ?, ?, 1, 0, 'admin')",
                (admin_email, admin_uname, admin_pw_hash)
            )
        else:
            cur.execute(
                "UPDATE users SET password_hash = ?, is_admin = 1, is_disabled = 0, role = 'admin' WHERE id = ?",
                (admin_pw_hash, admin_row['id'])
            )

        # Normalize existing NULL roles
        cur.execute("UPDATE users SET role = CASE WHEN COALESCE(is_admin, 0) = 1 THEN 'admin' ELSE COALESCE(NULLIF(role, ''), 'student') END")

        # Ensure 5 default EC teacher accounts (teacher1..teacher5) & 5 default classes exist
        teacher_pw_hash = generate_password_hash(TEACHER_DEFAULT_PASSWORD)
        for idx in range(1, 6):
            t_uname = f"teacher{idx}"
            t_email = f"{t_uname}@school.teacher"
            cur.execute("SELECT id FROM users WHERE LOWER(username) = LOWER(?)", (t_uname,))
            t_row = cur.fetchone()
            if not t_row:
                cur.execute(
                    "INSERT INTO users (email, username, password_hash, is_admin, is_disabled, role) VALUES (?, ?, ?, 0, 0, 'teacher')",
                    (t_email, t_uname, teacher_pw_hash)
                )
                t_uid = cur.lastrowid
            else:
                t_uid = t_row['id']
                cur.execute("UPDATE users SET role = 'teacher', is_admin = 0 WHERE id = ?", (t_uid,))

            c_name = f"G8 EC Class {idx}"
            cur.execute("SELECT id FROM classes WHERE LOWER(name) = LOWER(?)", (c_name,))
            if not cur.fetchone():
                cur.execute("INSERT INTO classes (name, teacher_user_id) VALUES (?, ?)", (c_name, t_uid))

        # Backfill user_stats rows for any existing registered users
        cur.execute("""
            INSERT OR IGNORE INTO user_stats (user_id, vocab_reviewed, vocab_correct, grammar_completed, grammar_correct)
            SELECT u.id,
                   COALESCE((SELECT SUM(w.correct_count + w.wrong_count) FROM words w WHERE w.user_id = u.id), 0),
                   COALESCE((SELECT SUM(w.correct_count) FROM words w WHERE w.user_id = u.id), 0),
                   0,
                   0
            FROM users u
        """)


if __name__ == '__main__':
    init_db()
    print("Database initialized successfully.")
