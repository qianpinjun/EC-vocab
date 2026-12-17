-- ============================================================================
-- EC Language Lab — Cloudflare D1 Production Schema
-- Migrated from Supabase Postgres + Storage to 100% Cloudflare D1
-- ============================================================================

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ec_users (
    username TEXT PRIMARY KEY,
    display_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL DEFAULT '',
    data TEXT NOT NULL DEFAULT '{}',
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ec_users_class_id
    ON ec_users (CAST(json_extract(data, '$.class_id') AS TEXT));

CREATE INDEX IF NOT EXISTS idx_ec_users_role
    ON ec_users (json_extract(data, '$.role'));

CREATE TABLE IF NOT EXISTS ec_classes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT UNIQUE NOT NULL,
    teacher_username TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ec_classes_teacher
    ON ec_classes (LOWER(teacher_username));

CREATE TABLE IF NOT EXISTS ec_announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    class_id INTEGER NOT NULL REFERENCES ec_classes(id) ON DELETE CASCADE,
    author_username TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    due_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ec_announcements_class
    ON ec_announcements (class_id, id DESC);

CREATE TABLE IF NOT EXISTS ec_login_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL,
    event_type TEXT NOT NULL DEFAULT 'login',
    ip_address TEXT NOT NULL DEFAULT '',
    device_label TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    success INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_ec_login_logs_created_at
    ON ec_login_logs (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ec_login_logs_username_lower
    ON ec_login_logs (LOWER(username));

CREATE INDEX IF NOT EXISTS idx_ec_login_logs_ip_event_time
    ON ec_login_logs (ip_address, event_type, created_at);

CREATE TABLE IF NOT EXISTS ec_security_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    ip_hash TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS ec_storage_objects (
    bucket TEXT NOT NULL,
    path TEXT NOT NULL,
    content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
    size_bytes INTEGER NOT NULL DEFAULT 0,
    chunk_count INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (bucket, path)
);

CREATE TABLE IF NOT EXISTS ec_storage_chunks (
    bucket TEXT NOT NULL,
    path TEXT NOT NULL,
    chunk_idx INTEGER NOT NULL,
    data_b64 TEXT NOT NULL,
    PRIMARY KEY (bucket, path, chunk_idx),
    FOREIGN KEY (bucket, path) REFERENCES ec_storage_objects(bucket, path) ON DELETE CASCADE
);
