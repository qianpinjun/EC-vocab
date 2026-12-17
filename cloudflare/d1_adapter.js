// ============================================================================
// EC Language Lab — Cloudflare D1 Native Query & Storage Adapter
// Parameterized SQLite queries + chunked D1 blob storage + HMAC signed downloads
// Zero SQL injection surface; 100% per-request scoped (no cross-request I/O state).
// ============================================================================

const ALLOWED_TABLES = new Set([
  'ec_users',
  'ec_classes',
  'ec_announcements',
  'ec_login_logs',
  'ec_security_audit',
]);

const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const STORAGE_CHUNK_RAW_BYTES = 300_000; // ~400 KB base64 per D1 row (well under 1 MB limit)
const enc = new TextEncoder();

function assertTable(table) {
  if (!ALLOWED_TABLES.has(table)) {
    throw new Error(`Disallowed table: ${table}`);
  }
  return table;
}

function assertIdent(name) {
  if (!IDENT_RE.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return name;
}

function bytesToBase64(bytes) {
  const CHUNK = 0x8000;
  let bin = '';
  for (let i = 0; i < bytes.length; i += CHUNK) {
    bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  if (!b64) return new Uint8Array(0);
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function base64UrlEncode(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlDecode(str) {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  return base64ToBytes(b64);
}

function timingSafeEqual(a, b) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

async function hmacSign(secret, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(message)));
  return base64UrlEncode(sig);
}

function parseSelectSpec(selectStr) {
  const raw = String(selectStr || '*').trim();
  if (raw === '*') return { sqlCols: '*', jsonCols: new Set(), jsonObjAliases: new Set() };
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  const sqlParts = [];
  const jsonCols = new Set();
  const jsonObjAliases = new Set();

  for (const part of parts) {
    // Pattern 1: alias:data->>field (JSON text extraction, matching Postgres ->>)
    const textJsonMatch = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)->>([a-zA-Z_][a-zA-Z0-9_]*)$/);
    if (textJsonMatch) {
      const [, alias, col, field] = textJsonMatch;
      assertIdent(alias);
      assertIdent(col);
      assertIdent(field);
      const path = `$.${field}`;
      sqlParts.push(
        `CASE json_type(${col}, '${path}') WHEN 'true' THEN 'true' WHEN 'false' THEN 'false' WHEN 'null' THEN NULL ELSE CAST(json_extract(${col}, '${path}') AS TEXT) END AS ${alias}`,
      );
      continue;
    }
    // Pattern 2: alias:data->field (JSON object/array extraction, matching Postgres ->)
    const objJsonMatch = part.match(/^([a-zA-Z_][a-zA-Z0-9_]*)\s*:\s*([a-zA-Z_][a-zA-Z0-9_]*)->([a-zA-Z_][a-zA-Z0-9_]*)$/);
    if (objJsonMatch) {
      const [, alias, col, field] = objJsonMatch;
      assertIdent(alias);
      assertIdent(col);
      assertIdent(field);
      sqlParts.push(`json_extract(${col}, '$.${field}') AS ${alias}`);
      jsonObjAliases.add(alias);
      continue;
    }
    // Pattern 3: plain column
    assertIdent(part);
    sqlParts.push(part);
    if (part === 'data') jsonCols.add('data');
  }
  return { sqlCols: sqlParts.join(', '), jsonCols, jsonObjAliases };
}

function columnToSqlExpr(col) {
  const textJsonMatch = String(col).match(/^([a-zA-Z_][a-zA-Z0-9_]*)->>([a-zA-Z_][a-zA-Z0-9_]*)$/);
  if (textJsonMatch) {
    const [, c, f] = textJsonMatch;
    assertIdent(c);
    assertIdent(f);
    return `CAST(json_extract(${c}, '$.${f}') AS TEXT)`;
  }
  return assertIdent(String(col));
}

function normalizeParamValue(table, col, val) {
  if (val === undefined) return null;
  if (typeof val === 'boolean') return val ? 1 : 0;
  if (table === 'ec_users' && col === 'data' && val !== null && typeof val === 'object') {
    return JSON.stringify(val);
  }
  return val;
}

function hydrateRow(table, row, jsonCols, jsonObjAliases) {
  if (!row || typeof row !== 'object') return row;
  const out = { ...row };
  if (table === 'ec_users' && (jsonCols.has('data') || ('data' in out && typeof out.data === 'string'))) {
    try {
      out.data = out.data ? JSON.parse(out.data) : {};
    } catch {
      out.data = {};
    }
  }
  for (const alias of jsonObjAliases) {
    if (alias in out && typeof out[alias] === 'string') {
      try {
        out[alias] = JSON.parse(out[alias]);
      } catch {
        // leave as string if primitive
      }
    }
  }
  if (table === 'ec_login_logs' && 'success' in out) {
    out.success = Boolean(out.success);
  }
  return out;
}

class D1QueryBuilder {
  constructor(db, table) {
    this._db = db;
    this._table = assertTable(table);
    this._op = 'select';
    this._selectStr = '*';
    this._selectOpts = null;
    this._payload = null;
    this._filters = [];
    this._order = null;
    this._limit = null;
    this._singleMode = null; // 'single' | 'maybeSingle'
    this._returnSelect = null;
  }

  select(cols = '*', opts = null) {
    if (this._op === 'insert' || this._op === 'update') {
      this._returnSelect = cols;
    } else {
      this._op = 'select';
      this._selectStr = cols;
      this._selectOpts = opts || null;
    }
    return this;
  }

  insert(row) {
    this._op = 'insert';
    this._payload = row;
    return this;
  }

  update(patch) {
    this._op = 'update';
    this._payload = patch;
    return this;
  }

  delete() {
    this._op = 'delete';
    return this;
  }

  eq(col, val) {
    this._filters.push({ type: 'eq', col, val });
    return this;
  }

  ilike(col, val) {
    this._filters.push({ type: 'ilike', col, val });
    return this;
  }

  in(col, vals) {
    this._filters.push({ type: 'in', col, val: Array.isArray(vals) ? vals : [] });
    return this;
  }

  gte(col, val) {
    this._filters.push({ type: 'gte', col, val });
    return this;
  }

  order(col, opts = {}) {
    this._order = { col: assertIdent(String(col)), asc: opts.ascending !== false };
    return this;
  }

  limit(n) {
    this._limit = Math.max(0, Math.floor(Number(n) || 0));
    return this;
  }

  single() {
    this._singleMode = 'single';
    return this;
  }

  maybeSingle() {
    this._singleMode = 'maybeSingle';
    return this;
  }

  _buildWhere() {
    if (this._filters.length === 0) return { clause: '', params: [] };
    const clauses = [];
    const params = [];
    for (const f of this._filters) {
      const expr = columnToSqlExpr(f.col);
      if (f.type === 'eq') {
        if (f.val === null) {
          clauses.push(`${expr} IS NULL`);
        } else {
          clauses.push(`${expr} = ?`);
          params.push(normalizeParamValue(this._table, f.col, f.val));
        }
      } else if (f.type === 'ilike') {
        const s = String(f.val ?? '');
        if (s.includes('%') || s.includes('_')) {
          clauses.push(`LOWER(${expr}) LIKE LOWER(?)`);
        } else {
          clauses.push(`LOWER(${expr}) = LOWER(?)`);
        }
        params.push(s);
      } else if (f.type === 'in') {
        if (!f.val || f.val.length === 0) {
          clauses.push('1 = 0');
        } else {
          clauses.push(`${expr} IN (${f.val.map(() => '?').join(', ')})`);
          for (const v of f.val) params.push(normalizeParamValue(this._table, f.col, v));
        }
      } else if (f.type === 'gte') {
        clauses.push(`${expr} >= ?`);
        params.push(normalizeParamValue(this._table, f.col, f.val));
      }
    }
    return { clause: ` WHERE ${clauses.join(' AND ')}`, params };
  }

  async _execute() {
    try {
      if (this._op === 'select') {
        const { clause, params } = this._buildWhere();
        if (this._selectOpts && this._selectOpts.head) {
          const sql = `SELECT COUNT(*) AS cnt FROM ${this._table}${clause}`;
          const row = await this._db.prepare(sql).bind(...params).first();
          return { data: null, count: Number(row?.cnt || 0), error: null };
        }
        const { sqlCols, jsonCols, jsonObjAliases } = parseSelectSpec(this._selectStr);
        let sql = `SELECT ${sqlCols} FROM ${this._table}${clause}`;
        if (this._order) {
          sql += ` ORDER BY ${this._order.col} ${this._order.asc ? 'ASC' : 'DESC'}`;
        }
        if (this._limit !== null) {
          sql += ` LIMIT ${this._limit}`;
        } else if (this._singleMode) {
          sql += ' LIMIT 2';
        }
        const res = await this._db.prepare(sql).bind(...params).all();
        const rows = (res.results || []).map((r) => hydrateRow(this._table, r, jsonCols, jsonObjAliases));
        if (this._singleMode === 'single') {
          if (rows.length === 0) return { data: null, error: { message: 'Row not found' } };
          return { data: rows[0], error: null };
        }
        if (this._singleMode === 'maybeSingle') {
          return { data: rows.length > 0 ? rows[0] : null, error: null };
        }
        return { data: rows, count: rows.length, error: null };
      }

      if (this._op === 'insert') {
        const obj = this._payload || {};
        const cols = Object.keys(obj).map(assertIdent);
        const vals = cols.map((c) => normalizeParamValue(this._table, c, obj[c]));
        let sql = `INSERT INTO ${this._table} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`;
        if (this._returnSelect) {
          const { sqlCols, jsonCols, jsonObjAliases } = parseSelectSpec(this._returnSelect);
          sql += ` RETURNING ${sqlCols}`;
          const res = await this._db.prepare(sql).bind(...vals).all();
          const rows = (res.results || []).map((r) => hydrateRow(this._table, r, jsonCols, jsonObjAliases));
          if (this._singleMode === 'single' || this._singleMode === 'maybeSingle') {
            return { data: rows[0] ?? null, error: rows[0] ? null : { message: 'Insert returned no row' } };
          }
          return { data: rows, error: null };
        }
        await this._db.prepare(sql).bind(...vals).run();
        return { data: null, error: null };
      }

      if (this._op === 'update') {
        const obj = this._payload || {};
        const cols = Object.keys(obj).map(assertIdent);
        if (cols.length === 0) return { data: null, error: null };
        const setParts = cols.map((c) => `${c} = ?`);
        const setVals = cols.map((c) => normalizeParamValue(this._table, c, obj[c]));
        const { clause, params } = this._buildWhere();
        const sql = `UPDATE ${this._table} SET ${setParts.join(', ')}${clause}`;
        await this._db.prepare(sql).bind(...setVals, ...params).run();
        return { data: null, error: null };
      }

      if (this._op === 'delete') {
        const { clause, params } = this._buildWhere();
        const sql = `DELETE FROM ${this._table}${clause}`;
        await this._db.prepare(sql).bind(...params).run();
        return { data: null, error: null };
      }

      return { data: null, error: { message: 'Unsupported operation' } };
    } catch (err) {
      return { data: null, count: 0, error: { message: String(err?.message || err) } };
    }
  }

  then(resolve, reject) {
    return this._execute().then(resolve, reject);
  }
}

function createD1Storage(db, workerOrigin, sessionSecret) {
  return {
    async getBucket(bucket) {
      return { data: { id: bucket, name: bucket, public: false }, error: null };
    },
    async createBucket(bucket) {
      return { data: { name: bucket }, error: null };
    },
    from(bucket) {
      return {
        async download(path) {
          try {
            const meta = await db
              .prepare('SELECT content_type, size_bytes, chunk_count FROM ec_storage_objects WHERE bucket = ? AND path = ?')
              .bind(bucket, path)
              .first();
            if (!meta) return { data: null, error: { message: 'Object not found' } };
            const chunksRes = await db
              .prepare('SELECT data_b64 FROM ec_storage_chunks WHERE bucket = ? AND path = ? ORDER BY chunk_idx ASC')
              .bind(bucket, path)
              .all();
            const partArrays = (chunksRes.results || []).map((r) => base64ToBytes(r.data_b64 || ''));
            const totalLen = partArrays.reduce((acc, a) => acc + a.length, 0);
            const merged = new Uint8Array(totalLen);
            let offset = 0;
            for (const arr of partArrays) {
              merged.set(arr, offset);
              offset += arr.length;
            }
            return {
              data: {
                async text() {
                  return new TextDecoder().decode(merged);
                },
                async arrayBuffer() {
                  return merged.buffer.slice(merged.byteOffset, merged.byteOffset + merged.byteLength);
                },
                bytes: merged,
                contentType: meta.content_type || 'application/octet-stream',
              },
              error: null,
            };
          } catch (err) {
            return { data: null, error: { message: String(err?.message || err) } };
          }
        },

        async upload(path, rawInput, opts = {}) {
          try {
            const bytes = rawInput instanceof Uint8Array
              ? rawInput
              : (rawInput instanceof ArrayBuffer ? new Uint8Array(rawInput) : enc.encode(String(rawInput || '')));
            const contentType = String(opts.contentType || 'application/octet-stream');
            const nowIso = new Date().toISOString();
            const chunks = [];
            for (let i = 0; i < bytes.length; i += STORAGE_CHUNK_RAW_BYTES) {
              chunks.push(bytesToBase64(bytes.subarray(i, Math.min(bytes.length, i + STORAGE_CHUNK_RAW_BYTES))));
            }
            if (chunks.length === 0) chunks.push('');
            await db.batch([
              db.prepare('DELETE FROM ec_storage_chunks WHERE bucket = ? AND path = ?').bind(bucket, path),
              db.prepare(
                'INSERT OR REPLACE INTO ec_storage_objects (bucket, path, content_type, size_bytes, chunk_count, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
              ).bind(bucket, path, contentType, bytes.length, chunks.length, nowIso),
            ]);
            for (let start = 0; start < chunks.length; start += 5) {
              const batchStmts = [];
              for (let idx = start; idx < Math.min(chunks.length, start + 5); idx++) {
                batchStmts.push(
                  db.prepare(
                    'INSERT INTO ec_storage_chunks (bucket, path, chunk_idx, data_b64) VALUES (?, ?, ?, ?)',
                  ).bind(bucket, path, idx, chunks[idx]),
                );
              }
              await db.batch(batchStmts);
            }
            return { data: { path }, error: null };
          } catch (err) {
            return { data: null, error: { message: String(err?.message || err) } };
          }
        },

        async createSignedUrl(path, expiresInSec = 120, opts = {}) {
          try {
            if (!sessionSecret || sessionSecret.length < 24) {
              return { data: null, error: { message: 'Server missing signing secret' } };
            }
            const exp = Math.floor(Date.now() / 1000) + Math.max(30, Math.min(600, Number(expiresInSec) || 120));
            const fn = String(opts.download || path.split('/').pop() || 'download').slice(0, 160);
            const payload = `${bucket}|${path}|${exp}|${fn}`;
            const sig = await hmacSign(sessionSecret, payload);
            const params = new URLSearchParams({ b: bucket, p: path, exp: String(exp), fn, sig });
            const signedUrl = `${workerOrigin}/hub/files/raw?${params.toString()}`;
            return { data: { signedUrl }, error: null };
          } catch (err) {
            return { data: null, error: { message: String(err?.message || err) } };
          }
        },

        async remove(paths) {
          try {
            const list = Array.isArray(paths) ? paths : [paths];
            const stmts = [];
            for (const p of list) {
              if (!p) continue;
              stmts.push(db.prepare('DELETE FROM ec_storage_chunks WHERE bucket = ? AND path = ?').bind(bucket, String(p)));
              stmts.push(db.prepare('DELETE FROM ec_storage_objects WHERE bucket = ? AND path = ?').bind(bucket, String(p)));
            }
            if (stmts.length > 0) await db.batch(stmts);
            return { data: list, error: null };
          } catch (err) {
            return { data: null, error: { message: String(err?.message || err) } };
          }
        },
      };
    },
  };
}

export function createD1Adapter(db, workerOrigin, sessionSecret) {
  return {
    from(table) {
      return new D1QueryBuilder(db, table);
    },
    storage: createD1Storage(db, workerOrigin, sessionSecret),
  };
}

export async function handleRawDownload(req, url, db, sessionSecret, corsHdrs) {
  const bucket = url.searchParams.get('b') || '';
  const path = url.searchParams.get('p') || '';
  const expStr = url.searchParams.get('exp') || '';
  const fn = (url.searchParams.get('fn') || 'download').replace(/[\r\n"\\]/g, '_');
  const sig = url.searchParams.get('sig') || '';
  const exp = Number(expStr);

  if (!bucket || !path || !sig || !Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return new Response(JSON.stringify({ success: false, error: '下载链接已过期或无效，请重新点击下载' }), {
      status: 403,
      headers: { ...corsHdrs, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  const expectedSig = await hmacSign(sessionSecret, `${bucket}|${path}|${expStr}|${fn}`);
  if (!timingSafeEqual(enc.encode(expectedSig), enc.encode(sig))) {
    return new Response(JSON.stringify({ success: false, error: '下载签名校验失败' }), {
      status: 403,
      headers: { ...corsHdrs, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const storage = createD1Storage(db, url.origin, sessionSecret);
  const { data, error } = await storage.from(bucket).download(path);
  if (error || !data) {
    return new Response(JSON.stringify({ success: false, error: '文件不存在或已被删除' }), {
      status: 404,
      headers: { ...corsHdrs, 'Content-Type': 'application/json; charset=utf-8' },
    });
  }
  const encodedFn = encodeURIComponent(fn);
  const asciiFn = fn.replace(/[^\x20-\x7e]/g, '_');
  return new Response(data.bytes, {
    status: 200,
    headers: {
      ...corsHdrs,
      'Content-Type': data.contentType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${asciiFn}"; filename*=UTF-8''${encodedFn}`,
      'Content-Length': String(data.bytes.length),
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    },
  });
}
