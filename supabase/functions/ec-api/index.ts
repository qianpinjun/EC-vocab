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
const ALLOWED_ORIGIN = Deno.env.get('ALLOWED_ORIGIN') ?? '*';

const supabase = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
});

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

async function verifyToken(token: string): Promise<{ sub: string; display_name: string; is_admin: boolean; is_teacher: boolean; role: string } | null> {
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
  const configured = ALLOWED_ORIGIN.split(',').map((s) => s.trim()).filter(Boolean);
  let allow = 'https://qianpinjun.github.io';
  if (configured.includes('*')) {
    allow = reqOrigin || '*';
  } else if (configured.length > 0) {
    allow = configured.includes(reqOrigin) ? reqOrigin : configured[0];
  }
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Vary': 'Origin',
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Cache-Control': 'no-store',
  };
}

const MAX_SYNC_PAYLOAD_BYTES = 512 * 1024; // 512 KB hard cap per user sync/register payload

async function checkDbBruteForceLockout(ip: string, usernameKey: string): Promise<{ blocked: boolean; reason: string }> {
  const cutoffIso = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  try {
    // 1. Per-IP failed login cap across ALL edge isolates (15 failed attempts / 10 min)
    if (ip && ip !== 'unknown') {
      const { count: ipFails } = await supabase
        .from('ec_login_logs')
        .select('id', { count: 'exact', head: true })
        .eq('ip_address', ip)
        .eq('success', false)
        .gte('created_at', cutoffIso);
      if ((ipFails ?? 0) >= 15) {
        return { blocked: true, reason: '当前网络登录失败次数过多，已触发 10 分钟安全锁定' };
      }
    }
    // 2. Per-account failed login cap across ALL IPs & isolates (8 failed attempts / 10 min)
    if (usernameKey) {
      const { count: userFails } = await supabase
        .from('ec_login_logs')
        .select('id', { count: 'exact', head: true })
        .ilike('username', usernameKey)
        .eq('success', false)
        .gte('created_at', cutoffIso);
      if ((userFails ?? 0) >= 8) {
        return { blocked: true, reason: '该账号短时间内密码错误过多，已触发 10 分钟安全保护' };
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
): { ok: boolean; cheatReason?: string; sanitized?: Record<string, unknown> } {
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

  const elapsedSec = prevUpdatedAt ? Math.max(0, (Date.now() - Date.parse(prevUpdatedAt)) / 1000) : 9999;

  // Hard anti-cheat ceilings per single sync & high-velocity bursts
  // Generous enough for offline-reconnect 20-30 word rounds, strict against score forging
  if (deltaVr > 80 || deltaGc > 65 || deltaMastered > 50) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (Impossible Single-Sync Jump)' };
  }
  if (elapsedSec < 30 && (deltaVr > 45 || deltaGc > 35 || deltaMastered > 30)) {
    return { ok: false, cheatReason: 'Leaderboard Score Tampering (Superhuman Speed Burst)' };
  }

  const sanitized: Record<string, unknown> = {
    ...incoming,
    lists,
    words,
    stats: {
      ...inStats,
      vocab_reviewed: vr,
      vocab_correct: Math.min(vc, vr),
      grammar_completed: gc,
      grammar_correct: Math.min(gok, gc),
      grammar_unique_ids: validUniq,
      last_active_at: new Date().toISOString(),
    },
    // Strictly preserve server-controlled role, class_id & disabled flags (prevent privilege escalation / class hopping!)
    role: prev.role === 'teacher' ? 'teacher' : 'student',
    class_id: (prev.class_id !== undefined && prev.class_id !== null && prev.class_id !== '') ? Number(prev.class_id) : null,
    disabled: false,
  };
  if (prev.last_login) sanitized.last_login = prev.last_login;
  if (Array.isArray(prev.login_history)) sanitized.login_history = prev.login_history;
  return { ok: true, sanitized };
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

const ATTACK_PATTERNS: Array<[string, RegExp[]]> = [
  ['SQL Injection Attempt', [
    /(?:'|"|;)\s*(?:or|and)\s+(?:'?\d+'?\s*=\s*'?\d+'?|true\b)/i,
    /\bunion\s+(?:all\s+)?select\b/i,
    /\b(?:drop|delete|alter|truncate)\s+table\b/i,
    /(?:admin|root)['"]\s*--/i,
    /;\s*--\s*$/,
    /\b(?:waitfor\s+delay|pg_sleep|sleep\s*\(\s*\d+\s*\)|information_schema)\b/i,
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
      user_data: null as Record<string, any> | null,
    };
  }
  // Live revocation & authoritative role/class check against real DB
  // Use lightweight JSON field projection unless full user_data is explicitly needed (avoids dragging 120KB words blob!)
  const selectCols = includeFullData
    ? 'username, display_name, data'
    : 'username, display_name, role:data->>role, class_id:data->>class_id, disabled:data->>disabled';
  const { data: row } = await supabase
    .from('ec_users')
    .select(selectCols)
    .eq('username', claims.sub)
    .maybeSingle();
  if (!row) return null;

  let role = 'student';
  let classId: number | null = null;
  let userData: Record<string, any> | null = null;
  if (includeFullData) {
    const d = ((row as any).data && typeof (row as any).data === 'object') ? (row as any).data : {};
    if (d.disabled) return null;
    role = d.role === 'teacher' ? 'teacher' : 'student';
    classId = (d.class_id !== undefined && d.class_id !== null && d.class_id !== '') ? Number(d.class_id) : null;
    userData = role === 'teacher' ? null : d;
  } else {
    const rawDis = (row as any).disabled;
    if (rawDis === true || rawDis === 'true') return null;
    role = (row as any).role === 'teacher' ? 'teacher' : 'student';
    const rawCid = (row as any).class_id;
    classId = (rawCid !== undefined && rawCid !== null && rawCid !== '') ? Number(rawCid) : null;
  }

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
    user_data: userData,
  };
}

async function buildAdminOverviewPayload() {
  const [{ data: rows }, classMap] = await Promise.all([
    supabase.from('ec_users').select('username, display_name, email, data, updated_at').limit(300),
    fetchClassesMap(),
  ]);

  let totalVocab = 0;
  let totalGrammar = 0;
  let studentCount = 0;
  const accounts = (rows || []).map((u) => {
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
        summary: { student_count: 0, total_vocab_reviewed: 0, total_grammar_completed: 0, announcement_count: 0 },
        students: [],
      },
    };
  }

  // Filter directly inside Postgres to ONLY this class's students (huge speedup over full table scan!)
  const [{ data: userRows }, { count: annCnt }] = await Promise.all([
    supabase
      .from('ec_users')
      .select('username, display_name, email, data, updated_at')
      .eq('data->>class_id', String(activeId))
      .limit(200),
    supabase.from('ec_announcements').select('id', { count: 'exact', head: true }).eq('class_id', activeId),
  ]);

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

async function writeAudit(actor: string, action: string, target: string, req: Request) {
  try {
    const ip = getClientIp(req);
    const ipHash = (await sha256Hex(ip)).slice(0, 16);
    await supabase.from('ec_security_audit').insert({ actor, action, target, ip_hash: ipHash });
  } catch {
    // Non-blocking audit log
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders(req) });
  }

  const url = new URL(req.url);
  // Strip /functions/v1/<slug> or /<slug> regardless of deployed function name (ec-api, bright-worker, etc.)
  const path = url.pathname
    .replace(/^\/functions\/v1\/[^/]+/, '')
    .replace(/^\/(?!auth\/|sync\/|leaderboard\b|admin\/|teacher\/|student\/)[^/]+/, '') || '/';
  const ip = getClientIp(req);

  try {
    // ---- Honeypot / Scanner Trap ----
    if (/^\/(\.env|wp-admin|wp-login\.php|phpmyadmin|admin\.php|\.git|shell|backup\.sql)/i.test(path)) {
      await recordLoginLog(`probe:${path.slice(0, 40)}`, 'hack_attempt', req, false);
      return neonJsonResp(req, { success: false, error: 'Intrusion intercepted' }, 403, `Honeypot Probe (${path})`, `${path} ${url.search}`);
    }

    // ---- POST /auth/login ----
    if (req.method === 'POST' && path === '/auth/login') {
      if (!checkRateLimit(`login:${ip}`, 12, 300_000)) {
        return jsonResp(req, { success: false, error: '登录尝试过于频繁，请稍后再试' }, 429);
      }
      const { username = '', password = '' } = await req.json().catch(() => ({}));
      const uname = String(username).trim();
      const key = uname.toLowerCase();
      if (!uname || !password) return jsonResp(req, { success: false, error: '请输入用户名和密码' }, 400);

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
      if (key === ADMIN_USERNAME) {
        const validAdminPasswords = [ADMIN_PASSWORD, ...ADMIN_EXTRA_PASSWORDS].filter(Boolean);
        if (validAdminPasswords.length === 0) {
          return jsonResp(req, { success: false, error: '服务端未配置 ADMIN_PASSWORD 密钥' }, 503);
        }
        const pwBytes = enc.encode(String(password));
        let ok = false;
        for (const candidate of validAdminPasswords) {
          if (timingSafeEqual(pwBytes, enc.encode(candidate))) {
            ok = true;
          }
        }
        if (!ok) {
          await recordLoginLog(ADMIN_USERNAME, 'failed', req, false);
          return jsonResp(req, { success: false, error: '管理员密码错误' }, 401);
        }
        const token = await signToken({ sub: ADMIN_USERNAME, display_name: ADMIN_USERNAME, is_admin: true, is_teacher: false, role: 'admin' });
        await recordLoginLog(ADMIN_USERNAME, 'login', req, true);
        await writeAudit(ADMIN_USERNAME, 'admin_login', 'self', req);
        return jsonResp(req, {
          success: true,
          logged_in: true,
          token,
          user: { username: ADMIN_USERNAME, role: 'admin', is_admin: true, is_teacher: false, class_id: null, class_name: '' },
          message: `欢迎回来，${ADMIN_USERNAME}（管理员）！`,
        });
      }

      const { data: row } = await supabase
        .from('ec_users')
        .select('username, display_name, password_hash, data')
        .eq('username', key)
        .maybeSingle();

      if (!row) {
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

      const token = await signToken({ sub: key, display_name: displayName, is_admin: false, is_teacher: isTeacher, role: userRole });
      return jsonResp(req, {
        success: true,
        logged_in: true,
        token,
        user: { username: displayName, role: userRole, is_admin: false, is_teacher: isTeacher, class_id: classId, class_name: className },
        data: isTeacher ? null : updatedUserData,
        message: isTeacher ? `欢迎回来，${displayName}（教师）！` : `欢迎回来，${displayName}！`,
      });
    }

    // ---- POST /auth/register ----
    if (req.method === 'POST' && path === '/auth/register') {
      if (!checkRateLimit(`reg:${ip}`, 8, 900_000)) {
        return jsonResp(req, { success: false, error: '注册请求过于频繁，请稍后再试' }, 429);
      }
      const rawRegText = await req.text().catch(() => '');
      if (rawRegText.length > MAX_SYNC_PAYLOAD_BYTES) {
        return jsonResp(req, { success: false, error: '请求体过大，已拒绝' }, 413);
      }
      let regParsed: Record<string, unknown> = {};
      try { regParsed = JSON.parse(rawRegText || '{}'); } catch { regParsed = {}; }
      const { username = '', password = '', email = '', seed_data = null } = regParsed;
      const uname = String(username).trim();
      const key = uname.toLowerCase();
      const regBlob = `${uname}\n${String(email || '')}\n${String(password)}`;
      const regAttack = detectAttackPayload(regBlob);
      if (regAttack) {
        await recordLoginLog(uname.slice(0, 40) || 'attacker', 'hack_attempt', req, false);
        return neonJsonResp(req, { success: false, error: '检测到非法注入字符，请求已被拦截' }, 400, regAttack, regBlob);
      }
      if (uname.length < 2 || uname.length > 40) return jsonResp(req, { success: false, error: '用户名长度需在 2-40 字符之间' }, 400);
      if (String(password).length < 4) return jsonResp(req, { success: false, error: '密码至少需要 4 个字符' }, 400);
      if (key === ADMIN_USERNAME) return jsonResp(req, { success: false, error: 'admin 为系统保留管理员账号，不可注册' }, 400);

      const { data: existing } = await supabase.from('ec_users').select('username').eq('username', key).maybeSingle();
      if (existing) return jsonResp(req, { success: false, error: '该用户名已被注册' }, 400);

      const pwHash = await hashPasswordPbkdf2(String(password));
      const regMeta = await recordLoginLog(uname, 'register', req, true);
      const baseData = sanitizeFreshSeedData(seed_data);
      const cleanData = attachLoginMetaToData(baseData, 'register', regMeta, true);
      cleanData.disabled = false;

      const { error } = await supabase.from('ec_users').insert({
        username: key,
        display_name: uname,
        email: String(email || '').trim().slice(0, 120),
        password_hash: pwHash,
        data: cleanData,
        updated_at: new Date().toISOString(),
      });
      if (error) return jsonResp(req, { success: false, error: '注册失败，请重试' }, 400);

      const token = await signToken({ sub: key, display_name: uname, is_admin: false, is_teacher: false, role: 'student' });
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
        },
      };
      if (!isLight) resp.data = userData;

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
      await supabase
        .from('ec_users')
        .update({ data: check.sanitized, updated_at: new Date().toISOString() })
        .eq('username', sess.sub);
      return jsonResp(req, { success: true });
    }

    // ---- GET /leaderboard (Data-minimized: zero emails, zero hashes, zero raw words) ----
    if (req.method === 'GET' && path === '/leaderboard') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);

      const sortKey = ['total', 'vocab', 'grammar'].includes(url.searchParams.get('sort') || '')
        ? (url.searchParams.get('sort') as string)
        : 'total';
      const scopeReq = url.searchParams.get('scope') || 'school';
      const filterClassId = (scopeReq === 'class' && sess.class_id) ? Number(sess.class_id) : null;

      const { data: rows } = await supabase
        .from('ec_users')
        .select('username, display_name, data, updated_at')
        .limit(300);

      const entries = (rows || [])
        .filter((r) => {
          const k = String(r.username || '').toLowerCase();
          if (k === ADMIN_USERNAME) return false;
          const d = (r.data && typeof r.data === 'object') ? r.data : {};
          if (d.disabled || d.role === 'teacher') return false;
          if (filterClassId !== null && Number(d.class_id || 0) !== filterClassId) return false;
          return true;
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
            username: r.display_name || r.username,
            is_me: String(r.username || '').toLowerCase() === sess.sub,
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

      let myRank = null;
      entries.forEach((e: any, idx: number) => {
        e.rank = idx + 1;
        if (e.is_me) myRank = e;
      });

      return jsonResp(req, {
        success: true,
        sort: sortKey,
        scope: filterClassId ? 'class' : 'school',
        class_name: filterClassId ? sess.class_name : '',
        total_students: entries.length,
        my_rank: myRank,
        entries: entries.slice(0, 100),
      });
    }

    // ---- GET /student/announcements (Read-only class homework announcements for logged-in student) ----
    if (req.method === 'GET' && path === '/student/announcements') {
      const sess = await getAuthSession(req);
      if (!sess) return jsonResp(req, { success: false, error: '请先登录账号' }, 401);
      return jsonResp(req, await buildStudentAnnouncementsPayload(sess.class_id));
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
          .limit(300);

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
          await supabase.from('ec_users').update({ password_hash: pwHash }).eq('username', k);
          await writeAudit(sess.sub, 'reset_password', k, req);
          return jsonResp(req, { success: true, message: '密码已安全重置 (PBKDF2)' });
        }
        if (action === 'toggle_status') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.disabled = !d.disabled;
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, d.disabled ? 'disable_user' : 'enable_user', k, req);
          return jsonResp(req, { success: true, is_disabled: d.disabled, message: d.disabled ? '账号已停用' : '账号已恢复启用' });
        }
        if (action === 'reset_stats') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.stats = { vocab_reviewed: 0, vocab_correct: 0, grammar_completed: 0, grammar_correct: 0, grammar_unique_ids: [] };
          if (Array.isArray(d.words)) {
            d.words = d.words.map((w: any) => ({ ...w, correct_count: 0, wrong_count: 0, mastered: 0 }));
          }
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', k);
          await writeAudit(sess.sub, 'reset_stats', k, req);
          return jsonResp(req, { success: true, message: '刷题统计已清零' });
        }
        if (action === 'delete_user') {
          await supabase.from('ec_classes').update({ teacher_username: '' }).ilike('teacher_username', k);
          await supabase.from('ec_users').delete().eq('username', k);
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
          .limit(300);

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
          supabase.from('ec_users').select('username, display_name, role:data->>role, class_id:data->>class_id, disabled:data->>disabled').limit(400),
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

      // ---- POST /admin/classes/assign_teacher ----
      if (req.method === 'POST' && path === '/admin/classes/assign_teacher') {
        const body = await req.json().catch(() => ({}));
        const cid = Number(body.class_id);
        const teacherKey = String(body.teacher_id || '').trim().toLowerCase();
        if (!Number.isFinite(cid) || cid <= 0) return jsonResp(req, { success: false, error: '无效的班级 ID' }, 400);
        const { data: cls } = await supabase.from('ec_classes').select('id').eq('id', cid).maybeSingle();
        if (!cls) return jsonResp(req, { success: false, error: '班级不存在' }, 404);
        if (teacherKey) {
          const { data: trow } = await supabase.from('ec_users').select('username, data').eq('username', teacherKey).maybeSingle();
          if (!trow || trow.data?.role !== 'teacher') {
            return jsonResp(req, { success: false, error: '目标教师账号不存在' }, 400);
          }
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

        const { data: usersRows } = await supabase.from('ec_users').select('username, data').limit(400);
        for (const u of (usersRows || [])) {
          if (u.data && Number(u.data.class_id || 0) === cid) {
            const nextData = { ...u.data, class_id: null };
            await supabase.from('ec_users').update({ data: nextData, updated_at: new Date().toISOString() }).eq('username', u.username);
          }
        }
        await supabase.from('ec_classes').delete().eq('id', cid);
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
        const { data: row } = await supabase.from('ec_users').select('username, data').eq('username', studentKey).maybeSingle();
        if (!row || row.data?.role === 'teacher') {
          return jsonResp(req, { success: false, error: '只能为学生账号分配班级' }, 400);
        }
        if (cid !== null) {
          const { data: cls } = await supabase.from('ec_classes').select('id').eq('id', cid).maybeSingle();
          if (!cls) return jsonResp(req, { success: false, error: '目标班级不存在' }, 404);
        }
        const nextData = (row.data && typeof row.data === 'object') ? { ...row.data, class_id: cid } : { role: 'student', class_id: cid, lists: [], words: [], stats: {} };
        await supabase.from('ec_users').update({ data: nextData, updated_at: new Date().toISOString() }).eq('username', studentKey);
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

      // ---- SECRET ADMIN-ONLY VACATION HOMEWORK PLATFORM ----
      const cleanChecklist = (raw: unknown): string[] => {
        const arr = Array.isArray(raw)
          ? raw
          : (typeof raw === 'string' ? raw.split(/\r?\n/) : []);
        const out: string[] = [];
        for (const it of arr) {
          const t = String(it ?? '').trim().slice(0, 200);
          if (t) out.push(t);
          if (out.length >= 30) break;
        }
        return out;
      };

      const buildAdminVacationItems = async () => {
        const [{ data: clsRows }, { data: usrRows }, { data: vacRows }] = await Promise.all([
          supabase.from('ec_classes').select('id, name, teacher_username').order('id', { ascending: true }),
          supabase.from('ec_users').select('username, data'),
          supabase.from('ec_vacation_hw').select('class_id, term_title, due_date, vocab_hw, grammar_hw, reading_hw, extra_notes, checklist, updated_by, updated_at'),
        ]);
        const stuCountByClass = new Map<number, number>();
        for (const u of (usrRows || [])) {
          const ud = (u.data && typeof u.data === 'object') ? u.data : {};
          const role = String(ud.role || 'student').toLowerCase();
          if (role !== 'student') continue;
          const cid = (ud.class_id !== null && ud.class_id !== undefined && ud.class_id !== '') ? Number(ud.class_id) : null;
          if (cid !== null && Number.isFinite(cid)) {
            stuCountByClass.set(cid, (stuCountByClass.get(cid) || 0) + 1);
          }
        }
        const vacMap = new Map<number, Record<string, unknown>>();
        for (const v of (vacRows || [])) {
          vacMap.set(Number(v.class_id), v as Record<string, unknown>);
        }
        return (clsRows || []).map((c) => {
          const cid = Number(c.id);
          const v = vacMap.get(cid) || {};
          const termTitle = String(v.term_title || '');
          const dueDate = String(v.due_date || '');
          const vocabHw = String(v.vocab_hw || '');
          const grammarHw = String(v.grammar_hw || '');
          const readingHw = String(v.reading_hw || '');
          const extraNotes = String(v.extra_notes || '');
          const checklist = cleanChecklist(v.checklist);
          const hasContent = Boolean(
            termTitle.trim() || dueDate.trim() || vocabHw.trim() ||
            grammarHw.trim() || readingHw.trim() || extraNotes.trim() || checklist.length > 0,
          );
          return {
            class_id: cid,
            class_name: String(c.name || ''),
            teacher_username: String(c.teacher_username || ''),
            student_count: stuCountByClass.get(cid) || 0,
            term_title: termTitle,
            due_date: dueDate,
            vocab_hw: vocabHw,
            grammar_hw: grammarHw,
            reading_hw: readingHw,
            extra_notes: extraNotes,
            checklist,
            has_content: hasContent,
            updated_by: String(v.updated_by || ''),
            updated_at: String(v.updated_at || ''),
          };
        });
      };

      if (req.method === 'GET' && path === '/admin/vacation_hw') {
        const items = await buildAdminVacationItems();
        return jsonResp(req, { success: true, visibility: 'admin_secret', items });
      }

      if (req.method === 'POST' && path === '/admin/vacation_hw') {
        const body = await req.json().catch(() => ({}));
        const applyAll = Boolean(body.apply_all);
        const termTitle = String(body.term_title || '').trim().slice(0, 120);
        const dueDate = String(body.due_date || '').trim().slice(0, 80);
        const vocabHw = String(body.vocab_hw || '').trim().slice(0, 3000);
        const grammarHw = String(body.grammar_hw || '').trim().slice(0, 3000);
        const readingHw = String(body.reading_hw || '').trim().slice(0, 3000);
        const extraNotes = String(body.extra_notes || '').trim().slice(0, 3000);
        const checklist = cleanChecklist(body.checklist);
        const nowIso = new Date().toISOString();

        let targetIds: number[] = [];
        if (applyAll) {
          const { data: clsRows } = await supabase.from('ec_classes').select('id').order('id', { ascending: true });
          targetIds = (clsRows || []).map((c) => Number(c.id));
          if (!targetIds.length) {
            return jsonResp(req, { success: false, error: '当前暂无可同步的班级' }, 400);
          }
        } else {
          const cid = Number(body.class_id);
          if (!Number.isFinite(cid) || cid <= 0) {
            return jsonResp(req, { success: false, error: '请选择有效的班级' }, 400);
          }
          const { data: cls } = await supabase.from('ec_classes').select('id').eq('id', cid).maybeSingle();
          if (!cls) {
            return jsonResp(req, { success: false, error: '目标班级不存在' }, 404);
          }
          targetIds = [cid];
        }

        const rowsToUpsert = targetIds.map((cid) => ({
          class_id: cid,
          term_title: termTitle,
          due_date: dueDate,
          vocab_hw: vocabHw,
          grammar_hw: grammarHw,
          reading_hw: readingHw,
          extra_notes: extraNotes,
          checklist,
          updated_by: String(sess.sub || 'admin').slice(0, 60),
          updated_at: nowIso,
        }));
        const { error: upErr } = await supabase
          .from('ec_vacation_hw')
          .upsert(rowsToUpsert, { onConflict: 'class_id' });
        if (upErr) {
          return jsonResp(req, { success: false, error: '假期作业保存失败，请稍后重试' }, 500);
        }
        await writeAudit(sess.sub, 'save_vacation_hw', applyAll ? `all:${targetIds.length}` : `class:${targetIds[0]}`, req);
        const items = await buildAdminVacationItems();
        const msg = applyAll
          ? `已同步假期作业至全部 ${targetIds.length} 个班级（当前仅管理员可见）`
          : '本班假期作业草稿已保存（当前仅管理员可见）';
        return jsonResp(req, {
          success: true,
          visibility: 'admin_secret',
          updated_count: targetIds.length,
          message: msg,
          items,
        });
      }

      // ---- SECRET GRADE 9 WINTER HOMEWORK PLATFORM (Ms. Monica / xie & qpj ONLY) ----
      const G9_CAT_LABELS: Record<string, string> = {
        reading_practice: 'Reading Practice',
        map_mock: 'MAP 风格模拟题',
        sat_vocab_read_lang: 'SAT（词汇、阅读、语用）',
        zhongkao: '中考英语',
      };
      const G9_TIER_PREFIX = '__TIER__:';
      const normG9Tier = (raw: unknown): 'S' | 'S+1' | 'S+2' | 'H' => {
        const t = String(raw ?? '').trim().toUpperCase().replace(/＋/g, '+').replace(/班/g, '').replace(/[\(（][^\)）]*[\)）]/g, '').replace(/\s+/g, '');
        if (t === 'S+2' || t === 'SPLUS2' || t === 'S_PLUS_2' || t === 'S+2CLASS') return 'S+2';
        if (t === 'S+1' || t === 'SPLUS1' || t === 'S_PLUS_1' || t === 'S+1CLASS' || t === 'S+' || t === 'SPLUS' || t === 'S_PLUS') return 'S+1';
        if (t === 'H') return 'H';
        return 'S';
      };
      const splitG9ClassTier = (rawClass: unknown, rawTier: unknown): { className: string; tier: 'S' | 'S+1' | 'S+2' | 'H' } => {
        let cClean = String(rawClass ?? '').trim().replace(/[\(（][^\)）]*[\)）]\s*$/, '').trim();
        let tStr = String(rawTier ?? '').trim();
        const m = cClean.match(/^((?:G?9[-\s]?\d+|九[\(（]?\d+[\)）]?班?))\s+(S\s*[+＋]\s*[12]|S\s*[+＋]|H|S)$/i);
        if (m) {
          cClean = m[1].replace(/\s+/g, '').toUpperCase().replace(/^G9/, '9');
          if (!tStr) tStr = m[2];
        }
        const mNum = cClean.match(/^G?9[\s\-_]+(\d+)$/i);
        if (mNum) cClean = `9-${mNum[1]}`;
        return { className: cClean.slice(0, 60), tier: normG9Tier(tStr) };
      };
      const normG9Questions = (rawQs: unknown) => {
        if (!Array.isArray(rawQs)) return { questions: [], totalScore: 0 };
        const cleaned: Record<string, unknown>[] = [];
        let totalScore = 0;
        const defKeys = ['A', 'B', 'C', 'D', 'E', 'F'];
        for (let i = 0; i < Math.min(rawQs.length, 100); i++) {
          const q = rawQs[i] as Record<string, unknown>;
          if (!q || typeof q !== 'object') continue;
          let qtype = String(q.type || 'mcq').trim().toLowerCase();
          if (!['mcq', 'multi', 'fill', 'short'].includes(qtype)) qtype = 'mcq';
          const stem = String(q.stem || '').trim().slice(0, 2000);
          if (!stem) continue;
          const qid = String(q.id || `q${i + 1}`).trim().slice(0, 40);
          const passage = String(q.passage || '').trim().slice(0, 8000);
          const tag = String(q.tag || '').trim().slice(0, 80);
          const explanation = String(q.explanation || '').trim().slice(0, 2000);
          const parsedScore = Number(q.score);
          const score = Number.isFinite(parsedScore) ? Math.max(1, Math.min(100, Math.round(parsedScore))) : 5;
          const opts: Array<{ key: string; text: string }> = [];
          if (Array.isArray(q.options)) {
            for (let oi = 0; oi < Math.min(q.options.length, 6); oi++) {
              const o = q.options[oi] as Record<string, unknown> | string;
              const ok = (typeof o === 'object' && o ? String(o.key || defKeys[oi]) : defKeys[oi]).trim().toUpperCase().slice(0, 4);
              const ot = (typeof o === 'object' && o ? String(o.text || '') : String(o || '')).trim().slice(0, 600);
              if (ot) opts.push({ key: ok, text: ot });
            }
          }
          let answer: string | string[] = '';
          if (qtype === 'multi') {
            const rawArr = Array.isArray(q.answer) ? q.answer : String(q.answer || '').split(/[,，;\s/]+/);
            answer = Array.from(new Set(rawArr.map((x) => String(x || '').trim().toUpperCase()).filter(Boolean))).sort();
          } else {
            answer = String(q.answer || '').trim().slice(0, 400);
            if (qtype === 'mcq') answer = answer.toUpperCase();
          }
          cleaned.push({ id: qid, type: qtype, tag, passage, stem, options: opts, answer, score, explanation });
          totalScore += score;
        }
        return { questions: cleaned, totalScore };
      };
      const gradeG9Paper = (questions: Record<string, unknown>[], answers: Record<string, unknown>) => {
        const grading: Record<string, unknown>[] = [];
        let autoScore = 0;
        let maxScore = 0;
        for (const q of (questions || [])) {
          const qid = String(q.id || '');
          const qtype = String(q.type || 'mcq').toLowerCase();
          const qscore = Number(q.score) || 5;
          const corr = q.answer;
          const stuRaw = answers ? answers[qid] : undefined;
          const isObjective = ['mcq', 'multi', 'fill'].includes(qtype);
          let isCorrect = false;
          let stuDisp = '';
          let corrDisp = '';
          if (qtype === 'mcq') {
            stuDisp = String(stuRaw || '').trim().toUpperCase();
            corrDisp = String(corr || '').trim().toUpperCase();
            isCorrect = Boolean(corrDisp) && stuDisp === corrDisp;
          } else if (qtype === 'multi') {
            const stuArr = Array.from(new Set((Array.isArray(stuRaw) ? stuRaw : String(stuRaw || '').split(/[,，;\s/]+/)).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean))).sort();
            const corrArr = Array.from(new Set((Array.isArray(corr) ? corr : String(corr || '').split(/[,，;\s/]+/)).map((x) => String(x || '').trim().toUpperCase()).filter(Boolean))).sort();
            stuDisp = stuArr.join(', ');
            corrDisp = corrArr.join(', ');
            isCorrect = corrArr.length > 0 && stuDisp === corrDisp;
          } else if (qtype === 'fill') {
            stuDisp = String(stuRaw || '').trim();
            const stuNorm = stuDisp.replace(/\s+/g, ' ').toLowerCase();
            const acc = String(corr || '').split('|').map((a) => a.trim()).filter(Boolean);
            corrDisp = acc.join(' / ');
            isCorrect = acc.length > 0 && acc.some((a) => a.replace(/\s+/g, ' ').toLowerCase() === stuNorm);
          } else {
            stuDisp = String(stuRaw || '').trim();
            corrDisp = String(corr || '').trim();
            isCorrect = Boolean(stuDisp && corrDisp && stuDisp.toLowerCase() === corrDisp.toLowerCase());
          }
          const earned = isCorrect ? qscore : 0;
          if (isObjective || isCorrect) autoScore += earned;
          maxScore += qscore;
          grading.push({
            qid, type: qtype, tag: String(q.tag || ''), is_objective: isObjective,
            is_correct: isCorrect, earned, max: qscore,
            student_ans: stuDisp, correct_ans: corrDisp, explanation: String(q.explanation || ''),
          });
        }
        const accuracyPct = maxScore > 0 ? Math.round((autoScore / maxScore) * 100) : 0;
        return { autoScore, maxScore, accuracyPct, grading };
      };

      const buildG9State = async () => {
        const [{ data: clsRows }, { data: tRows }, { data: sRows }, { data: aRows }, { data: subRows }] = await Promise.all([
          supabase.from('g9_classes').select('id, name, teacher_username, created_at').order('id', { ascending: true }),
          supabase.from('g9_teachers').select('id, username, display_name, assigned_class_ids, created_by, created_at').order('id', { ascending: true }),
          supabase.from('g9_students').select('id, student_no, name, class_id, tier, created_at').order('class_id', { ascending: true }).order('student_no', { ascending: true }),
          supabase.from('g9_assignments').select('id, title, category, category_sub, target_mode, target_classes, target_tiers, due_date, instructions, questions, total_score, status, created_by, created_at, updated_at').order('id', { ascending: false }),
          supabase.from('g9_submissions').select('id, assignment_id, student_no, answers, status, auto_score, max_score, accuracy_pct, grading, saved_at, submitted_at').order('id', { ascending: false }),
        ]);
        const rawClasses = (clsRows || []).map((c) => ({
          id: Number(c.id), name: String(c.name || ''), teacher_username: String(c.teacher_username || ''), created_at: String(c.created_at || ''),
        }));
        const tierTeachers: Record<string, string> = { 'S+1': '', 'S+2': '' };
        const classes: typeof rawClasses = [];
        for (const c of rawClasses) {
          const nm = c.name.trim();
          if (nm.startsWith(G9_TIER_PREFIX)) {
            const tk = normG9Tier(nm.slice(G9_TIER_PREFIX.length));
            tierTeachers[tk] = c.teacher_username.trim();
          } else if (nm.toUpperCase() === 'S+1' || nm.toUpperCase() === 'S+2') {
            const tk = normG9Tier(nm);
            if (!tierTeachers[tk]) tierTeachers[tk] = c.teacher_username.trim();
          } else {
            classes.push(c);
          }
        }
        const clsMap = new Map<number, string>(rawClasses.map((c) => [c.id, c.name]));
        const teachers = (tRows || []).map((t) => {
          const cids = Array.isArray(t.assigned_class_ids) ? t.assigned_class_ids.map((x: unknown) => Number(x)).filter(Number.isFinite) : [];
          return {
            id: Number(t.id), username: String(t.username || ''), display_name: String(t.display_name || t.username || ''),
            assigned_class_ids: cids, assigned_class_names: cids.map((id: number) => clsMap.get(id)).filter(Boolean),
            created_by: String(t.created_by || 'Ms. Monica'), created_at: String(t.created_at || ''),
          };
        });
        const students = (sRows || []).map((s) => {
          const cid = s.class_id !== null && s.class_id !== undefined ? Number(s.class_id) : null;
          return {
            id: Number(s.id), student_no: String(s.student_no || ''), name: String(s.name || ''),
            class_id: cid, class_name: cid !== null ? (clsMap.get(cid) || '') : '',
            tier: normG9Tier(s.tier), created_at: String(s.created_at || ''),
          };
        });
        const assignments = (aRows || []).map((a) => {
          const qs = Array.isArray(a.questions) ? a.questions : [];
          const cat = String(a.category || 'reading_practice');
          return {
            id: Number(a.id), title: String(a.title || ''), category: cat, category_label: G9_CAT_LABELS[cat] || cat,
            category_sub: String(a.category_sub || ''), target_mode: String(a.target_mode || 'all'),
            target_classes: Array.isArray(a.target_classes) ? a.target_classes.map((x: unknown) => Number(x)).filter(Number.isFinite) : [],
            target_tiers: Array.isArray(a.target_tiers) ? a.target_tiers.map((x: unknown) => normG9Tier(x)) : [],
            due_date: String(a.due_date || ''), instructions: String(a.instructions || ''),
            questions: qs, question_count: qs.length, total_score: Number(a.total_score || 0),
            status: String(a.status || 'published'), created_by: String(a.created_by || 'Ms. Monica'),
            created_at: String(a.created_at || ''), updated_at: String(a.updated_at || ''),
          };
        });
        const submissions = (subRows || []).map((sub) => ({
          id: Number(sub.id), assignment_id: Number(sub.assignment_id), student_no: String(sub.student_no || ''),
          answers: (sub.answers && typeof sub.answers === 'object') ? sub.answers : {},
          status: String(sub.status || 'in_progress'),
          auto_score: Number(sub.auto_score || 0), max_score: Number(sub.max_score || 0), accuracy_pct: Number(sub.accuracy_pct || 0),
          grading: Array.isArray(sub.grading) ? sub.grading : [],
          saved_at: String(sub.saved_at || ''), submitted_at: String(sub.submitted_at || ''),
        }));
        return { visibility: 'admin_secret', admin_lead: 'Ms. Monica (xie) & qpj', classes, tier_teachers: tierTeachers, teachers, students, assignments, submissions };
      };

      if (req.method === 'GET' && path === '/admin/g9/state') {
        return jsonResp(req, { success: true, ...(await buildG9State()) });
      }

      if (req.method === 'POST' && path === '/admin/g9/classes') {
        const body = await req.json().catch(() => ({}));
        const action = String(body.action || 'create').trim().toLowerCase();
        if (action === 'seed_defaults') {
          const { data: exRows } = await supabase.from('g9_classes').select('name');
          const exSet = new Set((exRows || []).map((r) => String(r.name || '').trim().toLowerCase()));
          let created = 0;
          for (let n = 1; n <= 6; n++) {
            const cn = `9-${n}`;
            if (!exSet.has(cn)) {
              await supabase.from('g9_classes').insert({ name: cn, teacher_username: '' });
              created++;
            }
          }
          const msg = created ? `已一键初始化 9-1 ~ 9-6 行政班（新增 ${created} 个）` : '9-1 ~ 9-6 行政班已全部就绪';
          return jsonResp(req, { success: true, message: msg, ...(await buildG9State()) });
        }
        if (action === 'set_teacher_name') {
          const cid = body.class_id ? Number(body.class_id) : 0;
          let cname = String(body.name || '').trim().slice(0, 60);
          const displayLabel = cname || '班级';
          const tname = String(body.teacher_name || '').trim().slice(0, 60);
          if (cid > 0) {
            const { error } = await supabase.from('g9_classes').update({ teacher_username: tname }).eq('id', cid);
            if (error) return jsonResp(req, { success: false, error: '更新教师姓名失败' }, 400);
          } else {
            if (!cname) return jsonResp(req, { success: false, error: '班级名称不能为空' }, 400);
            if (cname.toUpperCase() === 'S+1' || cname.toUpperCase() === 'S+2') {
              cname = `${G9_TIER_PREFIX}${cname.toUpperCase()}`;
            }
            const { data: ex } = await supabase.from('g9_classes').select('id').ilike('name', cname).maybeSingle();
            if (ex) {
              await supabase.from('g9_classes').update({ teacher_username: tname }).eq('id', ex.id);
            } else {
              await supabase.from('g9_classes').insert({ name: cname, teacher_username: tname });
            }
          }
          return jsonResp(req, { success: true, message: `已保存「${displayLabel}」任课教师：${tname || '未填写'}`, ...(await buildG9State()) });
        }
        const cname = String(body.name || '').trim().slice(0, 60);
        const tname = String(body.teacher_name || '').trim().slice(0, 60);
        if (!cname) return jsonResp(req, { success: false, error: '班级名称不能为空' }, 400);
        const { data: ex } = await supabase.from('g9_classes').select('id').ilike('name', cname).maybeSingle();
        if (ex) return jsonResp(req, { success: false, error: '该九年级班级名称已存在' }, 400);
        const { error } = await supabase.from('g9_classes').insert({ name: cname, teacher_username: tname });
        if (error) return jsonResp(req, { success: false, error: '创建班级失败' }, 400);
        return jsonResp(req, { success: true, message: `已创建「${cname}」`, ...(await buildG9State()) });
      }

      const g9DelCls = path.match(/^\/admin\/g9\/classes\/(\d+)$/);
      if (req.method === 'DELETE' && g9DelCls) {
        const cid = Number(g9DelCls[1]);
        await supabase.from('g9_classes').delete().eq('id', cid);
        const { data: tAll } = await supabase.from('g9_teachers').select('id, assigned_class_ids');
        for (const t of (tAll || [])) {
          const next = (Array.isArray(t.assigned_class_ids) ? t.assigned_class_ids : []).map(Number).filter((x: number) => x !== cid);
          await supabase.from('g9_teachers').update({ assigned_class_ids: next }).eq('id', t.id);
        }
        return jsonResp(req, { success: true, message: '班级已删除', ...(await buildG9State()) });
      }

      if (req.method === 'POST' && path === '/admin/g9/teachers') {
        const body = await req.json().catch(() => ({}));
        const action = String(body.action || 'create').trim().toLowerCase();
        if (action === 'create') {
          const uname = String(body.username || '').trim().slice(0, 40);
          const dname = String(body.display_name || uname).trim().slice(0, 60);
          const pw = String(body.password || '').trim();
          const cids = Array.from(new Set((Array.isArray(body.class_ids) ? body.class_ids : []).map(Number).filter((n: number) => Number.isFinite(n) && n > 0))).sort((a, b) => a - b);
          if (uname.length < 2) return jsonResp(req, { success: false, error: '教师账号名至少 2 个字符' }, 400);
          if (pw.length < 4) return jsonResp(req, { success: false, error: '初始密码至少 4 个字符' }, 400);
          const { data: ex } = await supabase.from('g9_teachers').select('id').ilike('username', uname).maybeSingle();
          if (ex) return jsonResp(req, { success: false, error: '该九年级教师账号已存在' }, 400);
          const pwHash = await hashPasswordPbkdf2(pw);
          const { error } = await supabase.from('g9_teachers').insert({
            username: uname, display_name: dname, password_hash: pwHash, assigned_class_ids: cids, created_by: 'Ms. Monica',
          });
          if (error) return jsonResp(req, { success: false, error: '开设教师账号失败' }, 400);
          for (const cid of cids) {
            await supabase.from('g9_classes').update({ teacher_username: uname }).eq('id', cid);
          }
          return jsonResp(req, { success: true, message: `已为任课老师「${dname}」开设账号`, ...(await buildG9State()) });
        }
        const tid = Number(body.teacher_id || 0);
        const { data: trow } = await supabase.from('g9_teachers').select('id, username, display_name').eq('id', tid).maybeSingle();
        if (!trow) return jsonResp(req, { success: false, error: '目标教师账号不存在' }, 404);
        if (action === 'assign_classes') {
          const cids = Array.from(new Set((Array.isArray(body.class_ids) ? body.class_ids : []).map(Number).filter((n: number) => Number.isFinite(n) && n > 0))).sort((a, b) => a - b);
          await supabase.from('g9_teachers').update({ assigned_class_ids: cids }).eq('id', tid);
          await supabase.from('g9_classes').update({ teacher_username: '' }).ilike('teacher_username', String(trow.username));
          for (const cid of cids) {
            await supabase.from('g9_classes').update({ teacher_username: String(trow.username) }).eq('id', cid);
          }
          return jsonResp(req, { success: true, message: `已更新「${trow.display_name || trow.username}」的授课班级`, ...(await buildG9State()) });
        }
        if (action === 'reset_password') {
          const npw = String(body.new_password || '').trim();
          if (npw.length < 4) return jsonResp(req, { success: false, error: '新密码至少 4 个字符' }, 400);
          await supabase.from('g9_teachers').update({ password_hash: await hashPasswordPbkdf2(npw) }).eq('id', tid);
          return jsonResp(req, { success: true, message: `已重置「${trow.display_name || trow.username}」的密码`, ...(await buildG9State()) });
        }
        if (action === 'delete') {
          await supabase.from('g9_classes').update({ teacher_username: '' }).ilike('teacher_username', String(trow.username));
          await supabase.from('g9_teachers').delete().eq('id', tid);
          return jsonResp(req, { success: true, message: `已删除教师账号「${trow.username}」`, ...(await buildG9State()) });
        }
        return jsonResp(req, { success: false, error: '不支持的教师操作' }, 400);
      }

      if (req.method === 'POST' && path === '/admin/g9/students/import') {
        const body = await req.json().catch(() => ({}));
        const rows = Array.isArray(body.rows) ? body.rows : [];
        if (!rows.length) return jsonResp(req, { success: false, error: '未检测到可导入的学生名单数据' }, 400);
        const { data: clsRows } = await supabase.from('g9_classes').select('id, name');
        const clsByLow = new Map<string, number>((clsRows || []).map((c) => [String(c.name || '').trim().toLowerCase(), Number(c.id)]));
        let classesCreated = 0;
        const upsertRows: Record<string, unknown>[] = [];
        const seenSno = new Set<string>();
        for (const r of rows.slice(0, 1000)) {
          if (!r || typeof r !== 'object') continue;
          const sno = String(r.student_no || '').trim().slice(0, 40);
          const sname = String(r.name || '').trim().slice(0, 60);
          const parsed = splitG9ClassTier(r.class_name, r.tier);
          const cname = parsed.className;
          const tier = parsed.tier;
          if (!sno || !sname || seenSno.has(sno.toLowerCase())) continue;
          seenSno.add(sno.toLowerCase());
          let cid: number | null = null;
          if (cname) {
            const ckey = cname.toLowerCase();
            if (clsByLow.has(ckey)) {
              cid = clsByLow.get(ckey)!;
            } else {
              const { data: created } = await supabase.from('g9_classes').insert({ name: cname }).select('id').single();
              if (created) {
                cid = Number(created.id);
                clsByLow.set(ckey, cid);
                classesCreated += 1;
              }
            }
          }
          upsertRows.push({ student_no: sno, name: sname, class_id: cid, tier, password_hash: '' });
        }
        if (!upsertRows.length) return jsonResp(req, { success: false, error: '名单中没有同时包含「学号」和「姓名」的有效行' }, 400);
        const { error } = await supabase.from('g9_students').upsert(upsertRows, { onConflict: 'student_no' });
        if (error) return jsonResp(req, { success: false, error: '批量导入学生失败' }, 400);
        return jsonResp(req, {
          success: true,
          imported_count: upsertRows.length,
          classes_created: classesCreated,
          message: `已成功导入/更新 ${upsertRows.length} 名九年级学生` + (classesCreated ? `（自动新建 ${classesCreated} 个班级）` : ''),
          ...(await buildG9State()),
        });
      }

      if (req.method === 'POST' && path === '/admin/g9/students/update') {
        const body = await req.json().catch(() => ({}));
        const sno = String(body.student_no || '').trim();
        const cid = (body.class_id !== null && body.class_id !== undefined && body.class_id !== '' && Number(body.class_id) > 0) ? Number(body.class_id) : null;
        const tier = normG9Tier(body.tier);
        await supabase.from('g9_students').update({ class_id: cid, tier }).eq('student_no', sno);
        return jsonResp(req, { success: true, message: '学生班级与层级已更新', ...(await buildG9State()) });
      }

      const g9DelStu = path.match(/^\/admin\/g9\/students\/([^/]+)$/);
      if (req.method === 'DELETE' && g9DelStu) {
        const sno = decodeURIComponent(g9DelStu[1]);
        await supabase.from('g9_students').delete().eq('student_no', sno);
        return jsonResp(req, { success: true, message: `已移除学生 ${sno}`, ...(await buildG9State()) });
      }

      if (req.method === 'POST' && path === '/admin/g9/assignments') {
        const body = await req.json().catch(() => ({}));
        const title = String(body.title || '').trim().slice(0, 150);
        if (!title) return jsonResp(req, { success: false, error: '作业标题不能为空' }, 400);
        const category = G9_CAT_LABELS[String(body.category || '')] ? String(body.category) : 'reading_practice';
        const categorySub = String(body.category_sub || '').trim().slice(0, 80);
        const targetMode = ['all', 'classes', 'tiers'].includes(String(body.target_mode || '')) ? String(body.target_mode) : 'all';
        const targetClasses = Array.from(new Set((Array.isArray(body.target_classes) ? body.target_classes : []).map(Number).filter((n: number) => Number.isFinite(n) && n > 0)));
        const targetTiers = Array.from(new Set((Array.isArray(body.target_tiers) ? body.target_tiers : []).map((x: unknown) => normG9Tier(x))));
        const dueDate = String(body.due_date || '').trim().slice(0, 80);
        const instructions = String(body.instructions || '').trim().slice(0, 2000);
        const status = String(body.status || '').toLowerCase() === 'draft' ? 'draft' : 'published';
        const { questions, totalScore } = normG9Questions(body.questions);
        if (!questions.length) return jsonResp(req, { success: false, error: '请至少添加 1 道题目后再发布作业' }, 400);

        const rowPayload = {
          title, category, category_sub: categorySub, target_mode: targetMode,
          target_classes: targetClasses, target_tiers: targetTiers, due_date: dueDate,
          instructions, questions, total_score: totalScore, status,
          created_by: 'Ms. Monica', updated_at: new Date().toISOString(),
        };
        if (body.id) {
          const { error } = await supabase.from('g9_assignments').update(rowPayload).eq('id', Number(body.id));
          if (error) return jsonResp(req, { success: false, error: '更新作业失败' }, 400);
          return jsonResp(req, { success: true, message: `已更新作业「${title}」`, ...(await buildG9State()) });
        } else {
          const { error } = await supabase.from('g9_assignments').insert(rowPayload);
          if (error) return jsonResp(req, { success: false, error: '发布作业失败' }, 400);
          return jsonResp(req, { success: true, message: `已发布寒假作业「${title}」（共 ${questions.length} 题 / ${totalScore} 分）`, ...(await buildG9State()) });
        }
      }

      const g9DelAsgn = path.match(/^\/admin\/g9\/assignments\/(\d+)$/);
      if (req.method === 'DELETE' && g9DelAsgn) {
        await supabase.from('g9_assignments').delete().eq('id', Number(g9DelAsgn[1]));
        return jsonResp(req, { success: true, message: '作业已删除', ...(await buildG9State()) });
      }

      if (req.method === 'POST' && path === '/admin/g9/submissions/save') {
        const body = await req.json().catch(() => ({}));
        const aid = Number(body.assignment_id || 0);
        const sno = String(body.student_no || '').trim();
        const answers = (body.answers && typeof body.answers === 'object') ? body.answers as Record<string, unknown> : {};
        const submit = Boolean(body.submit);
        if (!aid || !sno) return jsonResp(req, { success: false, error: '缺少作业或学号信息' }, 400);
        const { data: arow } = await supabase.from('g9_assignments').select('id, questions, total_score').eq('id', aid).maybeSingle();
        if (!arow) return jsonResp(req, { success: false, error: '作业不存在' }, 404);
        const { data: srow } = await supabase.from('g9_students').select('student_no').eq('student_no', sno).maybeSingle();
        if (!srow) return jsonResp(req, { success: false, error: '该学号尚未导入九年级学生名单' }, 404);
        const nowIso = new Date().toISOString();
        if (submit) {
          const qs = Array.isArray(arow.questions) ? arow.questions as Record<string, unknown>[] : [];
          const { autoScore, maxScore, accuracyPct, grading } = gradeG9Paper(qs, answers);
          const { error } = await supabase.from('g9_submissions').upsert({
            assignment_id: aid, student_no: sno, answers, status: 'submitted',
            auto_score: autoScore, max_score: maxScore, accuracy_pct: accuracyPct,
            grading, saved_at: nowIso, submitted_at: nowIso,
          }, { onConflict: 'assignment_id,student_no' });
          if (error) return jsonResp(req, { success: false, error: '提交答卷失败' }, 500);
          return jsonResp(req, {
            success: true, status: 'submitted', auto_score: autoScore, max_score: maxScore,
            accuracy_pct: accuracyPct, grading, message: `交卷成功！客观题自动判分：${autoScore} / ${maxScore} 分（${accuracyPct}%）`,
            ...(await buildG9State()),
          });
        } else {
          const { data: existingSub } = await supabase.from('g9_submissions').select('status').eq('assignment_id', aid).eq('student_no', sno).maybeSingle();
          const nextStatus = existingSub?.status === 'submitted' ? 'submitted' : 'in_progress';
          const { error } = await supabase.from('g9_submissions').upsert({
            assignment_id: aid, student_no: sno, answers, status: nextStatus, saved_at: nowIso,
          }, { onConflict: 'assignment_id,student_no' });
          if (error) return jsonResp(req, { success: false, error: '保存进度失败' }, 500);
          return jsonResp(req, { success: true, status: nextStatus, message: '答题进度已保存至云端', ...(await buildG9State()) });
        }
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
          .limit(200);
        const entries = (rows || [])
          .filter((r) => {
            const k = String(r.username || '').toLowerCase();
            if (!k || k === ADMIN_USERNAME) return false;
            const d = (r.data && typeof r.data === 'object') ? r.data : {};
            if (d.disabled || d.role === 'teacher') return false;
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
          await supabase.from('ec_users').update({ password_hash: pwHash }).eq('username', targetKey);
          await writeAudit(sess.sub, 'teacher_reset_password', targetKey, req);
          return jsonResp(req, { success: true, message: '本班学生密码已重置' });
        }
        if (action === 'toggle_status') {
          const d = (row.data && typeof row.data === 'object') ? { ...row.data } : {};
          d.disabled = !d.disabled;
          await supabase.from('ec_users').update({ data: d, updated_at: new Date().toISOString() }).eq('username', targetKey);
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
    }

    return jsonResp(req, { success: false, error: 'Not Found' }, 404);
  } catch (err) {
    console.error('[ec-api error]', err);
    return jsonResp(req, { success: false, error: '服务器处理请求时出错' }, 500);
  }
});
