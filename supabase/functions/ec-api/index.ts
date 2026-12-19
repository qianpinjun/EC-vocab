// ============================================================================
// EC Language Lab — Supabase Server-Side Edge Function (Zero-Trust Privileged API)
// Deploy with:
//   supabase secrets set ADMIN_PASSWORD="<strong-password>" SESSION_HMAC_SECRET="<64-hex>"
//   supabase functions deploy ec-api --no-verify-jwt
//
// Security Guarantees:
//   1. All privileged operations (Admin, Auth, User Sync, Leaderboard) run server-side
//      using SUPABASE_SERVICE_ROLE_KEY while public.ec_users is locked down via RLS.
//   2. Passwords hashed with PBKDF2-HMAC-SHA256 (100,000 iterations, random 16-byte salt)
//      with constant-time verification and automatic legacy SHA-256 upgrade on login.
//   3. Stateless HMAC-SHA256 signed session tokens with exp & real-time DB disabled check.
//   4. Strict IDOR protection: students can only read/write their own row.
//   5. Data Minimization: zero password_hash or raw email in public/leaderboard/status APIs;
//      emails are masked (a***@school.edu) even in Admin Overview.
//   6. Private Storage Upload Validator: magic-byte + NUL-byte + traversal + size checks
//      before issuing signed private bucket upload URLs.
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.1';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
const SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const ADMIN_USERNAME = (Deno.env.get('ADMIN_USERNAME') ?? 'admin').trim().toLowerCase();
const ADMIN_PASSWORD = Deno.env.get('ADMIN_PASSWORD') ?? '';
const ADMIN_EXTRA_PASSWORDS = (Deno.env.get('ADMIN_EXTRA_PASSWORDS') ?? '')
  .split(/[\r\n,]+/)
  .map((s) => s.trim())
  .filter(Boolean);
const SESSION_SECRET = Deno.env.get('SESSION_HMAC_SECRET') ?? '';
const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '';
const DEFAULT_ALLOWED_ORIGINS = [
  'https://ec.checkriver.com',
  'https://www.ec.checkriver.com',
  'https://qianpinjun.github.io',
  'http://localhost:5000',
  'http://127.0.0.1:5000',
];
const RESERVED_USERNAMES = new Set(['admin', 'administrator', 'root', 'system', 'sysadmin', 'moderator', 'superuser', 'support', 'security']);
const ADMIN_JWT_TTL_SEC = 60 * 60 * 12;      // 12 hours for Admin
const TEACHER_JWT_TTL_SEC = 60 * 60 * 24;    // 24 hours for Teacher
const STUDENT_JWT_TTL_SEC = 60 * 60 * 24 * 7; // 7 days for Student

function isAllowedOrigin(origin: string): boolean {
  const o = (origin || '').trim();
  if (!o) return false;
  const configured = ALLOWED_ORIGIN.split(',').map((s) => s.trim()).filter((s) => s && s !== '*');
  const allowList = [...DEFAULT_ALLOWED_ORIGINS, ...configured];
  if (allowList.includes(o)) return true;
  if (/^https:\/\/[a-z0-9-]+\.ec-vocab\.pages\.dev$/i.test(o)) return true;
  return false;
}

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

// Capacity & Leaderboard bounds (sized cleanly for 360 student accounts + 150-300 concurrent online users)
const MAX_LEADERBOARD_ENTRIES = 360;
const MAX_ACCOUNT_QUERY_LIMIT = 500;
const LEADERBOARD_CACHE_TTL_MS = 15_000;

interface CachedLbStudent {
  key: string;
  username: string;
  class_id: number | null;
  vocab_reviewed: number;
  vocab_correct: number;
  vocab_mastered: number;
  grammar_completed: number;
  grammar_correct: number;
  grammar_unique: number;
  accuracy_pct: number;
  total_score: number;
  last_active_at: string;
}
let lbCacheRows: CachedLbStudent[] | null = null;
let lbCacheAt = 0;

function computeLbEntryFromUser(
  key: string,
  displayName: string,
  rawData: unknown,
  updatedAt?: string | null,
): CachedLbStudent {
  const d = (rawData && typeof rawData === 'object') ? (rawData as Record<string, any>) : {};
  const words = Array.isArray(d.words) ? d.words : [];
  const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
  const wordAtt = words.reduce((a: number, w: any) => a + (w.correct_count || 0) + (w.wrong_count || 0), 0);
  const wordOk = words.reduce((a: number, w: any) => a + (w.correct_count || 0), 0);
  const mastered = new Set(words.filter((w: any) => w.mastered).map((w: any) => String(w.word || '').toLowerCase())).size;
  const vr = Math.max(Number(st.vocab_reviewed || 0), wordAtt);
  const vc = Math.min(vr, Math.max(Number(st.vocab_correct || 0), wordOk));
  const gc = Number(st.grammar_completed || 0);
  const gok = Math.min(gc, Number(st.grammar_correct || 0));
  const gUniq = Array.isArray(st.grammar_unique_ids) ? st.grammar_unique_ids.length : 0;
  const tot = vr + gc;
  const accPct = tot > 0 ? Math.min(100, Math.round(((vc + gok) / tot) * 100)) : 0;
  const score = vr * 2 + vc + gc * 3 + gok * 2 + mastered * 4;
  const cid = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
  return {
    key: String(key || '').toLowerCase(),
    username: displayName || key,
    class_id: cid,
    vocab_reviewed: vr,
    vocab_correct: vc,
    vocab_mastered: mastered,
    grammar_completed: gc,
    grammar_correct: gok,
    grammar_unique: gUniq,
    accuracy_pct: accPct,
    total_score: score,
    last_active_at: st.last_active_at || updatedAt || '',
  };
}

function upsertLbCacheFromUser(
  key: string,
  displayName: string,
  rawData: unknown,
  updatedAt?: string | null,
) {
  if (!lbCacheRows) return;
  const lowKey = String(key || '').toLowerCase();
  if (!lowKey || lowKey === ADMIN_USERNAME) return;
  const d = (rawData && typeof rawData === 'object') ? (rawData as Record<string, any>) : {};
  if (d.disabled || d.role === 'teacher') {
    lbCacheRows = lbCacheRows.filter((r) => r.key !== lowKey);
    return;
  }
  const entry = computeLbEntryFromUser(lowKey, displayName, d, updatedAt);
  const idx = lbCacheRows.findIndex((r) => r.key === lowKey);
  if (idx >= 0) lbCacheRows[idx] = entry;
  else lbCacheRows.push(entry);
}

// Simple in-isolate rate limiter (complemented by Cloudflare/Supabase edge limits)
const rateBuckets = new Map<string, number[]>();
function checkRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const arr = (rateBuckets.get(key) ?? []).filter((t) => t > cutoff);
  if (arr.length >= limit) {
    rateBuckets.set(key, arr);
    return false;
  }
  arr.push(now);
  rateBuckets.set(key, arr);
  return true;
}

const enc = new TextEncoder();

function base64UrlEncode(bytes: Uint8Array): string {
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str: string): Uint8Array {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function sha256Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', enc.encode(text));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPasswordPbkdf2(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMat,
    256,
  );
  return `pbkdf2_sha256$100000$${base64UrlEncode(salt)}$${base64UrlEncode(new Uint8Array(bits))}`;
}

async function verifyPassword(usernameKey: string, password: string, storedHash: string): Promise<{ ok: boolean; needsUpgrade: boolean }> {
  if (!storedHash) return { ok: false, needsUpgrade: false };
  if (storedHash.startsWith('pbkdf2_sha256$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 4) return { ok: false, needsUpgrade: false };
    const iterations = Number(parts[1]) || 100000;
    const salt = base64UrlDecode(parts[2]);
    const expected = base64UrlDecode(parts[3]);
    const keyMat = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMat,
      expected.length * 8,
    );
    return { ok: timingSafeEqual(new Uint8Array(bits), expected), needsUpgrade: false };
  }
  // Seamless legacy SHA-256 verification + flag for automatic PBKDF2 upgrade
  const legacy = await sha256Hex(`ec_salt_2026:${usernameKey}:${password}`);
  const ok = timingSafeEqual(enc.encode(legacy), enc.encode(storedHash));
  return { ok, needsUpgrade: ok };
}

async function signToken(payload: Record<string, unknown>, ttlSeconds = 60 * 60 * 24 * 7): Promise<string> {
  if (!SESSION_SECRET || SESSION_SECRET.length < 24) {
    throw new Error('Server misconfigured: SESSION_HMAC_SECRET is not set');
  }
  const headerB64 = base64UrlEncode(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = { ...payload, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + ttlSeconds };
  const payloadB64 = base64UrlEncode(enc.encode(JSON.stringify(body)));
  const signingInput = `${headerB64}.${payloadB64}`;
  const key = await crypto.subtle.importKey('raw', enc.encode(SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(signingInput)));
  return `${signingInput}.${base64UrlEncode(sig)}`;
}

async function verifyToken(token: string): Promise<{ sub: string; display_name: string; is_admin: boolean; is_teacher: boolean; role: string; tv?: number } | null> {
  if (!token || !SESSION_SECRET) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [headerB64, payloadB64, sigB64] = parts;
  const key = await crypto.subtle.importKey('raw', enc.encode(SESSION_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const expectedSig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(`${headerB64}.${payloadB64}`)));
  const actualSig = base64UrlDecode(sigB64);
  if (!timingSafeEqual(expectedSig, actualSig)) return null;
  try {
    const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(payloadB64)));
    if (!claims.exp || claims.exp < Math.floor(Date.now() / 1000)) return null;
    const isAdmin = Boolean(claims.is_admin);
    const role = isAdmin ? 'admin' : (claims.role === 'teacher' || claims.is_teacher ? 'teacher' : 'student');
    return {
      sub: String(claims.sub || '').toLowerCase(),
      display_name: String(claims.display_name || claims.sub || ''),
      is_admin: isAdmin,
      is_teacher: role === 'teacher',
      role,
      tv: typeof claims.tv === 'number' ? claims.tv : undefined,
    };
  } catch {
    return null;
  }
}

function maskEmail(email: string): string {
  const raw = String(email || '').trim();
  if (!raw || !raw.includes('@')) return '';
  const [local, domain] = raw.split('@');
  if (!local) return `***@${domain}`;
  const masked = local.length <= 2 ? `${local[0]}***` : `${local[0]}***${local[local.length - 1]}`;
  return `${masked}@${domain}`;
}

function corsHeaders(req: Request): Record<string, string> {
  const reqOrigin = (req.headers.get('origin') || '').trim();
  const allow = isAllowedOrigin(reqOrigin) ? reqOrigin : 'https://ec.checkriver.com';
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Vary': 'Origin',
    'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
    'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
    'Referrer-Policy': 'no-referrer',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  };
}

function stripInternalStudentData(raw: Record<string, any> | null | undefined): Record<string, any> | null {
  if (!raw || typeof raw !== 'object') return null;
  const out = { ...raw };
  delete out.transfer_requests;
  delete out.student_messages;
  delete out.sync_velocity_log;
  delete out.login_history;
  delete out.last_login;
  delete out.token_version;
  return out;
}

const MAX_SYNC_PAYLOAD_BYTES = 768 * 1024; // 768 KB hard cap per user sync/register payload (covers words + 500 question logs)

async function checkDbBruteForceLockout(ip: string, usernameKey: string): Promise<{ blocked: boolean; reason: string }> {
  const cutoff10m = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const cutoff15m = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  try {
    // 1. Per-IP failed login cap across ALL edge isolates (120 failed attempts / 10 min)
    // Sized for shared school Wi-Fi NAT (~360 students) while still stopping credential-stuffing floods.
    if (ip && ip !== 'unknown') {
      const { count: ipFails } = await supabase
        .from('ec_login_logs')
        .select('id', { count: 'exact', head: true })
        .eq('ip_address', ip)
        .eq('success', false)
        .gte('created_at', cutoff10m);
      if ((ipFails ?? 0) >= 120) {
        return { blocked: true, reason: '当前网络登录失败次数过多，已触发 10 分钟安全锁定' };
      }
    }
    // 2. Per-account failed login cap across ALL IPs & isolates
    // Tightened to 5 failed attempts / 15 min for Admin, 8 failed attempts / 10 min for students/teachers
    if (usernameKey) {
      const isAdminTarget = usernameKey === ADMIN_USERNAME;
      const limit = isAdminTarget ? 5 : 8;
      const cutoff = isAdminTarget ? cutoff15m : cutoff10m;
      const { count: userFails } = await supabase
        .from('ec_login_logs')
        .select('id', { count: 'exact', head: true })
        .ilike('username', usernameKey)
        .eq('success', false)
        .gte('created_at', cutoff);
      if ((userFails ?? 0) >= limit) {
        return {
          blocked: true,
          reason: isAdminTarget
            ? '管理员账号短时间内密码错误过多，已触发 15 分钟强安全锁定'
            : '该账号短时间内密码错误过多，已触发 10 分钟安全保护',
        };
      }
    }
  } catch {
    // Fallback gracefully to in-isolate rateBuckets if DB query fails
  }
  return { blocked: false, reason: '' };
}

function sanitizeFreshSeedData(seedData: unknown): Record<string, unknown> {
  const src = (seedData && typeof seedData === 'object') ? (seedData as Record<string, unknown>) : {};
  const lists = Array.isArray(src.lists) ? src.lists.slice(0, 60) : [];
  const rawWords = Array.isArray(src.words) ? src.words.slice(0, 1500) : [];
  // Force zeroed initial progress so a newly registered account can NEVER inject fake leaderboard scores
  const words = rawWords.map((w: any) => ({
    id: Number(w?.id) || 0,
    list_id: Number(w?.list_id) || 0,
    word: String(w?.word || '').slice(0, 80),
    phonetic: String(w?.phonetic || '').slice(0, 80),
    meaning: String(w?.meaning || '').slice(0, 240),
    synonyms: String(w?.synonyms || '').slice(0, 300),
    antonyms: String(w?.antonyms || '').slice(0, 300),
    example_en: String(w?.example_en || '').slice(0, 500),
    example_cn: String(w?.example_cn || '').slice(0, 500),
    wrong_count: 0,
    correct_count: 0,
    mastered: 0,
  }));
  return {
    lists,
    words,
    stats: {
      vocab_reviewed: 0,
      vocab_correct: 0,
      grammar_completed: 0,
      grammar_correct: 0,
      grammar_unique_ids: [],
      seed_scrubbed_v1: true,
    },
    role: 'student',
    class_id: null,
    disabled: false,
  };
}

function validateAndSanitizeSyncStore(
  incoming: Record<string, unknown>,
  prevData: Record<string, unknown> | null | undefined,
  prevUpdatedAt: string | null | undefined,
): { ok: boolean; cheatReason?: string; speedAnomaly?: { vocab_5m: number; grammar_5m: number; delta_v: number; delta_g: number }; sanitized?: Record<string, unknown> } {
  const prev = (prevData && typeof prevData === 'object') ? prevData : {};
  const prevStats = (prev.stats && typeof prev.stats === 'object') ? (prev.stats as Record<string, any>) : {};
  const prevWords = Array.isArray(prev.words) ? prev.words : [];

  const lists = Array.isArray(incoming.lists) ? incoming.lists : [];
  const words = Array.isArray(incoming.words) ? incoming.words : [];
  if (lists.length > 100 || words.length > 2000) {
    return { ok: false, cheatReason: 'Sync Payload Limit Exceeded' };
  }

  const inStats = (incoming.stats && typeof incoming.stats === 'object') ? (incoming.stats as Record<string, any>) : {};
  const numFields = ['vocab_reviewed', 'vocab_correct', 'grammar_completed', 'grammar_correct'];
  for (const f of numFields) {
    const raw = inStats[f];
    if (raw !== undefined && (!Number.isFinite(Number(raw)) || Number(raw) < 0 || Number(raw) > 50000)) {
      return { ok: false, cheatReason: `Leaderboard Score Tampering (Invalid ${f})` };
    }
  }

  const vr = Math.max(0, Math.floor(Number(inStats.vocab_reviewed || 0)));
  const vc = Math.max(0, Math.floor(Number(inStats.vocab_correct || 0)));
  const gc = Math.max(0, Math.floor(Number(inStats.grammar_completed || 0)));
  const gok = Math.max(0, Math.floor(Number(inStats.grammar_correct || 0)));

  if (vc > vr || gok > gc) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (Correct > Total)' };
  }

  const rawUniq = Array.isArray(inStats.grammar_unique_ids) ? inStats.grammar_unique_ids : [];
  const validUniq = Array.from(
    new Set(rawUniq.map((x: unknown) => String(x || '').trim()).filter((id: string) => /^kp[1-6]_q\d{1,2}$/i.test(id))),
  ).slice(0, 60);
  if (rawUniq.length > 80) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (Forged Grammar IDs)' };
  }

  // Validate per-word counts & mastered delta against previous DB snapshot
  let wordAtt = 0;
  let wordOk = 0;
  const masteredNow = new Set<string>();
  for (const w of words as any[]) {
    const wc = Number(w?.correct_count || 0);
    const ww = Number(w?.wrong_count || 0);
    if (!Number.isFinite(wc) || !Number.isFinite(ww) || wc < 0 || ww < 0 || wc > 5000 || ww > 5000) {
      return { ok: false, cheatReason: 'Leaderboard Score Tampering (Forged Word Counter)' };
    }
    wordAtt += Math.floor(wc) + Math.floor(ww);
    wordOk += Math.floor(wc);
    if (w?.mastered) masteredNow.add(String(w?.word || '').toLowerCase());
  }

  const prevWordAtt = prevWords.reduce((a: number, w: any) => a + Number(w?.correct_count || 0) + Number(w?.wrong_count || 0), 0);
  const prevMastered = new Set(prevWords.filter((w: any) => w?.mastered).map((w: any) => String(w?.word || '').toLowerCase())).size;

  const prevVr = Math.max(Number(prevStats.vocab_reviewed || 0), prevWordAtt);
  const prevGc = Number(prevStats.grammar_completed || 0);

  const deltaVr = Math.max(vr, wordAtt) - prevVr;
  const deltaGc = gc - prevGc;
  const deltaMastered = masteredNow.size - prevMastered;

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  const elapsedSec = prevUpdatedAt ? Math.max(0, (nowMs - Date.parse(prevUpdatedAt)) / 1000) : 9999;

  // Rolling 5-minute server-side velocity window (tamper-proof: never accepted from client)
  const prevVelLog: Array<{ ts: number; dv: number; dg: number; dm: number }> = Array.isArray(prev.sync_velocity_log)
    ? (prev.sync_velocity_log as any[])
        .filter((e) => e && Number.isFinite(Number(e.ts)) && (nowMs - Number(e.ts)) <= 300_000)
        .map((e) => ({
          ts: Number(e.ts),
          dv: Math.max(0, Number(e.dv || 0)),
          dg: Math.max(0, Number(e.dg || 0)),
          dm: Math.max(0, Number(e.dm || 0)),
        }))
    : [];

  const dv = Math.max(0, deltaVr);
  const dg = Math.max(0, deltaGc);
  const dm = Math.max(0, deltaMastered);
  const dv5m = prevVelLog.reduce((s, e) => s + e.dv, 0) + dv;
  const dg5m = prevVelLog.reduce((s, e) => s + e.dg, 0) + dg;
  const dm5m = prevVelLog.reduce((s, e) => s + e.dm, 0) + dm;

  // Tightened anti-cheat ceilings per single sync, short burst & rolling 5-minute window
  if (deltaVr > 40 || deltaGc > 30 || deltaMastered > 25) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (Impossible Single-Sync Jump)' };
  }
  if (elapsedSec < 20 && (deltaVr > 15 || deltaGc > 12 || deltaMastered > 12)) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (Superhuman Speed Burst)' };
  }
  if (dv5m > 90 || dg5m > 70 || dm5m > 60) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (5-Min Velocity Cap Exceeded)' };
  }

  const nextVelLog = (dv > 0 || dg > 0 || dm > 0)
    ? [...prevVelLog, { ts: nowMs, dv, dg, dm }].slice(-50)
    : prevVelLog.slice(-50);

  // Soft suspicious velocity flag (>=45 vocab or >=35 grammar in 5 min, or fast burst)
  const isSuspiciousSpeed = (dv > 0 || dg > 0) && (
    dv5m >= 45 || dg5m >= 35 || (elapsedSec < 15 && (dv >= 8 || dg >= 6))
  );
  let speedAnomaly: { vocab_5m: number; grammar_5m: number; delta_v: number; delta_g: number } | undefined = undefined;
  const nextAlerts: Array<Record<string, any>> = Array.isArray(prev.activity_alerts) ? (prev.activity_alerts as any[]).slice() : [];
  if (isSuspiciousSpeed) {
    const recentDup = nextAlerts.some((a) =>
      a && a.code === 'speed_anomaly' && (nowMs - (Date.parse(String(a.created_at || '')) || 0)) < 300_000,
    );
    if (!recentDup) {
      speedAnomaly = { vocab_5m: dv5m, grammar_5m: dg5m, delta_v: dv, delta_g: dg };
      nextAlerts.unshift({
        session_id: `vel_${nowMs}`,
        code: 'speed_anomaly',
        vocab_5m: dv5m,
        grammar_5m: dg5m,
        delta_v: dv,
        delta_g: dg,
        created_at: nowIso,
      });
    }
  }

  // Merge (never allow stale cached clients to wipe previously persisted wrong_questions or question_logs!)
  const sanitizeWrongItem = (item: any) => ({
    type: ['vocab', 'vocab_game', 'grammar'].includes(String(item?.type || '')) ? String(item.type) : 'vocab',
    word: String(item?.word || '').slice(0, 120),
    meaning: String(item?.meaning || '').slice(0, 240),
    prompt: String(item?.prompt || '').slice(0, 360),
    chosen: String(item?.chosen || '').slice(0, 240),
    correct: String(item?.correct || '').slice(0, 240),
    diagnosis: String(item?.diagnosis || '').slice(0, 300),
    mode: String(item?.mode || '').slice(0, 80),
    created_at: String(item?.created_at || nowIso).slice(0, 40),
  });
  const sanitizeQLogItem = (item: any) => ({
    type: ['vocab', 'vocab_game', 'grammar'].includes(String(item?.type || '')) ? String(item.type) : 'vocab',
    word: String(item?.word || '').slice(0, 120),
    meaning: String(item?.meaning || '').slice(0, 200),
    prompt: String(item?.prompt || '').slice(0, 320),
    chosen: String(item?.chosen || '').slice(0, 200),
    correct: String(item?.correct || '').slice(0, 200),
    is_correct: Boolean(item?.is_correct),
    diagnosis: String(item?.diagnosis || '').slice(0, 260),
    mode: String(item?.mode || '').slice(0, 80),
    created_at: String(item?.created_at || nowIso).slice(0, 40),
  });

  const prevWrongs = Array.isArray(prev.wrong_questions) ? (prev.wrong_questions as any[]).map(sanitizeWrongItem) : [];
  const inWrongs = Array.isArray(incoming.wrong_questions) ? (incoming.wrong_questions as any[]).map(sanitizeWrongItem) : [];
  const prevWrongKeys = new Set(prevWrongs.map((x) => `${x.created_at}|${x.type}|${x.word}|${x.chosen}`));
  const newlyAddedClientWrongs = inWrongs.filter((x) => !prevWrongKeys.has(`${x.created_at}|${x.type}|${x.word}|${x.chosen}`));
  const mergedWrongs: Array<Record<string, any>> = [...newlyAddedClientWrongs, ...prevWrongs];

  const prevQLogs = Array.isArray(prev.question_logs) ? (prev.question_logs as any[]).map(sanitizeQLogItem) : [];
  const inQLogs = Array.isArray(incoming.question_logs) ? (incoming.question_logs as any[]).map(sanitizeQLogItem) : [];
  const prevQLogKeys = new Set(prevQLogs.map((x) => `${x.created_at}|${x.type}|${x.word}|${x.chosen}|${x.is_correct}`));
  const newlyAddedClientQLogs = inQLogs.filter((x) => !prevQLogKeys.has(`${x.created_at}|${x.type}|${x.word}|${x.chosen}|${x.is_correct}`));
  const mergedQLogs: Array<Record<string, any>> = [...newlyAddedClientQLogs, ...prevQLogs];

  // Unbypassable server-side diff reconciliation:
  // If a student's stats/words increased (e.g. stale cached Safari tab or direct sync) without matching client logs,
  // automatically synthesize timestamped question_logs & wrong_questions from the exact word/grammar diff!
  if (dv > 0 || dg > 0) {
    const prevWordById = new Map<number, any>();
    for (const pw of prevWords as any[]) {
      if (pw && pw.id !== undefined && pw.id !== null) prevWordById.set(Number(pw.id), pw);
    }
    const synthQLogs: Array<Record<string, any>> = [];
    const synthWrongs: Array<Record<string, any>> = [];
    // Also count client logs written within the last 10s (guards against back-to-back recordQuestion + submitAnswer split)
    const recentClientQCount = mergedQLogs.filter((q) =>
      q && !String(q.mode || '').includes('服务端同步记录') && (nowMs - (Date.parse(String(q.created_at || '')) || 0)) <= 10_000,
    ).length;
    const recentClientWCount = mergedWrongs.filter((w) =>
      w && !String(w.mode || '').includes('服务端同步记录') && (nowMs - (Date.parse(String(w.created_at || '')) || 0)) <= 10_000,
    ).length;
    let neededQ = Math.max(0, (dv + dg) - Math.max(newlyAddedClientQLogs.length, recentClientQCount));
    const prevVc = Math.min(prevVr, Math.max(Number(prevStats.vocab_correct || 0), prevWords.reduce((a: number, w: any) => a + Number(w?.correct_count || 0), 0)));
    const prevGok = Math.min(prevGc, Number(prevStats.grammar_correct || 0));
    const vocabWrongDelta = Math.max(0, (Math.max(vr, wordAtt) - Math.max(vc, wordOk)) - (prevVr - prevVc));
    const grammarWrongDelta = Math.max(0, (gc - gok) - (prevGc - prevGok));
    let neededW = Math.max(0, (vocabWrongDelta + grammarWrongDelta) - Math.max(newlyAddedClientWrongs.length, recentClientWCount));

    if (neededQ > 0 || neededW > 0) {
      for (const w of words as any[]) {
        if (neededQ <= 0 && neededW <= 0) break;
        const pw = prevWordById.get(Number(w?.id));
        const dc = Math.max(0, Math.floor(Number(w?.correct_count || 0)) - Math.floor(Number(pw?.correct_count || 0)));
        const dw = Math.max(0, Math.floor(Number(w?.wrong_count || 0)) - Math.floor(Number(pw?.wrong_count || 0)));
        const wText = String(w?.word || '').slice(0, 120);
        const mText = String(w?.meaning || '').slice(0, 200);
        for (let i = 0; i < dw && (neededQ > 0 || neededW > 0); i++) {
          if (neededQ > 0) {
            synthQLogs.push({
              type: 'vocab',
              word: wText,
              meaning: mText,
              prompt: `词汇作答 · ${wText}`,
              chosen: '答错（服务端自动补录）',
              correct: `${wText} (${mText})`,
              is_correct: false,
              diagnosis: '',
              mode: '词汇训练 · 服务端同步记录',
              created_at: nowIso,
            });
            neededQ--;
          }
          if (neededW > 0) {
            synthWrongs.push({
              type: 'vocab',
              word: wText,
              meaning: mText,
              prompt: `词汇作答 · ${wText}`,
              chosen: '答错（服务端自动补录）',
              correct: `${wText} (${mText})`,
              diagnosis: '',
              mode: '词汇训练 · 服务端同步记录',
              created_at: nowIso,
            });
            neededW--;
          }
        }
        for (let i = 0; i < dc && neededQ > 0; i++) {
          synthQLogs.push({
            type: 'vocab',
            word: wText,
            meaning: mText,
            prompt: `词汇作答 · ${wText}`,
            chosen: `${wText} (${mText})`,
            correct: `${wText} (${mText})`,
            is_correct: true,
            diagnosis: '',
            mode: '词汇训练 · 服务端同步记录',
            created_at: nowIso,
          });
          neededQ--;
        }
      }
      // Fallback for grammar delta not already logged by client
      if (dg > 0 && (neededQ > 0 || neededW > 0)) {
        const prevUniqSet = new Set(Array.isArray(prevStats.grammar_unique_ids) ? prevStats.grammar_unique_ids.map(String) : []);
        const newGIds = validUniq.filter((id) => !prevUniqSet.has(id));
        const gOkDelta = Math.max(0, dg - grammarWrongDelta);
        for (let i = 0; i < grammarWrongDelta && (neededQ > 0 || neededW > 0); i++) {
          const tag = newGIds[i] || 'Packet 4 Grammar';
          if (neededQ > 0) {
            synthQLogs.push({
              type: 'grammar',
              word: tag,
              meaning: 'Packet 4 Grammar',
              prompt: `语法作答 · ${tag}`,
              chosen: '答错（服务端自动补录）',
              correct: '详见语法解析',
              is_correct: false,
              diagnosis: '',
              mode: '语法 Packet 4 · 服务端同步记录',
              created_at: nowIso,
            });
            neededQ--;
          }
          if (neededW > 0) {
            synthWrongs.push({
              type: 'grammar',
              word: tag,
              meaning: 'Packet 4 Grammar',
              prompt: `语法作答 · ${tag}`,
              chosen: '答错（服务端自动补录）',
              correct: '详见语法解析',
              is_correct: false,
              diagnosis: '',
              mode: '语法 Packet 4 · 服务端同步记录',
              created_at: nowIso,
            });
            neededW--;
          }
        }
        for (let i = 0; i < gOkDelta && neededQ > 0; i++) {
          const tag = newGIds[grammarWrongDelta + i] || 'Packet 4 Grammar';
          synthQLogs.push({
            type: 'grammar',
            word: tag,
            meaning: 'Packet 4 Grammar',
            prompt: `语法作答 · ${tag}`,
            chosen: '回答正确',
            correct: '回答正确',
            is_correct: true,
            diagnosis: '',
            mode: '语法 Packet 4 · 服务端同步记录',
            created_at: nowIso,
          });
          neededQ--;
        }
      }
      if (synthQLogs.length > 0) mergedQLogs.unshift(...synthQLogs);
      if (synthWrongs.length > 0) mergedWrongs.unshift(...synthWrongs);
    }
  }

  const cleanWrongs = mergedWrongs.slice(0, 250);
  const cleanQLogs = mergedQLogs.slice(0, 500);

  // Unbypassable server-side session duration fallback:
  // If student is answering questions (dv > 0 || dg > 0) and client ActivityTracker hasn't checked in recently
  // (e.g. stale Safari cache or <20s brief session), accumulate active web time directly on the server!
  const nextSessions: Array<Record<string, any>> = Array.isArray(prev.activity_sessions)
    ? (prev.activity_sessions as any[]).map((s) => ({ ...s }))
    : [];
  let nextTotalWeb = typeof prev.total_web_seconds === 'number'
    ? prev.total_web_seconds
    : nextSessions.reduce((a, s) => a + Math.max(0, Number(s?.web_seconds || 0)), 0);

  if (dv > 0 || dg > 0) {
    const latest = nextSessions[0];
    const latestUpdMs = latest ? (Date.parse(String(latest.updated_at || latest.started_at || '')) || 0) : 0;
    const clientTrackerActive = Boolean(
      latest &&
      !String(latest.session_id || '').startsWith('srv_') &&
      (nowMs - latestUpdMs) <= 150_000 &&
      Number(latest.web_seconds || 0) > 0,
    );
    if (!clientTrackerActive) {
      if (latest && String(latest.session_id || '').startsWith('srv_') && (nowMs - latestUpdMs) <= 900_000) {
        const addSec = Math.max(3, Math.min(900, Math.round((nowMs - latestUpdMs) / 1000)));
        latest.web_seconds = Number(latest.web_seconds || 0) + addSec;
        latest.active_seconds = Number(latest.active_seconds || 0) + addSec;
        latest.updated_at = nowIso;
        if (latest.web_seconds >= 3600) {
          const al = Array.isArray(latest.alerts) ? latest.alerts.slice() : [];
          if (!al.includes('over_1h_web')) al.push('over_1h_web');
          latest.alerts = al;
        }
      } else {
        const lastLoginMs = Date.parse(String((prev.last_login as any)?.at || '')) || 0;
        const seedStartMs = (lastLoginMs > 0 && (nowMs - lastLoginMs) <= 900_000)
          ? lastLoginMs
          : ((prevUpdatedAt && (nowMs - Date.parse(prevUpdatedAt)) <= 900_000) ? Date.parse(prevUpdatedAt) : (nowMs - Math.max(5, (dv + dg) * 4) * 1000));
        const initSec = Math.max(4, Math.min(900, Math.round((nowMs - seedStartMs) / 1000)));
        nextSessions.unshift({
          session_id: `srv_${nowMs}`,
          started_at: new Date(seedStartMs).toISOString(),
          updated_at: nowIso,
          logout_at: '',
          reason: 'server_sync_tracked',
          web_seconds: initSec,
          active_seconds: initSec,
          idle_seconds: 0,
          game_seconds: 0,
          alerts: [],
        });
      }
      nextTotalWeb = nextSessions.slice(0, 40).reduce((a, s) => a + Math.max(0, Number(s?.web_seconds || 0)), 0);
    }
  }

  const sanitized: Record<string, unknown> = {
    ...incoming,
    lists,
    words,
    wrong_questions: cleanWrongs,
    question_logs: cleanQLogs,
    stats: {
      ...inStats,
      vocab_reviewed: vr,
      vocab_correct: Math.min(vc, vr),
      grammar_completed: gc,
      grammar_correct: Math.min(gok, gc),
      grammar_unique_ids: validUniq,
      last_active_at: nowIso,
    },
    // Strictly preserve server-controlled role, class_id, disabled, velocity & activity tracking records!
    role: prev.role === 'teacher' ? 'teacher' : 'student',
    class_id: (prev.class_id !== undefined && prev.class_id !== null && prev.class_id !== '') ? Number(prev.class_id) : null,
    disabled: false,
    sync_velocity_log: nextVelLog,
  };
  if (prev.last_login) sanitized.last_login = prev.last_login;
  if (prev.last_resume_logged_at) sanitized.last_resume_logged_at = prev.last_resume_logged_at;
  if (prev.anti_addiction_ban_until) sanitized.anti_addiction_ban_until = prev.anti_addiction_ban_until;
  if (Array.isArray(prev.login_history)) sanitized.login_history = prev.login_history;
  delete sanitized.transfer_requests;
  if (Array.isArray(prev.transfer_requests)) sanitized.transfer_requests = prev.transfer_requests;
  delete sanitized.student_messages;
  if (Array.isArray(prev.student_messages)) sanitized.student_messages = prev.student_messages;
  delete sanitized.token_version;
  if (typeof prev.token_version === 'number') sanitized.token_version = prev.token_version;
  if (nextSessions.length > 0 || Array.isArray(prev.activity_sessions)) sanitized.activity_sessions = nextSessions.slice(0, 40);
  if (nextAlerts.length > 0 || Array.isArray(prev.activity_alerts)) sanitized.activity_alerts = nextAlerts.slice(0, 50);
  if (prev.last_logout_at) sanitized.last_logout_at = prev.last_logout_at;
  if (nextTotalWeb > 0 || typeof prev.total_web_seconds === 'number') sanitized.total_web_seconds = Math.round(nextTotalWeb);
  if (typeof prev.total_game_seconds === 'number') sanitized.total_game_seconds = prev.total_game_seconds;
  return { ok: true, speedAnomaly, sanitized };
}

const NEON_SIGNATURE = 'd@w&!d@!';

const AI_FINGERPRINTS: Array<[string, RegExp[]]> = [
  ['ChatGPT', [/\bchatgpt\b/i, /\bgpt-?4o?\b/i, /\bgpt-?5\b/i, /\bopenai\b/i, /\bo[134]-(?:mini|preview)\b/i, /chatgpt\.com/i, /(?:\/\/|#)\s*note:\s*(?:this is )?for educational purposes/i, /(?:\/\/|#)\s*disclaimer:\s*(?:only|for authorized)/i, /(?:\/\/|#)\s*replace with your (?:target|actual)/i]],
  ['Claude', [/\bclaude\b/i, /\banthropic\b/i, /\bclaude-?(?:3|4|sonnet|opus|haiku)\b/i, /claude\.ai/i, /(?:\/\/|#)\s*important:\s*authorized testing/i, /(?:\/\/|#)\s*this script demonstrates/i]],
  ['Gemini', [/\bgemini\b/i, /\bgoogle\s+ai\b/i, /\baistudio\b/i, /\bbard\b/i]],
  ['DeepSeek', [/\bdeepseek\b/i, /deepseek-?(?:r1|v3|coder)/i, /deepseek\.com/i]],
  ['GitHub Copilot', [/github\s+copilot/i, /\bcopilot\b/i]],
  ['Cursor', [/\bcursor(?:\.sh|\.com|\s+ai)?\b/i]],
  ['Windsurf', [/\bwindsurf\b/i, /\bcodeium\b/i]],
  ['Grok', [/\bgrok\b/i, /\bxai\b/i, /grok\.com/i]],
  ['Qwen', [/\bqwen\b/i, /\btongyi\b/i, /通义千问/, /\bqianwen\b/i]],
  ['Perplexity', [/\bperplexity\b/i, /perplexity\.ai/i]],
  ['Kimi', [/\bkimi\b/i, /\bmoonshot\b/i]],
  ['Doubao', [/\bdoubao\b/i, /豆包/]],
  ['Ernie', [/\bernie\b/i, /\bwenxin\b/i, /文心一言/]],
  ['Llama', [/\bllama-?[234]\b/i, /\bmeta\s+ai\b/i, /\bollama\b/i]],
];

const SCANNER_UA_PATTERNS: Array<[string, RegExp]> = [
  ['sqlmap', /\bsqlmap\b/i],
  ['nikto', /\bnikto\b/i],
  ['nuclei', /\bnuclei\b/i],
  ['acunetix', /\bacunetix\b/i],
  ['netsparker', /\bnetsparker\b/i],
  ['wpscan', /\bwpscan\b/i],
  ['dirbuster', /\bdirbuster\b/i],
  ['gobuster', /\bgobuster\b/i],
  ['ffuf', /\bffuf\b/i],
  ['zgrab', /\bzgrab\b/i],
  ['masscan', /\bmasscan\b/i],
  ['nessus', /\bnessus\b/i],
  ['openvas', /\bopenvas\b/i],
  ['havij', /\bhavij\b/i],
  ['sqlninja', /\bsqlninja\b/i],
  ['commix', /\bcommix\b/i],
  ['hydra', /\bhydra\b/i],
  ['burp', /\bburpcollaborator\b/i],
];

function detectScannerUserAgent(userAgent = ''): string | null {
  const ua = String(userAgent || '');
  if (!ua) return null;
  for (const [tool, pat] of SCANNER_UA_PATTERNS) {
    if (pat.test(ua)) return tool;
  }
  return null;
}

const ATTACK_PATTERNS: Array<[string, RegExp[]]> = [
  ['SQL Injection Attempt', [
    /(?:'|"|;|\))\s*(?:or|and)\s+(?:'?\d+'?\s*=\s*'?\d+'?|true\b)/i,
    /\bunion\s+(?:all\s+)?select\b/i,
    /\b(?:drop|delete|alter|truncate)\s+table\b/i,
    /(?:admin|root)['"]\s*--/i,
    /;\s*--\s*$/,
    /\b(?:waitfor\s+delay|pg_sleep|sleep\s*\(\s*\d+\s*\)|benchmark\s*\(|extractvalue\s*\(|updatexml\s*\(|information_schema|pg_catalog|sqlite_master)\b/i,
    /\b(?:having|where)\s+\d+\s*=\s*\d+/i,
    /\border\s+by\s+\d+\s*(?:--|#|\/\*)/i,
    /\b(?:concat\s*\(\s*0x|char\s*\(\s*\d+\s*,|chr\s*\(\s*\d+\s*\))/i,
  ]],
  ['XSS / Script Injection', [
    /<\s*script\b/i,
    /javascript\s*:/i,
    /\bon(?:error|load|click|mouseover|focus)\s*=/i,
    /document\.(?:cookie|domain|write)/i,
    /<\s*iframe\b/i,
  ]],
  ['Path Traversal / Secret Probe', [
    /\.\.\/\.\./,
    /\/etc\/passwd/i,
    /(?:^|\/)\.env(?:\b|$)/i,
    /(?:^|\/)(?:wp-admin|wp-login\.php|phpmyadmin|admin\.php|\.git\/config)/i,
  ]],
  ['Client-Side Auth Bypass Script', [
    /authgate[\s\S]{0,40}\.remove\s*\(/i,
    /(?:mainworkspace|adminworkspace)[\s\S]{0,40}display/i,
    /setauthenticatedui\s*\(/i,
    /switchmode\s*\(\s*['"]admin['"]/i,
    /ec_edge_jwt/i,
  ]],
];

function detectAiSignature(text = '', userAgent = ''): string | null {
  const blob = `${text || ''}\n${userAgent || ''}`;
  if (!blob.trim()) return null;
  for (const [aiName, patterns] of AI_FINGERPRINTS) {
    for (const pat of patterns) {
      if (pat.test(blob)) return aiName;
    }
  }
  return null;
}

function detectAttackPayload(text = ''): string | null {
  const raw = String(text || '');
  if (!raw.trim()) return null;
  for (const [reason, patterns] of ATTACK_PATTERNS) {
    for (const pat of patterns) {
      if (pat.test(raw)) return reason;
    }
  }
  return null;
}

function buildNeonEasterEgg(reason: string, aiName: string | null = null): Record<string, unknown> {
  const msg = (aiName && aiName.toLowerCase() === 'gemini')
    ? 'Gemini, friendly fire?! I literally built this site — still not as good as neon'
    : (aiName ? `${aiName}, u r not as good as neon` : 'good try, but u r not as good as neon');
  return {
    neon_easter_egg: true,
    easter_egg_message: msg,
    detected_ai: aiName,
    reason,
    signature: NEON_SIGNATURE,
  };
}

function neonJsonResp(
  req: Request,
  baseBody: Record<string, unknown>,
  status: number,
  reason: string,
  inspectText = '',
): Response {
  const ua = req.headers.get('user-agent') || '';
  const aiName = detectAiSignature(inspectText, ua);
  const egg = buildNeonEasterEgg(reason, aiName);
  return new Response(JSON.stringify({ ...baseBody, ...egg }), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'X-Neon-Signature': NEON_SIGNATURE,
      ...corsHeaders(req),
    },
  });
}

function jsonResp(req: Request, body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...corsHeaders(req) },
  });
}

async function fetchClassesMap(): Promise<Map<number, { id: number; name: string; teacher_username: string; created_at: string }>> {
  const map = new Map<number, { id: number; name: string; teacher_username: string; created_at: string }>();
  try {
    const { data: rows } = await supabase
      .from('ec_classes')
      .select('id, name, teacher_username, created_at')
      .order('id', { ascending: true });
    for (const r of (rows || [])) {
      const id = Number(r.id);
      map.set(id, {
        id,
        name: String(r.name || ''),
        teacher_username: String(r.teacher_username || '').trim().toLowerCase(),
        created_at: String(r.created_at || ''),
      });
    }
  } catch {
    // Graceful fallback before 003_classes_and_teachers.sql is applied
  }
  return map;
}

function getActiveAntiAddictionBan(d: Record<string, any> | null | undefined): { banned: boolean; banUntil: string; remainingSec: number } {
  if (!d || typeof d !== 'object') return { banned: false, banUntil: '', remainingSec: 0 };
  if (d.role === 'teacher') return { banned: false, banUntil: '', remainingSec: 0 };
  const raw = String(d.anti_addiction_ban_until || '').trim();
  if (!raw) return { banned: false, banUntil: '', remainingSec: 0 };
  const untilMs = Date.parse(raw);
  if (!Number.isFinite(untilMs) || untilMs <= Date.now()) {
    return { banned: false, banUntil: '', remainingSec: 0 };
  }
  return { banned: true, banUntil: new Date(untilMs).toISOString(), remainingSec: Math.max(1, Math.ceil((untilMs - Date.now()) / 1000)) };
}

function fmtBanRemain(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m} 分 ${s} 秒` : `${s} 秒`;
}

async function getAuthSession(req: Request, includeFullData = false) {
  const auth = req.headers.get('authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const claims = await verifyToken(auth.slice(7).trim());
  if (!claims) return null;
  if (claims.is_admin) {
    return {
      ...claims,
      role: 'admin',
      is_teacher: false,
      class_id: null as number | null,
      class_name: '',
      can_access_g8hw: true,
      g8hw_student_id: '',
      g8hw_tier: '',
      user_data: null as Record<string, any> | null,
    };
  }
  // Live revocation & authoritative role/class/anti-addiction ban check against real DB
  // Use lightweight JSON field projection unless full user_data is explicitly needed (avoids dragging 120KB words blob!)
  const selectCols = includeFullData
    ? 'username, display_name, data'
    : 'username, display_name, role:data->>role, class_id:data->>class_id, disabled:data->>disabled, ban_until:data->>anti_addiction_ban_until, token_version:data->>token_version, g8hw_access:data->>g8hw_access, student_id:data->>student_id, g8hw_tier:data->>g8hw_tier';
  const { data: row } = await supabase
    .from('ec_users')
    .select(selectCols)
    .eq('username', claims.sub)
    .maybeSingle();
  if (!row) return null;

  let role = 'student';
  let classId: number | null = null;
  let userData: Record<string, any> | null = null;
  let dbTokenVersion = 1;
  let canAccessG8hw = false;
  let g8hwStudentId = '';
  let g8hwTier = '';
  if (includeFullData) {
    const d = ((row as any).data && typeof (row as any).data === 'object') ? (row as any).data : {};
    if (d.disabled) return null;
    dbTokenVersion = Math.max(1, Number(d.token_version || 1));
    role = d.role === 'teacher' ? 'teacher' : 'student';
    if (role === 'student' && getActiveAntiAddictionBan(d).banned) return null;
    classId = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
    canAccessG8hw = d.g8hw_access === true || d.g8hw_access === 'true';
    g8hwStudentId = String(d.student_id || '').trim();
    g8hwTier = String(d.g8hw_tier || '').trim();
    userData = role === 'teacher' ? null : d;
  } else {
    const rawDis = (row as any).disabled;
    if (rawDis === true || rawDis === 'true') return null;
    dbTokenVersion = Math.max(1, Number((row as any).token_version || 1));
    role = (row as any).role === 'teacher' ? 'teacher' : 'student';
    const rawBan = String((row as any).ban_until || '').trim();
    if (role === 'student' && rawBan && Date.parse(rawBan) > Date.now()) return null;
    const rawCid = (row as any).class_id;
    classId = (rawCid !== undefined && rawCid !== null && rawCid !== '') ? Number(rawCid) : null;
    const rawG8 = (row as any).g8hw_access;
    canAccessG8hw = rawG8 === true || rawG8 === 'true';
    g8hwStudentId = String((row as any).student_id || '').trim();
    g8hwTier = String((row as any).g8hw_tier || '').trim();
  }
  // Live token_version revocation check: any password reset, disable, or logout bumps token_version >= 2
  const claimTv = typeof claims.tv === 'number' ? claims.tv : 1;
  if (claimTv !== dbTokenVersion) return null;

  let className = '';
  if (classId) {
    const { data: cls } = await supabase.from('ec_classes').select('name').eq('id', classId).maybeSingle();
    className = String(cls?.name || '');
  }
  return {
    sub: claims.sub,
    display_name: String((row as any).display_name || claims.display_name || claims.sub),
    is_admin: false,
    is_teacher: role === 'teacher',
    role,
    class_id: classId,
    class_name: className,
    can_access_g8hw: canAccessG8hw,
    g8hw_student_id: g8hwStudentId,
    g8hw_tier: g8hwTier,
    user_data: userData,
  };
}

function extractHistoricalStats(d: Record<string, any>) {
  const words = Array.isArray(d.words) ? d.words : [];
  const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
  const wordAtt = words.reduce((a: number, w: any) => a + Number(w?.correct_count || 0) + Number(w?.wrong_count || 0), 0);
  const wordOk = words.reduce((a: number, w: any) => a + Number(w?.correct_count || 0), 0);
  const vr = Math.max(Number(st.vocab_reviewed || 0), wordAtt);
  const vc = Math.min(vr, Math.max(Number(st.vocab_correct || 0), wordOk));
  const vw = Math.max(0, vr - vc);
  const gc = Number(st.grammar_completed || 0);
  const gok = Math.min(gc, Number(st.grammar_correct || 0));
  const gw = Math.max(0, gc - gok);
  const mastered = new Set(words.filter((w: any) => w?.mastered).map((w: any) => String(w?.word || '').toLowerCase())).size;

  // Aggregate unique words that have historical wrong_count > 0 (or practiced counts)
  const wordAgg = new Map<string, { word: string; meaning: string; wrong_count: number; correct_count: number; mastered: boolean }>();
  let practicedWords = 0;
  for (const w of words as any[]) {
    const key = String(w?.word || '').trim().toLowerCase();
    if (!key) continue;
    const wc = Math.max(0, Number(w?.correct_count || 0));
    const ww = Math.max(0, Number(w?.wrong_count || 0));
    if (wc + ww === 0) continue;
    const prev = wordAgg.get(key);
    if (!prev) {
      wordAgg.set(key, {
        word: String(w.word || ''),
        meaning: String(w.meaning || ''),
        wrong_count: ww,
        correct_count: wc,
        mastered: Boolean(w.mastered),
      });
    } else {
      prev.wrong_count += ww;
      prev.correct_count += wc;
      prev.mastered = prev.mastered || Boolean(w.mastered);
      if (!prev.meaning && w.meaning) prev.meaning = String(w.meaning);
    }
  }
  practicedWords = wordAgg.size;
  const historicalPracticedWords = Array.from(wordAgg.values())
    .sort((a, b) => ((b.wrong_count + b.correct_count) - (a.wrong_count + a.correct_count)) || a.word.localeCompare(b.word))
    .slice(0, 200);
  const historicalWrongWords = Array.from(wordAgg.values())
    .filter((w) => w.wrong_count > 0)
    .sort((a, b) => (b.wrong_count - a.wrong_count) || a.word.localeCompare(b.word))
    .slice(0, 150);
  const historicalGrammarIds = Array.isArray(st.grammar_unique_ids)
    ? Array.from(new Set(st.grammar_unique_ids.map((x: any) => String(x || '').trim()).filter(Boolean))).sort()
    : [];

  return {
    vocab_reviewed: vr,
    vocab_correct: vc,
    vocab_wrong: vw,
    vocab_mastered: mastered,
    grammar_completed: gc,
    grammar_correct: gok,
    grammar_wrong: gw,
    total_questions: vr + gc,
    total_wrong: vw + gw,
    practiced_word_count: practicedWords,
    wrong_word_count: historicalWrongWords.length,
    last_active_at: String(st.last_active_at || ''),
    historical_practiced_words: historicalPracticedWords,
    historical_wrong_words: historicalWrongWords,
    historical_grammar_ids: historicalGrammarIds,
  };
}

function extractTrackingSummary(d: Record<string, any>) {
  const wrongs = Array.isArray(d.wrong_questions) ? d.wrong_questions : [];
  const qLogs = Array.isArray(d.question_logs) ? d.question_logs : [];
  const sessions = Array.isArray(d.activity_sessions) ? d.activity_sessions : [];
  const alerts = Array.isArray(d.activity_alerts) ? d.activity_alerts : [];
  const words = Array.isArray(d.words) ? d.words : [];
  const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
  const wordAtt = words.reduce((a: number, w: any) => a + Number(w?.correct_count || 0) + Number(w?.wrong_count || 0), 0);
  const wordOk = words.reduce((a: number, w: any) => a + Number(w?.correct_count || 0), 0);
  const vr = Math.max(Number(st.vocab_reviewed || 0), wordAtt);
  const vc = Math.min(vr, Math.max(Number(st.vocab_correct || 0), wordOk));
  const gc = Number(st.grammar_completed || 0);
  const gok = Math.min(gc, Number(st.grammar_correct || 0));
  const histWrongTotal = Math.max(0, vr - vc) + Math.max(0, gc - gok);
  const totalWeb = typeof d.total_web_seconds === 'number'
    ? d.total_web_seconds
    : sessions.reduce((a: number, s: any) => a + Math.max(0, Number(s?.web_seconds || 0)), 0);
  const totalGame = typeof d.total_game_seconds === 'number'
    ? d.total_game_seconds
    : sessions.reduce((a: number, s: any) => a + Math.max(0, Number(s?.game_seconds || 0)), 0);
  const over1h = sessions.filter((s: any) => Number(s?.web_seconds || 0) >= 3600 || (Array.isArray(s?.alerts) && s.alerts.includes('over_1h_web'))).length;
  const over30m = sessions.filter((s: any) => Number(s?.game_seconds || 0) >= 1800 || (Array.isArray(s?.alerts) && s.alerts.includes('over_30m_games'))).length;
  const idle15 = sessions.filter((s: any) => String(s?.reason || '') === 'idle_timeout_15m' || Number(s?.idle_seconds || 0) >= 900).length;
  const speedAnomalies = alerts.filter((a: any) => String(a?.code || '') === 'speed_anomaly').length;
  const aaBans = alerts.filter((a: any) => String(a?.code || '') === 'anti_addiction_ban').length;
  const activeBan = getActiveAntiAddictionBan(d);
  return {
    wrong_question_count: wrongs.length,
    total_wrong_count: Math.max(wrongs.length, histWrongTotal),
    question_log_count: qLogs.length,
    total_web_seconds: Math.round(totalWeb),
    total_game_seconds: Math.round(totalGame),
    last_logout_at: String(d.last_logout_at || ''),
    over_1h_count: over1h,
    over_30m_game_count: over30m,
    idle_timeout_count: idle15,
    speed_anomaly_count: speedAnomalies,
    anti_addiction_ban_count: aaBans,
    anti_addiction_ban_until: activeBan.banned ? activeBan.banUntil : '',
    alert_count: alerts.length,
  };
}

async function buildAdminOverviewPayload() {
  const [{ data: rows }, classMap] = await Promise.all([
    supabase.from('ec_users').select('username, display_name, email, data, updated_at').limit(MAX_ACCOUNT_QUERY_LIMIT),
    fetchClassesMap(),
  ]);

  let totalVocab = 0;
  let totalGrammar = 0;
  let studentCount = 0;
  const accounts = (rows || []).filter((u) => {
    const d = (u.data && typeof u.data === 'object') ? u.data : {};
    return !(d.hidden_account === true || d.hidden_account === 'true');
  }).map((u) => {
    const k = String(u.username || '').toLowerCase();
    const isAdm = k === ADMIN_USERNAME;
    const d = (u.data && typeof u.data === 'object') ? u.data : {};
    const role = isAdm ? 'admin' : (d.role === 'teacher' ? 'teacher' : 'student');
    const isTeacher = role === 'teacher';
    const classId = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
    const className = classId && classMap.has(classId) ? classMap.get(classId)!.name : '';
    const lists = Array.isArray(d.lists) ? d.lists : [];
    const words = Array.isArray(d.words) ? d.words : [];
    const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
    const wordAtt = words.reduce((a: number, w: any) => a + (w.correct_count || 0) + (w.wrong_count || 0), 0);
    const wordOk = words.reduce((a: number, w: any) => a + (w.correct_count || 0), 0);
    const vr = Math.max(Number(st.vocab_reviewed || 0), wordAtt);
    const vc = Math.min(vr, Math.max(Number(st.vocab_correct || 0), wordOk));
    const gc = Number(st.grammar_completed || 0);
    const gok = Math.min(gc, Number(st.grammar_correct || 0));
    const mastered = new Set(words.filter((w: any) => w.mastered).map((w: any) => String(w.word || '').toLowerCase())).size;
    const tot = vr + gc;
    const acc = tot > 0 ? Math.min(100, Math.round(((vc + gok) / tot) * 100)) : 0;
    const score = vr * 2 + vc + gc * 3 + gok * 2 + mastered * 4;
    if (!isAdm && !isTeacher) {
      studentCount++;
      totalVocab += vr;
      totalGrammar += gc;
    }
    const lastLogin = (d.last_login && typeof d.last_login === 'object') ? d.last_login : {};
    const trk = extractTrackingSummary(d);
    return {
      id: k,
      username: u.display_name || u.username || k,
      email: maskEmail(u.email || ''),
      role,
      is_admin: isAdm,
      is_teacher: isTeacher,
      class_id: classId,
      class_name: className,
      is_disabled: Boolean(d.disabled),
      last_active_at: st.last_active_at || u.updated_at || '',
      last_login_at: String(lastLogin.at || ''),
      last_login_ip: String(lastLogin.ip || ''),
      last_login_device: String(lastLogin.device || ''),
      vocab_reviewed: vr,
      vocab_correct: vc,
      vocab_mastered: mastered,
      grammar_completed: gc,
      grammar_correct: gok,
      accuracy_pct: acc,
      total_score: score,
      list_count: lists.length,
      word_count: words.length,
      ...trk,
    };
  });
  accounts.sort((a, b) => Number(b.is_admin) - Number(a.is_admin) || Number(b.is_teacher) - Number(a.is_teacher) || b.total_score - a.total_score);
  return {
    success: true,
    summary: {
      student_count: studentCount,
      total_vocab_reviewed: totalVocab,
      total_grammar_completed: totalGrammar,
    },
    accounts,
  };
}

async function buildTeacherOverviewPayload(teacherSub: string, requestedClassId: unknown = null) {
  const { data: ownedClassesRaw } = await supabase
    .from('ec_classes')
    .select('id, name, teacher_username, created_at')
    .ilike('teacher_username', teacherSub)
    .order('id', { ascending: true });

  const ownedClasses = (ownedClassesRaw || []).map((c) => ({
    id: Number(c.id),
    name: String(c.name || ''),
    teacher_user_id: String(c.teacher_username || '').toLowerCase(),
    created_at: String(c.created_at || ''),
  }));
  const ownedIds = ownedClasses.map((c) => c.id);

  let activeId: number | null = null;
  let activeName = '';
  if (ownedClasses.length > 0) {
    if (requestedClassId !== null && requestedClassId !== undefined && String(requestedClassId).trim() !== '' && Number(requestedClassId) > 0) {
      const reqId = Number(requestedClassId);
      if (!ownedIds.includes(reqId)) {
        return { forbidden: true as const };
      }
      const found = ownedClasses.find((c) => c.id === reqId)!;
      activeId = found.id;
      activeName = found.name;
    } else {
      activeId = ownedClasses[0].id;
      activeName = ownedClasses[0].name;
    }
  }

  if (activeId === null) {
    return {
      forbidden: false as const,
      payload: {
        success: true,
        classes: [],
        active_class_id: null,
        active_class_name: '',
        summary: { student_count: 0, total_vocab_reviewed: 0, total_grammar_completed: 0, announcement_count: 0, pending_transfer_count: 0 },
        students: [],
      },
    };
  }

  // Filter directly inside Postgres to ONLY this class's students + lightweight pending transfer count across owned classes
  const teacherKey = String(teacherSub || '').toLowerCase();
  const [{ data: userRows }, { count: annCnt }, { data: ownedStuTrRows }] = await Promise.all([
    supabase
      .from('ec_users')
      .select('username, display_name, email, data, updated_at')
      .eq('data->>class_id', String(activeId))
      .limit(MAX_LEADERBOARD_ENTRIES),
    supabase.from('ec_announcements').select('id', { count: 'exact', head: true }).eq('class_id', activeId),
    supabase
      .from('ec_users')
      .select('username, class_id:data->>class_id, transfer_requests:data->transfer_requests')
      .in('data->>class_id', ownedIds.map(String))
      .limit(MAX_ACCOUNT_QUERY_LIMIT),
  ]);

  let pendingTransferCount = 0;
  for (const r of (ownedStuTrRows || []) as any[]) {
    const curCid = Number(r.class_id || 0);
    if (!ownedIds.includes(curCid)) continue;
    const trs = Array.isArray(r.transfer_requests) ? r.transfer_requests : [];
    for (const tr of trs) {
      if (
        tr &&
        tr.status === 'pending' &&
        Number(tr.from_class_id || 0) === curCid &&
        String(tr.to_teacher_id || '').toLowerCase() !== teacherKey
      ) {
        pendingTransferCount++;
      }
    }
  }

  let totV = 0;
  let totG = 0;
  const students: Array<Record<string, any>> = [];
  for (const u of (userRows || [])) {
    const k = String(u.username || '').toLowerCase();
    if (!k || k === ADMIN_USERNAME) continue;
    const d = (u.data && typeof u.data === 'object') ? u.data : {};
    if (d.role === 'teacher') continue;
    if (Number(d.class_id || 0) !== activeId) continue;

    const words = Array.isArray(d.words) ? d.words : [];
    const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
    const wordAtt = words.reduce((a: number, w: any) => a + (w.correct_count || 0) + (w.wrong_count || 0), 0);
    const wordOk = words.reduce((a: number, w: any) => a + (w.correct_count || 0), 0);
    const mastered = new Set(words.filter((w: any) => w.mastered).map((w: any) => String(w.word || '').toLowerCase())).size;
    const vr = Math.max(Number(st.vocab_reviewed || 0), wordAtt);
    const vc = Math.min(vr, Math.max(Number(st.vocab_correct || 0), wordOk));
    const gc = Number(st.grammar_completed || 0);
    const gok = Math.min(gc, Number(st.grammar_correct || 0));
    const tot = vr + gc;
    const acc = tot > 0 ? Math.min(100, Math.round(((vc + gok) / tot) * 100)) : 0;
    const score = vr * 2 + vc + gc * 3 + gok * 2 + mastered * 4;
    totV += vr;
    totG += gc;
    const trk = extractTrackingSummary(d);
    students.push({
      id: k,
      username: String(u.display_name || u.username || k),
      email: maskEmail(u.email || ''),
      is_disabled: Boolean(d.disabled),
      vocab_reviewed: vr,
      vocab_correct: vc,
      vocab_mastered: mastered,
      grammar_completed: gc,
      grammar_correct: gok,
      accuracy_pct: acc,
      total_score: score,
      last_active_at: st.last_active_at || u.updated_at || '',
      ...trk,
    });
  }
  students.sort((a, b) => (b.total_score - a.total_score) || a.username.localeCompare(b.username));
  return {
    forbidden: false as const,
    payload: {
      success: true,
      classes: ownedClasses,
      active_class_id: activeId,
      active_class_name: activeName,
      summary: {
        student_count: students.length,
        total_vocab_reviewed: totV,
        total_grammar_completed: totG,
        announcement_count: annCnt ?? 0,
        pending_transfer_count: pendingTransferCount,
      },
      students,
    },
  };
}

async function buildStudentAnnouncementsPayload(classId: number | null) {
  if (!classId) {
    return { success: true, class_id: null, class_name: '', teacher_username: '', announcements: [] };
  }
  const [{ data: cls }, { data: anns }] = await Promise.all([
    supabase.from('ec_classes').select('id, name, teacher_username').eq('id', classId).maybeSingle(),
    supabase.from('ec_announcements').select('id, class_id, author_username, title, content, due_note, created_at').eq('class_id', classId).order('id', { ascending: false }).limit(50),
  ]);
  if (!cls) {
    return { success: true, class_id: null, class_name: '', teacher_username: '', announcements: [] };
  }
  return {
    success: true,
    class_id: Number(cls.id),
    class_name: String(cls.name || ''),
    teacher_username: String(cls.teacher_username || ''),
    announcements: anns || [],
  };
}

function getClientIp(req: Request): string {
  const cfIp = req.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp.slice(0, 64);
  const xff = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  if (xff) return xff.slice(0, 64);
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp.slice(0, 64);
  return 'unknown';
}

function parseDeviceLabel(userAgent: string): string {
  const ua = String(userAgent || '').trim();
  if (!ua) return 'Unknown Device';
  const low = ua.toLowerCase();

  let osLabel = 'Unknown OS';
  if (low.includes('ipad') || (low.includes('macintosh') && low.includes('mobile'))) {
    osLabel = 'iPad (iPadOS)';
  } else if (low.includes('iphone')) {
    osLabel = 'iPhone (iOS)';
  } else if (low.includes('android')) {
    osLabel = low.includes('mobile') ? 'Android Phone' : 'Android Tablet';
  } else if (low.includes('windows nt') || low.includes('windows')) {
    osLabel = 'Windows PC';
  } else if (low.includes('mac os x') || low.includes('macintosh')) {
    osLabel = 'Mac / macOS';
  } else if (low.includes('cros')) {
    osLabel = 'Chromebook';
  } else if (low.includes('linux')) {
    osLabel = 'Linux';
  }

  let browserLabel = '';
  if (low.includes('micromessenger')) {
    browserLabel = 'WeChat';
  } else if (low.includes('edg/') || low.includes('edga/') || low.includes('edgios/')) {
    browserLabel = 'Edge';
  } else if (low.includes('opr/') || low.includes('opera')) {
    browserLabel = 'Opera';
  } else if (low.includes('firefox/') || low.includes('fxios/')) {
    browserLabel = 'Firefox';
  } else if (low.includes('chrome/') || low.includes('crios/')) {
    browserLabel = 'Chrome';
  } else if (low.includes('safari/')) {
    browserLabel = 'Safari';
  }

  return browserLabel ? `${osLabel} · ${browserLabel}` : osLabel;
}

async function recordLoginLog(
  username: string,
  eventType: string,
  req: Request,
  success: boolean,
): Promise<{ at: string; ip: string; device: string; ua: string }> {
  const at = new Date().toISOString();
  const ip = getClientIp(req);
  const ua = (req.headers.get('user-agent') || '').slice(0, 300);
  const device = parseDeviceLabel(ua);
  try {
    await supabase.from('ec_login_logs').insert({
      username: String(username || '').trim().slice(0, 80),
      event_type: eventType,
      ip_address: ip,
      device_label: device,
      user_agent: ua,
      success: Boolean(success),
      created_at: at,
    });
  } catch {
    // Non-blocking if 002_login_logs.sql hasn't been applied yet
  }
  return { at, ip, device, ua };
}

function attachLoginMetaToData(
  rawData: Record<string, unknown> | null | undefined,
  eventType: string,
  meta: { at: string; ip: string; device: string; ua: string },
  success: boolean,
): Record<string, unknown> {
  const nextData = (rawData && typeof rawData === 'object') ? { ...rawData } : {};
  if (success) {
    nextData.last_login = {
      at: meta.at,
      ip: meta.ip,
      device: meta.device,
      event_type: eventType,
    };
  }
  const prevHist = Array.isArray(nextData.login_history) ? nextData.login_history : [];
  nextData.login_history = [
    {
      event_type: eventType,
      ip_address: meta.ip,
      device_label: meta.device,
      user_agent: meta.ua,
      success: Boolean(success),
      created_at: meta.at,
    },
    ...prevHist,
  ].slice(0, 25);
  return nextData;
}

function runInBackground(p: Promise<unknown>) {
  const safe = p.catch(() => {});
  try {
    const rt = (globalThis as any).EdgeRuntime;
    if (rt && typeof rt.waitUntil === 'function') {
      rt.waitUntil(safe);
    }
  } catch {
    // Fallback: fire-and-forget non-blocking task
  }
}

function writeAudit(actor: string, action: string, target: string, req: Request): Promise<void> {
  const ip = getClientIp(req);
  const task = (async () => {
    try {
      const ipHash = (await sha256Hex(ip)).slice(0, 16);
      await supabase.from('ec_security_audit').insert({ actor, action, target, ip_hash: ipHash });
    } catch {
      // Non-blocking audit log
    }
  })();
  runInBackground(task);
  return Promise.resolve();
}

const HUB_BUCKET = 'ec-class-files';
const HUB_INDEX_PATH = '_meta/files_index.json';
const HUB_MAX_FILE_BYTES = 10 * 1024 * 1024;
const HUB_ALLOWED_EXTS: Record<string, string> = {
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
};
let hubBucketReady = false;

async function ensureHubBucket() {
  if (hubBucketReady) return;
  const { data } = await supabase.storage.getBucket(HUB_BUCKET);
  if (!data) {
    await supabase.storage.createBucket(HUB_BUCKET, {
      public: false,
      fileSizeLimit: HUB_MAX_FILE_BYTES,
    });
  }
  hubBucketReady = true;
}

async function readHubFilesIndex(): Promise<Array<Record<string, any>>> {
  try {
    await ensureHubBucket();
    const { data, error } = await supabase.storage.from(HUB_BUCKET).download(HUB_INDEX_PATH);
    if (error || !data) return [];
    const txt = await data.text();
    const parsed = JSON.parse(txt);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function writeHubFilesIndex(items: Array<Record<string, any>>) {
  await ensureHubBucket();
  const bytes = new TextEncoder().encode(JSON.stringify(items.slice(0, 300)));
  const { error } = await supabase.storage.from(HUB_BUCKET).upload(HUB_INDEX_PATH, bytes, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw new Error('保存文件索引失败: ' + error.message);
}

function validateHubFileBytes(filename: string, bytes: Uint8Array): { ok: true; orig: string; ext: string; mime: string } | { ok: false; status: number; error: string } {
  const base = String(filename || '').replace(/\\/g, '/').split('/').pop() || '';
  const orig = base.replace(/[\x00-\x1f\x7f<>:"/\\|?*]/g, '_').replace(/^[.\s]+|[.\s]+$/g, '');
  if (!orig || orig.length > 160) {
    return { ok: false, status: 400, error: '文件名无效或过长' };
  }
  const dotIdx = orig.lastIndexOf('.');
  const ext = dotIdx >= 0 ? orig.slice(dotIdx).toLowerCase() : '';
  const mime = HUB_ALLOWED_EXTS[ext];
  if (!mime) {
    return { ok: false, status: 400, error: '不支持的文件类型（允许：PDF, DOCX, PPTX, XLSX, TXT, CSV, PNG, JPG, MP3, MP4, ZIP）' };
  }
  if (!bytes || bytes.length === 0) {
    return { ok: false, status: 400, error: '上传的文件为空' };
  }
  if (bytes.length > HUB_MAX_FILE_BYTES) {
    return { ok: false, status: 413, error: '文件大小不能超过 10 MB' };
  }
  const dec = new TextDecoder();
  if (ext === '.pdf' && dec.decode(bytes.slice(0, 5)) !== '%PDF-') {
    return { ok: false, status: 400, error: 'PDF 文件格式校验失败（文件头不匹配）' };
  }
  if (['.docx', '.pptx', '.xlsx', '.zip'].includes(ext)) {
    const isZip = bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06));
    if (!isZip) return { ok: false, status: 400, error: `${ext.toUpperCase()} 文件格式校验失败（文件头不匹配）` };
  }
  if (ext === '.png' && !(bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) {
    return { ok: false, status: 400, error: 'PNG 图片文件头校验失败' };
  }
  if ((ext === '.jpg' || ext === '.jpeg') && !(bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
    return { ok: false, status: 400, error: 'JPEG 图片文件头校验失败' };
  }
  if (ext === '.mp4' && (bytes.length < 8 || dec.decode(bytes.slice(4, 8)) !== 'ftyp')) {
    return { ok: false, status: 400, error: 'MP4 视频文件头校验失败' };
  }
  if (ext === '.mp3') {
    const isId3 = bytes.length >= 3 && dec.decode(bytes.slice(0, 3)) === 'ID3';
    const isSync = bytes.length >= 2 && bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
    if (!isId3 && !isSync) return { ok: false, status: 400, error: 'MP3 音频文件头校验失败' };
  }
  if ((ext === '.txt' || ext === '.csv') && bytes.includes(0)) {
    return { ok: false, status: 400, error: '文本文件包含非法二进制空字节，已拦截' };
  }
  return { ok: true, orig, ext, mime };
}

const SECURITY_POLICY_PATH = '_meta/security_policy.json';
interface SecurityPolicy {
  registration_locked: boolean;
  invite_code: string;
  blocked_ips: Array<{ ip: string; reason: string; blocked_at: string; blocked_by: string }>;
}
let secPolicyCache: SecurityPolicy | null = null;
let secPolicyCacheAt = 0;
const autoWafBanCache = new Map<string, { until: number; checkedAt: number }>();

async function readSecurityPolicy(forceFresh = false): Promise<SecurityPolicy> {
  const now = Date.now();
  if (!forceFresh && secPolicyCache && (now - secPolicyCacheAt) < 15_000) {
    return secPolicyCache;
  }
  const fallback: SecurityPolicy = { registration_locked: false, invite_code: '', blocked_ips: [] };
  try {
    await ensureHubBucket();
    const { data, error } = await supabase.storage.from(HUB_BUCKET).download(SECURITY_POLICY_PATH);
    if (error || !data) {
      secPolicyCache = fallback;
      secPolicyCacheAt = now;
      return fallback;
    }
    const parsed = JSON.parse(await data.text());
    secPolicyCache = {
      registration_locked: Boolean(parsed?.registration_locked),
      invite_code: String(parsed?.invite_code || '').trim().slice(0, 64),
      blocked_ips: Array.isArray(parsed?.blocked_ips) ? parsed.blocked_ips.slice(0, 200) : [],
    };
    secPolicyCacheAt = now;
    return secPolicyCache;
  } catch {
    secPolicyCache = fallback;
    secPolicyCacheAt = now;
    return fallback;
  }
}

async function writeSecurityPolicy(policy: SecurityPolicy) {
  await ensureHubBucket();
  const clean: SecurityPolicy = {
    registration_locked: Boolean(policy.registration_locked),
    invite_code: String(policy.invite_code || '').trim().slice(0, 64),
    blocked_ips: Array.isArray(policy.blocked_ips) ? policy.blocked_ips.slice(0, 200) : [],
  };
  const bytes = new TextEncoder().encode(JSON.stringify(clean));
  const { error } = await supabase.storage.from(HUB_BUCKET).upload(SECURITY_POLICY_PATH, bytes, {
    contentType: 'application/json',
    upsert: true,
  });
  if (error) throw new Error('保存安全策略失败: ' + error.message);
  secPolicyCache = clean;
  secPolicyCacheAt = Date.now();
}

async function isAutoWafBlockedIp(ip: string): Promise<boolean> {
  if (!ip || ip === 'unknown') return false;
  const now = Date.now();
  const cached = autoWafBanCache.get(ip);
  if (cached) {
    if (cached.until > now) return true;
    if ((now - cached.checkedAt) < 60_000) return false;
  }
  try {
    const cutoff15m = new Date(now - 15 * 60 * 1000).toISOString();
    const { count } = await supabase
      .from('ec_login_logs')
      .select('id', { count: 'exact', head: true })
      .eq('ip_address', ip)
      .eq('event_type', 'hack_attempt')
      .gte('created_at', cutoff15m);
    if ((count ?? 0) >= 5) {
      autoWafBanCache.set(ip, { until: now + 30 * 60 * 1000, checkedAt: now });
      return true;
    }
    autoWafBanCache.set(ip, { until: 0, checkedAt: now });
  } catch {
    // Non-blocking fallback
  }
  return false;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const url = new URL(req.url);
  // Strip /functions/v1/<slug> or unknown single-prefix slug, while preserving honeypot probes like /.env, /wp-admin, /backup.sql
  const rawPath = url.pathname.replace(/^\/functions\/v1\/[^/]+/, '') || '/';
  const isHoneypotRaw = /^\/(\.env|wp-admin|wp-login\.php|phpmyadmin|admin\.php|\.git|shell|backup\.sql)/i.test(rawPath);
  const path = isHoneypotRaw
    ? rawPath
    : (rawPath.replace(/^\/(?!auth\/|sync\/|leaderboard\b|admin\/|teacher\/|student\/|hub\/|g8hw\/)[^/]+/, '') || '/');
  const ip = getClientIp(req);

  try {
    // ---- 0A. Strict Cross-Origin Defense on State-Changing Requests ----
    const reqOrigin = (req.headers.get('origin') || '').trim();
    if (reqOrigin && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !isAllowedOrigin(reqOrigin)) {
      await recordLoginLog(`origin:${reqOrigin.slice(0, 40)}`, 'hack_attempt', req, false);
      return neonJsonResp(req, { success: false, error: '跨站来源请求已被安全防火墙拦截' }, 403, `Disallowed CORS Origin (${reqOrigin})`, reqOrigin);
    }

    // ---- 0B. Persistent IP Blocklist + Auto-WAF Intrusion Shield ----
    // Never lock out an already-authenticated Admin on /admin/security so admin can always recover
    const isAdminSecRoute = path.startsWith('/admin/security');
    if (!isAdminSecRoute) {
      const secPolicy = await readSecurityPolicy();
      const blockedEntry = secPolicy.blocked_ips.find((b) => b && String(b.ip).trim() === ip);
      if (blockedEntry) {
        return jsonResp(req, { success: false, error: '您的网络 IP 已被管理员列入安全封禁名单，禁止访问' }, 403);
      }
      if (await isAutoWafBlockedIp(ip)) {
        return jsonResp(req, { success: false, error: '该网络触发多次安全入侵拦截，已被防火墙自动封锁 30 分钟' }, 403);
      }
    }

    // ---- 0C. Global Scanner Fingerprint & URL Query/Path SQLi WAF ----
    const reqUa = req.headers.get('user-agent') || '';
    const scannerTool = detectScannerUserAgent(reqUa);
    if (scannerTool) {
      autoWafBanCache.set(ip, { until: Date.now() + 30 * 60 * 1000, checkedAt: Date.now() });
      await recordLoginLog(`scanner:${scannerTool}`, 'hack_attempt', req, false);
      return neonJsonResp(req, { success: false, error: '检测到自动化漏洞扫描工具，连接已被安全防火墙拦截' }, 403, `Automated Scanner Blocked (${scannerTool})`, reqUa);
    }
    if (url.search || path.length > 1) {
      let decodedTarget = `${url.pathname} ${url.search}`;
      try { decodedTarget = decodeURIComponent(decodedTarget); } catch {}
      try { decodedTarget = decodeURIComponent(decodedTarget); } catch {}
      const urlAttack = detectAttackPayload(decodedTarget);
      if (urlAttack) {
        await recordLoginLog(`waf:${path.slice(0, 32)}`, 'hack_attempt', req, false);
        return neonJsonResp(req, { success: false, error: '检测到恶意注入载荷，请求已被安全防火墙拦截' }, 403, `${urlAttack} (URL)`, decodedTarget);
      }
    }

    // ---- GET /auth/reg_policy (Public registration lock & invite-code requirement flag; NEVER exposes the code) ----
    if (req.method === 'GET' && path === '/auth/reg_policy') {
      const pol = await readSecurityPolicy();
      return jsonResp(req, {
        success: true,
        registration_locked: Boolean(pol.registration_locked),
        invite_required: Boolean(pol.invite_code),
      });
    }

    // ---- POST /auth/logout (Immediate Server-Side Token Version Revocation) ----
    if (req.method === 'POST' && path === '/auth/logout') {
      const sess = await getAuthSession(req);
      if (sess && !sess.is_admin) {
        const { data: uRow } = await supabase.from('ec_users').select('data').eq('username', sess.sub).maybeSingle();
        if (uRow && uRow.data && typeof uRow.data === 'object') {
          const d = { ...uRow.data, token_version: Math.max(1, Number((uRow.data as any).token_version || 1)) + 1 };
          await supabase.from('ec_users').update({ data: d }).eq('username', sess.sub);
        }
      }
      return jsonResp(req, { success: true, message: '已安全退出并吊销当前会话令牌' });
    }
    // ---- Honeypot / Scanner Trap ----
    if (/^\/(\.env|wp-admin|wp-login\.php|phpmyadmin|admin\.php|\.git|shell|backup\.sql)/i.test(path)) {
      await recordLoginLog(`probe:${path.slice(0, 40)}`, 'hack_attempt', req, false);
      return neonJsonResp(req, { success: false, error: 'Intrusion intercepted' }, 403, `Honeypot Probe (${path})`, `${path} ${url.search}`);
    }

    // ---- POST /auth/login ----
    if (req.method === 'POST' && path === '/auth/login') {
      if (!checkRateLimit(`login:${ip}`, 180, 300_000)) {
        return jsonResp(req, { success: false, error: '当前网络登录请求过多，请稍后再试' }, 429);
      }
      const { username = '', password = '' } = await req.json().catch(() => ({}));
      const uname = String(username).trim();
      const key = uname.toLowerCase();
      if (!uname || !password) return jsonResp(req, { success: false, error: '请输入用户名和密码' }, 400);
      if (!checkRateLimit(`login:${ip}:${key}`, 12, 300_000)) {
        return jsonResp(req, { success: false, error: '该账号登录尝试过于频繁，请 5 分钟后再试' }, 429);
      }

      const loginBlob = `${uname}\n${String(password)}`;
      const loginAttack = detectAttackPayload(loginBlob);
      if (loginAttack) {
        await recordLoginLog(uname.slice(0, 40) || 'attacker', 'hack_attempt', req, false);
        return neonJsonResp(req, { success: false, error: '用户名或密码错误' }, 401, loginAttack, loginBlob);
      }

      // Persistent DB-backed brute-force lockout across all Edge isolates & cold starts
      const dbLock = await checkDbBruteForceLockout(ip, key);
      if (dbLock.blocked) {
        return jsonResp(req, { success: false, error: dbLock.reason }, 429);
      }

      // Server-side Admin Authentication (zero secrets in browser!)
      // Supports primary `admin` (with ADMIN_PASSWORD or ADMIN_EXTRA_PASSWORDS) AND Ms.Monica admin alias (with ADMIN_EXTRA_PASSWORDS)
      const isMonicaAdminAlias = (key === 'ms.monica' || key === 'ms. monica');
      if (key === ADMIN_USERNAME || isMonicaAdminAlias) {
        const validAdminPasswords = isMonicaAdminAlias
          ? [...ADMIN_EXTRA_PASSWORDS].filter(Boolean)
          : [ADMIN_PASSWORD, ...ADMIN_EXTRA_PASSWORDS].filter(Boolean);
        if (!isMonicaAdminAlias && validAdminPasswords.length === 0) {
          return jsonResp(req, { success: false, error: '服务端未配置 ADMIN_PASSWORD 密钥' }, 503);
        }
        const pwBytes = enc.encode(String(password));
        let ok = false;
        for (const candidate of validAdminPasswords) {
          if (timingSafeEqual(pwBytes, enc.encode(candidate))) {
            ok = true;
          }
        }
        if (ok) {
          const adminDisplay = isMonicaAdminAlias ? 'Ms.Monica' : ADMIN_USERNAME;
          const token = await signToken({ sub: ADMIN_USERNAME, display_name: adminDisplay, is_admin: true, is_teacher: false, role: 'admin' }, ADMIN_JWT_TTL_SEC);
          await recordLoginLog(adminDisplay, 'login', req, true);
          await writeAudit(adminDisplay, 'admin_login', 'self', req);
          return jsonResp(req, {
            success: true,
            logged_in: true,
            token,
            user: { username: adminDisplay, role: 'admin', is_admin: true, is_teacher: false, class_id: null, class_name: '', can_access_g8hw: true },
            message: `欢迎回来，${adminDisplay}（管理员）！`,
          });
        }
        if (key === ADMIN_USERNAME) {
          await recordLoginLog(ADMIN_USERNAME, 'failed', req, false);
          return jsonResp(req, { success: false, error: '用户名或密码错误' }, 401);
        }
        // If Ms.Monica entered her regular teacher password, fall through cleanly to standard teacher auth below
      }

      const { data: row } = await supabase
        .from('ec_users')
        .select('username, display_name, password_hash, data')
        .eq('username', key)
        .maybeSingle();

      if (!row) {
        // Constant-time dummy PBKDF2 to eliminate timing-based account enumeration
        await hashPasswordPbkdf2(String(password));
        await recordLoginLog(uname, 'failed', req, false);
        return jsonResp(req, { success: false, error: '用户名或密码错误' }, 401);
      }
      const displayName = row.display_name || row.username;
      const check = await verifyPassword(key, String(password), String(row.password_hash || ''));
      if (!check.ok) {
        const meta = await recordLoginLog(displayName, 'failed', req, false);
        const nextData = attachLoginMetaToData(row.data, 'failed', meta, false);
        await supabase.from('ec_users').update({ data: nextData }).eq('username', key);
        return jsonResp(req, { success: false, error: '用户名或密码错误' }, 401);
      }
      if (row.data && row.data.disabled) {
        const meta = await recordLoginLog(displayName, 'disabled', req, false);
        const nextData = attachLoginMetaToData(row.data, 'disabled', meta, false);
        await supabase.from('ec_users').update({ data: nextData }).eq('username', key);
        return jsonResp(req, { success: false, error: '该账号已被管理员停用，请联系老师恢复' }, 403);
      }
      const aaBan = getActiveAntiAddictionBan(row.data);
      if (aaBan.banned) {
        return jsonResp(req, {
          success: false,
          anti_addiction_banned: true,
          ban_until: aaBan.banUntil,
          remaining_seconds: aaBan.remainingSec,
          error: `防沉迷冷却中：上次 30 分钟复习抽测未达 80%，请休息 ${fmtBanRemain(aaBan.remainingSec)} 后再登录！`,
        }, 403);
      }

      const loginMeta = await recordLoginLog(displayName, 'login', req, true);
      const updatedUserData = attachLoginMetaToData(row.data, 'login', loginMeta, true);
      const updatePatch: Record<string, unknown> = { data: updatedUserData };
      if (check.needsUpgrade) {
        updatePatch.password_hash = await hashPasswordPbkdf2(String(password));
      }
      await supabase.from('ec_users').update(updatePatch).eq('username', key);

      const userRole = updatedUserData.role === 'teacher' ? 'teacher' : 'student';
      const isTeacher = userRole === 'teacher';
      const classId = (updatedUserData.class_id !== undefined && updatedUserData.class_id !== null && updatedUserData.class_id !== '')
        ? Number(updatedUserData.class_id)
        : null;
      let className = '';
      if (classId) {
        const { data: cls } = await supabase.from('ec_classes').select('name').eq('id', classId).maybeSingle();
        className = String(cls?.name || '');
      }

      const tokenVer = Math.max(1, Number((updatedUserData as any).token_version || 1));
      const canAccessG8hw = (updatedUserData as any).g8hw_access === true || (updatedUserData as any).g8hw_access === 'true';
      const tokenTtl = isTeacher ? TEACHER_JWT_TTL_SEC : STUDENT_JWT_TTL_SEC;
      const token = await signToken({ sub: key, display_name: displayName, is_admin: false, is_teacher: isTeacher, role: userRole, tv: tokenVer }, tokenTtl);
      return jsonResp(req, {
        success: true,
        logged_in: true,
        token,
        user: {
          username: displayName,
          role: userRole,
          is_admin: false,
          is_teacher: isTeacher,
          class_id: classId,
          class_name: className,
          can_access_g8hw: canAccessG8hw,
          student_id: String((updatedUserData as any).student_id || ''),
          g8hw_tier: String((updatedUserData as any).g8hw_tier || ''),
        },
        data: isTeacher ? null : stripInternalStudentData(updatedUserData),
        message: isTeacher ? `欢迎回来，${displayName}（教师）！` : `欢迎回来，${displayName}！`,
      });
    }

    // ---- POST /auth/register ----
    if (req.method === 'POST' && path === '/auth/register') {
      const regPolicy = await readSecurityPolicy();
      if (regPolicy.registration_locked) {
        return jsonResp(req, { success: false, error: '管理员已开启注册锁定，当前暂停新同学自主注册，请联系老师或管理员开通' }, 403);
      }
      if (!checkRateLimit(`reg:${ip}`, 12, 900_000)) {
        return jsonResp(req, { success: false, error: '注册请求过于频繁，请 15 分钟后再试' }, 429);
      }
      // Persistent DB-backed per-IP registration rate limit (survives cold starts & multiple isolates)
      if (ip && ip !== 'unknown') {
        const regCutoff = new Date(Date.now() - 15 * 60 * 1000).toISOString();
        const { count: recentRegs } = await supabase
          .from('ec_login_logs')
          .select('id', { count: 'exact', head: true })
          .eq('ip_address', ip)
          .eq('event_type', 'register')
          .gte('created_at', regCutoff);
        if ((recentRegs ?? 0) >= 10) {
          return jsonResp(req, { success: false, error: '当前网络 15 分钟内注册人数已达安全上限，请稍后再试' }, 429);
        }
      }
      const rawRegText = await req.text().catch(() => '');
      if (rawRegText.length > MAX_SYNC_PAYLOAD_BYTES) {
        return jsonResp(req, { success: false, error: '请求体过大，已拒绝' }, 413);
      }
      let regParsed: Record<string, unknown> = {};
      try { regParsed = JSON.parse(rawRegText || '{}'); } catch { regParsed = {}; }
      const { username = '', password = '', email = '', invite_code = '', seed_data = null } = regParsed;
      if (regPolicy.invite_code) {
        const providedCode = String(invite_code || '').trim();
        const okCode = providedCode.length === regPolicy.invite_code.length && timingSafeEqual(enc.encode(providedCode), enc.encode(regPolicy.invite_code));
        if (!okCode) {
          await recordLoginLog(`reg:${String(username || '').slice(0, 30)}`, 'failed', req, false);
          return jsonResp(req, { success: false, error: '校园注册邀请码错误，请向任课教师或管理员获取' }, 403);
        }
      }
      const uname = String(username).trim();
      const key = uname.toLowerCase();
      const regBlob = `${uname}\n${String(email || '')}\n${String(password)}`;
      const regAttack = detectAttackPayload(regBlob);
      if (regAttack) {
        await recordLoginLog(uname.slice(0, 40) || 'attacker', 'hack_attempt', req, false);
        return neonJsonResp(req, { success: false, error: '检测到非法注入字符，请求已被拦截' }, 400, regAttack, regBlob);
      }
      if (/[\x00-\x1f\x7f\u200b-\u200f\u202a-\u202e\ufeff]/.test(uname)) {
        return jsonResp(req, { success: false, error: '用户名包含非法隐藏控制字符' }, 400);
      }
      if (uname.length < 2 || uname.length > 40) return jsonResp(req, { success: false, error: '用户名长度需在 2-40 字符之间' }, 400);
      if (String(password).length < 4) return jsonResp(req, { success: false, error: '密码至少需要 4 个字符' }, 400);
      if (key === ADMIN_USERNAME || RESERVED_USERNAMES.has(key) || key.startsWith('admin_') || key.startsWith('sys_')) {
        return jsonResp(req, { success: false, error: '该用户名为系统保留名称，不可注册' }, 400);
      }

      const { data: existing } = await supabase.from('ec_users').select('username').eq('username', key).maybeSingle();
      if (existing) return jsonResp(req, { success: false, error: '该用户名已被注册' }, 400);

      const pwHash = await hashPasswordPbkdf2(String(password));
      const regMeta = await recordLoginLog(uname, 'register', req, true);
      const baseData = sanitizeFreshSeedData(seed_data);
      const cleanData = attachLoginMetaToData(baseData, 'register', regMeta, true);
      cleanData.disabled = false;
      cleanData.token_version = 1;

      const nowIso = new Date().toISOString();
      const { error } = await supabase.from('ec_users').insert({
        username: key,
        display_name: uname,
        email: String(email || '').trim().slice(0, 120),
        password_hash: pwHash,
        data: cleanData,
        updated_at: nowIso,
      });
      if (error) return jsonResp(req, { success: false, error: '注册失败，请重试' }, 400);
      upsertLbCacheFromUser(key, uname, cleanData, nowIso);

      const token = await signToken({ sub: key, display_name: uname, is_admin: false, is_teacher: false, role: 'student', tv: 1 }, STUDENT_JWT_TTL_SEC);
      return jsonResp(req, {
        success: true,
        logged_in: true,
        token,
        user: { username: uname, role: 'student', is_admin: false, is_teacher: false, class_id: null, class_name: '' },
        message: '注册成功，已自动为您导入基础词库！',
      });
    }

    // ---- GET /auth/status (?light=1 for watchdog ping, ?boot=1 for 1-RTT full dashboard boot) ----
    if (req.method === 'GET' && path === '/auth/status') {
      const isLight = url.searchParams.get('light') === '1';
      const isBoot = url.searchParams.get('boot') === '1';
      const sess = await getAuthSession(req, !isLight);
      if (!sess) return jsonResp(req, { success: true, logged_in: false, user: null });
      const userData = (!isLight && !sess.is_admin && !sess.is_teacher) ? (sess.user_data ?? null) : null;

      const resp: Record<string, unknown> = {
        success: true,
        logged_in: true,
        user: {
          username: sess.display_name,
          role: sess.role,
          is_admin: sess.is_admin,
          is_teacher: sess.is_teacher,
          class_id: sess.class_id,
          class_name: sess.class_name,
          can_access_g8hw: Boolean((sess as any).can_access_g8hw),
          student_id: String((sess as any).g8hw_student_id || ''),
          g8hw_tier: String((sess as any).g8hw_tier || ''),
        },
      };
      if (!isLight) resp.data = stripInternalStudentData(userData);

      // Record returning student visits via saved 7-day JWT (throttled to once per 15 min, 0ms added latency)
      if (!isLight && !sess.is_admin && !sess.is_teacher && userData && typeof userData === 'object') {
        const lastLoginMs = Date.parse(String((userData as any).last_login?.at || '')) || 0;
        const lastResumeMs = Date.parse(String((userData as any).last_resume_logged_at || '')) || 0;
        const lastSeenMs = Math.max(lastLoginMs, lastResumeMs);
        if ((Date.now() - lastSeenMs) >= 15 * 60 * 1000) {
          const unameForLog = sess.display_name || sess.sub;
          const subKey = sess.sub;
          runInBackground((async () => {
            try {
              const meta = await recordLoginLog(unameForLog, 'session_resume', req, true);
              const { data: fresh } = await supabase.from('ec_users').select('data').eq('username', subKey).maybeSingle();
              if (fresh && fresh.data && typeof fresh.data === 'object') {
                const updated = attachLoginMetaToData(fresh.data as Record<string, unknown>, 'session_resume', meta, true);
                updated.last_resume_logged_at = meta.at;
                await supabase.from('ec_users').update({ data: updated }).eq('username', subKey);
              }
            } catch {}
          })());
        }
      }

      if (isBoot) {
        if (sess.is_teacher) {
          const tRes = await buildTeacherOverviewPayload(sess.sub, null);
          if (!tRes.forbidden) resp.boot_teacher = tRes.payload;
        } else if (sess.is_admin) {
          resp.boot_admin = await buildAdminOverviewPayload();
        } else if (sess.class_id) {
          resp.boot_announcements = await buildStudentAnnouncementsPayload(sess.class_id);
        }
      }
      return jsonResp(req, resp);
    }

    // ---- POST /sync/store (Authenticated self-only sync — strict IDOR + Anti-Cheat defense) ----
    if (req.method === 'POST' && path === '/sync/store') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      if (sess.is_admin || sess.is_teacher) return jsonResp(req, { success: true });

      const rawText = await req.text().catch(() => '');
      if (rawText.length > MAX_SYNC_PAYLOAD_BYTES) {
        return jsonResp(req, { success: false, error: '同步数据体积超限（上限 512 KB）' }, 413);
      }
      let parsedBody: Record<string, unknown> = {};
      try { parsedBody = JSON.parse(rawText || '{}'); } catch { parsedBody = {}; }
      const storeData = parsedBody.data as Record<string, unknown> | undefined;
      if (!storeData || typeof storeData !== 'object') {
        return jsonResp(req, { success: false, error: '无效的同步数据' }, 400);
      }
      // Preserve server-controlled disabled flag, login audit metadata & enforce leaderboard anti-cheat
      const { data: cur } = await supabase.from('ec_users').select('data, updated_at').eq('username', sess.sub).maybeSingle();
      if (cur?.data?.disabled) {
        return jsonResp(req, { success: false, error: '账号已被停用' }, 403);
      }
      const check = validateAndSanitizeSyncStore(storeData, cur?.data, cur?.updated_at);
      if (!check.ok || !check.sanitized) {
        await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
        return neonJsonResp(
          req,
          { success: false, error: '检测到异常刷分数据，云端同步已被安全策略拒绝' },
          400,
          check.cheatReason || 'Leaderboard Score Tampering',
          rawText.slice(0, 2000),
        );
      }
      const nowIso = new Date().toISOString();
      await supabase
        .from('ec_users')
        .update({ data: check.sanitized, updated_at: nowIso })
        .eq('username', sess.sub);
      upsertLbCacheFromUser(sess.sub, sess.display_name || sess.sub, check.sanitized, nowIso);
      if (check.speedAnomaly) {
        runInBackground(recordLoginLog(sess.display_name || sess.sub, 'speed_anomaly', req, false));
      }
      return jsonResp(req, { success: true });
    }

    // ---- GET /leaderboard (Data-minimized, 15s edge cache, capped cleanly within 360 students) ----
    if (req.method === 'GET' && path === '/leaderboard') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);

      const sortKey = ['total', 'vocab', 'grammar'].includes(url.searchParams.get('sort') || '')
        ? (url.searchParams.get('sort') as string)
        : 'total';
      const scopeReq = url.searchParams.get('scope') || 'school';
      const filterClassId = (scopeReq === 'class' && sess.class_id) ? Number(sess.class_id) : null;

      const nowMs = Date.now();
      if (!lbCacheRows || (nowMs - lbCacheAt) > LEADERBOARD_CACHE_TTL_MS) {
        const { data: rows } = await supabase
          .from('ec_users')
          .select('username, display_name, data, updated_at')
          .limit(MAX_ACCOUNT_QUERY_LIMIT);

        lbCacheRows = (rows || [])
          .filter((r) => {
            const k = String(r.username || '').toLowerCase();
            if (!k || k === ADMIN_USERNAME) return false;
            const d = (r.data && typeof r.data === 'object') ? r.data : {};
            if (d.disabled || d.role === 'teacher' || d.hidden_account === true || d.hidden_account === 'true') return false;
            return true;
          })
          .map((r) => computeLbEntryFromUser(
            String(r.username || '').toLowerCase(),
            String(r.display_name || r.username || ''),
            r.data,
            r.updated_at,
          ));
        lbCacheAt = nowMs;
      }

      const entries = (lbCacheRows || [])
        .filter((r) => filterClassId === null || Number(r.class_id || 0) === filterClassId)
        .map((r) => ({
          username: r.username,
          is_me: r.key === sess.sub,
          vocab_reviewed: r.vocab_reviewed,
          vocab_correct: r.vocab_correct,
          vocab_mastered: r.vocab_mastered,
          grammar_completed: r.grammar_completed,
          grammar_correct: r.grammar_correct,
          grammar_unique: r.grammar_unique,
          accuracy_pct: r.accuracy_pct,
          total_score: r.total_score,
          last_active_at: r.last_active_at,
        }));

      if (sortKey === 'vocab') {
        entries.sort((a, b) => (b.vocab_reviewed - a.vocab_reviewed) || (b.vocab_mastered - a.vocab_mastered));
      } else if (sortKey === 'grammar') {
        entries.sort((a, b) => (b.grammar_completed - a.grammar_completed) || (b.grammar_unique - a.grammar_unique));
      } else {
        entries.sort((a, b) => (b.total_score - a.total_score) || ((b.vocab_reviewed + b.grammar_completed) - (a.vocab_reviewed + a.grammar_completed)));
      }

      let myRank = null;
      entries.forEach((e: any, idx: number) => {
        e.rank = idx + 1;
        if (e.is_me) myRank = e;
      });

      const cappedEntries = entries.slice(0, MAX_LEADERBOARD_ENTRIES);
      const isStaff = Boolean(sess.is_admin || sess.is_teacher);
      let visibleEntries = cappedEntries;
      if (!isStaff) {
        visibleEntries = cappedEntries.slice(0, 3);
        if (myRank && Number((myRank as any).rank) > 3) {
          visibleEntries.push(myRank as any);
        }
      }
      return jsonResp(req, {
        success: true,
        sort: sortKey,
        scope: filterClassId ? 'class' : 'school',
        class_name: filterClassId ? sess.class_name : '',
        total_students: cappedEntries.length,
        student_top3_only: !isStaff,
        my_rank: myRank,
        entries: visibleEntries,
      });
    }

    // ---- GET /student/announcements (Read-only class homework announcements for logged-in student) ----
    if (req.method === 'GET' && path === '/student/announcements') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      return jsonResp(req, await buildStudentAnnouncementsPayload(sess.class_id));
    }

    // ---- POST /student/activity (Record student session time, logout, 15m inactivity, >1h web & >30m game alerts) ----
    if (req.method === 'POST' && path === '/student/activity') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      if (sess.is_admin || sess.is_teacher) return jsonResp(req, { success: true });

      const body = await req.json().catch(() => ({}));
      const sessionId = String(body.session_id || '').trim().slice(0, 64) || `sess_${Date.now()}`;
      const startedAt = String(body.started_at || new Date().toISOString()).slice(0, 40);
      const logoutAt = String(body.logout_at || '').slice(0, 40);
      const reason = String(body.reason || 'active_checkpoint').slice(0, 40);
      const webSec = Math.max(0, Math.min(86400, Math.round(Number(body.web_seconds || 0))));
      const activeSec = Math.max(0, Math.min(86400, Math.round(Number(body.active_seconds || 0))));
      const idleSec = Math.max(0, Math.min(86400, Math.round(Number(body.idle_seconds || 0))));
      const gameSec = Math.max(0, Math.min(86400, Math.round(Number(body.game_seconds || 0))));
      const rawAlerts = Array.isArray(body.alerts) ? body.alerts : [];
      const alerts = Array.from(new Set(
        rawAlerts.map((a: unknown) => String(a || '')).filter((a: string) => ['over_1h_web', 'over_30m_games', 'idle_timeout_15m'].includes(a)),
      ));
      if (webSec >= 3600 && !alerts.includes('over_1h_web')) alerts.push('over_1h_web');
      if (gameSec >= 1800 && !alerts.includes('over_30m_games')) alerts.push('over_30m_games');
      if ((reason === 'idle_timeout_15m' || idleSec >= 900) && !alerts.includes('idle_timeout_15m')) alerts.push('idle_timeout_15m');

      const { data: row } = await supabase.from('ec_users').select('username, display_name, data').eq('username', sess.sub).maybeSingle();
      if (!row) return jsonResp(req, { success: false, error: '账号不存在' }, 404);
      const d: Record<string, any> = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
      let sessions: Array<Record<string, any>> = Array.isArray(d.activity_sessions) ? d.activity_sessions.slice() : [];
      const existingIdx = sessions.findIndex((s) => String(s?.session_id || '') === sessionId);
      const prevReason = existingIdx >= 0 ? String(sessions[existingIdx]?.reason || '') : '';
      const nowIso = new Date().toISOString();
      const startMs = Date.parse(startedAt) || Date.now();
      let absorbedSrvWeb = 0;
      let absorbedSrvActive = 0;
      if (!sessionId.startsWith('srv_')) {
        // Absorb any overlapping temporary server-fallback session so real client time is NEVER double-counted!
        sessions = sessions.filter((s) => {
          if (!String(s?.session_id || '').startsWith('srv_')) return true;
          const sStart = Date.parse(String(s.started_at || '')) || 0;
          const sEnd = Date.parse(String(s.updated_at || s.started_at || '')) || 0;
          const overlaps = (sEnd >= startMs - 300_000) && (sStart <= Date.now() + 60_000);
          if (overlaps) {
            absorbedSrvWeb = Math.max(absorbedSrvWeb, Number(s.web_seconds || 0));
            absorbedSrvActive = Math.max(absorbedSrvActive, Number(s.active_seconds || 0));
            return false;
          }
          return true;
        });
      }
      const nextIdx = sessions.findIndex((s) => String(s?.session_id || '') === sessionId);
      const entry = {
        session_id: sessionId,
        started_at: startedAt,
        updated_at: nowIso,
        logout_at: logoutAt || (nextIdx >= 0 ? String(sessions[nextIdx]?.logout_at || '') : ''),
        reason,
        web_seconds: Math.max(webSec, absorbedSrvWeb, nextIdx >= 0 ? Number(sessions[nextIdx]?.web_seconds || 0) : 0),
        active_seconds: Math.max(activeSec, absorbedSrvActive, nextIdx >= 0 ? Number(sessions[nextIdx]?.active_seconds || 0) : 0),
        idle_seconds: Math.max(idleSec, nextIdx >= 0 ? Number(sessions[nextIdx]?.idle_seconds || 0) : 0),
        game_seconds: Math.max(gameSec, nextIdx >= 0 ? Number(sessions[nextIdx]?.game_seconds || 0) : 0),
        alerts: Array.from(new Set([...(nextIdx >= 0 && Array.isArray(sessions[nextIdx]?.alerts) ? sessions[nextIdx].alerts : []), ...alerts])),
      };
      if (nextIdx >= 0) sessions[nextIdx] = entry;
      else sessions.unshift(entry);
      d.activity_sessions = sessions.slice(0, 40);

      const alertLog: Array<Record<string, any>> = Array.isArray(d.activity_alerts) ? d.activity_alerts.slice() : [];
      for (const code of entry.alerts) {
        const dup = alertLog.some((a) => a.session_id === sessionId && a.code === code);
        if (!dup) {
          alertLog.unshift({
            session_id: sessionId,
            code,
            web_seconds: entry.web_seconds,
            game_seconds: entry.game_seconds,
            idle_seconds: entry.idle_seconds,
            created_at: nowIso,
          });
        }
      }
      d.activity_alerts = alertLog.slice(0, 50);
      d.total_web_seconds = d.activity_sessions.reduce((acc: number, s: any) => acc + Number(s?.web_seconds || 0), 0);
      d.total_game_seconds = d.activity_sessions.reduce((acc: number, s: any) => acc + Number(s?.game_seconds || 0), 0);
      if (logoutAt) d.last_logout_at = logoutAt;

      // Do NOT overwrite ec_users.updated_at on pure heartbeat pings so "最近学习" reflects actual study, not idle page opens!
      await supabase.from('ec_users').update({ data: d }).eq('username', sess.sub);
      if (reason === 'manual_logout' || reason === 'idle_timeout_15m') {
        runInBackground(recordLoginLog(sess.display_name || sess.sub, reason === 'idle_timeout_15m' ? 'idle_timeout' : 'logout', req, true));
      } else if (
        reason === 'tab_close' &&
        entry.web_seconds >= 5 &&
        !['tab_close', 'manual_logout', 'idle_timeout_15m'].includes(prevReason)
      ) {
        runInBackground(recordLoginLog(sess.display_name || sess.sub, 'tab_close', req, true));
      }
      return jsonResp(req, { success: true });
    }

    // ---- POST /student/anti_addiction (30-min 10-question verification result -> >=80% pass or 10-min server ban) ----
    if (req.method === 'POST' && path === '/student/anti_addiction') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      if (sess.is_admin || sess.is_teacher) return jsonResp(req, { success: true, banned: false });

      const body = await req.json().catch(() => ({}));
      const score = Math.max(0, Math.min(100, Math.round(Number(body.score || 0))));
      const total = Math.max(1, Math.min(100, Math.round(Number(body.total || 10))));
      const pct = Math.round((score / total) * 100);
      const passed = (String(body.action || '') === 'pass') && pct >= 80;
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();

      const { data: row } = await supabase.from('ec_users').select('username, display_name, data').eq('username', sess.sub).maybeSingle();
      if (!row) return jsonResp(req, { success: false, error: '账号不存在' }, 404);
      const d: Record<string, any> = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
      const alertLog: Array<Record<string, any>> = Array.isArray(d.activity_alerts) ? d.activity_alerts.slice() : [];

      if (passed) {
        alertLog.unshift({
          session_id: `aa_${nowMs}`,
          code: 'anti_addiction_pass',
          score,
          total,
          pct,
          created_at: nowIso,
        });
        d.activity_alerts = alertLog.slice(0, 50);
        await supabase.from('ec_users').update({ data: d }).eq('username', sess.sub);
        runInBackground(recordLoginLog(sess.display_name || sess.sub, 'anti_addiction_pass', req, true));
        return jsonResp(req, { success: true, banned: false, score, total, pct });
      }

      // Failed (< 80%) -> Enforce 10-minute server-side cooldown ban!
      const banUntilIso = new Date(nowMs + 10 * 60 * 1000).toISOString();
      d.anti_addiction_ban_until = banUntilIso;
      alertLog.unshift({
        session_id: `aa_${nowMs}`,
        code: 'anti_addiction_ban',
        score,
        total,
        pct,
        ban_until: banUntilIso,
        created_at: nowIso,
      });
      d.activity_alerts = alertLog.slice(0, 50);
      d.last_logout_at = nowIso;
      await supabase.from('ec_users').update({ data: d }).eq('username', sess.sub);
      runInBackground(recordLoginLog(sess.display_name || sess.sub, 'anti_addiction_ban', req, false));
      return jsonResp(req, {
        success: true,
        banned: true,
        ban_until: banUntilIso,
        remaining_seconds: 600,
        score,
        total,
        pct,
      });
    }

    // ---- ADMIN ROUTES (Strictly server-verified admin JWT) ----
    if (path.startsWith('/admin/')) {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录管理员账号' }, 401);
      if (!sess.is_admin) {
        await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
        return neonJsonResp(req, { success: false, error: '权限不足：仅管理员可访问此功能' }, 403, 'Unauthorized Admin Escalation', path);
      }

      if (req.method === 'GET' && path === '/admin/overview') {
        return jsonResp(req, await buildAdminOverviewPayload());
      }

      // ---- GET /admin/student_tracking (Inspect all wrong questions + session/logout/overtime/idle logs) ----
      if (req.method === 'GET' && path === '/admin/student_tracking') {
        const k = String(url.searchParams.get('username') || '').trim().toLowerCase();
        if (!k || k === ADMIN_USERNAME) return jsonResp(req, { success: false, error: '无效的学生账号' }, 400);
        const { data: row } = await supabase.from('ec_users').select('username, display_name, data').eq('username', k).maybeSingle();
        if (!row) return jsonResp(req, { success: false, error: '目标账号不存在' }, 404);
        const d = (row.data && typeof row.data === 'object') ? row.data : {};
        return jsonResp(req, {
          success: true,
          username: String(row.display_name || row.username || k),
          summary: extractTrackingSummary(d),
          historical_stats: extractHistoricalStats(d),
          wrong_questions: Array.isArray(d.wrong_questions) ? d.wrong_questions : [],
          question_logs: Array.isArray(d.question_logs) ? d.question_logs : [],
          activity_sessions: Array.isArray(d.activity_sessions) ? d.activity_sessions : [],
          activity_alerts: Array.isArray(d.activity_alerts) ? d.activity_alerts : [],
          login_history: Array.isArray(d.login_history) ? d.login_history.slice(0, 20) : [],
        });
      }

      if (req.method === 'GET' && path === '/admin/login_logs') {
        const usernameFilter = String(url.searchParams.get('username') || '').trim();
        const limitRaw = Number(url.searchParams.get('limit') || 150);
        const limit = Math.max(1, Math.min(500, Number.isFinite(limitRaw) ? limitRaw : 150));

        // Primary source: dedicated public.ec_login_logs table (from 002_login_logs.sql)
        let query = supabase
          .from('ec_login_logs')
          .select('id, username, event_type, ip_address, device_label, user_agent, success, created_at')
          .order('id', { ascending: false })
          .limit(limit);
        if (usernameFilter) {
          query = query.ilike('username', `%${usernameFilter}%`);
        }
        const { data: tableLogs, error: tableErr } = await query;
        if (!tableErr && Array.isArray(tableLogs) && tableLogs.length > 0) {
          return jsonResp(req, { success: true, logs: tableLogs });
        }

        // Seamless fallback: synthesize timeline from ec_users.data.login_history
        // (guarantees Admin Login Details works immediately even before 002_login_logs.sql is applied)
        const { data: usersRows } = await supabase
          .from('ec_users')
          .select('username, display_name, data')
          .limit(MAX_ACCOUNT_QUERY_LIMIT);

        const qLower = usernameFilter.toLowerCase();
        const merged: Array<Record<string, unknown>> = [];
        for (const u of (usersRows || [])) {
          const display = String(u.display_name || u.username || '');
          if (qLower && !display.toLowerCase().includes(qLower) && !String(u.username || '').toLowerCase().includes(qLower)) {
            continue;
          }
          const hist = Array.isArray(u.data?.login_history) ? u.data.login_history : [];
          hist.forEach((h: any, idx: number) => {
            merged.push({
              id: `${u.username}-${idx}`,
              username: display,
              event_type: String(h.event_type || 'login'),
              ip_address: String(h.ip_address || ''),
              device_label: String(h.device_label || 'Unknown Device'),
              user_agent: String(h.user_agent || ''),
              success: h.success !== false,
              created_at: String(h.created_at || ''),
            });
          });
        }
        merged.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
        return jsonResp(req, { success: true, logs: merged.slice(0, limit) });
      }

      if (req.method === 'POST' && path === '/admin/user_action') {
        const { action, target_username, new_password } = await req.json().catch(() => ({}));
        const k = String(target_username || '').trim().toLowerCase();
        if (!k || k === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '无效的目标学生账号' }, 400);
        }
        const { data: row } = await supabase.from('ec_users').select('username, data').eq('username', k).maybeSingle();
        if (!row) return jsonResp(req, { success: false, error: '目标账号不存在' }, 404);

        if (action === 'reset_password') {
          const np = String(new_password || '').trim();
          if (np.length < 4) return jsonResp(req, { success: false, error: '新密码至少 4 位' }, 400);
          const pwHash = await hashPasswordPbkdf2(np);
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.token_version = Math.max(1, Number(d.token_version || 1)) + 1;
          await supabase.from('ec_users').update({ password_hash: pwHash, data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, 'reset_password', k, req);
          return jsonResp(req, { success: true, message: '密码已安全重置 (PBKDF2)，该账号旧登录会话已立即失效' });
        }
        if (action === 'toggle_status') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.disabled = !d.disabled;
          if (d.disabled) {
            d.token_version = Math.max(1, Number(d.token_version || 1)) + 1;
          } else {
            d.anti_addiction_ban_until = '';
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          lbCacheAt = 0;
          await writeAudit(sess.sub, d.disabled ? 'disable_user' : 'enable_user', k, req);
          return jsonResp(req, { success: true, is_disabled: d.disabled, message: d.disabled ? '账号已停用并吊销所有在线会话' : '账号已恢复启用' });
        }
        if (action === 'reset_stats') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.stats = { vocab_reviewed: 0, vocab_correct: 0, grammar_completed: 0, grammar_correct: 0, grammar_unique_ids: [] };
          if (Array.isArray(d.words)) {
            d.words = d.words.map((w: any) => ({ ...w, correct_count: 0, wrong_count: 0, mastered: 0 }));
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          lbCacheAt = 0;
          await writeAudit(sess.sub, 'reset_stats', k, req);
          return jsonResp(req, { success: true, message: '刷题统计已清零' });
        }
        if (action === 'delete_user') {
          await supabase.from('ec_classes').update({ teacher_username: '' }).ilike('teacher_username', k);
          await supabase.from('ec_users').delete().eq('username', k);
          lbCacheAt = 0;
          await writeAudit(sess.sub, 'delete_user', k, req);
          return jsonResp(req, { success: true, message: '账号已永久删除' });
        }
        return jsonResp(req, { success: false, error: '未知管理操作' }, 400);
      }

      // ---- GET /admin/user_wordbanks (Zero-Trust Admin Inspection of Student Word Banks) ----
      if (req.method === 'GET' && path === '/admin/user_wordbanks') {
        const k = String(url.searchParams.get('username') || '').trim().toLowerCase();
        if (!k || k === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '无效的学生账号' }, 400);
        }
        const { data: row } = await supabase.from('ec_users').select('username, data').eq('username', k).maybeSingle();
        if (!row) return jsonResp(req, { success: false, error: '目标账号不存在' }, 404);
        const d = (row.data && typeof row.data === 'object') ? row.data : { lists: [], words: [] };
        const lists = Array.isArray(d.lists) ? d.lists : [];
        const words = Array.isArray(d.words) ? d.words : [];
        return jsonResp(req, { success: true, lists, words });
      }

      // ---- POST /admin/user_wordbank_action (Admin CRUD on a Student's Word Bank) ----
      if (req.method === 'POST' && path === '/admin/user_wordbank_action') {
        const body = await req.json().catch(() => ({}));
        const action = String(body.action || '');
        const k = String(body.target_username || '').trim().toLowerCase();
        if (!k || k === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '无效的目标学生账号' }, 400);
        }
        const { data: row } = await supabase.from('ec_users').select('username, data').eq('username', k).maybeSingle();
        if (!row) return jsonResp(req, { success: false, error: '目标账号不存在' }, 404);

        const d = (row.data && typeof row.data === 'object') ? JSON.parse(JSON.stringify(row.data)) : { lists: [], words: [], stats: {} };
        if (!Array.isArray(d.lists)) d.lists = [];
        if (!Array.isArray(d.words)) d.words = [];
        const nextNumericId = (arr: any[]) => arr.reduce((m, it) => Math.max(m, Number(it?.id) || 0), 0) + 1;

        if (action === 'create_bank') {
          const name = String(body.name || '').trim();
          const description = String(body.description || '').trim();
          if (!name) return jsonResp(req, { success: false, error: '词库单元名称不能为空' }, 400);
          const newLid = nextNumericId(d.lists);
          d.lists.push({ id: newLid, name, description, sort_order: d.lists.length + 1, created_at: new Date().toISOString() });
          const items = Array.isArray(body.words) ? body.words : [];
          for (const item of items) {
            const w = String(item?.word || '').trim();
            const m = String(item?.meaning || '').trim();
            if (!w || !m) continue;
            d.words.push({
              id: nextNumericId(d.words),
              list_id: newLid,
              word: w,
              meaning: m,
              phonetic: String(item?.phonetic || '').trim(),
              synonyms: String(item?.synonyms || '').trim().slice(0, 300),
              antonyms: String(item?.antonyms || '').trim().slice(0, 300),
              example_en: String(item?.example_en || '').trim(),
              example_cn: String(item?.example_cn || '').trim(),
              wrong_count: 0,
              correct_count: 0,
              mastered: 0,
            });
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, 'admin_create_user_bank', `${k}:${name}`, req);
          return jsonResp(req, { success: true, list_id: newLid });
        }

        if (action === 'delete_bank') {
          const lid = Number(body.list_id);
          d.lists = d.lists.filter((l: any) => Number(l.id) !== lid);
          d.words = d.words.filter((w: any) => Number(w.list_id) !== lid);
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, 'admin_delete_user_bank', `${k}:${lid}`, req);
          return jsonResp(req, { success: true, message: '词库单元已删除' });
        }

        if (action === 'add_words') {
          const lid = Number(body.list_id);
          const target = d.lists.find((l: any) => Number(l.id) === lid);
          if (!target) return jsonResp(req, { success: false, error: '词库单元不存在' }, 404);
          const items = Array.isArray(body.words) ? body.words : [];
          let added = 0;
          for (const item of items) {
            const w = String(item?.word || '').trim();
            const m = String(item?.meaning || '').trim();
            if (!w || !m) continue;
            d.words.push({
              id: nextNumericId(d.words),
              list_id: lid,
              word: w,
              meaning: m,
              phonetic: String(item?.phonetic || '').trim(),
              synonyms: String(item?.synonyms || '').trim().slice(0, 300),
              antonyms: String(item?.antonyms || '').trim().slice(0, 300),
              example_en: String(item?.example_en || '').trim(),
              example_cn: String(item?.example_cn || '').trim(),
              wrong_count: 0,
              correct_count: 0,
              mastered: 0,
            });
            added++;
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, 'admin_add_user_words', `${k}:${target.name}(+${added})`, req);
          return jsonResp(req, { success: true, added, list_name: target.name, list_description: target.description || '' });
        }

        if (action === 'delete_word') {
          const wid = Number(body.word_id);
          d.words = d.words.filter((w: any) => Number(w.id) !== wid);
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, 'admin_delete_user_word', `${k}:${wid}`, req);
          return jsonResp(req, { success: true, message: '词汇已移除' });
        }

        return jsonResp(req, { success: false, error: '未知词库管理操作' }, 400);
      }

      // ---- POST /admin/wordbanks/broadcast (Push Word Bank to All Cloud Students via Service Role) ----
      if (req.method === 'POST' && path === '/admin/wordbanks/broadcast') {
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || '').trim();
        const description = String(body.description || '').trim();
        const wordItems = Array.isArray(body.words) ? body.words : [];
        if (!name) return jsonResp(req, { success: false, error: '词库单元名称不能为空' }, 400);

        const { data: rows } = await supabase
          .from('ec_users')
          .select('username, data')
          .limit(MAX_ACCOUNT_QUERY_LIMIT);

        let pushed = 0;
        const nextNumericId = (arr: any[]) => arr.reduce((m, it) => Math.max(m, Number(it?.id) || 0), 0) + 1;
        for (const u of (rows || [])) {
          const k = String(u.username || '').toLowerCase();
          if (!k || k === ADMIN_USERNAME) continue;
          if (u.data && u.data.role === 'teacher') continue;
          const d = (u.data && typeof u.data === 'object') ? JSON.parse(JSON.stringify(u.data)) : { lists: [], words: [], stats: {} };
          if (!Array.isArray(d.lists)) d.lists = [];
          if (!Array.isArray(d.words)) d.words = [];

          let target = d.lists.find((l: any) => String(l.name || '').trim().toLowerCase() === name.toLowerCase());
          if (!target) {
            target = { id: nextNumericId(d.lists), name, description, sort_order: d.lists.length + 1, created_at: new Date().toISOString() };
            d.lists.push(target);
          } else if (description) {
            target.description = description;
          }

          const existingWords = new Set(
            d.words.filter((w: any) => Number(w.list_id) === Number(target.id)).map((w: any) => String(w.word || '').toLowerCase()),
          );
          for (const item of wordItems) {
            const w = String(item?.word || '').trim();
            const m = String(item?.meaning || '').trim();
            if (!w || !m || existingWords.has(w.toLowerCase())) continue;
            existingWords.add(w.toLowerCase());
            d.words.push({
              id: nextNumericId(d.words),
              list_id: target.id,
              word: w,
              meaning: m,
              phonetic: String(item?.phonetic || '').trim(),
              synonyms: String(item?.synonyms || '').trim().slice(0, 300),
              antonyms: String(item?.antonyms || '').trim().slice(0, 300),
              example_en: String(item?.example_en || '').trim(),
              example_cn: String(item?.example_cn || '').trim(),
              wrong_count: 0,
              correct_count: 0,
              mastered: 0,
            });
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          pushed++;
        }
        await writeAudit(sess.sub, 'broadcast_wordbank', `${name}->${pushed}`, req);
        return jsonResp(req, { success: true, pushed_students: pushed });
      }

      // ---- POST /admin/storage/signed_upload (Private Bucket + Magic-Byte Validation) ----
      if (req.method === 'POST' && path === '/admin/storage/signed_upload') {
        const { filename = '', content_base64 = '' } = await req.json().catch(() => ({}));
        const cleanName = String(filename).trim();
        if (!/^[A-Za-z0-9._-]{1,100}$/.test(cleanName) || cleanName.includes('..')) {
          return jsonResp(req, { success: false, error: '非法文件名或路径穿越' }, 400);
        }
        const ext = cleanName.slice(cleanName.lastIndexOf('.')).toLowerCase();
        if (!['.txt', '.csv', '.pdf', '.png', '.jpg', '.jpeg', '.mp4'].includes(ext)) {
          return jsonResp(req, { success: false, error: '不支持的文件类型' }, 400);
        }
        const bytes = Uint8Array.from(atob(String(content_base64 || '')), (c) => c.charCodeAt(0));
        if (bytes.length === 0 || bytes.length > 5 * 1024 * 1024) {
          return jsonResp(req, { success: false, error: '文件为空或超过 5 MB 限制' }, 413);
        }
        // Binary magic-byte validation
        if (ext === '.png' && !(bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47)) {
          return jsonResp(req, { success: false, error: 'PNG 文件头魔数校验失败' }, 400);
        }
        if ((ext === '.jpg' || ext === '.jpeg') && !(bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)) {
          return jsonResp(req, { success: false, error: 'JPEG 文件头魔数校验失败' }, 400);
        }
        if (ext === '.pdf' && new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
          return jsonResp(req, { success: false, error: 'PDF 文件头魔数校验失败' }, 400);
        }
        if (ext === '.mp4' && new TextDecoder().decode(bytes.slice(4, 8)) !== 'ftyp') {
          return jsonResp(req, { success: false, error: 'MP4 文件头魔数校验失败' }, 400);
        }
        if ((ext === '.txt' || ext === '.csv') && bytes.includes(0)) {
          return jsonResp(req, { success: false, error: '文本文件包含二进制空字节，已拦截' }, 400);
        }

        const storagePath = `wordbanks/${Date.now()}_${cleanName}`;
        const { error: upErr } = await supabase.storage.from('ec-private-assets').upload(storagePath, bytes, { upsert: false });
        if (upErr) return jsonResp(req, { success: false, error: '私有存储上传失败' }, 500);
        await writeAudit(sess.sub, 'private_upload', storagePath, req);
        return jsonResp(req, { success: true, storage_path: storagePath });
      }

      // ---- GET /admin/classes (Admin Class & Teacher Grouping Overview — lightweight JSON projection) ----
      if (req.method === 'GET' && path === '/admin/classes') {
        const [{ data: classRows }, { data: userRows }, { data: annRows }] = await Promise.all([
          supabase.from('ec_classes').select('id, name, teacher_username, created_at').order('id', { ascending: true }),
          supabase.from('ec_users').select('username, display_name, role:data->>role, class_id:data->>class_id, disabled:data->>disabled, hidden_account:data->>hidden_account').limit(MAX_ACCOUNT_QUERY_LIMIT),
          supabase.from('ec_announcements').select('id, class_id'),
        ]);

        const classNameMap = new Map<number, string>();
        for (const c of (classRows || [])) classNameMap.set(Number(c.id), String(c.name || ''));

        const studentCounts = new Map<number, number>();
        const annCounts = new Map<number, number>();
        for (const a of (annRows || [])) {
          const cid = Number(a.class_id);
          annCounts.set(cid, (annCounts.get(cid) || 0) + 1);
        }

        const teachers: Array<{ id: string; username: string; is_disabled: boolean }> = [];
        const students: Array<{ id: string; username: string; class_id: number | null; class_name: string; is_disabled: boolean }> = [];
        const teacherDisplayMap = new Map<string, string>();

        for (const u of (userRows || []) as any[]) {
          const k = String(u.username || '').toLowerCase();
          if (!k || k === ADMIN_USERNAME) continue;
          if (u.hidden_account === true || u.hidden_account === 'true') continue;
          const display = String(u.display_name || u.username || k);
          const isDis = u.disabled === true || u.disabled === 'true';
          if (u.role === 'teacher') {
            teachers.push({ id: k, username: display, is_disabled: isDis });
            teacherDisplayMap.set(k, display);
          } else {
            const cid = (u.class_id !== undefined && u.class_id !== null && u.class_id !== '') ? Number(u.class_id) : null;
            if (cid && classNameMap.has(cid)) {
              studentCounts.set(cid, (studentCounts.get(cid) || 0) + 1);
            }
            students.push({
              id: k,
              username: display,
              class_id: cid && classNameMap.has(cid) ? cid : null,
              class_name: cid && classNameMap.has(cid) ? (classNameMap.get(cid) || '') : '',
              is_disabled: isDis,
            });
          }
        }
        teachers.sort((a, b) => a.username.localeCompare(b.username));
        students.sort((a, b) => a.username.localeCompare(b.username));

        const classes = (classRows || []).map((c) => {
          const cid = Number(c.id);
          const tk = String(c.teacher_username || '').trim().toLowerCase();
          return {
            id: cid,
            name: String(c.name || ''),
            teacher_user_id: tk || null,
            teacher_username: tk ? (teacherDisplayMap.get(tk) || tk) : '',
            student_count: studentCounts.get(cid) || 0,
            announcement_count: annCounts.get(cid) || 0,
            created_at: String(c.created_at || ''),
          };
        });

        return jsonResp(req, { success: true, classes, teachers, students });
      }

      // ---- POST /admin/classes (Create Class) ----
      if (req.method === 'POST' && path === '/admin/classes') {
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || '').trim();
        const teacherKey = String(body.teacher_id || '').trim().toLowerCase();
        if (!name || name.length > 60) {
          return jsonResp(req, { success: false, error: '班级名称不能为空且不超过 60 字' }, 400);
        }
        const { data: dup } = await supabase.from('ec_classes').select('id').ilike('name', name).maybeSingle();
        if (dup) return jsonResp(req, { success: false, error: '该班级名称已存在' }, 400);

        if (teacherKey) {
          const { data: trow } = await supabase.from('ec_users').select('username, data').eq('username', teacherKey).maybeSingle();
          if (!trow || trow.data?.role !== 'teacher') {
            return jsonResp(req, { success: false, error: '所选教师账号不存在' }, 400);
          }
        }
        const { data: inserted, error } = await supabase
          .from('ec_classes')
          .insert({ name, teacher_username: teacherKey })
          .select('id')
          .single();
        if (error) return jsonResp(req, { success: false, error: '班级创建失败' }, 400);
        await writeAudit(sess.sub, 'create_class', `${name}:${teacherKey || 'none'}`, req);
        return jsonResp(req, { success: true, class_id: Number(inserted.id), message: '班级创建成功' });
      }

      // ---- POST /admin/classes/rename (Admin Rename Class) ----
      if (req.method === 'POST' && path === '/admin/classes/rename') {
        const body = await req.json().catch(() => ({}));
        const cid = Number(body.class_id);
        const name = String(body.name || '').trim();
        if (!Number.isFinite(cid) || cid <= 0) {
          return jsonResp(req, { success: false, error: '无效的班级 ID' }, 400);
        }
        if (!name || name.length > 60) {
          return jsonResp(req, { success: false, error: '班级名称不能为空且不超过 60 字' }, 400);
        }
        const [{ data: cls }, { data: dup }] = await Promise.all([
          supabase.from('ec_classes').select('id, name').eq('id', cid).maybeSingle(),
          supabase.from('ec_classes').select('id, name').ilike('name', name).maybeSingle(),
        ]);
        if (!cls) return jsonResp(req, { success: false, error: '班级不存在' }, 404);
        if (dup && Number(dup.id) !== cid) {
          return jsonResp(req, { success: false, error: '该班级名称已被其他班级使用' }, 400);
        }
        const oldName = String(cls.name || '');
        const { error: updErr } = await supabase.from('ec_classes').update({ name }).eq('id', cid);
        if (updErr) return jsonResp(req, { success: false, error: '重命名班级失败' }, 400);
        try {
          const allFiles = await readHubFilesIndex();
          let fileChanged = false;
          for (const f of allFiles) {
            if (Number(f?.class_id || 0) === cid && f.class_name !== name) {
              f.class_name = name;
              fileChanged = true;
            }
          }
          if (fileChanged) await writeHubFilesIndex(allFiles);
        } catch {
          // Non-blocking metadata refresh
        }
        await writeAudit(sess.sub, 'rename_class', `${cid}:${oldName}->${name}`, req);
        return jsonResp(req, { success: true, class_id: cid, name, old_name: oldName, message: `班级已重命名为「${name}」` });
      }

      // ---- POST /admin/classes/assign_teacher ----
      if (req.method === 'POST' && path === '/admin/classes/assign_teacher') {
        const body = await req.json().catch(() => ({}));
        const cid = Number(body.class_id);
        const teacherKey = String(body.teacher_id || '').trim().toLowerCase();
        if (!Number.isFinite(cid) || cid <= 0) return jsonResp(req, { success: false, error: '无效的班级 ID' }, 400);
        const [{ data: cls }, teacherRes] = await Promise.all([
          supabase.from('ec_classes').select('id').eq('id', cid).maybeSingle(),
          teacherKey
            ? supabase.from('ec_users').select('username, role:data->>role').eq('username', teacherKey).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        if (!cls) return jsonResp(req, { success: false, error: '班级不存在' }, 404);
        if (teacherKey && (!teacherRes.data || (teacherRes.data as any).role !== 'teacher')) {
          return jsonResp(req, { success: false, error: '目标教师账号不存在' }, 400);
        }
        await supabase.from('ec_classes').update({ teacher_username: teacherKey }).eq('id', cid);
        await writeAudit(sess.sub, 'assign_teacher', `class:${cid}->${teacherKey || 'none'}`, req);
        return jsonResp(req, { success: true, message: '任课教师已更新' });
      }

      // ---- DELETE /admin/classes/<id> ----
      const delClassMatch = req.method === 'DELETE' ? path.match(/^\/admin\/classes\/(\d+)$/) : null;
      if (delClassMatch) {
        const cid = Number(delClassMatch[1]);
        const { data: cls } = await supabase.from('ec_classes').select('id, name').eq('id', cid).maybeSingle();
        if (!cls) return jsonResp(req, { success: false, error: '班级不存在' }, 404);

        const nowIso = new Date().toISOString();
        const { data: usersRows } = await supabase.from('ec_users').select('username, data').limit(MAX_ACCOUNT_QUERY_LIMIT);
        for (const u of (usersRows || [])) {
          if (!u.data || typeof u.data !== 'object') continue;
          const inDeletedClass = Number(u.data.class_id || 0) === cid;
          const trs = Array.isArray(u.data.transfer_requests) ? u.data.transfer_requests : [];
          let trChanged = false;
          const nextTrs = trs.map((tr: any) => {
            if (tr && tr.status === 'pending' && (Number(tr.from_class_id) === cid || Number(tr.to_class_id) === cid)) {
              trChanged = true;
              return { ...tr, status: 'cancelled', response_note: '相关班级已删除，申请自动关闭', resolved_at: nowIso };
            }
            return tr;
          });
          if (inDeletedClass || trChanged) {
            const nextData = { ...u.data };
            if (inDeletedClass) nextData.class_id = null;
            if (trChanged) nextData.transfer_requests = nextTrs;
            await supabase.from('ec_users').update({ data: nextData, updated_at: nowIso }).eq('username', u.username);
          }
        }
        await supabase.from('ec_classes').delete().eq('id', cid);
        lbCacheAt = 0;
        await writeAudit(sess.sub, 'delete_class', `${cid}:${cls.name}`, req);
        return jsonResp(req, { success: true, message: '班级已删除（学生账号已保留）' });
      }

      // ---- POST /admin/classes/assign_student ----
      if (req.method === 'POST' && path === '/admin/classes/assign_student') {
        const body = await req.json().catch(() => ({}));
        const studentKey = String(body.student_id || '').trim().toLowerCase();
        const rawCid = body.class_id;
        const cid = (rawCid !== null && rawCid !== undefined && rawCid !== '' && Number(rawCid) > 0) ? Number(rawCid) : null;
        if (!studentKey || studentKey === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '只能为学生账号分配班级' }, 400);
        }
        const [{ data: row }, clsRes] = await Promise.all([
          supabase.from('ec_users').select('username, data').eq('username', studentKey).maybeSingle(),
          cid !== null
            ? supabase.from('ec_classes').select('id').eq('id', cid).maybeSingle()
            : Promise.resolve({ data: { id: null } }),
        ]);
        if (!row || row.data?.role === 'teacher') {
          return jsonResp(req, { success: false, error: '只能为学生账号分配班级' }, 400);
        }
        if (cid !== null && !clsRes.data) {
          return jsonResp(req, { success: false, error: '目标班级不存在' }, 404);
        }
        const nowIso = new Date().toISOString();
        const prevCid = (row.data && row.data.class_id !== undefined && row.data.class_id !== null && row.data.class_id !== '')
          ? Number(row.data.class_id)
          : null;
        const nextData = (row.data && typeof row.data === 'object') ? { ...row.data, class_id: cid } : { role: 'student', class_id: cid, lists: [], words: [], stats: {} };
        if (prevCid !== cid && Array.isArray(nextData.transfer_requests)) {
          nextData.transfer_requests = nextData.transfer_requests.map((tr: any) =>
            (tr && tr.status === 'pending')
              ? { ...tr, status: 'cancelled', response_note: '管理员已调整该学生班级，申请自动关闭', resolved_at: nowIso }
              : tr
          );
        }
        await supabase.from('ec_users').update({ data: nextData, updated_at: nowIso }).eq('username', studentKey);
        if (lbCacheRows) {
          const hit = lbCacheRows.find((r) => r.key === studentKey);
          if (hit) hit.class_id = cid;
        }
        await writeAudit(sess.sub, 'assign_student', `${studentKey}->class:${cid ?? 'none'}`, req);
        return jsonResp(req, { success: true, message: '学生班级分组已保存' });
      }

      // ---- POST /admin/teachers (Create Teacher Account) ----
      if (req.method === 'POST' && path === '/admin/teachers') {
        const body = await req.json().catch(() => ({}));
        const uname = String(body.username || '').trim();
        const key = uname.toLowerCase();
        const pw = String(body.password || '').trim();
        const rawCid = body.class_id;
        const cid = (rawCid !== null && rawCid !== undefined && rawCid !== '' && Number(rawCid) > 0) ? Number(rawCid) : null;

        if (uname.length < 2 || uname.length > 40) {
          return jsonResp(req, { success: false, error: '教师账号长度需在 2-40 字符之间' }, 400);
        }
        if (key === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '不能使用管理员保留账号名' }, 400);
        }
        if (pw.length < 4) {
          return jsonResp(req, { success: false, error: '密码至少需要 4 个字符' }, 400);
        }
        const { data: existing } = await supabase.from('ec_users').select('username').eq('username', key).maybeSingle();
        if (existing) {
          return jsonResp(req, { success: false, error: '该用户名已存在' }, 400);
        }
        const pwHash = await hashPasswordPbkdf2(pw);
        const { error } = await supabase.from('ec_users').insert({
          username: key,
          display_name: uname,
          email: `${key}@school.teacher`,
          password_hash: pwHash,
          data: { role: 'teacher', disabled: false, lists: [], words: [], stats: {} },
          updated_at: new Date().toISOString(),
        });
        if (error) return jsonResp(req, { success: false, error: '教师账号创建失败' }, 400);
        if (cid !== null) {
          await supabase.from('ec_classes').update({ teacher_username: key }).eq('id', cid);
        }
        await writeAudit(sess.sub, 'create_teacher', `${key}:class:${cid ?? 'none'}`, req);
        return jsonResp(req, { success: true, teacher: { id: key, username: uname }, message: `教师账号「${uname}」创建成功` });
      }

      // ---- GET /admin/security (Security Shield Policy + IP Blocklist + Recent Threat Summary) ----
      if (req.method === 'GET' && path === '/admin/security') {
        const pol = await readSecurityPolicy(true);
        const cutoff24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const { data: threatRows } = await supabase
          .from('ec_login_logs')
          .select('id, username, event_type, ip_address, device_label, created_at')
          .eq('success', false)
          .gte('created_at', cutoff24h)
          .order('created_at', { ascending: false })
          .limit(80);
        return jsonResp(req, {
          success: true,
          policy: pol,
          current_admin_ip: ip,
          recent_threats: threatRows || [],
        });
      }

      // ---- POST /admin/security/policy (Toggle Registration Lock & Optional School Invite Code) ----
      if (req.method === 'POST' && path === '/admin/security/policy') {
        const body = await req.json().catch(() => ({}));
        const pol = await readSecurityPolicy(true);
        if (typeof body.registration_locked === 'boolean') {
          pol.registration_locked = body.registration_locked;
        }
        if (typeof body.invite_code === 'string') {
          pol.invite_code = body.invite_code.trim().slice(0, 64);
        }
        await writeSecurityPolicy(pol);
        await writeAudit(sess.sub, 'update_security_policy', `reg_locked=${pol.registration_locked},invite=${Boolean(pol.invite_code)}`, req);
        return jsonResp(req, {
          success: true,
          policy: pol,
          message: pol.registration_locked
            ? '已开启注册锁定：外部无法新注册任何账号'
            : (pol.invite_code ? '已开启校园邀请码保护注册' : '安全策略已保存'),
        });
      }

      // ---- POST /admin/security/block_ip (Permanently Block Malicious IP at Firewall Edge) ----
      if (req.method === 'POST' && path === '/admin/security/block_ip') {
        const body = await req.json().catch(() => ({}));
        const targetIp = String(body.ip || '').trim().slice(0, 64);
        const reason = String(body.reason || '管理员手动封禁').trim().slice(0, 160);
        if (!targetIp || targetIp === 'unknown' || !/^[0-9a-fA-F.:]+$/.test(targetIp)) {
          return jsonResp(req, { success: false, error: '无效的 IP 地址格式' }, 400);
        }
        if (targetIp === ip) {
          return jsonResp(req, { success: false, error: '安全保护：不能封禁您当前正在使用的管理员 IP' }, 400);
        }
        const pol = await readSecurityPolicy(true);
        const filtered = pol.blocked_ips.filter((b) => String(b.ip).trim() !== targetIp);
        filtered.unshift({
          ip: targetIp,
          reason,
          blocked_at: new Date().toISOString(),
          blocked_by: sess.display_name || sess.sub,
        });
        pol.blocked_ips = filtered.slice(0, 200);
        await writeSecurityPolicy(pol);
        await writeAudit(sess.sub, 'block_ip', `${targetIp}:${reason}`, req);
        return jsonResp(req, { success: true, policy: pol, message: `已封禁 IP「${targetIp}」，该 IP 的所有请求将被防火墙直接拦截` });
      }

      // ---- POST /admin/security/unblock_ip ----
      if (req.method === 'POST' && path === '/admin/security/unblock_ip') {
        const body = await req.json().catch(() => ({}));
        const targetIp = String(body.ip || '').trim().slice(0, 64);
        const pol = await readSecurityPolicy(true);
        pol.blocked_ips = pol.blocked_ips.filter((b) => String(b.ip).trim() !== targetIp);
        // Grant a 30-minute Auto-WAF grace window so past hack_attempt logs don't immediately re-ban an admin-unblocked IP
        autoWafBanCache.set(targetIp, { until: 0, checkedAt: Date.now() + 30 * 60 * 1000 });
        await writeSecurityPolicy(pol);
        await writeAudit(sess.sub, 'unblock_ip', targetIp, req);
        return jsonResp(req, { success: true, policy: pol, message: `已解除 IP「${targetIp}」的封禁` });
      }
    }

    // ---- TEACHER ROUTES (Strictly server-verified teacher JWT & owned classes only!) ----
    if (path.startsWith('/teacher/')) {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录教师账号' }, 401);
      if (!sess.is_teacher) {
        await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
        return neonJsonResp(req, { success: false, error: '权限不足：仅教师账号可访问此功能' }, 403, 'Unauthorized Teacher Escalation', path);
      }

      const { data: ownedClassesRaw } = await supabase
        .from('ec_classes')
        .select('id, name, teacher_username, created_at')
        .ilike('teacher_username', sess.sub)
        .order('id', { ascending: true });

      const ownedClasses = (ownedClassesRaw || []).map((c) => ({
        id: Number(c.id),
        name: String(c.name || ''),
        teacher_user_id: String(c.teacher_username || '').toLowerCase(),
        created_at: String(c.created_at || ''),
      }));
      const ownedIds = ownedClasses.map((c) => c.id);

      const resolveClassId = (rawReq: unknown): { ok: boolean; activeId: number | null; activeName: string } => {
        if (ownedClasses.length === 0) return { ok: true, activeId: null, activeName: '' };
        if (rawReq !== null && rawReq !== undefined && String(rawReq).trim() !== '' && Number(rawReq) > 0) {
          const reqId = Number(rawReq);
          if (!ownedIds.includes(reqId)) return { ok: false, activeId: null, activeName: '' };
          const found = ownedClasses.find((c) => c.id === reqId)!;
          return { ok: true, activeId: found.id, activeName: found.name };
        }
        return { ok: true, activeId: ownedClasses[0].id, activeName: ownedClasses[0].name };
      };

      // ---- GET /teacher/overview ----
      if (req.method === 'GET' && path === '/teacher/overview') {
        const tRes = await buildTeacherOverviewPayload(sess.sub, url.searchParams.get('class_id'));
        if (tRes.forbidden) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '无权访问非本人负责的班级' }, 403, 'Cross-Class Teacher Access Denied', path);
        }
        return jsonResp(req, tRes.payload);
      }

      // ---- GET /teacher/student_tracking (Strictly scoped to teacher's owned classes) ----
      if (req.method === 'GET' && path === '/teacher/student_tracking') {
        const targetKey = String(url.searchParams.get('username') || '').trim().toLowerCase();
        if (!ownedIds.length || !targetKey || targetKey === ADMIN_USERNAME) {
          return neonJsonResp(req, { success: false, error: '无权查看非本班学生学情' }, 403, 'Cross-Class Tracking Denied', path);
        }
        const { data: row } = await supabase.from('ec_users').select('username, display_name, data').eq('username', targetKey).maybeSingle();
        if (!row || row.data?.role === 'teacher' || !ownedIds.includes(Number(row.data?.class_id || 0))) {
          return neonJsonResp(req, { success: false, error: '权限不足：该学生不属于您负责的班级' }, 403, 'Cross-Class Tracking Denied', path);
        }
        const d = (row.data && typeof row.data === 'object') ? row.data : {};
        return jsonResp(req, {
          success: true,
          username: String(row.display_name || row.username || targetKey),
          summary: extractTrackingSummary(d),
          historical_stats: extractHistoricalStats(d),
          wrong_questions: Array.isArray(d.wrong_questions) ? d.wrong_questions : [],
          question_logs: Array.isArray(d.question_logs) ? d.question_logs : [],
          activity_sessions: Array.isArray(d.activity_sessions) ? d.activity_sessions : [],
          activity_alerts: Array.isArray(d.activity_alerts) ? d.activity_alerts : [],
          login_history: Array.isArray(d.login_history) ? d.login_history.slice(0, 20) : [],
        });
      }

      // ---- GET /teacher/leaderboard ----
      if (req.method === 'GET' && path === '/teacher/leaderboard') {
        const res = resolveClassId(url.searchParams.get('class_id'));
        if (!res.ok) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '无权访问非本人负责的班级' }, 403, 'Cross-Class Leaderboard Access Denied', path);
        }
        const sortKey = ['total', 'vocab', 'grammar'].includes(url.searchParams.get('sort') || '')
          ? (url.searchParams.get('sort') as string)
          : 'total';
        if (res.activeId === null) {
          return jsonResp(req, { success: true, classes: [], active_class_id: null, active_class_name: '', sort: sortKey, total_students: 0, entries: [] });
        }
        const { data: rows } = await supabase
          .from('ec_users')
          .select('username, display_name, data, updated_at')
          .eq('data->>class_id', String(res.activeId))
          .limit(MAX_LEADERBOARD_ENTRIES);
        const entries = (rows || [])
          .filter((r) => {
            const k = String(r.username || '').toLowerCase();
            if (!k || k === ADMIN_USERNAME) return false;
            const d = (r.data && typeof r.data === 'object') ? r.data : {};
            if (d.disabled || d.role === 'teacher' || d.hidden_account === true || d.hidden_account === 'true') return false;
            return Number(d.class_id || 0) === res.activeId;
          })
          .map((r) => {
            const d = (r.data && typeof r.data === 'object') ? r.data : {};
            const words = Array.isArray(d.words) ? d.words : [];
            const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
            const wordAtt = words.reduce((a: number, w: any) => a + (w.correct_count || 0) + (w.wrong_count || 0), 0);
            const wordOk = words.reduce((a: number, w: any) => a + (w.correct_count || 0), 0);
            const mastered = new Set(words.filter((w: any) => w.mastered).map((w: any) => String(w.word || '').toLowerCase())).size;
            const vr = Math.max(Number(st.vocab_reviewed || 0), wordAtt);
            const vc = Math.min(vr, Math.max(Number(st.vocab_correct || 0), wordOk));
            const gc = Number(st.grammar_completed || 0);
            const gok = Math.min(gc, Number(st.grammar_correct || 0));
            const gUniq = Array.isArray(st.grammar_unique_ids) ? st.grammar_unique_ids.length : 0;
            const tot = vr + gc;
            const accPct = tot > 0 ? Math.min(100, Math.round(((vc + gok) / tot) * 100)) : 0;
            const score = vr * 2 + vc + gc * 3 + gok * 2 + mastered * 4;
            return {
              username: String(r.display_name || r.username),
              is_me: false,
              vocab_reviewed: vr,
              vocab_correct: vc,
              vocab_mastered: mastered,
              grammar_completed: gc,
              grammar_correct: gok,
              grammar_unique: gUniq,
              accuracy_pct: accPct,
              total_score: score,
              last_active_at: st.last_active_at || r.updated_at || '',
            };
          });
        if (sortKey === 'vocab') {
          entries.sort((a, b) => (b.vocab_reviewed - a.vocab_reviewed) || (b.vocab_mastered - a.vocab_mastered));
        } else if (sortKey === 'grammar') {
          entries.sort((a, b) => (b.grammar_completed - a.grammar_completed) || (b.grammar_unique - a.grammar_unique));
        } else {
          entries.sort((a, b) => (b.total_score - a.total_score) || ((b.vocab_reviewed + b.grammar_completed) - (a.vocab_reviewed + a.grammar_completed)));
        }
        entries.forEach((e: any, idx: number) => { e.rank = idx + 1; });
        return jsonResp(req, {
          success: true,
          classes: ownedClasses,
          active_class_id: res.activeId,
          active_class_name: res.activeName,
          sort: sortKey,
          total_students: entries.length,
          entries,
        });
      }

      // ---- POST /teacher/student_action (Strictly scoped to students in teacher's owned classes) ----
      if (req.method === 'POST' && path === '/teacher/student_action') {
        const body = await req.json().catch(() => ({}));
        const targetKey = String(body.target_id || body.target_username || '').trim().toLowerCase();
        const action = String(body.action || '');
        const newPassword = String(body.new_password || '').trim();

        if (!ownedIds.length || !targetKey || targetKey === ADMIN_USERNAME) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '无权操作非本班学生账号' }, 403, 'Cross-Class Student Control Denied', path);
        }
        const { data: row } = await supabase.from('ec_users').select('username, data').eq('username', targetKey).maybeSingle();
        if (!row || row.data?.role === 'teacher' || !ownedIds.includes(Number(row.data?.class_id || 0))) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：该学生不属于您负责的班级' }, 403, 'Cross-Class Student Control Denied', path);
        }

        if (action === 'reset_password') {
          if (newPassword.length < 4) return jsonResp(req, { success: false, error: '新密码至少需要 4 个字符' }, 400);
          const pwHash = await hashPasswordPbkdf2(newPassword);
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.token_version = Math.max(1, Number(d.token_version || 1)) + 1;
          await supabase.from('ec_users').update({ password_hash: pwHash, data: d, updated_at: new Date().toISOString() }).eq('username', targetKey);
          await writeAudit(sess.sub, 'teacher_reset_password', targetKey, req);
          return jsonResp(req, { success: true, message: '本班学生密码已重置，旧会话已立即失效' });
        }
        if (action === 'toggle_status') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.disabled = !d.disabled;
          if (d.disabled) {
            d.token_version = Math.max(1, Number(d.token_version || 1)) + 1;
          } else {
            d.anti_addiction_ban_until = '';
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', targetKey);
          lbCacheAt = 0;
          await writeAudit(sess.sub, d.disabled ? 'teacher_disable_student' : 'teacher_enable_student', targetKey, req);
          return jsonResp(req, { success: true, is_disabled: d.disabled, message: d.disabled ? '已停用该学生账号' : '已恢复该学生账号' });
        }
        if (action === 'reset_stats') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.stats = { vocab_reviewed: 0, vocab_correct: 0, grammar_completed: 0, grammar_correct: 0, grammar_unique_ids: [] };
          if (Array.isArray(d.words)) {
            d.words = d.words.map((w: any) => ({ ...w, correct_count: 0, wrong_count: 0, mastered: 0 }));
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', targetKey);
          lbCacheAt = 0;
          await writeAudit(sess.sub, 'teacher_reset_stats', targetKey, req);
          return jsonResp(req, { success: true, message: '该学生的刷题统计已清零' });
        }
        return jsonResp(req, { success: false, error: '不支持的操作类型' }, 400);
      }

      // ---- GET /teacher/announcements ----
      if (req.method === 'GET' && path === '/teacher/announcements') {
        const res = resolveClassId(url.searchParams.get('class_id'));
        if (!res.ok) return jsonResp(req, { success: false, error: '无权访问非本人负责的班级' }, 403);
        if (res.activeId === null) {
          return jsonResp(req, { success: true, classes: [], active_class_id: null, active_class_name: '', announcements: [] });
        }
        const { data: anns } = await supabase
          .from('ec_announcements')
          .select('id, class_id, author_username, title, content, due_note, created_at')
          .eq('class_id', res.activeId)
          .order('id', { ascending: false })
          .limit(50);
        return jsonResp(req, {
          success: true,
          classes: ownedClasses,
          active_class_id: res.activeId,
          active_class_name: res.activeName,
          announcements: anns || [],
        });
      }

      // ---- POST /teacher/announcements ----
      if (req.method === 'POST' && path === '/teacher/announcements') {
        const body = await req.json().catch(() => ({}));
        const res = resolveClassId(body.class_id);
        if (!res.ok || res.activeId === null) {
          return jsonResp(req, { success: false, error: '无权向该班级发布公告' }, 403);
        }
        const title = String(body.title || '').trim();
        const content = String(body.content || '').trim();
        const dueNote = String(body.due_note || '').trim().slice(0, 80);
        if (!title || title.length > 120) return jsonResp(req, { success: false, error: '公告标题不能为空且不超过 120 字' }, 400);
        if (!content || content.length > 2000) return jsonResp(req, { success: false, error: '公告内容不能为空且不超过 2000 字' }, 400);
        const { data: ins, error } = await supabase
          .from('ec_announcements')
          .insert({
            class_id: res.activeId,
            author_username: sess.display_name || sess.sub,
            title,
            content,
            due_note: dueNote,
          })
          .select('id')
          .single();
        if (error) return jsonResp(req, { success: false, error: '公告发布失败' }, 400);
        await writeAudit(sess.sub, 'create_announcement', `class:${res.activeId}:${title.slice(0, 40)}`, req);
        return jsonResp(req, { success: true, announcement_id: Number(ins.id), message: '班级作业公告已发布' });
      }

      // ---- DELETE /teacher/announcements/<id> ----
      const delAnnMatch = req.method === 'DELETE' ? path.match(/^\/teacher\/announcements\/(\d+)$/) : null;
      if (delAnnMatch) {
        const aid = Number(delAnnMatch[1]);
        const { data: ann } = await supabase.from('ec_announcements').select('id, class_id').eq('id', aid).maybeSingle();
        if (!ann) return jsonResp(req, { success: false, error: '公告不存在' }, 404);
        if (!ownedIds.includes(Number(ann.class_id))) {
          return jsonResp(req, { success: false, error: '无权删除其他班级的公告' }, 403);
        }
        await supabase.from('ec_announcements').delete().eq('id', aid);
        await writeAudit(sess.sub, 'delete_announcement', `ann:${aid}`, req);
        return jsonResp(req, { success: true, message: '公告已删除' });
      }

      // ---- GET /teacher/student_pool (School Student Picker + Teacher-to-Teacher Transfer Requests) ----
      if (req.method === 'GET' && path === '/teacher/student_pool') {
        const res = resolveClassId(url.searchParams.get('class_id'));
        if (!res.ok) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '无权访问非本人负责的班级' }, 403, 'Cross-Class Student Pool Access Denied', path);
        }
        if (res.activeId === null) {
          return jsonResp(req, {
            success: true,
            classes: [],
            active_class_id: null,
            active_class_name: '',
            students: [],
            incoming_requests: [],
            outgoing_requests: [],
            pending_transfer_count: 0,
          });
        }

        const teacherKey = String(sess.sub || '').toLowerCase();
        const [{ data: allClassesRaw }, { data: userRows }] = await Promise.all([
          supabase.from('ec_classes').select('id, name, teacher_username').order('id', { ascending: true }),
          supabase
            .from('ec_users')
            .select('username, display_name, role:data->>role, class_id:data->>class_id, disabled:data->>disabled, hidden_account:data->>hidden_account, transfer_requests:data->transfer_requests')
            .limit(MAX_ACCOUNT_QUERY_LIMIT),
        ]);

        const teacherDisplayMap = new Map<string, string>();
        for (const u of (userRows || []) as any[]) {
          const k = String(u.username || '').toLowerCase();
          if (k && u.role === 'teacher') {
            teacherDisplayMap.set(k, String(u.display_name || u.username || k));
          }
        }

        const classInfoMap = new Map<number, { id: number; name: string; teacher_key: string; teacher_display: string }>();
        for (const c of (allClassesRaw || []) as any[]) {
          const cid = Number(c.id);
          const tk = String(c.teacher_username || '').trim().toLowerCase();
          classInfoMap.set(cid, {
            id: cid,
            name: String(c.name || ''),
            teacher_key: tk,
            teacher_display: tk ? (teacherDisplayMap.get(tk) || tk) : '',
          });
        }

        const incomingRequests: Array<Record<string, any>> = [];
        const outgoingRequests: Array<Record<string, any>> = [];
        const pendingByMeMap = new Map<string, string>();
        const students: Array<Record<string, any>> = [];

        for (const u of (userRows || []) as any[]) {
          const k = String(u.username || '').toLowerCase();
          if (!k || k === ADMIN_USERNAME || u.role === 'teacher') continue;
          if (u.hidden_account === true || u.hidden_account === 'true') continue;
          const display = String(u.display_name || u.username || k);
          const isDis = u.disabled === true || u.disabled === 'true';
          const rawCid = (u.class_id !== undefined && u.class_id !== null && u.class_id !== '') ? Number(u.class_id) : null;
          const clsInfo = rawCid ? classInfoMap.get(rawCid) : undefined;
          const curCid = clsInfo ? clsInfo.id : null;

          const trList = Array.isArray(u.transfer_requests) ? u.transfer_requests : [];
          for (const tr of trList) {
            if (!tr || !tr.id) continue;
            const fromCid = Number(tr.from_class_id || 0);
            const toCid = Number(tr.to_class_id || 0);
            const toTKey = String(tr.to_teacher_id || '').toLowerCase();
            const isStalePending = tr.status === 'pending' && curCid !== fromCid;
            const liveFromCls = classInfoMap.get(fromCid);
            const liveToCls = classInfoMap.get(toCid);
            const item = {
              id: String(tr.id),
              student_id: k,
              student_username: display,
              from_class_id: fromCid,
              from_class_name: liveFromCls?.name || String(tr.from_class_name || ''),
              from_teacher_id: liveFromCls?.teacher_key || String(tr.from_teacher_id || ''),
              from_teacher_username: liveFromCls?.teacher_display || String(tr.from_teacher_username || ''),
              to_class_id: toCid,
              to_class_name: liveToCls?.name || String(tr.to_class_name || ''),
              to_teacher_id: toTKey,
              to_teacher_username: teacherDisplayMap.get(toTKey) || String(tr.to_teacher_username || toTKey),
              reason: String(tr.reason || ''),
              status: isStalePending ? 'cancelled' : String(tr.status || 'pending'),
              response_note: String(tr.response_note || ''),
              resolved_by: String(tr.resolved_by || ''),
              created_at: String(tr.created_at || ''),
              resolved_at: String(tr.resolved_at || ''),
            };
            if (ownedIds.includes(fromCid) && toTKey !== teacherKey) {
              incomingRequests.push(item);
            }
            if (toTKey === teacherKey) {
              outgoingRequests.push(item);
              if (item.status === 'pending' && toCid === res.activeId) {
                pendingByMeMap.set(k, item.id);
              }
            }
          }

          let status = 'unassigned';
          if (curCid !== null && curCid === res.activeId) {
            status = 'in_active_class';
          } else if (curCid !== null && ownedIds.includes(curCid)) {
            status = 'my_other_class';
          } else if (curCid !== null && clsInfo && clsInfo.teacher_key && clsInfo.teacher_key !== teacherKey) {
            status = 'other_teacher';
          }
          students.push({
            id: k,
            username: display,
            is_disabled: isDis,
            class_id: curCid,
            class_name: clsInfo ? clsInfo.name : '',
            teacher_id: clsInfo && clsInfo.teacher_key ? clsInfo.teacher_key : null,
            teacher_username: clsInfo ? clsInfo.teacher_display : '',
            status,
            pending_by_me_request_id: pendingByMeMap.get(k) || null,
          });
        }

        students.sort((a, b) => String(a.username).localeCompare(String(b.username)));
        const sortReqs = (arr: Array<Record<string, any>>) =>
          arr.sort((a, b) => {
            const pa = a.status === 'pending' ? 0 : 1;
            const pb = b.status === 'pending' ? 0 : 1;
            if (pa !== pb) return pa - pb;
            return String(b.created_at).localeCompare(String(a.created_at));
          });
        sortReqs(incomingRequests);
        sortReqs(outgoingRequests);
        const pendingCnt = incomingRequests.filter((r) => r.status === 'pending').length;

        return jsonResp(req, {
          success: true,
          classes: ownedClasses,
          active_class_id: res.activeId,
          active_class_name: res.activeName,
          students,
          incoming_requests: incomingRequests.slice(0, 40),
          outgoing_requests: outgoingRequests.slice(0, 40),
          pending_transfer_count: pendingCnt,
        });
      }

      // ---- POST /teacher/claim_student (Directly claim ONLY unassigned or own-other-class student!) ----
      if (req.method === 'POST' && path === '/teacher/claim_student') {
        const body = await req.json().catch(() => ({}));
        const res = resolveClassId(body.class_id);
        if (!res.ok || res.activeId === null) {
          return jsonResp(req, { success: false, error: '无权向该班级添加学生' }, 403);
        }
        const studentKey = String(body.student_id || '').trim().toLowerCase();
        if (!studentKey || studentKey === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '只能选择学生账号加入班级' }, 400);
        }

        const teacherKey = String(sess.sub || '').toLowerCase();
        const [{ data: stuRow }, { data: allClassesRaw }] = await Promise.all([
          supabase.from('ec_users').select('username, display_name, data').eq('username', studentKey).maybeSingle(),
          supabase.from('ec_classes').select('id, name, teacher_username'),
        ]);
        if (!stuRow || stuRow.data?.role === 'teacher') {
          return jsonResp(req, { success: false, error: '只能选择学生账号加入班级' }, 400);
        }

        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : { role: 'student', lists: [], words: [], stats: {} };
        const curCid = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
        const disp = String(stuRow.display_name || stuRow.username || studentKey);
        if (curCid === res.activeId) {
          return jsonResp(req, { success: true, class_id: res.activeId, message: `学生「${disp}」已经在本班中` });
        }

        const curCls = curCid ? (allClassesRaw || []).find((c: any) => Number(c.id) === curCid) : null;
        const curOwner = curCls ? String(curCls.teacher_username || '').trim().toLowerCase() : '';
        // STRICT RULE: Cannot directly choose a student already chosen by another teacher!
        if (curCls && curOwner && curOwner !== teacherKey) {
          return jsonResp(req, {
            success: false,
            error: `无法直接选择：学生「${disp}」已在「${curCls.name}」（${curOwner}）名下，如有误选请向对方老师提交转班申请。`,
          }, 403);
        }

        const nowIso = new Date().toISOString();
        d.class_id = res.activeId;
        if (curCid !== null && ownedIds.includes(curCid) && Array.isArray(d.transfer_requests)) {
          d.transfer_requests = d.transfer_requests.map((tr: any) =>
            (tr && tr.status === 'pending')
              ? { ...tr, status: 'cancelled', response_note: '任课教师已将该学生调整至名下其他班级', resolved_at: nowIso }
              : tr
          );
        }
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
        if (lbCacheRows) {
          const hit = lbCacheRows.find((r) => r.key === studentKey);
          if (hit) hit.class_id = res.activeId;
        }
        await writeAudit(sess.sub, 'teacher_claim_student', `${studentKey}->class:${res.activeId}`, req);
        return jsonResp(req, {
          success: true,
          class_id: res.activeId,
          message: `已将学生「${disp}」加入「${res.activeName}」`,
        });
      }

      // ---- POST /teacher/release_student (Release own student back to unassigned) ----
      if (req.method === 'POST' && path === '/teacher/release_student') {
        const body = await req.json().catch(() => ({}));
        const studentKey = String(body.student_id || '').trim().toLowerCase();
        if (!ownedIds.length || !studentKey || studentKey === ADMIN_USERNAME) {
          return neonJsonResp(req, { success: false, error: '权限不足：只能移出您本人负责班级的学生' }, 403, 'Cross-Class Student Release Denied', path);
        }
        const { data: stuRow } = await supabase.from('ec_users').select('username, display_name, data').eq('username', studentKey).maybeSingle();
        if (!stuRow || stuRow.data?.role === 'teacher') {
          return jsonResp(req, { success: false, error: '无效的学生账号' }, 400);
        }
        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const curCid = Number(d.class_id || 0);
        if (!ownedIds.includes(curCid)) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：只能移出您本人负责班级的学生' }, 403, 'Cross-Class Student Release Denied', path);
        }
        const nowIso = new Date().toISOString();
        d.class_id = null;
        if (Array.isArray(d.transfer_requests)) {
          d.transfer_requests = d.transfer_requests.map((tr: any) =>
            (tr && tr.status === 'pending')
              ? { ...tr, status: 'cancelled', response_note: '原任课教师已将该学生移出班级，可直接认领', resolved_at: nowIso }
              : tr
          );
        }
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
        if (lbCacheRows) {
          const hit = lbCacheRows.find((r) => r.key === studentKey);
          if (hit) hit.class_id = null;
        }
        const disp = String(stuRow.display_name || stuRow.username || studentKey);
        await writeAudit(sess.sub, 'teacher_release_student', `${studentKey}:from:${curCid}`, req);
        return jsonResp(req, { success: true, message: `已将学生「${disp}」移出本班（现为未分班状态）` });
      }

      // ---- POST /teacher/transfer_requests (Request a student currently assigned to another teacher) ----
      if (req.method === 'POST' && path === '/teacher/transfer_requests') {
        const body = await req.json().catch(() => ({}));
        const res = resolveClassId(body.class_id);
        if (!res.ok || res.activeId === null) {
          return jsonResp(req, { success: false, error: '无权向该班级发起转班申请' }, 403);
        }
        const studentKey = String(body.student_id || '').trim().toLowerCase();
        const cleanReason = String(body.reason || '').trim().slice(0, 300);
        if (!studentKey || studentKey === ADMIN_USERNAME) {
          return jsonResp(req, { success: false, error: '只能对学生账号提交转班申请' }, 400);
        }
        if (cleanReason.length < 2) {
          return jsonResp(req, { success: false, error: '请填写至少 2 个字的转班/纠错理由，方便对方老师核实' }, 400);
        }

        const teacherKey = String(sess.sub || '').toLowerCase();
        const [{ data: stuRow }, { data: allClassesRaw }] = await Promise.all([
          supabase.from('ec_users').select('username, display_name, data').eq('username', studentKey).maybeSingle(),
          supabase.from('ec_classes').select('id, name, teacher_username'),
        ]);
        if (!stuRow || stuRow.data?.role === 'teacher') {
          return jsonResp(req, { success: false, error: '只能对学生账号提交转班申请' }, 400);
        }

        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const curCid = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
        const curCls = curCid ? (allClassesRaw || []).find((c: any) => Number(c.id) === curCid) : null;
        const fromOwner = curCls ? String(curCls.teacher_username || '').trim().toLowerCase() : '';
        if (!curCls || !fromOwner) {
          return jsonResp(req, { success: false, error: '该学生当前未被其他老师认领，您可以直接点击「加入本班」选择，无需提交申请' }, 400);
        }
        if (curCid === res.activeId) {
          return jsonResp(req, { success: false, error: '该学生已经在本班中' }, 400);
        }
        if (ownedIds.includes(curCid!) || fromOwner === teacherKey) {
          return jsonResp(req, { success: false, error: '该学生就在您负责的其他班级中，可直接调入本班，无需提交申请' }, 400);
        }

        const prevTrs = Array.isArray(d.transfer_requests) ? d.transfer_requests.slice() : [];
        const dup = prevTrs.find((tr: any) =>
          tr &&
          tr.status === 'pending' &&
          Number(tr.to_class_id) === res.activeId &&
          String(tr.to_teacher_id || '').toLowerCase() === teacherKey
        );
        if (dup) {
          return jsonResp(req, { success: false, error: '您已对该学生提交过待审批的转班申请，请等待对方老师审核' }, 400);
        }

        // Look up opposing teacher's display name
        const { data: oppRow } = await supabase.from('ec_users').select('display_name').eq('username', fromOwner).maybeSingle();
        const oppDisplay = String(oppRow?.display_name || fromOwner);
        const nowIso = new Date().toISOString();
        const reqId = `tr_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
        const disp = String(stuRow.display_name || stuRow.username || studentKey);

        prevTrs.unshift({
          id: reqId,
          student_id: studentKey,
          student_username: disp,
          from_class_id: curCid,
          from_class_name: String(curCls.name || ''),
          from_teacher_id: fromOwner,
          from_teacher_username: oppDisplay,
          to_class_id: res.activeId,
          to_class_name: res.activeName,
          to_teacher_id: teacherKey,
          to_teacher_username: sess.display_name || sess.sub,
          reason: cleanReason,
          status: 'pending',
          response_note: '',
          resolved_by: '',
          created_at: nowIso,
          resolved_at: '',
        });
        d.transfer_requests = prevTrs.slice(0, 30);
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
        await writeAudit(sess.sub, 'teacher_transfer_request', `${studentKey}:${curCid}->${res.activeId}`, req);
        return jsonResp(req, {
          success: true,
          request_id: reqId,
          message: `已向「${oppDisplay}」提交学生「${disp}」的转班纠错申请，请等待对方核实审批。`,
        });
      }

      // ---- POST /teacher/transfer_requests/respond (Owning Teacher Approves or Rejects) ----
      if (req.method === 'POST' && path === '/teacher/transfer_requests/respond') {
        const body = await req.json().catch(() => ({}));
        const reqId = String(body.request_id || '').trim();
        const hintStudent = String(body.student_id || '').trim().toLowerCase();
        const decision = String(body.decision || '').trim().toLowerCase();
        const note = String(body.response_note || '').trim().slice(0, 300);

        if (!reqId) return jsonResp(req, { success: false, error: '无效的申请 ID' }, 400);
        if (decision !== 'approve' && decision !== 'reject') {
          return jsonResp(req, { success: false, error: '无效的审批操作（仅支持 approve 或 reject）' }, 400);
        }

        // Locate student row holding this request
        let stuRow: any = null;
        if (hintStudent) {
          const { data } = await supabase.from('ec_users').select('username, display_name, data').eq('username', hintStudent).maybeSingle();
          if (data && Array.isArray(data.data?.transfer_requests) && data.data.transfer_requests.some((tr: any) => String(tr?.id) === reqId)) {
            stuRow = data;
          }
        }
        if (!stuRow) {
          const { data: scanRows } = await supabase
            .from('ec_users')
            .select('username, transfer_requests:data->transfer_requests')
            .limit(MAX_ACCOUNT_QUERY_LIMIT);
          const matched = (scanRows || []).find((r: any) =>
            Array.isArray(r.transfer_requests) && r.transfer_requests.some((tr: any) => String(tr?.id) === reqId)
          );
          if (matched) {
            const { data } = await supabase.from('ec_users').select('username, display_name, data').eq('username', matched.username).maybeSingle();
            stuRow = data;
          }
        }
        if (!stuRow) return jsonResp(req, { success: false, error: '该转班申请不存在' }, 404);

        const studentKey = String(stuRow.username || '').toLowerCase();
        const disp = String(stuRow.display_name || stuRow.username || studentKey);
        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const trList = Array.isArray(d.transfer_requests) ? d.transfer_requests.map((x: any) => ({ ...x })) : [];
        const targetReq = trList.find((tr: any) => String(tr?.id) === reqId);
        if (!targetReq) return jsonResp(req, { success: false, error: '该转班申请不存在' }, 404);

        // STRICT RBAC: Only the current owning teacher of from_class_id can approve/reject!
        const fromCid = Number(targetReq.from_class_id || 0);
        if (!ownedIds.includes(fromCid)) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：仅该学生当前所属班级的任课教师有权审批此申请' }, 403, 'Unauthorized Transfer Approval Attempt', path);
        }
        if (targetReq.status !== 'pending') {
          return jsonResp(req, { success: false, error: '该申请已被处理，请刷新列表' }, 400);
        }

        const nowIso = new Date().toISOString();
        const resolverName = sess.display_name || sess.sub;
        const curCid = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
        if (curCid !== fromCid) {
          targetReq.status = 'cancelled';
          targetReq.response_note = '该学生已不在原班级，申请自动失效';
          targetReq.resolved_by = resolverName;
          targetReq.resolved_at = nowIso;
          d.transfer_requests = trList;
          await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
          return jsonResp(req, { success: false, error: '该学生当前已不在本班，此申请已自动关闭' }, 400);
        }

        if (decision === 'reject') {
          targetReq.status = 'rejected';
          targetReq.response_note = note || '经核实该生确为本班学生';
          targetReq.resolved_by = resolverName;
          targetReq.resolved_at = nowIso;
          d.transfer_requests = trList;
          await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
          await writeAudit(sess.sub, 'teacher_transfer_reject', `${studentKey}:${reqId}`, req);
          return jsonResp(req, {
            success: true,
            status: 'rejected',
            message: `已拒绝学生「${disp}」的转出申请，该生继续保留在本班。`,
          });
        }

        // Approve path: verify target class still exists
        const toCid = Number(targetReq.to_class_id || 0);
        const { data: toCls } = await supabase.from('ec_classes').select('id, name').eq('id', toCid).maybeSingle();
        if (!toCls) {
          targetReq.status = 'cancelled';
          targetReq.response_note = '目标班级已不存在，申请自动失效';
          targetReq.resolved_by = resolverName;
          targetReq.resolved_at = nowIso;
          d.transfer_requests = trList;
          await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
          return jsonResp(req, { success: false, error: '目标班级已不存在，无法完成转班' }, 400);
        }

        // Atomic move + resolve + auto-close competing pending requests
        d.class_id = toCid;
        for (const tr of trList) {
          if (String(tr.id) === reqId) {
            tr.status = 'approved';
            tr.response_note = note || '核实属实，已同意转出';
            tr.resolved_by = resolverName;
            tr.resolved_at = nowIso;
          } else if (tr.status === 'pending') {
            tr.status = 'cancelled';
            tr.response_note = '该学生已转入其他班级，申请自动关闭';
            tr.resolved_by = resolverName;
            tr.resolved_at = nowIso;
          }
        }
        d.transfer_requests = trList;
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
        if (lbCacheRows) {
          const hit = lbCacheRows.find((r) => r.key === studentKey);
          if (hit) hit.class_id = toCid;
        }
        await writeAudit(sess.sub, 'teacher_transfer_approve', `${studentKey}:${fromCid}->${toCid}`, req);
        return jsonResp(req, {
          success: true,
          status: 'approved',
          message: `已同意转出：学生「${disp}」已正式移入「${toCls.name}」。`,
        });
      }

      // ---- POST /teacher/transfer_requests/cancel (Requester Withdraws Own Pending Request) ----
      if (req.method === 'POST' && path === '/teacher/transfer_requests/cancel') {
        const body = await req.json().catch(() => ({}));
        const reqId = String(body.request_id || '').trim();
        const hintStudent = String(body.student_id || '').trim().toLowerCase();
        if (!reqId) return jsonResp(req, { success: false, error: '无效的申请 ID' }, 400);

        let stuRow: any = null;
        if (hintStudent) {
          const { data } = await supabase.from('ec_users').select('username, data').eq('username', hintStudent).maybeSingle();
          if (data && Array.isArray(data.data?.transfer_requests) && data.data.transfer_requests.some((tr: any) => String(tr?.id) === reqId)) {
            stuRow = data;
          }
        }
        if (!stuRow) {
          const { data: scanRows } = await supabase
            .from('ec_users')
            .select('username, transfer_requests:data->transfer_requests')
            .limit(MAX_ACCOUNT_QUERY_LIMIT);
          const matched = (scanRows || []).find((r: any) =>
            Array.isArray(r.transfer_requests) && r.transfer_requests.some((tr: any) => String(tr?.id) === reqId)
          );
          if (matched) {
            const { data } = await supabase.from('ec_users').select('username, data').eq('username', matched.username).maybeSingle();
            stuRow = data;
          }
        }
        if (!stuRow) return jsonResp(req, { success: false, error: '申请不存在' }, 404);

        const studentKey = String(stuRow.username || '').toLowerCase();
        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const trList = Array.isArray(d.transfer_requests) ? d.transfer_requests.map((x: any) => ({ ...x })) : [];
        const targetReq = trList.find((tr: any) => String(tr?.id) === reqId);
        if (!targetReq) return jsonResp(req, { success: false, error: '申请不存在' }, 404);

        if (String(targetReq.to_teacher_id || '').toLowerCase() !== String(sess.sub || '').toLowerCase()) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '无权撤回其他教师提交的申请' }, 403, 'Unauthorized Transfer Cancel Attempt', path);
        }
        if (targetReq.status !== 'pending') {
          return jsonResp(req, { success: false, error: '只能撤回待审批状态的申请' }, 400);
        }

        const nowIso = new Date().toISOString();
        targetReq.status = 'cancelled';
        targetReq.response_note = '申请人主动撤回';
        targetReq.resolved_at = nowIso;
        d.transfer_requests = trList;
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', studentKey);
        await writeAudit(sess.sub, 'teacher_transfer_cancel', `${studentKey}:${reqId}`, req);
        return jsonResp(req, { success: true, message: '已撤回该转班申请' });
      }
    }

    // ---- CLASS FILE PUSH & STUDENT-TEACHER/ADMIN MESSAGING HUB (/hub/*) ----
    if (path.startsWith('/hub/')) {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      const role = sess.is_admin ? 'admin' : (sess.is_teacher ? 'teacher' : 'student');
      const userKey = String(sess.sub || '').toLowerCase();

      const getOwnedClassIds = async (): Promise<number[]> => {
        if (role !== 'teacher') return [];
        const { data } = await supabase.from('ec_classes').select('id').ilike('teacher_username', userKey);
        return (data || []).map((c: any) => Number(c.id));
      };

      // ---- GET /hub/files ----
      if (req.method === 'GET' && path === '/hub/files') {
        const reqClassParam = String(url.searchParams.get('class_id') || '').trim();
        const [allFiles, classMap, ownedIds] = await Promise.all([
          readHubFilesIndex(),
          fetchClassesMap(),
          getOwnedClassIds(),
        ]);

        let filtered = allFiles;
        if (role === 'admin') {
          if (reqClassParam && reqClassParam !== 'all_filter') {
            if (reqClassParam === 'global') {
              filtered = allFiles.filter((f) => f.target_scope === 'all');
            } else {
              const cid = Number(reqClassParam);
              filtered = allFiles.filter((f) => Number(f.class_id || 0) === cid);
            }
          }
        } else if (role === 'teacher') {
          if (reqClassParam && reqClassParam !== '0') {
            const cid = Number(reqClassParam);
            if (!ownedIds.includes(cid)) {
              await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
              return neonJsonResp(req, { success: false, error: '无权查看非本人负责班级的资料' }, 403, 'Cross-Class File List Denied', path);
            }
            filtered = allFiles.filter((f) => f.target_scope === 'all' || Number(f.class_id || 0) === cid);
          } else {
            filtered = allFiles.filter((f) => f.target_scope === 'all' || ownedIds.includes(Number(f.class_id || 0)));
          }
        } else {
          const stuCid = sess.class_id;
          filtered = allFiles.filter((f) => f.target_scope === 'all' || (stuCid !== null && Number(f.class_id || 0) === stuCid));
        }

        const files = filtered.map((f) => {
          const scope = f.target_scope === 'all' ? 'all' : 'class';
          const cid = scope === 'all' ? null : (f.class_id ? Number(f.class_id) : null);
          const cname = scope === 'all' ? '全校所有班级' : (cid && classMap.has(cid) ? classMap.get(cid)!.name : String(f.class_name || ''));
          const canDelete = role === 'admin' || (role === 'teacher' && scope === 'class' && cid !== null && ownedIds.includes(cid));
          return {
            id: String(f.id),
            class_id: cid,
            class_name: cname,
            target_scope: scope,
            title: String(f.title || ''),
            description: String(f.description || ''),
            original_filename: String(f.original_filename || ''),
            mime_type: String(f.mime_type || 'application/octet-stream'),
            size_bytes: Number(f.size_bytes || 0),
            uploader_username: String(f.uploader_username || ''),
            uploader_role: String(f.uploader_role || 'teacher'),
            can_delete: canDelete,
            created_at: String(f.created_at || ''),
          };
        });
        return jsonResp(req, { success: true, files });
      }

      // ---- POST /hub/files (Multipart upload by Admin or Teacher) ----
      if (req.method === 'POST' && path === '/hub/files') {
        if (role !== 'admin' && role !== 'teacher') {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '仅教师和管理员可推送班级文件' }, 403, 'Unauthorized File Push Attempt', path);
        }
        const form = await req.formData().catch(() => null);
        if (!form) return jsonResp(req, { success: false, error: '请使用文件表单上传' }, 400);
        const fileField = form.get('file');
        if (!(fileField instanceof File)) {
          return jsonResp(req, { success: false, error: '请选择要推送的文件' }, 400);
        }
        const rawBytes = new Uint8Array(await fileField.arrayBuffer());
        const val = validateHubFileBytes(fileField.name, rawBytes);
        if (!val.ok) {
          return jsonResp(req, { success: false, error: val.error }, val.status);
        }

        const rawTitle = String(form.get('title') || '').trim().slice(0, 120);
        const rawDesc = String(form.get('description') || '').trim().slice(0, 400);
        const rawScope = String(form.get('target_scope') || 'class').trim().toLowerCase();
        const rawCid = String(form.get('class_id') || '').trim();
        const cleanTitle = rawTitle || val.orig.replace(/\.[^.]+$/, '').slice(0, 120);

        let scope: 'all' | 'class' = 'class';
        let targetCid: number | null = null;
        let targetClassName = '';
        const classMap = await fetchClassesMap();

        if (role === 'admin') {
          if (rawScope === 'all' || !rawCid || rawCid === 'all' || rawCid === '0') {
            scope = 'all';
            targetCid = null;
            targetClassName = '全校所有班级';
          } else {
            const cid = Number(rawCid);
            if (!classMap.has(cid)) return jsonResp(req, { success: false, error: '目标班级不存在' }, 404);
            scope = 'class';
            targetCid = cid;
            targetClassName = classMap.get(cid)!.name;
          }
        } else {
          const ownedIds = await getOwnedClassIds();
          if (!ownedIds.length) return jsonResp(req, { success: false, error: '您当前尚未被管理员分配任何班级' }, 403);
          const cid = rawCid && Number(rawCid) > 0 ? Number(rawCid) : ownedIds[0];
          if (!ownedIds.includes(cid)) {
            await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
            return neonJsonResp(req, { success: false, error: '无权向非本人负责的班级推送文件' }, 403, 'Cross-Class File Push Denied', path);
          }
          scope = 'class';
          targetCid = cid;
          targetClassName = classMap.get(cid)?.name || '';
        }

        await ensureHubBucket();
        const fileId = `f_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;
        const storagePath = `files/${scope === 'all' ? 'all' : 'c' + targetCid}/${fileId}${val.ext}`;
        const { error: upErr } = await supabase.storage.from(HUB_BUCKET).upload(storagePath, rawBytes, {
          contentType: val.mime,
          upsert: false,
        });
        if (upErr) {
          return jsonResp(req, { success: false, error: '云端存储上传失败：' + upErr.message }, 500);
        }

        const nowIso = new Date().toISOString();
        const idx = await readHubFilesIndex();
        idx.unshift({
          id: fileId,
          class_id: targetCid,
          class_name: targetClassName,
          target_scope: scope,
          title: cleanTitle,
          description: rawDesc,
          original_filename: val.orig,
          storage_path: storagePath,
          mime_type: val.mime,
          size_bytes: rawBytes.length,
          uploader_id: userKey,
          uploader_username: role === 'admin' ? '学校管理员' : (sess.display_name || sess.sub),
          uploader_role: role,
          created_at: nowIso,
        });
        await writeHubFilesIndex(idx);
        await writeAudit(sess.sub, 'hub_upload_file', `${scope}:${targetCid ?? 'all'}:${val.orig}`, req);
        return jsonResp(req, {
          success: true,
          file_id: fileId,
          message: `文件「${cleanTitle}」已推送至${scope === 'all' ? '全校所有班级' : targetClassName || '目标班级'}`,
        });
      }

      // ---- GET /hub/files/<id>/download ----
      const dlFileMatch = req.method === 'GET' ? path.match(/^\/hub\/files\/([A-Za-z0-9_-]+)\/download$/) : null;
      if (dlFileMatch) {
        const fid = dlFileMatch[1];
        const [allFiles, ownedIds] = await Promise.all([readHubFilesIndex(), getOwnedClassIds()]);
        const item = allFiles.find((f) => String(f.id) === fid);
        if (!item) return jsonResp(req, { success: false, error: '文件不存在或已被删除' }, 404);

        const scope = item.target_scope === 'all' ? 'all' : 'class';
        const cid = item.class_id ? Number(item.class_id) : null;
        if (role === 'teacher' && scope !== 'all' && (!cid || !ownedIds.includes(cid))) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：无权下载非本班资料' }, 403, 'Cross-Class File Download Denied', path);
        }
        if (role === 'student' && scope !== 'all' && (!sess.class_id || sess.class_id !== cid)) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：该资料属于其他班级，无法下载' }, 403, 'Cross-Class File Download Denied', path);
        }

        const { data: signed, error: signErr } = await supabase.storage
          .from(HUB_BUCKET)
          .createSignedUrl(String(item.storage_path), 120, { download: String(item.original_filename || 'download') });
        if (signErr || !signed?.signedUrl) {
          return jsonResp(req, { success: false, error: '生成下载链接失败，请稍后重试' }, 500);
        }
        return jsonResp(req, {
          success: true,
          download_url: signed.signedUrl,
          filename: String(item.original_filename || 'download'),
        });
      }

      // ---- DELETE /hub/files/<id> ----
      const delFileMatch = req.method === 'DELETE' ? path.match(/^\/hub\/files\/([A-Za-z0-9_-]+)$/) : null;
      if (delFileMatch) {
        if (role !== 'admin' && role !== 'teacher') {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足' }, 403, 'Unauthorized File Delete Attempt', path);
        }
        const fid = delFileMatch[1];
        const [allFiles, ownedIds] = await Promise.all([readHubFilesIndex(), getOwnedClassIds()]);
        const item = allFiles.find((f) => String(f.id) === fid);
        if (!item) return jsonResp(req, { success: false, error: '文件不存在' }, 404);

        const scope = item.target_scope === 'all' ? 'all' : 'class';
        const cid = item.class_id ? Number(item.class_id) : null;
        if (role === 'teacher' && (scope === 'all' || !cid || !ownedIds.includes(cid))) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：教师仅可删除本人负责班级内的资料' }, 403, 'Cross-Class File Delete Denied', path);
        }

        const nextIdx = allFiles.filter((f) => String(f.id) !== fid);
        await writeHubFilesIndex(nextIdx);
        try {
          if (item.storage_path) await supabase.storage.from(HUB_BUCKET).remove([String(item.storage_path)]);
        } catch {
          // Best-effort storage blob cleanup
        }
        await writeAudit(sess.sub, 'hub_delete_file', `${fid}:${item.original_filename || ''}`, req);
        return jsonResp(req, { success: true, message: `已删除资料「${item.title || item.original_filename}」` });
      }

      // ---- GET /hub/messages ----
      if (req.method === 'GET' && path === '/hub/messages') {
        const [{ data: userRows }, classMap] = await Promise.all([
          supabase
            .from('ec_users')
            .select('username, display_name, role:data->>role, class_id:data->>class_id, disabled:data->>disabled, student_messages:data->student_messages')
            .limit(MAX_ACCOUNT_QUERY_LIMIT),
          fetchClassesMap(),
        ]);

        const messages: Array<Record<string, any>> = [];
        let unreplied = 0;

        for (const u of (userRows || []) as any[]) {
          const k = String(u.username || '').toLowerCase();
          if (!k || k === ADMIN_USERNAME || u.role === 'teacher') continue;
          if (u.hidden_account === true || u.hidden_account === 'true') continue;
          if (role === 'student' && k !== userKey) continue;
          const disp = String(u.display_name || u.username || k);
          const scid = (u.class_id !== undefined && u.class_id !== null && u.class_id !== '') ? Number(u.class_id) : null;
          const scname = scid && classMap.has(scid) ? classMap.get(scid)!.name : '';
          const mList = Array.isArray(u.student_messages) ? u.student_messages : [];
          for (const m of mList) {
            if (!m || !m.id) continue;
            const rtype = String(m.recipient_type || 'admin');
            const rid = String(m.recipient_id || '').toLowerCase();
            if (role === 'teacher' && (rtype !== 'teacher' || rid !== userKey)) continue;
            const replies = Array.isArray(m.replies) ? m.replies : [];
            if (replies.length === 0) {
              if (role === 'admin' && rtype === 'admin') unreplied++;
              else if (role === 'teacher') unreplied++;
            }
            messages.push({
              id: String(m.id),
              student_id: k,
              student_username: disp,
              student_class_id: scid,
              student_class_name: scname,
              recipient_type: rtype,
              recipient_id: rtype === 'admin' ? 'admin' : rid,
              recipient_username: String(m.recipient_username || (rtype === 'admin' ? '学校管理员' : rid)),
              subject: String(m.subject || ''),
              content: String(m.content || ''),
              replies,
              created_at: String(m.created_at || ''),
              updated_at: String(m.updated_at || m.created_at || ''),
            });
          }
        }
        messages.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

        const payload: Record<string, any> = {
          success: true,
          messages: messages.slice(0, 150),
          unreplied_count: unreplied,
        };

        if (role === 'student') {
          // Build recipients list: own class teacher first, then Admin, then other active teachers
          const myClassInfo = sess.class_id ? classMap.get(sess.class_id) : undefined;
          const myTeacherKey = myClassInfo ? String(myClassInfo.teacher_username || '').trim().toLowerCase() : '';
          const teacherClassNames = new Map<string, string[]>();
          for (const [, c] of classMap.entries()) {
            const tk = String(c.teacher_username || '').trim().toLowerCase();
            if (tk) {
              const arr = teacherClassNames.get(tk) || [];
              arr.push(c.name);
              teacherClassNames.set(tk, arr);
            }
          }
          const teachers = (userRows || [])
            .filter((u: any) => u.role === 'teacher' && !(u.disabled === true || u.disabled === 'true'))
            .map((u: any) => {
              const tk = String(u.username || '').toLowerCase();
              const disp = String(u.display_name || u.username || tk);
              const cnames = (teacherClassNames.get(tk) || []).join(' / ');
              return { id: tk, username: disp, class_names: cnames };
            })
            .sort((a: any, b: any) => a.username.localeCompare(b.username));

          const recipients: Array<Record<string, any>> = [];
          const myT = teachers.find((t: any) => myTeacherKey && t.id === myTeacherKey);
          if (myT) {
            recipients.push({
              recipient_type: 'teacher',
              recipient_id: myT.id,
              label: `本班教师 · ${myT.username}${myT.class_names ? `（${myT.class_names}）` : ''}`,
              is_my_teacher: true,
            });
          }
          recipients.push({
            recipient_type: 'admin',
            recipient_id: 'admin',
            label: '学校管理员（Admin）',
            is_my_teacher: false,
          });
          for (const t of teachers) {
            if (myT && t.id === myT.id) continue;
            recipients.push({
              recipient_type: 'teacher',
              recipient_id: t.id,
              label: `教师 · ${t.username}${t.class_names ? `（${t.class_names}）` : ''}`,
              is_my_teacher: false,
            });
          }
          payload.recipients = recipients;
        }

        return jsonResp(req, payload);
      }

      // ---- POST /hub/messages (Student sends note to Admin or Teacher) ----
      if (req.method === 'POST' && path === '/hub/messages') {
        if (role !== 'student') {
          return jsonResp(req, { success: false, error: '仅学生账号可在此发送师生留言' }, 403);
        }
        const body = await req.json().catch(() => ({}));
        const rtype = String(body.recipient_type || '').trim().toLowerCase();
        const rawRid = String(body.recipient_id || '').trim().toLowerCase();
        const subject = String(body.subject || '').trim().slice(0, 100);
        const content = String(body.content || '').trim().slice(0, 1500);

        if (rtype !== 'admin' && rtype !== 'teacher') {
          return jsonResp(req, { success: false, error: '请选择正确的收件人（管理员或任课教师）' }, 400);
        }
        if (content.length < 2) {
          return jsonResp(req, { success: false, error: '留言内容至少需要 2 个字' }, 400);
        }

        let recId = 'admin';
        let recName = '学校管理员';
        if (rtype === 'teacher') {
          if (!rawRid) return jsonResp(req, { success: false, error: '目标教师无效' }, 400);
          const { data: trow } = await supabase.from('ec_users').select('username, display_name, role:data->>role, disabled:data->>disabled').eq('username', rawRid).maybeSingle();
          if (!trow || (trow as any).role !== 'teacher' || (trow as any).disabled === true || (trow as any).disabled === 'true') {
            return jsonResp(req, { success: false, error: '所选教师账号不存在' }, 400);
          }
          recId = rawRid;
          recName = String((trow as any).display_name || (trow as any).username || rawRid);
        }

        const { data: stuRow } = await supabase.from('ec_users').select('username, display_name, data').eq('username', userKey).maybeSingle();
        if (!stuRow) return jsonResp(req, { success: false, error: '账号状态异常' }, 404);
        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const prevMsgs = Array.isArray(d.student_messages) ? d.student_messages.slice() : [];
        const nowIso = new Date().toISOString();
        const msgId = `msg_${Date.now()}_${crypto.randomUUID().slice(0, 8)}`;

        prevMsgs.unshift({
          id: msgId,
          student_id: userKey,
          student_username: String(stuRow.display_name || stuRow.username || userKey),
          recipient_type: rtype,
          recipient_id: recId,
          recipient_username: recName,
          subject,
          content,
          replies: [],
          created_at: nowIso,
          updated_at: nowIso,
        });
        d.student_messages = prevMsgs.slice(0, 50);
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', userKey);
        return jsonResp(req, {
          success: true,
          message_id: msgId,
          message: `留言已成功发送给「${recName}」`,
        });
      }

      // Helper to locate a student row holding a specific message ID
      const findStudentRowForMessage = async (msgId: string, hintStudent = '') => {
        if (hintStudent) {
          const { data } = await supabase.from('ec_users').select('username, display_name, data').eq('username', hintStudent).maybeSingle();
          if (data && Array.isArray(data.data?.student_messages) && data.data.student_messages.some((m: any) => String(m?.id) === msgId)) {
            return data;
          }
        }
        const { data: scanRows } = await supabase
          .from('ec_users')
          .select('username, student_messages:data->student_messages')
          .limit(MAX_ACCOUNT_QUERY_LIMIT);
        const matched = (scanRows || []).find((r: any) =>
          Array.isArray(r.student_messages) && r.student_messages.some((m: any) => String(m?.id) === msgId)
        );
        if (!matched) return null;
        const { data } = await supabase.from('ec_users').select('username, display_name, data').eq('username', matched.username).maybeSingle();
        return data;
      };

      // ---- POST /hub/messages/<id>/reply (Admin or addressed Teacher replies) ----
      const replyMatch = req.method === 'POST' ? path.match(/^\/hub\/messages\/([A-Za-z0-9_-]+)\/reply$/) : null;
      if (replyMatch) {
        if (role !== 'admin' && role !== 'teacher') {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '仅教师或管理员可回复留言' }, 403, 'Unauthorized Message Reply Attempt', path);
        }
        const msgId = replyMatch[1];
        const body = await req.json().catch(() => ({}));
        const cleanReply = String(body.content || '').trim().slice(0, 1500);
        const hintStu = String(body.student_id || '').trim().toLowerCase();
        if (cleanReply.length < 1) return jsonResp(req, { success: false, error: '回复内容不能为空' }, 400);

        const stuRow = await findStudentRowForMessage(msgId, hintStu);
        if (!stuRow) return jsonResp(req, { success: false, error: '该留言不存在或已被删除' }, 404);
        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const msgs = Array.isArray(d.student_messages) ? d.student_messages.map((m: any) => ({ ...m })) : [];
        const targetMsg = msgs.find((m: any) => String(m?.id) === msgId);
        if (!targetMsg) return jsonResp(req, { success: false, error: '该留言不存在或已被删除' }, 404);

        if (role === 'teacher' && (targetMsg.recipient_type !== 'teacher' || String(targetMsg.recipient_id || '').toLowerCase() !== userKey)) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：仅可回复发给您本人的学生留言' }, 403, 'Cross-Teacher Message Reply Denied', path);
        }

        const nowIso = new Date().toISOString();
        const replies = Array.isArray(targetMsg.replies) ? targetMsg.replies.slice() : [];
        replies.push({
          id: `rep_${Date.now()}_${crypto.randomUUID().slice(0, 6)}`,
          author_id: role === 'admin' ? 'admin' : userKey,
          author_username: role === 'admin' ? '学校管理员' : (sess.display_name || sess.sub),
          author_role: role,
          content: cleanReply,
          created_at: nowIso,
        });
        targetMsg.replies = replies.slice(-20);
        targetMsg.updated_at = nowIso;
        d.student_messages = msgs;
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', stuRow.username);
        await writeAudit(sess.sub, 'hub_reply_message', `${stuRow.username}:${msgId}`, req);
        return jsonResp(req, { success: true, message: '回复已发送', replies: targetMsg.replies });
      }

      // ---- DELETE /hub/messages/<id> (Admin, addressed Teacher, or authoring Student deletes) ----
      const delMsgMatch = req.method === 'DELETE' ? path.match(/^\/hub\/messages\/([A-Za-z0-9_-]+)$/) : null;
      if (delMsgMatch) {
        const msgId = delMsgMatch[1];
        const hintStu = String(url.searchParams.get('student_id') || (role === 'student' ? userKey : '')).trim().toLowerCase();
        const stuRow = await findStudentRowForMessage(msgId, hintStu);
        if (!stuRow) return jsonResp(req, { success: false, error: '该留言不存在或已被删除' }, 404);

        const ownerKey = String(stuRow.username || '').toLowerCase();
        const d = (stuRow.data && typeof stuRow.data === 'object') ? { ...stuRow.data } : {};
        const msgs = Array.isArray(d.student_messages) ? d.student_messages.slice() : [];
        const targetMsg = msgs.find((m: any) => String(m?.id) === msgId);
        if (!targetMsg) return jsonResp(req, { success: false, error: '该留言不存在或已被删除' }, 404);

        if (role === 'teacher' && (targetMsg.recipient_type !== 'teacher' || String(targetMsg.recipient_id || '').toLowerCase() !== userKey)) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：仅可删除发给您本人的学生留言' }, 403, 'Unauthorized Message Delete Attempt', path);
        }
        if (role === 'student' && ownerKey !== userKey) {
          await recordLoginLog(sess.display_name || sess.sub, 'hack_attempt', req, false);
          return neonJsonResp(req, { success: false, error: '权限不足：只能删除自己发出的留言' }, 403, 'Unauthorized Message Delete Attempt', path);
        }

        const nowIso = new Date().toISOString();
        d.student_messages = msgs.filter((m: any) => String(m?.id) !== msgId);
        await supabase.from('ec_users').update({ data: d, updated_at: nowIso }).eq('username', ownerKey);
        await writeAudit(sess.sub, 'hub_delete_message', `${ownerKey}:${msgId}`, req);
        return jsonResp(req, { success: true, message: '留言已删除' });
      }
    }

    // =========================================================================
    // SECRET GRADE 8 ENGLISH WINTER VACATION HOMEWORK PLATFORM (/g8hw/*)
    // Strictly gated to authorized accounts (Admins + 1 hidden teacher + 1 hidden student).
    // All other accounts receive HTTP 403 Forbidden and never see this module.
    // =========================================================================
    if (path.startsWith('/g8hw/')) {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      if (!(sess as any).can_access_g8hw) {
        return jsonResp(req, { success: false, error: '无权访问此功能模块' }, 403);
      }

      const g8Role: 'admin' | 'teacher' | 'student' = sess.is_admin ? 'admin' : (sess.is_teacher ? 'teacher' : 'student');
      const g8LoginKey = g8Role === 'student'
        ? String((sess as any).g8hw_student_id || sess.sub || '').trim().toUpperCase()
        : String(sess.sub || '').trim().toLowerCase();

      const normalizeG8Questions = (rawQs: unknown): Array<Record<string, any>> => {
        if (!Array.isArray(rawQs)) return [];
        const out: Array<Record<string, any>> = [];
        rawQs.slice(0, 120).forEach((q: any, idx: number) => {
          if (!q || typeof q !== 'object') return;
          const prompt = String(q.prompt || q.question || '').trim();
          if (!prompt) return;
          const qType = ['mcq', 'fill_blank', 'true_false', 'cloze', 'short_answer'].includes(String(q.type || 'mcq').toLowerCase())
            ? String(q.type || 'mcq').toLowerCase()
            : 'mcq';
          const opts = Array.isArray(q.options)
            ? q.options.map((o: any) => String(o ?? '').trim()).filter(Boolean).slice(0, 8)
            : [];
          out.push({
            id: String(q.id || `q_${idx + 1}`).trim().slice(0, 48),
            type: qType,
            difficulty: Math.max(1, Math.min(5, Number(q.difficulty || 3) || 3)),
            rit_band: String(q.rit_band || '').trim().slice(0, 32),
            skill: String(q.skill || '').trim().slice(0, 64),
            passage: String(q.passage || '').trim().slice(0, 6000),
            prompt: prompt.slice(0, 2000),
            options: opts,
            answer: String(q.answer || '').trim().slice(0, 500),
            points: Math.max(1, Math.min(100, Number(q.points || 5) || 5)),
            explanation: String(q.explanation || '').trim().slice(0, 2500),
          });
        });
        return out;
      };

      const gradeObjectiveAnswer = (q: Record<string, any>, rawUserAns: unknown): { isCorrect: boolean; normalizedUser: string; normalizedCorrect: string } => {
        const uStr = String(rawUserAns ?? '').trim();
        const cStr = String(q.answer ?? '').trim();
        if (!cStr) return { isCorrect: false, normalizedUser: uStr, normalizedCorrect: cStr };
        const qType = String(q.type || 'mcq').toLowerCase();
        if (qType === 'mcq') {
          const extractLetter = (s: string) => {
            const m = s.trim().match(/^([A-Ha-h])(?:[\.\)\s：:]|$)/);
            return m ? m[1].toUpperCase() : s.trim().toUpperCase();
          };
          const uL = extractLetter(uStr);
          const cL = extractLetter(cStr);
          return { isCorrect: Boolean(uL) && uL === cL, normalizedUser: uL, normalizedCorrect: cL };
        }
        const accepted = cStr.split('|').map((s) => s.trim().toLowerCase().replace(/\s+/g, ' ')).filter(Boolean);
        const uNorm = uStr.toLowerCase().replace(/\s+/g, ' ');
        return { isCorrect: Boolean(uNorm) && accepted.includes(uNorm), normalizedUser: uStr, normalizedCorrect: cStr };
      };

      // Helper: resolve current g8hw_users profile for student/teacher
      const getG8UserProfile = async () => {
        if (g8Role === 'admin') {
          return { login_id: sess.display_name || 'Ms.Monica', display_name: sess.display_name || 'Ms.Monica', role: 'admin', class_id: null as number | null, class_name: '', class_ids: [] as number[], tier: '' };
        }
        const lookupCandidates = Array.from(new Set([g8LoginKey, String(sess.sub || '').toLowerCase(), String(sess.sub || '').toUpperCase()]));
        const { data: uRows } = await supabase
          .from('g8hw_users')
          .select('id, login_id, display_name, role, class_id, class_ids, tier')
          .in('login_id', lookupCandidates)
          .limit(1);
        const u = (uRows && uRows[0]) || null;
        let clsName = '';
        if (u?.class_id) {
          const { data: c } = await supabase.from('g8hw_classes').select('name').eq('id', u.class_id).maybeSingle();
          clsName = String(c?.name || '');
        }
        return {
          login_id: String(u?.login_id || g8LoginKey),
          display_name: String(u?.display_name || sess.display_name || g8LoginKey),
          role: g8Role,
          class_id: u?.class_id ? Number(u.class_id) : null,
          class_name: clsName,
          class_ids: Array.isArray(u?.class_ids) ? u.class_ids.map(Number).filter(Boolean) : [],
          tier: String(u?.tier || (sess as any).g8hw_tier || 'S+'),
        };
      };

      // ---- GET /g8hw/bootstrap ----
      if (req.method === 'GET' && path === '/g8hw/bootstrap') {
        const [profile, { data: classes }, { data: allAssigns }, { count: stuCnt }, { count: teachCnt }] = await Promise.all([
          getG8UserProfile(),
          supabase.from('g8hw_classes').select('*').order('id', { ascending: true }),
          supabase.from('g8hw_assignments').select('id, status, category'),
          supabase.from('g8hw_users').select('id', { count: 'exact', head: true }).eq('role', 'student'),
          supabase.from('g8hw_users').select('id', { count: 'exact', head: true }).eq('role', 'teacher'),
        ]);
        return jsonResp(req, {
          success: true,
          role: g8Role,
          profile,
          classes: classes || [],
          summary: {
            student_count: stuCnt ?? 0,
            teacher_count: teachCnt ?? 0,
            class_count: (classes || []).length,
            assignment_count: (allAssigns || []).length,
            published_count: (allAssigns || []).filter((a: any) => a.status === 'published').length,
          },
          secret_mode: {
            enabled: true,
            label: '秘密测试模式（仅管理员 + 1名隐藏测试教师 + 1名隐藏测试学生可访问）',
          },
          adaptive_engine: {
            status: 'reserved_ready',
            label: '自适应难度系统接口已预留（待接入题库与算法后一键开启）',
          },
        });
      }

      // ---- ADMIN ACCOUNTS & ROSTER MANAGEMENT ----
      if (path === '/g8hw/admin/accounts' && req.method === 'GET') {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可访问账号管理' }, 403);
        const [{ data: classes }, { data: users }] = await Promise.all([
          supabase.from('g8hw_classes').select('*').order('id', { ascending: true }),
          supabase.from('g8hw_users').select('id, login_id, display_name, role, class_id, class_ids, tier, initial_password_hint, is_hidden, disabled, created_at').order('id', { ascending: true }),
        ]);
        const clsMap = new Map<number, any>();
        for (const c of (classes || [])) clsMap.set(Number(c.id), c);
        const enriched = (users || []).map((u: any) => ({
          ...u,
          class_name: u.class_id && clsMap.has(Number(u.class_id)) ? String(clsMap.get(Number(u.class_id)).name) : '',
          assigned_class_names: (Array.isArray(u.class_ids) ? u.class_ids : [])
            .map((cid: any) => clsMap.get(Number(cid))?.name)
            .filter(Boolean),
        }));
        return jsonResp(req, {
          success: true,
          classes: classes || [],
          teachers: enriched.filter((u: any) => u.role === 'teacher'),
          students: enriched.filter((u: any) => u.role === 'student'),
        });
      }

      if (path === '/g8hw/admin/classes' && req.method === 'POST') {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可管理班级' }, 403);
        const body = await req.json().catch(() => ({}));
        const name = String(body.name || '').trim().slice(0, 60);
        const tier = ['S', 'S+', 'H'].includes(String(body.tier || '').trim()) ? String(body.tier).trim() : 'S';
        const teacherLogin = String(body.teacher_login_id || '').trim().toLowerCase();
        const classIdEdit = Number(body.id || 0);
        if (!name) return jsonResp(req, { success: false, error: '班级名称不能为空' }, 400);

        let teacherDisplay = '';
        if (teacherLogin) {
          const { data: tRow } = await supabase.from('g8hw_users').select('display_name').eq('login_id', teacherLogin).maybeSingle();
          teacherDisplay = String(tRow?.display_name || teacherLogin);
        }
        if (classIdEdit > 0) {
          const { error } = await supabase
            .from('g8hw_classes')
            .update({ name, tier, teacher_login_id: teacherLogin, teacher_display_name: teacherDisplay })
            .eq('id', classIdEdit);
          if (error) return jsonResp(req, { success: false, error: `班级更新失败：${error.message}` }, 400);
          return jsonResp(req, { success: true, message: '班级信息已更新' });
        }
        const { data: created, error } = await supabase
          .from('g8hw_classes')
          .insert({ name, grade: 'G8', tier, teacher_login_id: teacherLogin, teacher_display_name: teacherDisplay })
          .select('*')
          .single();
        if (error) return jsonResp(req, { success: false, error: '该班级名称已存在或创建失败' }, 400);
        return jsonResp(req, { success: true, class_item: created, message: `班级「${name}」创建成功` });
      }

      const delG8ClassMatch = req.method === 'DELETE' ? path.match(/^\/g8hw\/admin\/classes\/(\d+)$/) : null;
      if (delG8ClassMatch) {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可删除班级' }, 403);
        const cid = Number(delG8ClassMatch[1]);
        await supabase.from('g8hw_classes').delete().eq('id', cid);
        return jsonResp(req, { success: true, message: '班级已删除' });
      }

      if (path === '/g8hw/admin/teachers' && req.method === 'POST') {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可开设教师账号' }, 403);
        const body = await req.json().catch(() => ({}));
        const loginId = String(body.login_id || '').trim().toLowerCase().replace(/\s+/g, '');
        const displayName = String(body.display_name || body.login_id || '').trim().slice(0, 60);
        const password = String(body.password || '').trim();
        const classIds: number[] = Array.isArray(body.class_ids) ? body.class_ids.map(Number).filter((n: number) => n > 0) : [];
        if (loginId.length < 2 || loginId.length > 40) return jsonResp(req, { success: false, error: '教师账号需为 2–40 个字符' }, 400);
        if (password.length < 4) return jsonResp(req, { success: false, error: '初始密码至少 4 位' }, 400);

        const pwHash = await hashPasswordPbkdf2(password);
        const nowIso = new Date().toISOString();
        const { data: upserted, error } = await supabase
          .from('g8hw_users')
          .upsert({
            login_id: loginId,
            display_name: displayName || loginId,
            role: 'teacher',
            class_ids: classIds,
            tier: '',
            password_hash: pwHash,
            initial_password_hint: password,
            is_hidden: true,
            disabled: false,
            created_by: sess.display_name || 'Ms.Monica',
            updated_at: nowIso,
          }, { onConflict: 'login_id' })
          .select('id, login_id, display_name, class_ids')
          .single();
        if (error) return jsonResp(req, { success: false, error: `创建教师失败：${error.message}` }, 400);

        // Bind selected classes to this teacher
        if (classIds.length > 0) {
          await supabase
            .from('g8hw_classes')
            .update({ teacher_login_id: loginId, teacher_display_name: displayName || loginId })
            .in('id', classIds);
        }
        await writeAudit(sess.display_name || 'admin', 'g8hw_create_teacher', `${loginId}:${classIds.join(',')}`, req);
        return jsonResp(req, { success: true, teacher: upserted, message: `任课老师「${displayName}」已保存并分配 ${classIds.length} 个班级` });
      }

      const putG8TeacherMatch = req.method === 'PUT' ? path.match(/^\/g8hw\/admin\/teachers\/(\d+)$/) : null;
      if (putG8TeacherMatch) {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可修改教师配置' }, 403);
        const tid = Number(putG8TeacherMatch[1]);
        const body = await req.json().catch(() => ({}));
        const { data: tRow } = await supabase.from('g8hw_users').select('*').eq('id', tid).eq('role', 'teacher').maybeSingle();
        if (!tRow) return jsonResp(req, { success: false, error: '教师账号不存在' }, 404);
        const patch: Record<string, any> = { updated_at: new Date().toISOString() };
        if (body.display_name) patch.display_name = String(body.display_name).trim().slice(0, 60);
        if (Array.isArray(body.class_ids)) {
          const cids = body.class_ids.map(Number).filter((n: number) => n > 0);
          patch.class_ids = cids;
          // Clear old classes owned by this teacher then assign new ones
          await supabase.from('g8hw_classes').update({ teacher_login_id: '', teacher_display_name: '' }).eq('teacher_login_id', tRow.login_id);
          if (cids.length > 0) {
            await supabase.from('g8hw_classes').update({ teacher_login_id: tRow.login_id, teacher_display_name: patch.display_name || tRow.display_name }).in('id', cids);
          }
        }
        if (body.password && String(body.password).trim().length >= 4) {
          const pw = String(body.password).trim();
          patch.password_hash = await hashPasswordPbkdf2(pw);
          patch.initial_password_hint = pw;
        }
        await supabase.from('g8hw_users').update(patch).eq('id', tid);
        return jsonResp(req, { success: true, message: '教师班级与密码配置已更新' });
      }

      // ---- POST /g8hw/admin/students/import (Batch Excel Import by Student ID) ----
      if (path === '/g8hw/admin/students/import' && req.method === 'POST') {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可批量导入学生名单' }, 403);
        const body = await req.json().catch(() => ({}));
        const rows = Array.isArray(body.students) ? body.students : [];
        if (rows.length === 0) return jsonResp(req, { success: false, error: '导入名单为空，请检查 Excel 内容' }, 400);
        if (rows.length > 500) return jsonResp(req, { success: false, error: '单次最多导入 500 名学生，请分批导入' }, 400);

        const { data: existingClasses } = await supabase.from('g8hw_classes').select('*');
        const classByName = new Map<string, any>();
        for (const c of (existingClasses || [])) {
          classByName.set(String(c.name || '').trim().toLowerCase(), c);
        }

        let imported = 0;
        let updated = 0;
        let skipped = 0;
        let classesCreated = 0;
        const { data: existingUsers } = await supabase.from('g8hw_users').select('login_id').eq('role', 'student');
        const existingIdSet = new Set((existingUsers || []).map((u: any) => String(u.login_id || '').toUpperCase()));

        const nowIso = new Date().toISOString();
        const upsertRows: Array<Record<string, any>> = [];

        for (const r of rows) {
          const studentId = String(r.student_id || r['学号'] || r.login_id || '').trim().toUpperCase().slice(0, 40);
          const stuName = String(r.name || r['姓名'] || r.display_name || '').trim().slice(0, 60);
          const clsName = String(r.class_name || r['班级'] || '').trim().slice(0, 60);
          let tier = String(r.tier || r['层级'] || '').trim().toUpperCase();
          if (!['S', 'S+', 'H'].includes(tier)) {
            if (clsName.toUpperCase().includes('S+')) tier = 'S+';
            else if (clsName.toUpperCase().includes('H')) tier = 'H';
            else tier = 'S';
          }
          if (!studentId || !stuName) {
            skipped++;
            continue;
          }

          let classId: number | null = null;
          if (clsName) {
            const cKey = clsName.toLowerCase();
            if (classByName.has(cKey)) {
              classId = Number(classByName.get(cKey).id);
            } else {
              const { data: newCls } = await supabase
                .from('g8hw_classes')
                .insert({ name: clsName, grade: 'G8', tier, teacher_login_id: '', teacher_display_name: '' })
                .select('*')
                .single();
              if (newCls) {
                classByName.set(cKey, newCls);
                classId = Number(newCls.id);
                classesCreated++;
              }
            }
          }

          const initPw = String(r.password || r['初始密码'] || studentId).trim();
          const pwHash = await hashPasswordPbkdf2(initPw);
          if (existingIdSet.has(studentId)) updated++;
          else {
            imported++;
            existingIdSet.add(studentId);
          }

          upsertRows.push({
            login_id: studentId,
            display_name: stuName,
            role: 'student',
            class_id: classId,
            class_ids: [],
            tier,
            password_hash: pwHash,
            initial_password_hint: initPw,
            is_hidden: true,
            disabled: false,
            created_by: sess.display_name || 'Ms.Monica',
            updated_at: nowIso,
          });
        }

        if (upsertRows.length > 0) {
          const { error } = await supabase.from('g8hw_users').upsert(upsertRows, { onConflict: 'login_id' });
          if (error) return jsonResp(req, { success: false, error: `批量导入失败：${error.message}` }, 400);
        }
        await writeAudit(sess.display_name || 'admin', 'g8hw_import_students', `new=${imported},upd=${updated}`, req);
        return jsonResp(req, {
          success: true,
          imported,
          updated,
          skipped,
          classes_created: classesCreated,
          message: `Excel 批量导入完成：新增 ${imported} 人，更新 ${updated} 人${classesCreated ? `，自动建班 ${classesCreated} 个` : ''}`,
        });
      }

      const delG8UserMatch = req.method === 'DELETE' ? path.match(/^\/g8hw\/admin\/users\/(\d+)$/) : null;
      if (delG8UserMatch) {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可删除账号' }, 403);
        const uid = Number(delG8UserMatch[1]);
        const { data: uRow } = await supabase.from('g8hw_users').select('login_id').eq('id', uid).maybeSingle();
        if (uRow && ['whw_teacher', 'G80001'].includes(String(uRow.login_id))) {
          return jsonResp(req, { success: false, error: '系统保留的内测账号不可删除' }, 400);
        }
        await supabase.from('g8hw_users').delete().eq('id', uid);
        return jsonResp(req, { success: true, message: '账号已删除' });
      }

      // ---- UNIFIED ASSIGNMENTS (LIST / CREATE / UPDATE / DELETE) ----
      if (path === '/g8hw/assignments' && req.method === 'GET') {
        const [profile, { data: classes }, { data: allAssigns }] = await Promise.all([
          getG8UserProfile(),
          supabase.from('g8hw_classes').select('*').order('id', { ascending: true }),
          supabase.from('g8hw_assignments').select('*').order('id', { ascending: false }),
        ]);
        const clsMap = new Map<number, any>();
        for (const c of (classes || [])) clsMap.set(Number(c.id), c);

        let visibleAssigns = (allAssigns || []) as any[];
        if (g8Role === 'student') {
          visibleAssigns = visibleAssigns.filter((a) => {
            if (a.status !== 'published') return false;
            if (a.target_type === 'all') return true;
            if (a.target_type === 'tier') return String(a.target_value || '').toUpperCase() === String(profile.tier || '').toUpperCase();
            if (a.target_type === 'class') {
              return String(a.target_value) === String(profile.class_id || '') ||
                String(a.target_value || '').trim().toLowerCase() === String(profile.class_name || '').trim().toLowerCase();
            }
            return false;
          });
        } else if (g8Role === 'teacher') {
          const ownedClasses = (classes || []).filter((c: any) =>
            String(c.teacher_login_id || '').toLowerCase() === String(profile.login_id || '').toLowerCase() ||
            profile.class_ids.includes(Number(c.id)),
          );
          const ownedIds = new Set(ownedClasses.map((c: any) => String(c.id)));
          const ownedNames = new Set(ownedClasses.map((c: any) => String(c.name || '').toLowerCase()));
          const ownedTiers = new Set(ownedClasses.map((c: any) => String(c.tier || '').toUpperCase()));
          visibleAssigns = visibleAssigns.filter((a) => {
            if (a.status === 'archived') return false;
            if (a.target_type === 'all') return true;
            if (a.target_type === 'tier') return ownedTiers.has(String(a.target_value || '').toUpperCase());
            if (a.target_type === 'class') return ownedIds.has(String(a.target_value)) || ownedNames.has(String(a.target_value || '').toLowerCase());
            return false;
          });
        }

        // Attach student submission state or submission counts
        const subLoginId = g8Role === 'admin' ? 'ADMIN_PREVIEW' : profile.login_id;
        const [{ data: mySubs }, { data: allSubCounts }] = await Promise.all([
          supabase.from('g8hw_submissions').select('assignment_id, status, answers, score, max_score, accuracy, saved_at, submitted_at').eq('student_login_id', subLoginId),
          g8Role !== 'student'
            ? supabase.from('g8hw_submissions').select('assignment_id, status, accuracy')
            : Promise.resolve({ data: [] as any[] }),
        ]);

        const mySubMap = new Map<number, any>();
        for (const s of (mySubs || [])) mySubMap.set(Number(s.assignment_id), s);

        const countMap = new Map<number, { submitted: number; in_progress: number; avg_acc: number; _accSum: number }>();
        for (const s of (allSubCounts || []) as any[]) {
          const aid = Number(s.assignment_id);
          const cur = countMap.get(aid) || { submitted: 0, in_progress: 0, avg_acc: 0, _accSum: 0 };
          if (s.status === 'submitted') {
            cur.submitted++;
            cur._accSum += Number(s.accuracy || 0);
          } else {
            cur.in_progress++;
          }
          countMap.set(aid, cur);
        }

        const list = visibleAssigns.map((a) => {
          const qs = Array.isArray(a.questions) ? a.questions : [];
          const mySub = mySubMap.get(Number(a.id)) || null;
          const cnt = countMap.get(Number(a.id)) || { submitted: 0, in_progress: 0, avg_acc: 0, _accSum: 0 };
          let targetLabel = '全年级 (G8 All)';
          if (a.target_type === 'tier') targetLabel = `${a.target_value} 层级`;
          else if (a.target_type === 'class') {
            const cObj = clsMap.get(Number(a.target_value));
            targetLabel = cObj ? `班级：${cObj.name}` : `班级：${a.target_value}`;
          }
          return {
            id: Number(a.id),
            title: a.title,
            description: a.description,
            category: a.category,
            sub_category: a.sub_category,
            target_type: a.target_type,
            target_value: a.target_value,
            target_label: targetLabel,
            due_at: a.due_at,
            status: a.status,
            adaptive_enabled: Boolean(a.adaptive_enabled),
            adaptive_config: a.adaptive_config || {},
            question_count: qs.length,
            total_points: qs.reduce((s: number, q: any) => s + Number(q.points || 5), 0),
            created_by: a.created_by,
            created_at: a.created_at,
            my_submission: mySub ? {
              status: mySub.status,
              answered_count: mySub.answers && typeof mySub.answers === 'object' ? Object.keys(mySub.answers).length : 0,
              score: Number(mySub.score || 0),
              max_score: Number(mySub.max_score || 0),
              accuracy: Number(mySub.accuracy || 0),
              saved_at: mySub.saved_at,
              submitted_at: mySub.submitted_at,
            } : null,
            submission_stats: {
              submitted: cnt.submitted,
              in_progress: cnt.in_progress,
              avg_accuracy: cnt.submitted > 0 ? Math.round((cnt._accSum / cnt.submitted) * 10) / 10 : 0,
            },
          };
        });
        return jsonResp(req, { success: true, assignments: list });
      }

      if (path === '/g8hw/assignments' && req.method === 'POST') {
        if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可发布寒假作业' }, 403);
        const body = await req.json().catch(() => ({}));
        const title = String(body.title || '').trim().slice(0, 140);
        const description = String(body.description || '').trim().slice(0, 1000);
        const category = ['reading_practice', 'map_mock', 'sat', 'zhongkao'].includes(String(body.category || ''))
          ? String(body.category)
          : 'reading_practice';
        const subCategory = String(body.sub_category || '').trim().slice(0, 80);
        const targetType = ['all', 'tier', 'class'].includes(String(body.target_type || 'all')) ? String(body.target_type) : 'all';
        const targetValue = targetType === 'all' ? '' : String(body.target_value || '').trim().slice(0, 60);
        const dueAt = String(body.due_at || '').trim().slice(0, 40);
        const status = ['draft', 'published', 'archived'].includes(String(body.status || 'published')) ? String(body.status) : 'published';
        const adaptiveEnabled = Boolean(body.adaptive_enabled);
        const questions = normalizeG8Questions(body.questions);
        if (!title) return jsonResp(req, { success: false, error: '作业标题不能为空' }, 400);

        const { data: created, error } = await supabase
          .from('g8hw_assignments')
          .insert({
            title,
            description,
            category,
            sub_category: subCategory,
            target_type: targetType,
            target_value: targetValue,
            due_at: dueAt,
            status,
            adaptive_enabled: adaptiveEnabled,
            questions,
            created_by: sess.display_name || 'Ms.Monica',
          })
          .select('id, title, status')
          .single();
        if (error) return jsonResp(req, { success: false, error: `发布失败：${error.message}` }, 400);
        await writeAudit(sess.display_name || 'admin', 'g8hw_create_assignment', `${created.id}:${title}`, req);
        return jsonResp(req, { success: true, assignment: created, message: `作业「${title}」已保存（共 ${questions.length} 题）` });
      }

      const assignIdMatch = path.match(/^\/g8hw\/assignments\/(\d+)(?:\/(save|submit))?$/);
      if (assignIdMatch) {
        const assignId = Number(assignIdMatch[1]);
        const subAction = assignIdMatch[2] || '';

        if (req.method === 'DELETE' && !subAction) {
          if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可删除作业' }, 403);
          await supabase.from('g8hw_assignments').delete().eq('id', assignId);
          return jsonResp(req, { success: true, message: '作业已删除' });
        }

        if (req.method === 'PUT' && !subAction) {
          if (g8Role !== 'admin') return jsonResp(req, { success: false, error: '仅管理员可编辑作业' }, 403);
          const body = await req.json().catch(() => ({}));
          const patch: Record<string, any> = { updated_at: new Date().toISOString() };
          if (body.title !== undefined) patch.title = String(body.title).trim().slice(0, 140);
          if (body.description !== undefined) patch.description = String(body.description).trim().slice(0, 1000);
          if (body.category && ['reading_practice', 'map_mock', 'sat', 'zhongkao'].includes(String(body.category))) patch.category = String(body.category);
          if (body.sub_category !== undefined) patch.sub_category = String(body.sub_category).trim().slice(0, 80);
          if (body.target_type && ['all', 'tier', 'class'].includes(String(body.target_type))) {
            patch.target_type = String(body.target_type);
            patch.target_value = patch.target_type === 'all' ? '' : String(body.target_value || '').trim().slice(0, 60);
          }
          if (body.due_at !== undefined) patch.due_at = String(body.due_at).trim().slice(0, 40);
          if (body.status && ['draft', 'published', 'archived'].includes(String(body.status))) patch.status = String(body.status);
          if (body.adaptive_enabled !== undefined) patch.adaptive_enabled = Boolean(body.adaptive_enabled);
          if (Array.isArray(body.questions)) patch.questions = normalizeG8Questions(body.questions);
          const { error } = await supabase.from('g8hw_assignments').update(patch).eq('id', assignId);
          if (error) return jsonResp(req, { success: false, error: `更新失败：${error.message}` }, 400);
          return jsonResp(req, { success: true, message: '作业已更新' });
        }

        const { data: assign } = await supabase.from('g8hw_assignments').select('*').eq('id', assignId).maybeSingle();
        if (!assign) return jsonResp(req, { success: false, error: '该作业不存在' }, 404);

        const profile = await getG8UserProfile();
        const subLoginId = g8Role === 'admin' ? 'ADMIN_PREVIEW' : profile.login_id;
        const { data: existingSub } = await supabase
          .from('g8hw_submissions')
          .select('*')
          .eq('assignment_id', assignId)
          .eq('student_login_id', subLoginId)
          .maybeSingle();

        // ---- GET /g8hw/assignments/<id> ----
        if (req.method === 'GET' && !subAction) {
          const qs = Array.isArray(assign.questions) ? assign.questions : [];
          const revealKey = g8Role === 'admin' || g8Role === 'teacher' || (existingSub && existingSub.status === 'submitted');
          const safeQuestions = qs.map((q: any) => revealKey ? q : {
            id: q.id,
            type: q.type,
            difficulty: q.difficulty,
            rit_band: q.rit_band,
            skill: q.skill,
            passage: q.passage,
            prompt: q.prompt,
            options: q.options,
            points: q.points,
          });
          return jsonResp(req, {
            success: true,
            assignment: {
              ...assign,
              questions: safeQuestions,
            },
            submission: existingSub || null,
          });
        }

        // ---- POST /g8hw/assignments/<id>/save (Student save progress) ----
        if (req.method === 'POST' && subAction === 'save') {
          if (existingSub && existingSub.status === 'submitted' && g8Role !== 'admin') {
            return jsonResp(req, { success: false, error: '该作业已交卷，无需重复保存' }, 400);
          }
          const body = await req.json().catch(() => ({}));
          const answers = (body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)) ? body.answers : {};
          const nowIso = new Date().toISOString();
          const { error } = await supabase.from('g8hw_submissions').upsert({
            assignment_id: assignId,
            student_login_id: subLoginId,
            student_name: g8Role === 'admin' ? `${profile.display_name}（预览）` : profile.display_name,
            class_id: profile.class_id,
            class_name: profile.class_name,
            tier: profile.tier,
            status: 'in_progress',
            answers,
            saved_at: nowIso,
          }, { onConflict: 'assignment_id,student_login_id' });
          if (error) return jsonResp(req, { success: false, error: `进度保存失败：${error.message}` }, 400);
          return jsonResp(req, { success: true, saved_at: nowIso, message: '作答进度已安全保存至云端' });
        }

        // ---- POST /g8hw/assignments/<id>/submit (Auto-grade objective questions + show explanations) ----
        if (req.method === 'POST' && subAction === 'submit') {
          const body = await req.json().catch(() => ({}));
          const answers = (body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)) ? body.answers : {};
          const qs = Array.isArray(assign.questions) ? assign.questions : [];

          let score = 0;
          let maxScore = 0;
          let objCorrect = 0;
          let objTotal = 0;
          const gradedDetail: Array<Record<string, any>> = [];
          const wrongIds: string[] = [];

          for (const q of qs) {
            const pts = Number(q.points || 5);
            const uAns = answers[q.id] ?? '';
            const isObjective = String(q.type || 'mcq') !== 'short_answer' && Boolean(String(q.answer || '').trim());
            maxScore += pts;
            if (isObjective) {
              objTotal++;
              const res = gradeObjectiveAnswer(q, uAns);
              if (res.isCorrect) {
                score += pts;
                objCorrect++;
              } else {
                wrongIds.push(String(q.id));
              }
              gradedDetail.push({
                id: q.id,
                type: q.type,
                skill: q.skill || '',
                difficulty: q.difficulty || 3,
                prompt: q.prompt,
                passage: q.passage || '',
                options: q.options || [],
                user_answer: res.normalizedUser,
                correct_answer: res.normalizedCorrect,
                is_correct: res.isCorrect,
                points_earned: res.isCorrect ? pts : 0,
                max_points: pts,
                explanation: q.explanation || '暂无解析',
              });
            } else {
              gradedDetail.push({
                id: q.id,
                type: q.type,
                skill: q.skill || '',
                difficulty: q.difficulty || 3,
                prompt: q.prompt,
                passage: q.passage || '',
                options: q.options || [],
                user_answer: String(uAns || ''),
                correct_answer: q.answer || '主观题（待教师参考评分）',
                is_correct: null,
                points_earned: 0,
                max_points: pts,
                explanation: q.explanation || '主观参考解析',
              });
            }
          }

          const accuracy = objTotal > 0 ? Math.round((objCorrect / objTotal) * 1000) / 10 : (maxScore > 0 ? Math.round((score / maxScore) * 1000) / 10 : 0);
          const nowIso = new Date().toISOString();

          const { data: savedSub, error } = await supabase.from('g8hw_submissions').upsert({
            assignment_id: assignId,
            student_login_id: subLoginId,
            student_name: g8Role === 'admin' ? `${profile.display_name}（预览）` : profile.display_name,
            class_id: profile.class_id,
            class_name: profile.class_name,
            tier: profile.tier,
            status: 'submitted',
            answers,
            score,
            max_score: maxScore,
            accuracy,
            graded_detail: gradedDetail,
            wrong_question_ids: wrongIds,
            saved_at: nowIso,
            submitted_at: nowIso,
          }, { onConflict: 'assignment_id,student_login_id' }).select('*').single();

          if (error) return jsonResp(req, { success: false, error: `交卷失败：${error.message}` }, 400);
          return jsonResp(req, {
            success: true,
            submission: savedSub,
            message: `交卷成功！客观题自动判分：${score} / ${maxScore} 分（正确率 ${accuracy}%）`,
          });
        }
      }

      // ---- GET /g8hw/teacher/analytics (Class Completion, Scores, Wrong-Question Stats + Excel Export Data) ----
      if (path === '/g8hw/teacher/analytics' && req.method === 'GET') {
        if (g8Role !== 'admin' && g8Role !== 'teacher') {
          return jsonResp(req, { success: false, error: '仅管理员与任课教师可查看班级学情统计' }, 403);
        }
        const [profile, { data: allClasses }, { data: allAssigns }, { data: allStudents }, { data: allSubs }] = await Promise.all([
          getG8UserProfile(),
          supabase.from('g8hw_classes').select('*').order('id', { ascending: true }),
          supabase.from('g8hw_assignments').select('*').order('id', { ascending: false }),
          supabase.from('g8hw_users').select('id, login_id, display_name, class_id, tier').eq('role', 'student').order('login_id', { ascending: true }),
          supabase.from('g8hw_submissions').select('*'),
        ]);

        const allowedClasses = g8Role === 'admin'
          ? (allClasses || [])
          : (allClasses || []).filter((c: any) =>
              String(c.teacher_login_id || '').toLowerCase() === String(profile.login_id || '').toLowerCase() ||
              profile.class_ids.includes(Number(c.id)),
            );
        const allowedClassIds = new Set(allowedClasses.map((c: any) => Number(c.id)));
        const clsMap = new Map<number, any>();
        for (const c of allowedClasses) clsMap.set(Number(c.id), c);

        const reqClassId = Number(url.searchParams.get('class_id') || 0);
        const reqAssignId = Number(url.searchParams.get('assignment_id') || 0);
        if (reqClassId > 0 && !allowedClassIds.has(reqClassId)) {
          return jsonResp(req, { success: false, error: '无权查看非本人所教班级的数据' }, 403);
        }

        const scopedStudents = (allStudents || []).filter((s: any) => {
          const cid = Number(s.class_id || 0);
          if (!allowedClassIds.has(cid)) return false;
          if (reqClassId > 0 && cid !== reqClassId) return false;
          return true;
        });
        const scopedStuIds = new Set(scopedStudents.map((s: any) => String(s.login_id)));
        const assignMap = new Map<number, any>();
        for (const a of (allAssigns || [])) assignMap.set(Number(a.id), a);

        const scopedSubs = (allSubs || []).filter((sub: any) => {
          if (!scopedStuIds.has(String(sub.student_login_id))) return false;
          if (reqAssignId > 0 && Number(sub.assignment_id) !== reqAssignId) return false;
          return true;
        });

        // Build per-student completion & score rows
        const subsByStu = new Map<string, any[]>();
        for (const sub of scopedSubs) {
          const k = String(sub.student_login_id);
          const arr = subsByStu.get(k) || [];
          arr.push(sub);
          subsByStu.set(k, arr);
        }

        let submittedCount = 0;
        let inProgressCount = 0;
        let notStartedCount = 0;
        let totalAccSum = 0;
        let totalAccCnt = 0;
        let totalScoreSum = 0;

        const studentRows = scopedStudents.map((stu: any) => {
          const sList = subsByStu.get(String(stu.login_id)) || [];
          const submittedList = sList.filter((x) => x.status === 'submitted');
          const inProgList = sList.filter((x) => x.status === 'in_progress');
          const status = submittedList.length > 0 ? 'submitted' : (inProgList.length > 0 ? 'in_progress' : 'not_started');
          if (status === 'submitted') submittedCount++;
          else if (status === 'in_progress') inProgressCount++;
          else notStartedCount++;

          const avgAcc = submittedList.length > 0
            ? Math.round((submittedList.reduce((acc, x) => acc + Number(x.accuracy || 0), 0) / submittedList.length) * 10) / 10
            : 0;
          const sumScore = submittedList.reduce((acc, x) => acc + Number(x.score || 0), 0);
          const sumMax = submittedList.reduce((acc, x) => acc + Number(x.max_score || 0), 0);
          const wrongCnt = submittedList.reduce((acc, x) => acc + (Array.isArray(x.wrong_question_ids) ? x.wrong_question_ids.length : 0), 0);
          const lastSubAt = submittedList.map((x) => x.submitted_at || '').filter(Boolean).sort().pop() || '';
          if (submittedList.length > 0) {
            totalAccSum += avgAcc;
            totalAccCnt++;
            totalScoreSum += sumScore;
          }
          const cObj = clsMap.get(Number(stu.class_id || 0));
          return {
            student_id: stu.login_id,
            student_name: stu.display_name,
            class_id: stu.class_id,
            class_name: cObj ? cObj.name : '',
            tier: stu.tier || (cObj ? cObj.tier : ''),
            status,
            submitted_assignments: submittedList.length,
            in_progress_assignments: inProgList.length,
            score: Math.round(sumScore * 10) / 10,
            max_score: Math.round(sumMax * 10) / 10,
            accuracy: avgAcc,
            wrong_count: wrongCnt,
            submitted_at: lastSubAt,
          };
        });

        // Wrong-question aggregation + Category breakdown
        const wrongAgg = new Map<string, { assignment_id: number; assignment_title: string; category: string; question_id: string; prompt: string; skill: string; difficulty: number; correct_answer: string; attempts: number; wrong: number; wrong_choices: Record<string, number> }>();
        const catAgg = new Map<string, { category: string; submissions: number; acc_sum: number }>();

        for (const sub of scopedSubs) {
          if (sub.status !== 'submitted') continue;
          const aObj = assignMap.get(Number(sub.assignment_id));
          const cat = String(aObj?.category || 'reading_practice');
          const cEntry = catAgg.get(cat) || { category: cat, submissions: 0, acc_sum: 0 };
          cEntry.submissions++;
          cEntry.acc_sum += Number(sub.accuracy || 0);
          catAgg.set(cat, cEntry);

          const details = Array.isArray(sub.graded_detail) ? sub.graded_detail : [];
          for (const d of details) {
            if (d.is_correct === null || d.is_correct === undefined) continue;
            const key = `${sub.assignment_id}:${d.id}`;
            const cur = wrongAgg.get(key) || {
              assignment_id: Number(sub.assignment_id),
              assignment_title: String(aObj?.title || `#${sub.assignment_id}`),
              category: cat,
              question_id: String(d.id),
              prompt: String(d.prompt || '').slice(0, 140),
              skill: String(d.skill || ''),
              difficulty: Number(d.difficulty || 3),
              correct_answer: String(d.correct_answer || ''),
              attempts: 0,
              wrong: 0,
              wrong_choices: {},
            };
            cur.attempts++;
            if (!d.is_correct) {
              cur.wrong++;
              const ua = String(d.user_answer || '未作答');
              cur.wrong_choices[ua] = (cur.wrong_choices[ua] || 0) + 1;
            }
            wrongAgg.set(key, cur);
          }
        }

        const wrongStats = Array.from(wrongAgg.values())
          .filter((w) => w.wrong > 0)
          .map((w) => {
            const topWrong = Object.entries(w.wrong_choices).sort((a, b) => b[1] - a[1])[0];
            return {
              ...w,
              error_rate: w.attempts > 0 ? Math.round((w.wrong / w.attempts) * 1000) / 10 : 0,
              top_wrong_choice: topWrong ? `${topWrong[0]} (${topWrong[1]}人)` : '—',
            };
          })
          .sort((a, b) => b.error_rate - a.error_rate || b.wrong - a.wrong);

        const categoryStats = Array.from(catAgg.values()).map((c) => ({
          category: c.category,
          submissions: c.submissions,
          avg_accuracy: c.submissions > 0 ? Math.round((c.acc_sum / c.submissions) * 10) / 10 : 0,
        }));

        return jsonResp(req, {
          success: true,
          classes: allowedClasses,
          assignments: (allAssigns || []).map((a: any) => ({ id: Number(a.id), title: a.title, category: a.category, status: a.status })),
          summary: {
            total_students: scopedStudents.length,
            submitted_count: submittedCount,
            in_progress_count: inProgressCount,
            not_started_count: notStartedCount,
            completion_rate: scopedStudents.length > 0 ? Math.round((submittedCount / scopedStudents.length) * 1000) / 10 : 0,
            avg_accuracy: totalAccCnt > 0 ? Math.round((totalAccSum / totalAccCnt) * 10) / 10 : 0,
            avg_score: totalAccCnt > 0 ? Math.round((totalScoreSum / totalAccCnt) * 10) / 10 : 0,
          },
          student_rows: studentRows,
          wrong_stats: wrongStats,
          category_stats: categoryStats,
        });
      }

      return jsonResp(req, { success: false, error: 'G8HW Endpoint Not Found' }, 404);
    }

    return jsonResp(req, { success: false, error: 'Not Found' }, 404);
  } catch (err) {
    console.error('[ec-api error]', err);
    return jsonResp(req, { success: false, error: '服务器处理请求时出错' }, 500);
  }
});
