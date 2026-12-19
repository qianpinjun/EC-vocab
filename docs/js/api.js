// Static GitHub Pages Client-Side Engine
// Supports Multi-User Accounts + Per-User Word Lists + Optional Supabase Cross-Device Sync

const ACCOUNTS_KEY = 'ec_accounts_v2';
const SESSION_KEY = 'ec_current_user_v2';

// Clean Toast Notification
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;

    let icon = '<i class="fa-solid fa-circle-info"></i>';
    if (type === 'success') icon = '<i class="fa-solid fa-check"></i>';
    if (type === 'error') icon = '<i class="fa-solid fa-xmark"></i>';
    if (type === 'warning') icon = '<i class="fa-solid fa-triangle-exclamation"></i>';

    toast.innerHTML = icon;
    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(-6px)';
        toast.style.transition = 'all 0.2s ease';
        setTimeout(() => toast.remove(), 200);
    }, 2800);
}

// Minimal Synthesized Audio
class SoundEngine {
    constructor() {
        this.ctx = null;
    }

    init() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (AudioCtx) this.ctx = new AudioCtx();
        }
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume();
        }
    }

    playCorrect() {
        try {
            this.init();
            if (!this.ctx) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.connect(gain);
            gain.connect(this.ctx.destination);

            osc.type = 'sine';
            osc.frequency.setValueAtTime(587.33, now);
            osc.frequency.setValueAtTime(880, now + 0.08);

            gain.gain.setValueAtTime(0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

            osc.start(now);
            osc.stop(now + 0.25);
        } catch (e) {}
    }

    playWrong() {
        try {
            this.init();
            if (!this.ctx) return;
            const now = this.ctx.currentTime;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            osc.connect(gain);
            gain.connect(this.ctx.destination);

            osc.type = 'triangle';
            osc.frequency.setValueAtTime(260, now);
            osc.frequency.setValueAtTime(180, now + 0.08);

            gain.gain.setValueAtTime(0.12, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

            osc.start(now);
            osc.stop(now + 0.2);
        } catch (e) {}
    }
}

const sounds = new SoundEngine();

// ----------------- Auth & Multi-User Store -----------------
function cloneSeedData() {
    const seed = window.EC_SEED_DATA || { lists: [], words: [] };
    return {
        lists: seed.lists.map(l => ({ ...l })),
        words: seed.words.map(w => ({
            ...w,
            wrong_count: 0,
            correct_count: 0,
            mastered: 0
        })),
        stats: {
            vocab_reviewed: 0,
            vocab_correct: 0,
            grammar_completed: 0,
            grammar_correct: 0,
            grammar_unique_ids: [],
            seed_scrubbed_v1: true
        }
    };
}

async function hashPassword(username, password) {
    const raw = `ec_salt_2026:${username.toLowerCase()}:${password}`;
    if (window.crypto && window.crypto.subtle) {
        const buf = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
        return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
    }
    let h = 2166136261;
    for (let i = 0; i < raw.length; i++) {
        h ^= raw.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return `fnv1a:${(h >>> 0).toString(16)}`;
}

const EDGE_TOKEN_KEY = 'ec_edge_jwt_v1';

function getEdgeUrl() {
    const cfg = window.EC_CLOUD_CONFIG || {};
    const url = (cfg.EDGE_FUNCTION_URL || '').trim().replace(/\/+$/, '');
    return url || null;
}

function getEdgeToken() {
    try {
        return sessionStorage.getItem(EDGE_TOKEN_KEY) || localStorage.getItem(EDGE_TOKEN_KEY) || '';
    } catch (e) {
        return '';
    }
}

function setEdgeToken(token) {
    try {
        if (token) {
            sessionStorage.setItem(EDGE_TOKEN_KEY, token);
            localStorage.setItem(EDGE_TOKEN_KEY, token);
        } else {
            const curTabTok = sessionStorage.getItem(EDGE_TOKEN_KEY) || '';
            sessionStorage.removeItem(EDGE_TOKEN_KEY);
            const sharedTok = localStorage.getItem(EDGE_TOKEN_KEY) || '';
            if (!curTabTok || sharedTok === curTabTok) {
                localStorage.removeItem(EDGE_TOKEN_KEY);
            }
        }
    } catch (e) {}
}

async function edgeFetch(path, options = {}) {
    const base = getEdgeUrl();
    if (!base) throw new Error('Edge Function 未配置');
    const isForm = (typeof FormData !== 'undefined') && (options.body instanceof FormData);
    const headers = {
        ...(isForm ? {} : { 'Content-Type': 'application/json' }),
        ...(options.headers || {})
    };
    const token = getEdgeToken();
    if (token) headers['Authorization'] = `Bearer ${token}`;

    const method = (options.method || 'GET').toUpperCase();
    let res;
    try {
        res = await fetch(`${base}${path}`, { ...options, headers });
    } catch (netErr) {
        if (method === 'GET') {
            await new Promise(r => setTimeout(r, 700));
            res = await fetch(`${base}${path}`, { ...options, headers });
        } else {
            throw netErr;
        }
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
        if (data && data.neon_easter_egg && window.NeonShield) {
            NeonShield.handleServerPayload(data);
        }
        if (data && data.anti_addiction_banned && data.ban_until) {
            try { localStorage.setItem('ec_aa_ban_until_v1', String(data.ban_until)); } catch (e) {}
            if (window.ActivityTracker && typeof ActivityTracker.renderLoginCooldownBanner === 'function') {
                ActivityTracker.renderLoginCooldownBanner();
            }
        }
        const isAuthRoute = path.startsWith('/auth/login') || path.startsWith('/auth/register');
        if (!isAuthRoute && (res.status === 401 || (res.status === 403 && (String(data.error || '').includes('停用') || data.anti_addiction_banned)))) {
            setEdgeToken(null);
            setSessionUsername(null);
            if (typeof window.forceSessionLogout === 'function') {
                window.forceSessionLogout(data.error || '该账号已被管理员停用，已强制退出登录');
            }
        }
        throw new Error(data.error || `服务端请求失败 (${res.status})`);
    }
    return data;
}

function maskEmailClient(email) {
    const raw = String(email || '').trim();
    if (!raw || !raw.includes('@')) return '';
    const [local, domain] = raw.split('@');
    if (!local) return `***@${domain}`;
    const masked = local.length <= 2 ? `${local[0]}***` : `${local[0]}***${local[local.length - 1]}`;
    return `${masked}@${domain}`;
}

function getCloudConfig() {
    const cfg = window.EC_CLOUD_CONFIG || {};
    const url = (cfg.SUPABASE_URL || '').trim().replace(/\/+$/, '');
    const key = (cfg.SUPABASE_ANON_KEY || '').trim();
    return (url && key) ? { url, key } : null;
}

async function supabaseFetch(path, options = {}) {
    const cfg = getCloudConfig();
    if (!cfg) return null;
    const headers = {
        'apikey': cfg.key,
        'Authorization': `Bearer ${cfg.key}`,
        'Content-Type': 'application/json',
        ...(options.headers || {})
    };
    const res = await fetch(`${cfg.url}/rest/v1/${path}`, { ...options, headers });
    if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.message || err.hint || `云端同步错误 (${res.status})`);
    }
    if (res.status === 204) return null;
    return await res.json().catch(() => null);
}

function loadLocalAccounts() {
    try {
        const raw = localStorage.getItem(ACCOUNTS_KEY);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') return parsed;
        }
    } catch (e) {}
    return {};
}

function saveLocalAccounts(accounts) {
    try {
        localStorage.setItem(ACCOUNTS_KEY, JSON.stringify(accounts));
    } catch (e) {}
}

function getSessionUsername() {
    try {
        return sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY) || null;
    } catch (e) {
        return null;
    }
}

function setSessionUsername(username) {
    try {
        if (username) {
            sessionStorage.setItem(SESSION_KEY, username);
            localStorage.setItem(SESSION_KEY, username);
        } else {
            const curTabUser = sessionStorage.getItem(SESSION_KEY) || '';
            sessionStorage.removeItem(SESSION_KEY);
            const sharedUser = localStorage.getItem(SESSION_KEY) || '';
            if (!curTabUser || sharedUser === curTabUser) {
                localStorage.removeItem(SESSION_KEY);
            }
        }
    } catch (e) {}
}

function decodeEdgeClaims() {
    try {
        const tok = getEdgeToken();
        if (!tok) return null;
        const parts = tok.split('.');
        if (parts.length !== 3) return null;
        const pad = '='.repeat((4 - (parts[1].length % 4)) % 4);
        return JSON.parse(atob((parts[1] + pad).replace(/-/g, '+').replace(/_/g, '/')));
    } catch (e) {
        return null;
    }
}

function requireUser() {
    const uname = getSessionUsername();
    if (!uname) throw new Error('请先登录账号');
    const key = uname.toLowerCase();
    const claims = decodeEdgeClaims();
    // Admin and Teacher sessions do not live inside student localStorage accounts; never wipe their session!
    if (key === ADMIN_USERNAME || (claims && (claims.is_admin || claims.is_teacher || claims.role === 'teacher'))) {
        const tpl = loadAdminTemplate();
        ensureMissingSeedLists(tpl);
        return {
            username: uname,
            is_admin: key === ADMIN_USERNAME || Boolean(claims && claims.is_admin),
            is_teacher: Boolean(claims && (claims.is_teacher || claims.role === 'teacher')),
            data: tpl
        };
    }
    const accounts = loadLocalAccounts();
    const acc = accounts[key];
    if (!acc) {
        setSessionUsername(null);
        throw new Error('登录状态已失效，请重新登录');
    }
    return acc;
}

function ensureMissingSeedLists(store) {
    const seed = window.EC_SEED_DATA;
    if (!store || !seed || !Array.isArray(seed.lists) || !Array.isArray(seed.words)) return false;
    if (!Array.isArray(store.lists)) store.lists = [];
    if (!Array.isArray(store.words)) store.words = [];

    let changed = false;
    const existingListNames = new Set(store.lists.map(l => String(l.name || '').trim().toLowerCase()));
    const allInOneList = store.lists.find(l => String(l.name || '').includes('我的首选词库')) || null;
    const existingAllWords = new Set(
        allInOneList
            ? store.words.filter(w => Number(w.list_id) === Number(allInOneList.id)).map(w => String(w.word || '').toLowerCase())
            : []
    );

    // Auto-deliver any newly released official EC Packet lists (Packet 4, Packet 5, etc.) to existing student accounts
    for (const sList of seed.lists) {
        const nameKey = String(sList.name || '').trim().toLowerCase();
        if (!nameKey || !/packet\s*(?:[4-9]|\d{2,})\b/.test(nameKey)) continue;
        if (!existingListNames.has(nameKey)) {
            const newLid = nextId(store.lists);
            store.lists.push({
                id: newLid,
                name: sList.name,
                description: sList.description || '',
                sort_order: sList.sort_order ?? store.lists.length,
                created_at: sList.created_at || new Date().toISOString()
            });
            existingListNames.add(nameKey);
            const seedWords = seed.words.filter(w => Number(w.list_id) === Number(sList.id));
            for (const sw of seedWords) {
                store.words.push({
                    id: nextId(store.words),
                    list_id: newLid,
                    word: sw.word,
                    meaning: sw.meaning,
                    phonetic: sw.phonetic || '',
                    synonyms: sw.synonyms || '',
                    antonyms: sw.antonyms || '',
                    example_en: sw.example_en || '',
                    example_cn: sw.example_cn || '',
                    wrong_count: 0,
                    correct_count: 0,
                    mastered: 0,
                    created_at: sw.created_at || new Date().toISOString()
                });
                if (allInOneList && !existingAllWords.has(String(sw.word || '').toLowerCase())) {
                    store.words.push({
                        id: nextId(store.words),
                        list_id: allInOneList.id,
                        word: sw.word,
                        meaning: sw.meaning,
                        phonetic: sw.phonetic || '',
                        synonyms: sw.synonyms || '',
                        antonyms: sw.antonyms || '',
                        example_en: sw.example_en || '',
                        example_cn: sw.example_cn || '',
                        wrong_count: 0,
                        correct_count: 0,
                        mastered: 0,
                        created_at: sw.created_at || new Date().toISOString()
                    });
                    existingAllWords.add(String(sw.word || '').toLowerCase());
                }
            }
            changed = true;
        }
    }

    // Auto-upgrade official G8 EC Word of the Day (e.g., #1-15 -> #1-18) cleanly in-place for existing accounts
    const seedWotd = seed.lists.find(l => String(l.name || '').toLowerCase().includes('word of the day'));
    if (seedWotd) {
        let userWotd = store.lists.find(l => String(l.name || '').toLowerCase().includes('word of the day'));
        if (!userWotd) {
            const newLid = nextId(store.lists);
            userWotd = {
                id: newLid,
                name: seedWotd.name,
                description: seedWotd.description || '',
                sort_order: seedWotd.sort_order ?? store.lists.length,
                created_at: seedWotd.created_at || new Date().toISOString()
            };
            store.lists.push(userWotd);
            changed = true;
        } else {
            if (userWotd.name !== seedWotd.name) {
                userWotd.name = seedWotd.name;
                changed = true;
            }
            if (seedWotd.description && userWotd.description !== seedWotd.description) {
                userWotd.description = seedWotd.description;
                changed = true;
            }
        }
        const existingWotdWords = new Set(
            store.words.filter(w => Number(w.list_id) === Number(userWotd.id)).map(w => String(w.word || '').toLowerCase())
        );
        const seedWotdWords = seed.words.filter(w => Number(w.list_id) === Number(seedWotd.id));
        for (const sw of seedWotdWords) {
            const wk = String(sw.word || '').toLowerCase();
            if (!wk) continue;
            if (!existingWotdWords.has(wk)) {
                store.words.push({
                    id: nextId(store.words),
                    list_id: userWotd.id,
                    word: sw.word,
                    meaning: sw.meaning,
                    phonetic: sw.phonetic || '',
                    synonyms: sw.synonyms || '',
                    antonyms: sw.antonyms || '',
                    example_en: sw.example_en || '',
                    example_cn: sw.example_cn || '',
                    wrong_count: 0,
                    correct_count: 0,
                    mastered: 0,
                    created_at: sw.created_at || new Date().toISOString()
                });
                existingWotdWords.add(wk);
                changed = true;
            }
            if (allInOneList && !existingAllWords.has(wk)) {
                store.words.push({
                    id: nextId(store.words),
                    list_id: allInOneList.id,
                    word: sw.word,
                    meaning: sw.meaning,
                    phonetic: sw.phonetic || '',
                    synonyms: sw.synonyms || '',
                    antonyms: sw.antonyms || '',
                    example_en: sw.example_en || '',
                    example_cn: sw.example_cn || '',
                    wrong_count: 0,
                    correct_count: 0,
                    mastered: 0,
                    created_at: sw.created_at || new Date().toISOString()
                });
                existingAllWords.add(wk);
                changed = true;
            }
        }
    }
    return changed;
}

function loadUserStore() {
    const acc = requireUser();
    if (!acc.data || !Array.isArray(acc.data.lists) || !Array.isArray(acc.data.words)) {
        acc.data = cloneSeedData();
    }
    if (ensureMissingSeedLists(acc.data)) {
        saveUserStore(acc.data).catch(() => {});
    }
    return acc.data;
}

let _syncInFlight = false;
let _syncPending = null;
let _syncDrainPromise = null;
let _syncDebounceTimer = null;

async function _flushQueuedCloudSync() {
    if (_syncInFlight) return _syncDrainPromise;
    _syncInFlight = true;
    _syncDrainPromise = (async () => {
        try {
            while (_syncPending) {
                const job = _syncPending;
                _syncPending = null;
                if (getEdgeUrl() && getEdgeToken()) {
                    try {
                        await edgeFetch('/sync/store', {
                            method: 'POST',
                            body: JSON.stringify({ data: job.store })
                        });
                    } catch (e) {
                        if (!getEdgeToken()) return; // Session was revoked/disabled and already forced out
                        console.error('Edge sync failed:', e);
                        showToast('本地已保存，但云端同步失败: ' + e.message, 'warning');
                    }
                } else if (getCloudConfig()) {
                    try {
                        await supabaseFetch(`ec_users?username=eq.${encodeURIComponent(job.key)}`, {
                            method: 'PATCH',
                            headers: { 'Prefer': 'return=minimal' },
                            body: JSON.stringify({
                                data: job.store,
                                updated_at: new Date().toISOString()
                            })
                        });
                    } catch (e) {
                        console.error('Cloud sync failed:', e);
                        showToast('本地已保存，但云端同步失败: ' + e.message, 'warning');
                    }
                }
            }
        } finally {
            _syncInFlight = false;
            _syncDrainPromise = null;
        }
    })();
    return _syncDrainPromise;
}

async function saveUserStore(store) {
    const uname = getSessionUsername();
    if (!uname) return;
    const key = uname.toLowerCase();
    const accounts = loadLocalAccounts();
    if (!accounts[key]) return;
    accounts[key].data = store;
    saveLocalAccounts(accounts);

    if ((getEdgeUrl() && getEdgeToken()) || getCloudConfig()) {
        // 0ms local persistence + 60ms micro-batch coalescing so back-to-back recordQuestion() +
        // submitAnswer() calls always arrive in ONE atomic /sync/store request (halving traffic & zero races!).
        _syncPending = { key, store: JSON.parse(JSON.stringify(store)) };
        if (_syncDebounceTimer) clearTimeout(_syncDebounceTimer);
        _syncDebounceTimer = setTimeout(() => {
            _syncDebounceTimer = null;
            _flushQueuedCloudSync().catch(() => {});
        }, 60);
    }
}

async function waitForPendingCloudSync() {
    if (_syncDebounceTimer) {
        clearTimeout(_syncDebounceTimer);
        _syncDebounceTimer = null;
        _flushQueuedCloudSync().catch(() => {});
    }
    if (_syncDrainPromise) {
        try { await _syncDrainPromise; } catch (e) {}
    }
}

function nextId(items) {
    return items.reduce((max, item) => Math.max(max, Number(item.id) || 0), 0) + 1;
}

// ----------------- Helpers -----------------
function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
}

function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function escHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// ----------------- Question Engine -----------------
const DEFAULT_DISTRACTORS = [
    { word: 'crucial', meaning: '至关重要的；关键的' },
    { word: 'advocate', meaning: '拥护；提倡；提倡者' },
    { word: 'reluctant', meaning: '不情愿的；勉强的' },
    { word: 'elaborate', meaning: '详尽阐述；精心制作的' },
    { word: 'abundant', meaning: '丰富的；充裕的' },
    { word: 'persuade', meaning: '说服；劝服' },
    { word: 'resilient', meaning: '有弹性的；能迅速恢复的' },
    { word: 'inevitable', meaning: '不可避免的；必然的' },
    { word: 'hesitate', meaning: '犹豫；迟疑' },
    { word: 'contemplate', meaning: '深思；盘算；沉思' },
    { word: 'innovative', meaning: '创新的；革新的' },
    { word: 'subtle', meaning: '微妙的；难以捉摸的' },
    { word: 'diligent', meaning: '勤奋的；孜孜不倦的' },
    { word: 'hazard', meaning: '危险；危害' },
    { word: 'feasible', meaning: '可行的；行得通的' },
    { word: 'spontaneous', meaning: '自发的；一时兴起的' },
    { word: 'profound', meaning: '深刻的；渊博的' },
    { word: 'genuine', meaning: '真诚的；名副其实的' },
    { word: 'neglect', meaning: '疏忽；忽视' },
    { word: 'vivid', meaning: '生动的；清晰鲜明的' }
];

const SCENARIO_TEMPLATES = [
    {
        category: '职场与交流',
        context_en: 'During the critical project review meeting, the manager asked the team to ______ the details and make a solid plan.',
        context_cn: '在关键的项目复盘会议上，主管要求团队 ______ 细节并制定稳妥计划。'
    },
    {
        category: '校园与学术',
        context_en: 'In the academic symposium, the professor emphasized that accurate data is ______ to proving this hypothesis.',
        context_cn: '在学术研讨会上，教授强调精准的数据对于证明该假说是 ______ 的。'
    },
    {
        category: '日常生活',
        context_en: 'Faced with unexpected heavy rain without an umbrella, everyone was ______ to walk into the storm.',
        context_cn: '面对突如其来的大雨又没带伞，每个人都很 ______ 冲进暴风雨中。'
    },
    {
        category: '科技与未来',
        context_en: 'The research team decided to adopt an innovative ______ to enhance system security and reliability.',
        context_cn: '研发团队决定采取一种创新的 ______ 来增强系统安全性和可靠性。'
    },
    {
        category: '旅行与探险',
        context_en: 'Standing at the crossroads of the ancient mountain trail, the guide needed to ______ the correct route carefully.',
        context_cn: '站在古老山间小径的十字路口，向导需要仔细地 ______ 正确的行进路线。'
    },
    {
        category: '情绪与人际',
        context_en: "When hearing the unexpected good news, she couldn't hide her ______ feelings and smiled brightly.",
        context_cn: '听到这个意料之外的好消息时，她无法掩饰自己的 ______ 情绪，露出了灿烂的笑容。'
    },
    {
        category: '社交与演讲',
        context_en: 'Before delivering the keynote speech to hundreds of audiences, he took a deep breath to ______ his thoughts.',
        context_cn: '在向数百名观众发表主题演讲之前，他深吸了一口气来 ______ 自己的思绪。'
    },
    {
        category: '社会与观察',
        context_en: 'Scientists are paying close attention to this intriguing ______ occurring in deep ocean ecosystems.',
        context_cn: '科学家们正在密切关注深海生态系统中发生的这一引人入胜的 ______。'
    }
];

function makeClozeSentence(word, meaning, exampleEn, exampleCn) {
    const pattern = new RegExp(`\\b${escapeRegExp(word)}\\w*`, 'gi');
    if (!pattern.test(exampleEn)) {
        return { clozeEn: null, clozeCn: null, fullCn: exampleCn };
    }
    const clozeEn = exampleEn.replace(new RegExp(`\\b${escapeRegExp(word)}\\w*`, 'gi'), '[ ______ ]');

    let clozeCn = exampleCn || '';
    if (meaning && clozeCn) {
        const rawKeys = meaning.split(/[；;，,、/／\(\)（）\s]+/).filter(Boolean);
        rawKeys.sort((a, b) => b.length - a.length);
        for (const k of rawKeys) {
            if (k.length >= 2 && clozeCn.includes(k)) {
                clozeCn = clozeCn.split(k).join('[ ______ ]');
            }
        }
        clozeCn = clozeCn.replace(/(\[\s*______\s*\]\s*)+/g, '[ ______ ]');
    }
    return { clozeEn, clozeCn, fullCn: exampleCn };
}

const Q_DECK_STORAGE_KEY = 'ec_vocab_q_decks_v1';
let _memVariantDecks = null;

function _loadVariantDecks() {
    if (_memVariantDecks) return _memVariantDecks;
    try {
        const raw = localStorage.getItem(Q_DECK_STORAGE_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && typeof parsed === 'object') {
            _memVariantDecks = parsed;
            return _memVariantDecks;
        }
    } catch (e) {}
    _memVariantDecks = { decks: {}, last: {} };
    return _memVariantDecks;
}

function _saveVariantDecks() {
    try {
        localStorage.setItem(Q_DECK_STORAGE_KEY, JSON.stringify(_memVariantDecks));
    } catch (e) {}
}

function popNextVariantIndex(wordLower, totalVariants = 4) {
    if (totalVariants <= 1) return 0;
    const state = _loadVariantDecks();
    let deck = state.decks[wordLower];
    if (!Array.isArray(deck) || deck.length === 0) {
        deck = shuffleArray(Array.from({ length: totalVariants }, (_, i) => i));
        const last = state.last[wordLower];
        if (typeof last === 'number' && deck.length > 1 && deck[deck.length - 1] === last) {
            const tmp = deck[0];
            deck[0] = deck[deck.length - 1];
            deck[deck.length - 1] = tmp;
        }
        state.decks[wordLower] = deck;
    }
    const idx = deck.pop();
    state.last[wordLower] = idx;
    _saveVariantDecks();
    return idx;
}

function buildCustomQuestionVariants(wStr, mStr, exEn, exCn, synonyms = '', antonyms = '') {
    const variants = [];
    if (exEn) {
        const { clozeEn, clozeCn, fullCn } = makeClozeSentence(wStr, mStr, exEn, exCn);
        if (clozeEn) {
            variants.push([
                '原句语境填空',
                clozeEn,
                clozeCn || '语境提示：根据英文语境选择最符合的单词',
                fullCn || `语境译文：与“${mStr}”相关的应用情景`
            ]);
        }
    }
    const synClean = String(synonyms || '').trim();
    const antClean = String(antonyms || '').trim();
    if (synClean) {
        variants.push([
            '近义词精准辨析',
            `Which word is closest in meaning to "${synClean}" and fits [ ______ ] in formal writing?`,
            `近义词提示：请选出与 "${synClean}" 意思最相近的单词。`,
            `近义词对照：${wStr}（${mStr}）≈ ${synClean}。`
        ]);
    }
    if (antClean) {
        variants.push([
            '反义词对比辨析',
            `Unlike "${antClean}", the word [ ______ ] expresses the opposite meaning.`,
            `反义词提示：请选出与 "${antClean}" 意思相反的单词。`,
            `反义词对照：${wStr}（${mStr}）↔ ${antClean}。`
        ]);
    }
    const fallbacks = [
        [
            '学术与课堂语境',
            'During the seminar discussion, the instructor pointed out how accurately [ ______ ] fits this context.',
            '在研讨会讨论中，老师指出 [ ______ ] 恰如其分地契合了这一语境。',
            `在研讨会讨论中，老师指出【${mStr}】恰如其分地契合了这一语境。`
        ],
        [
            '情景对话辨析',
            "A: 'Which exact term captures the idea we just talked about?' B: 'The best choice here is definitely [ ______ ].'",
            'A：“哪个词最能准确表达我们刚才说的意思？” B：“这里最贴切的词无疑是 [ ______ ]。”',
            `A：“哪个词最能准确表达我们刚才说的意思？” B：“这里最贴切的词无疑是【${mStr}】。”`
        ],
        [
            '释义精准匹配',
            `Select the English word or expression that best matches the meaning: “${mStr}”.`,
            '释义匹配提示：请直接根据中文释义选出对应的英文词条。',
            `正确释义：${mStr}（${wStr}）。`
        ]
    ];
    for (const item of fallbacks) {
        if (variants.length < 4) variants.push(item);
    }
    if (variants.length < 4) {
        const tpl = SCENARIO_TEMPLATES[Math.floor(Math.random() * SCENARIO_TEMPLATES.length)];
        variants.push([
            tpl.category,
            tpl.context_en.replace('______', '[ ______ ]'),
            tpl.context_cn.replace('______', '[ ______ ]'),
            tpl.context_cn.replace('______', `【${mStr}】`)
        ]);
    }
    return variants;
}

function generateContextualQuestion(targetWord, candidatePool, allUserWords) {
    const wStr = (targetWord.word || '').trim();
    const mStr = (targetWord.meaning || '').trim();
    const exEn = (targetWord.example_en || '').trim();
    const exCn = (targetWord.example_cn || '').trim();
    const synStr = (targetWord.synonyms || '').trim();
    const antStr = (targetWord.antonyms || '').trim();
    const wLower = wStr.toLowerCase();

    let category = '综合情境';
    let scenarioEn = '';
    let scenarioCnCloze = '';
    let scenarioCnFull = '';

    const bank = window.VOCAB_QUESTION_BANK || {};
    const bankVariants = bank[wLower];
    if (Array.isArray(bankVariants) && bankVariants.length > 0) {
        const vIdx = popNextVariantIndex(wLower, bankVariants.length);
        const [rawCat, en, cnCloze, cnFull] = bankVariants[vIdx];
        category = `${rawCat} · 题型 ${vIdx + 1}/${bankVariants.length}`;
        scenarioEn = en;
        scenarioCnCloze = cnCloze;
        scenarioCnFull = cnFull;
    } else {
        const customVariants = buildCustomQuestionVariants(wStr, mStr, exEn, exCn, synStr, antStr);
        const vIdx = popNextVariantIndex(wLower, customVariants.length);
        const [rawCat, en, cnCloze, cnFull] = customVariants[vIdx];
        category = `${rawCat} · 题型 ${vIdx + 1}/${customVariants.length}`;
        scenarioEn = en;
        scenarioCnCloze = cnCloze;
        scenarioCnFull = cnFull;
    }

    const optionsSet = new Set([wStr.toLowerCase()]);
    const distractors = [];

    for (const c of shuffleArray(candidatePool)) {
        const cWord = (c.word || '').trim();
        if (cWord && !optionsSet.has(cWord.toLowerCase())) {
            optionsSet.add(cWord.toLowerCase());
            distractors.push({ word: cWord, meaning: (c.meaning || '').trim() });
        }
        if (distractors.length === 3) break;
    }

    if (distractors.length < 3) {
        for (const c of shuffleArray(allUserWords)) {
            const cWord = (c.word || '').trim();
            if (cWord && !optionsSet.has(cWord.toLowerCase())) {
                optionsSet.add(cWord.toLowerCase());
                distractors.push({ word: cWord, meaning: (c.meaning || '').trim() });
            }
            if (distractors.length === 3) break;
        }
    }

    if (distractors.length < 3) {
        for (const d of shuffleArray(DEFAULT_DISTRACTORS)) {
            if (!optionsSet.has(d.word.toLowerCase())) {
                optionsSet.add(d.word.toLowerCase());
                distractors.push(d);
            }
            if (distractors.length === 3) break;
        }
    }

    const allOptions = shuffleArray([
        { word: wStr, meaning: mStr, is_correct: true },
        ...distractors.slice(0, 3).map(d => ({ word: d.word, meaning: d.meaning, is_correct: false }))
    ]);

    const labels = ['A', 'B', 'C', 'D'];
    let correctLabel = 'A';
    const labeledOptions = allOptions.map((opt, idx) => {
        const label = labels[idx];
        if (opt.is_correct) correctLabel = label;
        return { label, word: opt.word, meaning: opt.meaning, is_correct: opt.is_correct };
    });

    return {
        word_id: targetWord.id ?? null,
        target_word: wStr,
        correct_meaning: mStr,
        synonyms: synStr,
        antonyms: antStr,
        correct_label: correctLabel,
        category,
        scenario_en: scenarioEn,
        scenario_cn: scenarioCnCloze,
        scenario_cn_cloze: scenarioCnCloze,
        scenario_cn_full: scenarioCnFull,
        options: labeledOptions
    };
}

function generateQuizRound(wordsToTest, allUserWords) {
    return shuffleArray(wordsToTest).map(w => generateContextualQuestion(w, wordsToTest, allUserWords));
}

// ----------------- Story Engine (delegated to StoryStudio in story_ai.js) -----------------
function generateAbsurdStory(errorWords, themeId = null) {
    if (window.StoryStudio && typeof window.StoryStudio.generateCurated === 'function') {
        return window.StoryStudio.generateCurated(errorWords, themeId);
    }
    return null;
}

// ----------------- Client-Side API -----------------
const ADMIN_USERNAME = 'admin';
const ADMIN_TEMPLATE_KEY = 'ec_admin_template_v2';

function loadAdminTemplate() {
    try {
        const raw = localStorage.getItem(ADMIN_TEMPLATE_KEY);
        if (raw) {
            const p = JSON.parse(raw);
            if (p && Array.isArray(p.lists) && Array.isArray(p.words)) return p;
        }
    } catch (e) {}
    return cloneSeedData();
}

function saveAdminTemplate(tpl) {
    try {
        localStorage.setItem(ADMIN_TEMPLATE_KEY, JSON.stringify(tpl));
    } catch (e) {}
}

function parseAdminBatchText(rawText) {
    const items = [];
    for (const rawLine of String(rawText || '').split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line) continue;
        let parts;
        if (line.includes('|')) parts = line.split('|').map(p => p.trim());
        else if (line.includes('\t')) parts = line.split('\t').map(p => p.trim());
        else if (line.includes(' - ')) parts = line.split(' - ', 2).map(p => p.trim());
        else {
            parts = line.split(/\s{2,}/);
            if (parts.length === 1) {
                const m = line.match(/^([a-zA-Z\s\-']+)\s+(.+)$/);
                if (m) parts = [m[1].trim(), m[2].trim()];
            }
        }
        if (parts.length >= 2 && parts[0] && parts[1]) {
            items.push({
                word: parts[0],
                meaning: parts[1],
                phonetic: '',
                example_en: parts[2] || '',
                example_cn: parts[3] || ''
            });
        }
    }
    return items;
}

function requireAdminSession() {
    let uname = (getSessionUsername() || '').toLowerCase();
    if (getEdgeUrl()) {
        const tok = getEdgeToken();
        if (!tok) throw new Error('登录状态已失效，请重新登录管理员账号');
        try {
            const parts = tok.split('.');
            if (parts.length === 3) {
                const pad = '='.repeat((4 - (parts[1].length % 4)) % 4);
                const claims = JSON.parse(atob((parts[1] + pad).replace(/-/g, '+').replace(/_/g, '/')));
                if (!claims || !claims.is_admin) {
                    throw new Error('当前浏览器已切换为其他账号，请刷新页面或重新登录管理员账号');
                }
                uname = ADMIN_USERNAME;
                setSessionUsername(claims.display_name || ADMIN_USERNAME);
                return;
            }
        } catch (e) {
            if (e && e.message && e.message.includes('切换')) throw e;
        }
    }
    if (uname !== ADMIN_USERNAME) {
        throw new Error('权限不足：仅管理员可访问此功能');
    }
}

const API = {
    auth: {
        async status(opts = {}) {
            if (getEdgeUrl()) {
                if (!getEdgeToken()) {
                    setSessionUsername(null);
                    return { success: true, logged_in: false, user: null };
                }
                let res = null;
                if (!opts.light && window.__EC_PREFETCH_AUTH__) {
                    const pf = window.__EC_PREFETCH_AUTH__;
                    window.__EC_PREFETCH_AUTH__ = null;
                    try {
                        const pre = await pf;
                        if (pre && pre.ok && pre.data) {
                            res = pre.data;
                        }
                    } catch (e) {}
                }
                if (!res) {
                    const q = opts.light ? '?light=1' : (opts.boot ? '?boot=1' : '');
                    res = await edgeFetch(`/auth/status${q}`, { method: 'GET' });
                }
                if (!res.logged_in || !res.user) {
                    setEdgeToken(null);
                    setSessionUsername(null);
                    window.__EC_BOOT_PAYLOAD__ = null;
                    return { success: true, logged_in: false, user: null };
                }
                const uname = res.user.username;
                const key = uname.toLowerCase();
                // Pin this tab's verified JWT into sessionStorage so logging into another account
                // in a second browser tab can NEVER overwrite this tab's active admin/teacher/student token!
                const activeTok = getEdgeToken();
                if (activeTok) {
                    try { sessionStorage.setItem(EDGE_TOKEN_KEY, activeTok); } catch (e) {}
                }
                setSessionUsername(uname);
                if (!opts.light && !res.user.is_admin && !res.user.is_teacher && res.data) {
                    const accounts = loadLocalAccounts();
                    accounts[key] = {
                        username: uname,
                        data: res.data || cloneSeedData()
                    };
                    saveLocalAccounts(accounts);
                }
                if (res.boot_teacher || res.boot_admin || res.boot_announcements) {
                    window.__EC_BOOT_PAYLOAD__ = {
                        boot_teacher: res.boot_teacher || null,
                        boot_admin: res.boot_admin || null,
                        boot_announcements: res.boot_announcements || null
                    };
                }
                return {
                    success: true,
                    logged_in: true,
                    user: {
                        username: uname,
                        role: res.user.role || (res.user.is_admin ? 'admin' : (res.user.is_teacher ? 'teacher' : 'student')),
                        is_admin: Boolean(res.user.is_admin),
                        is_teacher: Boolean(res.user.is_teacher),
                        class_id: res.user.class_id ?? null,
                        class_name: res.user.class_name || '',
                        can_access_g8hw: Boolean(res.user.can_access_g8hw),
                        student_id: res.user.student_id || '',
                        g8hw_tier: res.user.g8hw_tier || ''
                    }
                };
            }

            const uname = getSessionUsername();
            if (!uname) return { success: true, logged_in: false, user: null };

            const key = uname.toLowerCase();
            if (key === ADMIN_USERNAME) {
                setSessionUsername(null);
                return { success: true, logged_in: false, user: null };
            }

            const accounts = loadLocalAccounts();
            if (getCloudConfig()) {
                try {
                    const rows = await supabaseFetch(`ec_users?username=eq.${encodeURIComponent(key)}&select=username,display_name,data`);
                    if (rows && rows.length > 0) {
                        const row = rows[0];
                        if (row.data && row.data.disabled) {
                            setSessionUsername(null);
                            return { success: true, logged_in: false, user: null };
                        }
                        accounts[key] = {
                            username: row.display_name || row.username,
                            data: row.data || cloneSeedData()
                        };
                        saveLocalAccounts(accounts);
                        return { success: true, logged_in: true, user: { username: row.display_name || row.username, is_admin: false } };
                    }
                } catch (e) {
                    console.warn('Cloud status refresh failed, using local cache:', e);
                }
            }

            if (accounts[key]) {
                if (accounts[key].data && accounts[key].data.disabled) {
                    setSessionUsername(null);
                    return { success: true, logged_in: false, user: null };
                }
                return {
                    success: true,
                    logged_in: true,
                    user: { username: accounts[key].username, is_admin: false }
                };
            }
            setSessionUsername(null);
            return { success: true, logged_in: false, user: null };
        },
        async login(username, password) {
            const uname = (username || '').trim();
            if (!uname || !password) throw new Error('请输入用户名和密码');
            const key = uname.toLowerCase();

            // Zero-Trust Edge Function Mode (Server-Side Auth & Admin)
            if (getEdgeUrl()) {
                const res = await edgeFetch('/auth/login', {
                    method: 'POST',
                    body: JSON.stringify({ username: uname, password })
                });
                if (res.token) setEdgeToken(res.token);
                const disp = res.user?.username || uname;
                setSessionUsername(disp);
                if (!res.user?.is_admin && !res.user?.is_teacher) {
                    const accounts = loadLocalAccounts();
                    accounts[disp.toLowerCase()] = {
                        username: disp,
                        data: res.data || cloneSeedData()
                    };
                    saveLocalAccounts(accounts);
                }
                return {
                    success: true,
                    logged_in: true,
                    user: {
                        username: disp,
                        role: res.user?.role || (res.user?.is_admin ? 'admin' : (res.user?.is_teacher ? 'teacher' : 'student')),
                        is_admin: Boolean(res.user?.is_admin),
                        is_teacher: Boolean(res.user?.is_teacher),
                        class_id: res.user?.class_id ?? null,
                        class_name: res.user?.class_name || '',
                        can_access_g8hw: Boolean(res.user?.can_access_g8hw),
                        student_id: res.user?.student_id || '',
                        g8hw_tier: res.user?.g8hw_tier || ''
                    },
                    message: res.message || `欢迎回来，${disp}！`
                };
            }

            // Static public GitHub Pages without Edge Function: refuse client-side admin secrets
            if (key === ADMIN_USERNAME) {
                throw new Error('为保护公开仓库安全，纯前端静态页已禁用客户端管理员校验；请部署 supabase/functions/ec-api 并在 cloud_config.js 配置 EDGE_FUNCTION_URL，或使用学校 Python 服务器版登录管理后台。');
            }

            const pwHash = await hashPassword(key, password);
            const accounts = loadLocalAccounts();

            if (getCloudConfig()) {
                const rows = await supabaseFetch(`ec_users?username=eq.${encodeURIComponent(key)}&select=username,display_name,password_hash,data`);
                if (!rows || rows.length === 0 || rows[0].password_hash !== pwHash) {
                    throw new Error('用户名或密码错误');
                }
                const row = rows[0];
                if (row.data && row.data.disabled) {
                    throw new Error('该账号已被管理员停用，请联系老师恢复');
                }
                accounts[key] = {
                    username: row.display_name || row.username,
                    data: row.data || cloneSeedData()
                };
                saveLocalAccounts(accounts);
                setSessionUsername(row.username);
                return { success: true, logged_in: true, user: { username: row.display_name || row.username, is_admin: false }, message: `欢迎回来，${row.display_name || row.username}！` };
            }

            const acc = accounts[key];
            if (!acc || acc.password_hash !== pwHash) {
                throw new Error('用户名或密码错误');
            }
            if (acc.data && acc.data.disabled) {
                throw new Error('该账号已被管理员停用，请联系老师恢复');
            }
            setSessionUsername(acc.username);
            return { success: true, logged_in: true, user: { username: acc.username, is_admin: false }, message: `欢迎回来，${acc.username}！` };
        },
        async regPolicy() {
            if (!getEdgeUrl()) return { success: true, registration_locked: false, invite_required: false };
            try {
                return await edgeFetch('/auth/reg_policy', { method: 'GET' });
            } catch (e) {
                return { success: true, registration_locked: false, invite_required: false };
            }
        },
        async register(username, password, email = '', inviteCode = '') {
            const uname = (username || '').trim();
            if (uname.length < 2) throw new Error('用户名至少需要 2 个字符');
            if ((password || '').length < 4) throw new Error('密码至少需要 4 个字符');

            const key = uname.toLowerCase();
            if (key === ADMIN_USERNAME) throw new Error('admin 为系统保留管理员账号，不可重复注册');
            const seedData = loadAdminTemplate();

            if (getEdgeUrl()) {
                const res = await edgeFetch('/auth/register', {
                    method: 'POST',
                    body: JSON.stringify({
                        username: uname,
                        password,
                        email: (email || '').trim(),
                        invite_code: (inviteCode || '').trim(),
                        seed_data: seedData
                    })
                });
                if (res.token) setEdgeToken(res.token);
                const accounts = loadLocalAccounts();
                accounts[key] = { username: uname, data: seedData };
                saveLocalAccounts(accounts);
                setSessionUsername(uname);
                return {
                    success: true,
                    logged_in: true,
                    user: { username: uname, is_admin: false },
                    message: res.message || '注册成功，已自动为您导入基础词库！'
                };
            }

            const pwHash = await hashPassword(key, password);
            const accounts = loadLocalAccounts();

            if (getCloudConfig()) {
                const existing = await supabaseFetch(`ec_users?username=eq.${encodeURIComponent(key)}&select=username`);
                if (existing && existing.length > 0) {
                    throw new Error('该用户名已被注册');
                }
                await supabaseFetch('ec_users', {
                    method: 'POST',
                    headers: { 'Prefer': 'return=minimal' },
                    body: JSON.stringify({
                        username: key,
                        display_name: uname,
                        email: (email || '').trim(),
                        password_hash: pwHash,
                        data: seedData,
                        updated_at: new Date().toISOString()
                    })
                });
            } else if (accounts[key]) {
                throw new Error('该用户名已被注册');
            }

            accounts[key] = {
                username: uname,
                password_hash: pwHash,
                data: seedData
            };
            saveLocalAccounts(accounts);
            setSessionUsername(uname);
            return {
                success: true,
                logged_in: true,
                user: { username: uname, is_admin: false },
                message: '注册成功，已自动为您导入基础词库！'
            };
        },
        async logout() {
            if (getEdgeUrl() && getEdgeToken()) {
                try { await edgeFetch('/auth/logout', { method: 'POST' }); } catch (e) {}
            }
            setEdgeToken(null);
            setSessionUsername(null);
            return { success: true, logged_in: false, message: '已安全退出登录' };
        }
    },
    vocab: {
        async getLists() {
            const store = loadUserStore();
            const counts = {};
            for (const w of store.words) {
                counts[w.list_id] = (counts[w.list_id] || 0) + 1;
            }
            const lists = store.lists
                .slice()
                .sort((a, b) => (a.sort_order - b.sort_order) || (a.id - b.id))
                .map(l => ({ ...l, word_count: counts[l.id] || 0 }));
            return { success: true, lists };
        },
        async createList(name, description = '') {
            const cleanName = (name || '').trim();
            if (!cleanName) throw new Error('词库名称不能为空');
            const store = loadUserStore();
            const maxOrder = store.lists.reduce((m, l) => Math.max(m, l.sort_order || 0), 0);
            const id = nextId(store.lists);
            store.lists.push({
                id,
                name: cleanName,
                description: (description || '').trim(),
                sort_order: maxOrder + 1,
                created_at: new Date().toISOString()
            });
            await saveUserStore(store);
            return { success: true, list_id: id, message: '词库创建成功' };
        },
        async deleteList(listId) {
            const store = loadUserStore();
            const before = store.lists.length;
            store.lists = store.lists.filter(l => l.id !== Number(listId));
            store.words = store.words.filter(w => w.list_id !== Number(listId));
            if (store.lists.length === before) throw new Error('删除失败或词库不存在');
            await saveUserStore(store);
            return { success: true, message: '词库已删除' };
        },
        async getWords(listId) {
            const store = loadUserStore();
            const words = store.words
                .filter(w => w.list_id === Number(listId))
                .sort((a, b) => a.id - b.id);
            return { success: true, words };
        },
        async addWord(listId, data) {
            const word = (data.word || '').trim();
            const meaning = (data.meaning || '').trim();
            if (!word || !meaning) throw new Error('英文单词和中文释义均不能为空');
            const store = loadUserStore();
            const id = nextId(store.words);
            store.words.push({
                id,
                list_id: Number(listId),
                word,
                meaning,
                phonetic: (data.phonetic || '').trim(),
                example_en: (data.example_en || '').trim(),
                example_cn: (data.example_cn || '').trim(),
                synonyms: (data.synonyms || '').trim().slice(0, 300),
                antonyms: (data.antonyms || '').trim().slice(0, 300),
                wrong_count: 0,
                correct_count: 0,
                mastered: 0,
                created_at: new Date().toISOString()
            });
            await saveUserStore(store);
            return { success: true, word_id: id, message: '单词添加成功' };
        },
        async batchAddWords(listId, text) {
            const parsed = [];
            for (const rawLine of (text || '').trim().split('\n')) {
                const line = rawLine.trim();
                if (!line) continue;
                let w = '';
                let m = '';
                let syn = '';
                let ant = '';
                if (line.includes('|')) {
                    const p = line.split('|').map(s => s.trim());
                    w = p[0] || '';
                    m = p[1] || '';
                    syn = p[2] || '';
                    ant = p[3] || '';
                } else if (line.includes('\t')) {
                    const p = line.split('\t').map(s => s.trim());
                    w = p[0] || '';
                    m = p.slice(1).join(' ').trim();
                } else {
                    const sepMatch = line.match(/^(.+?)(?:\s+[-—]+\s+|\s*[：:,]\s*|\s{2,})(.+)$/);
                    if (sepMatch) {
                        w = sepMatch[1].trim();
                        m = sepMatch[2].trim();
                    } else {
                        const idx = line.indexOf(' ');
                        if (idx > 0) {
                            w = line.slice(0, idx).trim();
                            m = line.slice(idx + 1).trim();
                        }
                    }
                }
                if (w && m) parsed.push({ word: w, meaning: m, synonyms: syn, antonyms: ant });
            }
            if (!parsed.length) throw new Error('未解析到有效的单词内容，请检查格式');
            const store = loadUserStore();
            let id = nextId(store.words);
            for (const item of parsed) {
                store.words.push({
                    id: id++,
                    list_id: Number(listId),
                    word: item.word,
                    meaning: item.meaning,
                    phonetic: '',
                    example_en: '',
                    example_cn: '',
                    synonyms: (item.synonyms || '').trim().slice(0, 300),
                    antonyms: (item.antonyms || '').trim().slice(0, 300),
                    wrong_count: 0,
                    correct_count: 0,
                    mastered: 0,
                    created_at: new Date().toISOString()
                });
            }
            await saveUserStore(store);
            return { success: true, added_count: parsed.length, message: `成功录入 ${parsed.length} 个单词！` };
        },
        async deleteWord(wordId) {
            const store = loadUserStore();
            const before = store.words.length;
            store.words = store.words.filter(w => w.id !== Number(wordId));
            if (store.words.length === before) throw new Error('删除失败');
            await saveUserStore(store);
            return { success: true, message: '单词已删除' };
        }
    },
    quiz: {
        async start(listId) {
            if (!listId) throw new Error('请选择要训练的词库');
            const store = loadUserStore();
            const words = store.words.filter(w => w.list_id === Number(listId));
            if (!words.length) throw new Error('当前词库暂无单词，请先录入或导入单词！');
            const questions = generateQuizRound(words, store.words);
            return { success: true, round_number: 1, total_questions: questions.length, questions };
        },
        async startCustom(listIds, questionCount = 20, prioritizeWeak = false) {
            const cleanIds = Array.from(new Set((listIds || []).map(x => Number(x)).filter(n => Number.isFinite(n) && n > 0)));
            if (!cleanIds.length) throw new Error('请至少勾选 1 个考查词库单元');
            const idSet = new Set(cleanIds);
            const store = loadUserStore();
            const dedupMap = new Map();
            for (const w of store.words) {
                if (!idSet.has(Number(w.list_id))) continue;
                const key = String(w.word || '').trim().toLowerCase();
                if (!key) continue;
                const prev = dedupMap.get(key);
                if (!prev || (w.wrong_count || 0) > (prev.wrong_count || 0)) {
                    dedupMap.set(key, w);
                }
            }
            const pool = Array.from(dedupMap.values());
            if (!pool.length) throw new Error('所选词池中暂无单词，请先录入或选择其他单元');

            let targetCount = pool.length;
            if (questionCount !== 'all' && questionCount !== null && questionCount !== undefined && questionCount !== '') {
                const parsed = parseInt(questionCount, 10);
                if (Number.isFinite(parsed) && parsed > 0) {
                    targetCount = Math.min(parsed, pool.length);
                }
            }

            let chosen;
            if (prioritizeWeak) {
                const weak = shuffleArray(pool.filter(w => (w.wrong_count || 0) > 0 || !w.mastered))
                    .sort((a, b) => (b.wrong_count || 0) - (a.wrong_count || 0));
                const strong = shuffleArray(pool.filter(w => !((w.wrong_count || 0) > 0 || !w.mastered)));
                chosen = [...weak, ...strong].slice(0, targetCount);
            } else {
                chosen = shuffleArray(pool).slice(0, targetCount);
            }

            const questions = generateQuizRound(chosen, store.words);
            return {
                success: true,
                mode: 'selftest',
                round_number: 1,
                pool_size: pool.length,
                total_questions: questions.length,
                questions
            };
        },
        async submitAnswer(wordId, isCorrect) {
            const store = loadUserStore();
            if (wordId) {
                const target = store.words.find(w => w.id === Number(wordId));
                if (target) {
                    if (isCorrect) {
                        target.correct_count = (target.correct_count || 0) + 1;
                        if (target.correct_count >= 2) target.mastered = 1;
                    } else {
                        target.wrong_count = (target.wrong_count || 0) + 1;
                        target.mastered = 0;
                    }
                }
            }
            if (!store.stats) store.stats = { vocab_reviewed: 0, vocab_correct: 0, grammar_completed: 0, grammar_correct: 0, grammar_unique_ids: [] };
            store.stats.vocab_reviewed = (store.stats.vocab_reviewed || 0) + 1;
            if (isCorrect) store.stats.vocab_correct = (store.stats.vocab_correct || 0) + 1;
            store.stats.last_active_at = new Date().toISOString();
            await saveUserStore(store);
            return { success: true, is_correct: Boolean(isCorrect) };
        },
        async roundComplete(roundNumber, mistakes) {
            const allCorrect = !mistakes || mistakes.length === 0;
            let story = null;
            if (Number(roundNumber) === 1 && !allCorrect) {
                const storyWords = mistakes.map(m => ({ word: m.word, meaning: m.correct_meaning }));
                story = generateAbsurdStory(storyWords);
            }
            return {
                success: true,
                round_number: Number(roundNumber),
                all_correct: allCorrect,
                mistakes_count: (mistakes || []).length,
                mistakes: mistakes || [],
                story
            };
        },
        async nextRound(roundNumber, mistakeWords, listId) {
            if (!mistakeWords || !mistakeWords.length) throw new Error('没有需要强化的错词');
            const store = loadUserStore();
            const wordsById = new Map(store.words.map(w => [w.id, w]));

            const seen = new Set();
            const deduped = [];
            for (const item of mistakeWords) {
                const lower = (item.word || '').trim().toLowerCase();
                if (lower && !seen.has(lower)) {
                    seen.add(lower);
                    const dbW = item.id ? wordsById.get(Number(item.id)) : null;
                    deduped.push({
                        id: item.id ?? null,
                        word: item.word.trim(),
                        meaning: item.meaning.trim(),
                        example_en: dbW ? dbW.example_en : '',
                        example_cn: dbW ? dbW.example_cn : '',
                        synonyms: dbW ? (dbW.synonyms || '') : '',
                        antonyms: dbW ? (dbW.antonyms || '') : ''
                    });
                }
            }

            // Round 1 mistakes do NOT trigger +2 penalty (Round 2 only retests Round 1 mistakes).
            // +2 random extra words per mistake only starts from Round 2 mistakes onward (Round 3+).
            const neededExtra = Number(roundNumber) <= 2 ? 0 : deduped.length * 2;
            const extraSeen = new Set();
            const extraWords = [];
            if (neededExtra > 0) {
                for (const w of shuffleArray(store.words)) {
                    const lower = (w.word || '').trim().toLowerCase();
                    if (lower && !seen.has(lower) && !extraSeen.has(lower)) {
                        extraSeen.add(lower);
                        extraWords.push(w);
                    }
                    if (extraWords.length >= neededExtra) break;
                }

                if (extraWords.length < neededExtra) {
                    for (const d of shuffleArray(DEFAULT_DISTRACTORS)) {
                        const lower = d.word.toLowerCase();
                        if (!seen.has(lower) && !extraSeen.has(lower)) {
                            extraSeen.add(lower);
                            extraWords.push({ id: null, word: d.word, meaning: d.meaning, example_en: '', example_cn: '' });
                        }
                        if (extraWords.length >= neededExtra) break;
                    }
                }
            }

            const pool = [...deduped, ...extraWords];
            const listWords = listId ? store.words.filter(w => w.list_id === Number(listId)) : store.words;
            const questions = generateQuizRound(pool, listWords);

            return {
                success: true,
                round_number: Number(roundNumber),
                total_questions: questions.length,
                base_error_count: deduped.length,
                penalty_added_count: extraWords.length,
                questions
            };
        }
    },
    story: {
        async generate(words, themeId = null) {
            const story = generateAbsurdStory(words, themeId);
            if (!story) throw new Error('没有可用于生成故事的词汇');
            return { success: true, story };
        }
    },
    grammar: {
        async record(questionId, topicId, isCorrect) {
            const store = loadUserStore();
            if (!store.stats) store.stats = { vocab_reviewed: 0, vocab_correct: 0, grammar_completed: 0, grammar_correct: 0, grammar_unique_ids: [] };
            store.stats.grammar_completed = (store.stats.grammar_completed || 0) + 1;
            if (isCorrect) store.stats.grammar_correct = (store.stats.grammar_correct || 0) + 1;
            if (questionId) {
                const uniq = new Set(store.stats.grammar_unique_ids || []);
                uniq.add(String(questionId));
                store.stats.grammar_unique_ids = Array.from(uniq);
            }
            store.stats.last_active_at = new Date().toISOString();
            await saveUserStore(store);
            // Compute local summary directly to avoid an extra full-school /leaderboard fetch on every grammar click
            const words = Array.isArray(store.words) ? store.words : [];
            const wordAtt = words.reduce((a, w) => a + (w.correct_count || 0) + (w.wrong_count || 0), 0);
            const wordOk = words.reduce((a, w) => a + (w.correct_count || 0), 0);
            const mastered = new Set(words.filter(w => w.mastered).map(w => String(w.word || '').toLowerCase())).size;
            const vr = Math.max(Number(store.stats.vocab_reviewed || 0), wordAtt);
            const vc = Math.min(vr, Math.max(Number(store.stats.vocab_correct || 0), wordOk));
            const gc = Number(store.stats.grammar_completed || 0);
            const gok = Math.min(gc, Number(store.stats.grammar_correct || 0));
            const tot = vr + gc;
            return {
                success: true,
                summary: {
                    vocab_reviewed: vr,
                    vocab_correct: vc,
                    vocab_mastered: mastered,
                    grammar_completed: gc,
                    grammar_correct: gok,
                    grammar_unique: (store.stats.grammar_unique_ids || []).length,
                    accuracy_pct: tot > 0 ? Math.min(100, Math.round(((vc + gok) / tot) * 100)) : 0,
                    total_score: vr * 2 + vc + gc * 3 + gok * 2 + mastered * 4,
                    last_active_at: store.stats.last_active_at
                }
            };
        }
    },
    stats: {
        async me() {
            const lb = await API.leaderboard.get('total');
            const summary = lb.my_rank ? { ...lb.my_rank, total_students: lb.total_students } : {
                username: getSessionUsername() || '',
                rank: null,
                total_students: lb.total_students,
                vocab_reviewed: 0,
                vocab_correct: 0,
                vocab_mastered: 0,
                grammar_completed: 0,
                grammar_correct: 0,
                grammar_unique: 0,
                accuracy_pct: 0,
                total_score: 0,
                last_active_at: ''
            };
            return { success: true, summary };
        }
    },
    leaderboard: {
        async get(sortBy = 'total', scope = 'school') {
            await waitForPendingCloudSync();
            const sortKey = ['total', 'vocab', 'grammar'].includes(sortBy) ? sortBy : 'total';
            if (getEdgeUrl() && getEdgeToken()) {
                return await edgeFetch(`/leaderboard?sort=${encodeURIComponent(sortKey)}&scope=${encodeURIComponent(scope)}`, { method: 'GET' });
            }
            const me = (getSessionUsername() || '').toLowerCase();
            let rawUsers = [];

            // Merge cloud users (Supabase) with any local accounts so current user always appears
            const mergedMap = new Map();
            if (getCloudConfig()) {
                try {
                    const rows = await supabaseFetch('ec_users?select=username,display_name,data,updated_at&limit=500', { method: 'GET' });
                    if (Array.isArray(rows)) {
                        for (const r of rows) {
                            const k = String(r.username || '').toLowerCase();
                            if (k) mergedMap.set(k, r);
                        }
                    }
                } catch (e) {
                    console.warn('Leaderboard cloud fetch failed, using local accounts:', e);
                }
            }

            const accounts = loadLocalAccounts();
            for (const k of Object.keys(accounts)) {
                const localAcc = accounts[k];
                const localData = localAcc && localAcc.data ? localAcc.data : null;
                if (!mergedMap.has(k)) {
                    mergedMap.set(k, {
                        username: k,
                        display_name: localAcc.username || k,
                        data: localData,
                        updated_at: (localData && localData.stats && localData.stats.last_active_at) || ''
                    });
                } else if (k === me && localData && localData.stats && localData.stats.seed_scrubbed_v1) {
                    // Prefer the current user's freshest scrubbed local stats if cloud write is still settling
                    const existing = mergedMap.get(k);
                    const exStats = (existing.data && existing.data.stats) || {};
                    const locTotal = Number(localData.stats.vocab_reviewed || 0) + Number(localData.stats.grammar_completed || 0);
                    const exTotal = Number(exStats.vocab_reviewed || 0) + Number(exStats.grammar_completed || 0);
                    if (locTotal > exTotal) {
                        mergedMap.set(k, { ...existing, data: localData });
                    }
                }
            }
            rawUsers = Array.from(mergedMap.values()).filter(u => {
                const k = String(u.username || '').toLowerCase();
                const d = (u && u.data && typeof u.data === 'object') ? u.data : {};
                return k !== ADMIN_USERNAME && !d.disabled;
            });

            const entries = rawUsers.map(u => {
                const d = (u && u.data && typeof u.data === 'object') ? u.data : {};
                const words = Array.isArray(d.words) ? d.words : [];
                const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
                const wordAttempts = words.reduce((acc, w) => acc + (w.correct_count || 0) + (w.wrong_count || 0), 0);
                const wordCorrect = words.reduce((acc, w) => acc + (w.correct_count || 0), 0);
                const masteredSet = new Set(words.filter(w => w.mastered).map(w => String(w.word || '').toLowerCase()));

                const vr = Math.max(Number(st.vocab_reviewed || 0), wordAttempts);
                const vc = Math.max(Number(st.vocab_correct || 0), wordCorrect);
                const gc = Number(st.grammar_completed || 0);
                const gok = Number(st.grammar_correct || 0);
                const gUniq = Array.isArray(st.grammar_unique_ids) ? st.grammar_unique_ids.length : 0;
                const totalAtt = vr + gc;
                const totalOk = vc + gok;
                const accPct = totalAtt > 0 ? Math.round((totalOk / totalAtt) * 100) : 0;
                const score = vr * 2 + vc + gc * 3 + gok * 2 + masteredSet.size * 4;

                return {
                    username: u.display_name || u.username || 'Student',
                    is_me: String(u.username || '').toLowerCase() === me,
                    vocab_reviewed: vr,
                    vocab_correct: vc,
                    vocab_mastered: masteredSet.size,
                    grammar_completed: gc,
                    grammar_correct: gok,
                    grammar_unique: gUniq,
                    accuracy_pct: accPct,
                    total_score: score,
                    last_active_at: st.last_active_at || u.updated_at || ''
                };
            });

            if (sortKey === 'vocab') {
                entries.sort((a, b) => (b.vocab_reviewed - a.vocab_reviewed) || (b.vocab_mastered - a.vocab_mastered) || (b.total_score - a.total_score));
            } else if (sortKey === 'grammar') {
                entries.sort((a, b) => (b.grammar_completed - a.grammar_completed) || (b.grammar_unique - a.grammar_unique) || (b.total_score - a.total_score));
            } else {
                entries.sort((a, b) => (b.total_score - a.total_score) || ((b.vocab_reviewed + b.grammar_completed) - (a.vocab_reviewed + a.grammar_completed)));
            }

            let myRank = null;
            entries.forEach((item, idx) => {
                item.rank = idx + 1;
                if (item.is_me) myRank = item;
            });

            const capped = entries.slice(0, 360);
            const claims = decodeEdgeClaims();
            const isStaff = me === ADMIN_USERNAME || Boolean(claims && (claims.is_admin || claims.is_teacher || claims.role === 'teacher'));
            let visible = capped;
            if (!isStaff) {
                visible = capped.slice(0, 3);
                if (myRank && myRank.rank > 3) visible.push(myRank);
            }
            return {
                success: true,
                sort: sortKey,
                scope: 'school',
                class_name: '',
                total_students: capped.length,
                student_top3_only: !isStaff,
                my_rank: myRank,
                entries: visible
            };
        }
    },
    student: {
        async getAnnouncements() {
            if (getEdgeUrl() && getEdgeToken()) {
                return await edgeFetch('/student/announcements', { method: 'GET' });
            }
            return { success: true, class_id: null, class_name: '', teacher_username: '', announcements: [] };
        }
    },
    teacher: {
        async overview(classId = null) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await edgeFetch(`/teacher/overview${q}`, { method: 'GET' });
        },
        async leaderboard(classId = null, sortBy = 'total') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            const params = new URLSearchParams({ sort: sortBy });
            if (classId) params.set('class_id', String(classId));
            return await edgeFetch(`/teacher/leaderboard?${params.toString()}`, { method: 'GET' });
        },
        async studentAction(targetId, action, newPassword = '') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/student_action', {
                method: 'POST',
                body: JSON.stringify({ target_id: targetId, action, new_password: newPassword })
            });
        },
        async getAnnouncements(classId = null) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await edgeFetch(`/teacher/announcements${q}`, { method: 'GET' });
        },
        async createAnnouncement(classId, title, content, dueNote = '') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/announcements', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, title, content, due_note: dueNote })
            });
        },
        async deleteAnnouncement(annId) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch(`/teacher/announcements/${encodeURIComponent(annId)}`, { method: 'DELETE' });
        },
        async getStudentTracking(username) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch(`/teacher/student_tracking?username=${encodeURIComponent(username)}`, { method: 'GET' });
        },
        async getStudentPool(classId = null) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await edgeFetch(`/teacher/student_pool${q}`, { method: 'GET' });
        },
        async claimStudent(classId, studentId) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/claim_student', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, student_id: studentId })
            });
        },
        async releaseStudent(studentId) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/release_student', {
                method: 'POST',
                body: JSON.stringify({ student_id: studentId })
            });
        },
        async createTransferRequest(classId, studentId, reason) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/transfer_requests', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, student_id: studentId, reason })
            });
        },
        async respondTransferRequest(requestId, studentId, decision, responseNote = '') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/transfer_requests/respond', {
                method: 'POST',
                body: JSON.stringify({ request_id: requestId, student_id: studentId, decision, response_note: responseNote })
            });
        },
        async cancelTransferRequest(requestId, studentId) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录教师账号');
            return await edgeFetch('/teacher/transfer_requests/cancel', {
                method: 'POST',
                body: JSON.stringify({ request_id: requestId, student_id: studentId })
            });
        }
    },
    admin: {
        async _fetchAllCloudUsers() {
            const map = new Map();
            if (getCloudConfig()) {
                try {
                    const rows = await supabaseFetch('ec_users?select=username,display_name,email,data,updated_at&limit=300', { method: 'GET' });
                    if (Array.isArray(rows)) {
                        for (const r of rows) {
                            const k = String(r.username || '').toLowerCase();
                            if (k) map.set(k, r);
                        }
                    }
                } catch (e) {}
            }
            const locals = loadLocalAccounts();
            for (const k of Object.keys(locals)) {
                if (!map.has(k)) {
                    map.set(k, {
                        username: k,
                        display_name: locals[k].username || k,
                        email: locals[k].email || '',
                        data: locals[k].data || cloneSeedData(),
                        updated_at: ''
                    });
                }
            }
            return map;
        },
        async _saveStudentRow(unameKey, newData, newPwHash = null) {
            const k = String(unameKey || '').toLowerCase();
            const locals = loadLocalAccounts();
            if (locals[k]) {
                locals[k].data = newData;
                if (newPwHash) locals[k].password_hash = newPwHash;
                saveLocalAccounts(locals);
            }
            if (getCloudConfig()) {
                const payload = { data: newData, updated_at: new Date().toISOString() };
                if (newPwHash) payload.password_hash = newPwHash;
                await supabaseFetch(`ec_users?username=eq.${encodeURIComponent(k)}`, {
                    method: 'PATCH',
                    headers: { 'Prefer': 'return=minimal' },
                    body: JSON.stringify(payload)
                });
            }
        },
        async _broadcastToStudents(name, description, wordItems) {
            if (getEdgeUrl() && getEdgeToken()) {
                const res = await edgeFetch('/admin/wordbanks/broadcast', {
                    method: 'POST',
                    body: JSON.stringify({ name, description, words: wordItems || [] })
                });
                return Number(res.pushed_students || 0);
            }
            const map = await this._fetchAllCloudUsers();
            let count = 0;
            for (const [k, row] of map.entries()) {
                if (k === ADMIN_USERNAME) continue;
                const d = (row.data && typeof row.data === 'object') ? JSON.parse(JSON.stringify(row.data)) : cloneSeedData();
                if (!Array.isArray(d.lists)) d.lists = [];
                if (!Array.isArray(d.words)) d.words = [];
                let target = d.lists.find(l => String(l.name || '').toLowerCase() === name.toLowerCase());
                if (!target) {
                    target = { id: nextId(d.lists), name, description, sort_order: d.lists.length + 1 };
                    d.lists.push(target);
                } else if (description) {
                    target.description = description;
                }
                const existingW = new Set(d.words.filter(w => w.list_id === target.id).map(w => String(w.word || '').toLowerCase()));
                for (const item of (wordItems || [])) {
                    const wl = String(item.word || '').toLowerCase();
                    if (!wl || existingW.has(wl)) continue;
                    existingW.add(wl);
                    d.words.push({
                        id: nextId(d.words),
                        list_id: target.id,
                        word: item.word,
                        meaning: item.meaning,
                        phonetic: item.phonetic || '',
                        example_en: item.example_en || '',
                        example_cn: item.example_cn || '',
                        wrong_count: 0,
                        correct_count: 0,
                        mastered: 0
                    });
                }
                await this._saveStudentRow(k, d);
                count++;
            }
            return count;
        },
        async overview() {
            requireAdminSession();
            if (getEdgeUrl() && getEdgeToken()) {
                const res = await edgeFetch('/admin/overview', { method: 'GET' });
                const tpl = loadAdminTemplate();
                return {
                    ...res,
                    summary: {
                        ...(res.summary || {}),
                        template_list_count: tpl.lists.length,
                        template_word_count: tpl.words.length
                    }
                };
            }
            const map = await this._fetchAllCloudUsers();
            const accounts = [];
            let totalVocab = 0;
            let totalGrammar = 0;
            let studentCount = 0;

            for (const [k, u] of map.entries()) {
                const isAdm = (k === ADMIN_USERNAME);
                const d = (u.data && typeof u.data === 'object') ? u.data : {};
                const lists = Array.isArray(d.lists) ? d.lists : [];
                const words = Array.isArray(d.words) ? d.words : [];
                const st = (d.stats && typeof d.stats === 'object') ? d.stats : {};
                const wordAttempts = words.reduce((a, w) => a + (w.correct_count || 0) + (w.wrong_count || 0), 0);
                const wordCorrect = words.reduce((a, w) => a + (w.correct_count || 0), 0);
                const masteredSet = new Set(words.filter(w => w.mastered).map(w => String(w.word || '').toLowerCase()));
                const vr = Math.max(Number(st.vocab_reviewed || 0), wordAttempts);
                const vc = Math.max(Number(st.vocab_correct || 0), wordCorrect);
                const gc = Number(st.grammar_completed || 0);
                const gok = Number(st.grammar_correct || 0);
                const tot = vr + gc;
                const acc = tot > 0 ? Math.round(((vc + gok) / tot) * 100) : 0;
                const score = vr * 2 + vc + gc * 3 + gok * 2 + masteredSet.size * 4;
                if (!isAdm) {
                    studentCount++;
                    totalVocab += vr;
                    totalGrammar += gc;
                }
                accounts.push({
                    id: k,
                    username: u.display_name || u.username || k,
                    email: maskEmailClient(u.email || ''),
                    is_admin: isAdm,
                    is_disabled: Boolean(d.disabled),
                    last_active_at: st.last_active_at || u.updated_at || '',
                    last_login_at: (d.last_login && d.last_login.at) || '',
                    last_login_ip: (d.last_login && d.last_login.ip) || '',
                    last_login_device: (d.last_login && d.last_login.device) || '',
                    vocab_reviewed: vr,
                    vocab_correct: vc,
                    vocab_mastered: masteredSet.size,
                    grammar_completed: gc,
                    grammar_correct: gok,
                    accuracy_pct: acc,
                    total_score: score,
                    list_count: lists.length,
                    word_count: words.length
                });
            }
            accounts.sort((a, b) => (b.is_admin - a.is_admin) || (b.total_score - a.total_score));
            const tpl = loadAdminTemplate();
            return {
                success: true,
                summary: {
                    student_count: studentCount,
                    total_vocab_reviewed: totalVocab,
                    total_grammar_completed: totalGrammar,
                    template_list_count: tpl.lists.length,
                    template_word_count: tpl.words.length
                },
                accounts
            };
        },
        async getLoginLogs(username = '', limit = 150) {
            requireAdminSession();
            if (getEdgeUrl() && getEdgeToken()) {
                const params = new URLSearchParams();
                if (username) params.set('username', username);
                if (limit) params.set('limit', String(limit));
                return await edgeFetch(`/admin/login_logs?${params.toString()}`, { method: 'GET' });
            }
            const map = await this._fetchAllCloudUsers();
            const q = String(username || '').trim().toLowerCase();
            const logs = [];
            for (const [k, u] of map.entries()) {
                const display = u.display_name || u.username || k;
                if (q && !display.toLowerCase().includes(q) && !k.includes(q)) continue;
                const hist = Array.isArray(u.data?.login_history) ? u.data.login_history : [];
                hist.forEach((h, idx) => {
                    logs.push({
                        id: `${k}-${idx}`,
                        username: display,
                        event_type: h.event_type || 'login',
                        ip_address: h.ip_address || '',
                        device_label: h.device_label || 'Unknown Device',
                        user_agent: h.user_agent || '',
                        success: h.success !== false,
                        created_at: h.created_at || ''
                    });
                });
            }
            logs.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
            return { success: true, logs: logs.slice(0, limit) };
        },
        async resetPassword(userId, newPassword) {
            requireAdminSession();
            if (getEdgeUrl() && getEdgeToken()) {
                return await edgeFetch('/admin/user_action', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'reset_password', target_username: userId, new_password: newPassword })
                });
            }
            const np = String(newPassword || '').trim();
            if (np.length < 4) throw new Error('新密码至少需要 4 个字符');
            const k = String(userId).toLowerCase();
            if (k === ADMIN_USERNAME) throw new Error('管理员密码请在服务端环境变量中修改');
            const map = await this._fetchAllCloudUsers();
            const row = map.get(k);
            if (!row) throw new Error('目标账号不存在');
            const pwHash = await hashPassword(k, np);
            await this._saveStudentRow(k, row.data || cloneSeedData(), pwHash);
            return { success: true, message: '密码已重置' };
        },
        async toggleStatus(userId) {
            requireAdminSession();
            if (getEdgeUrl() && getEdgeToken()) {
                return await edgeFetch('/admin/user_action', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'toggle_status', target_username: userId })
                });
            }
            const k = String(userId).toLowerCase();
            if (k === ADMIN_USERNAME) throw new Error('不能停用管理员账号');
            const map = await this._fetchAllCloudUsers();
            const row = map.get(k);
            if (!row) throw new Error('目标账号不存在');
            const d = (row.data && typeof row.data === 'object') ? JSON.parse(JSON.stringify(row.data)) : cloneSeedData();
            d.disabled = !d.disabled;
            await this._saveStudentRow(k, d);
            return { success: true, is_disabled: d.disabled, message: d.disabled ? '账号已停用' : '账号已恢复启用' };
        },
        async resetStats(userId) {
            requireAdminSession();
            if (getEdgeUrl() && getEdgeToken()) {
                return await edgeFetch('/admin/user_action', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'reset_stats', target_username: userId })
                });
            }
            const k = String(userId).toLowerCase();
            const map = await this._fetchAllCloudUsers();
            const row = map.get(k);
            if (!row) throw new Error('目标账号不存在');
            const d = (row.data && typeof row.data === 'object') ? JSON.parse(JSON.stringify(row.data)) : cloneSeedData();
            d.stats = { vocab_reviewed: 0, vocab_correct: 0, grammar_completed: 0, grammar_correct: 0, grammar_unique_ids: [] };
            if (Array.isArray(d.words)) {
                d.words.forEach(w => { w.correct_count = 0; w.wrong_count = 0; w.mastered = 0; });
            }
            await this._saveStudentRow(k, d);
            return { success: true, message: '该同学的刷题统计已清零' };
        },
        async deleteUser(userId) {
            requireAdminSession();
            if (getEdgeUrl() && getEdgeToken()) {
                return await edgeFetch('/admin/user_action', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'delete_user', target_username: userId })
                });
            }
            const k = String(userId).toLowerCase();
            if (k === ADMIN_USERNAME) throw new Error('不能删除管理员账号');
            const locals = loadLocalAccounts();
            delete locals[k];
            saveLocalAccounts(locals);
            if (getCloudConfig()) {
                await supabaseFetch(`ec_users?username=eq.${encodeURIComponent(k)}`, {
                    method: 'DELETE',
                    headers: { 'Prefer': 'return=minimal' }
                });
            }
            return { success: true, message: '账号已永久删除' };
        },
        async getWordbanks(scope = 'template') {
            requireAdminSession();
            let d;
            if (scope === 'template') {
                d = loadAdminTemplate();
                ensureMissingSeedLists(d);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    const res = await edgeFetch(`/admin/user_wordbanks?username=${encodeURIComponent(k)}`, { method: 'GET' });
                    d = { lists: res.lists || [], words: res.words || [] };
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    d = (row.data && typeof row.data === 'object') ? row.data : cloneSeedData();
                }
            } else {
                throw new Error('无效的词库范围');
            }
            const counts = {};
            (d.words || []).forEach(w => { counts[w.list_id] = (counts[w.list_id] || 0) + 1; });
            const lists = (d.lists || []).map(l => ({
                id: l.id,
                name: l.name,
                description: l.description || '',
                word_count: counts[l.id] || 0
            }));
            return { success: true, scope, lists };
        },
        async createWordbank(scope, name, description, batchText, pushToAll) {
            requireAdminSession();
            name = String(name || '').trim();
            description = String(description || '').trim();
            if (!name) throw new Error('词库单元名称不能为空');
            const wordItems = parseAdminBatchText(batchText);

            if (scope === 'template') {
                const tpl = loadAdminTemplate();
                ensureMissingSeedLists(tpl);
                const newLid = nextId(tpl.lists);
                tpl.lists.push({ id: newLid, name, description, sort_order: tpl.lists.length + 1 });
                for (const item of wordItems) {
                    tpl.words.push({ id: nextId(tpl.words), list_id: newLid, ...item });
                }
                saveAdminTemplate(tpl);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    await edgeFetch('/admin/user_wordbank_action', {
                        method: 'POST',
                        body: JSON.stringify({ action: 'create_bank', target_username: k, name, description, words: wordItems })
                    });
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    const d = (row.data && typeof row.data === 'object') ? JSON.parse(JSON.stringify(row.data)) : cloneSeedData();
                    const newLid = nextId(d.lists);
                    d.lists.push({ id: newLid, name, description, sort_order: d.lists.length + 1 });
                    for (const item of wordItems) {
                        d.words.push({ id: nextId(d.words), list_id: newLid, ...item, wrong_count: 0, correct_count: 0, mastered: 0 });
                    }
                    await this._saveStudentRow(k, d);
                }
            }

            let pushed = 0;
            if (pushToAll) {
                pushed = await this._broadcastToStudents(name, description, wordItems);
            }
            return {
                success: true,
                pushed_students: pushed,
                message: `词库单元「${name}」已创建（含 ${wordItems.length} 词）` + (pushed > 0 ? `，并已同步给 ${pushed} 位学生！` : '')
            };
        },
        async deleteWordbank(scope, listId) {
            requireAdminSession();
            const lid = Number(listId);
            if (scope === 'template') {
                const tpl = loadAdminTemplate();
                ensureMissingSeedLists(tpl);
                tpl.lists = tpl.lists.filter(l => Number(l.id) !== lid);
                tpl.words = tpl.words.filter(w => Number(w.list_id) !== lid);
                saveAdminTemplate(tpl);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    await edgeFetch('/admin/user_wordbank_action', {
                        method: 'POST',
                        body: JSON.stringify({ action: 'delete_bank', target_username: k, list_id: lid })
                    });
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    const d = JSON.parse(JSON.stringify(row.data || cloneSeedData()));
                    d.lists = (d.lists || []).filter(l => Number(l.id) !== lid);
                    d.words = (d.words || []).filter(w => Number(w.list_id) !== lid);
                    await this._saveStudentRow(k, d);
                }
            }
            return { success: true, message: '词库单元已删除' };
        },
        async getBankWords(scope, listId) {
            requireAdminSession();
            const lid = Number(listId);
            let d;
            if (scope === 'template') {
                d = loadAdminTemplate();
                ensureMissingSeedLists(d);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    const res = await edgeFetch(`/admin/user_wordbanks?username=${encodeURIComponent(k)}`, { method: 'GET' });
                    d = { lists: res.lists || [], words: res.words || [] };
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    d = row.data || cloneSeedData();
                }
            }
            return { success: true, words: (d.words || []).filter(w => Number(w.list_id) === lid) };
        },
        async addBankWords(scope, listId, batchText, syncAll = false) {
            requireAdminSession();
            const lid = Number(listId);
            const items = parseAdminBatchText(batchText);
            if (!items.length) throw new Error('未解析到有效词汇，请使用「单词 | 释义」格式');
            let listName = '';
            let listDesc = '';

            if (scope === 'template') {
                const tpl = loadAdminTemplate();
                ensureMissingSeedLists(tpl);
                const target = tpl.lists.find(l => Number(l.id) === lid);
                if (!target) throw new Error('模板词库单元不存在');
                listName = target.name;
                listDesc = target.description || '';
                for (const item of items) {
                    tpl.words.push({ id: nextId(tpl.words), list_id: lid, ...item });
                }
                saveAdminTemplate(tpl);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    const res = await edgeFetch('/admin/user_wordbank_action', {
                        method: 'POST',
                        body: JSON.stringify({ action: 'add_words', target_username: k, list_id: lid, words: items })
                    });
                    listName = res.list_name || '';
                    listDesc = res.list_description || '';
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    const d = JSON.parse(JSON.stringify(row.data || cloneSeedData()));
                    const target = (d.lists || []).find(l => Number(l.id) === lid);
                    if (target) { listName = target.name; listDesc = target.description || ''; }
                    for (const item of items) {
                        d.words.push({ id: nextId(d.words), list_id: lid, ...item, wrong_count: 0, correct_count: 0, mastered: 0 });
                    }
                    await this._saveStudentRow(k, d);
                }
            }

            let pushed = 0;
            if (syncAll && listName) {
                pushed = await this._broadcastToStudents(listName, listDesc, items);
            }
            return {
                success: true,
                added: items.length,
                pushed_students: pushed,
                message: `已录入 ${items.length} 个词汇` + (pushed > 0 ? `，并同步下发给 ${pushed} 位学生` : '')
            };
        },
        async deleteBankWord(scope, listId, wordId) {
            requireAdminSession();
            const wid = Number(wordId);
            if (scope === 'template') {
                const tpl = loadAdminTemplate();
                ensureMissingSeedLists(tpl);
                tpl.words = tpl.words.filter(w => Number(w.id) !== wid);
                saveAdminTemplate(tpl);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    await edgeFetch('/admin/user_wordbank_action', {
                        method: 'POST',
                        body: JSON.stringify({ action: 'delete_word', target_username: k, list_id: Number(listId), word_id: wid })
                    });
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    const d = JSON.parse(JSON.stringify(row.data || cloneSeedData()));
                    d.words = (d.words || []).filter(w => Number(w.id) !== wid);
                    await this._saveStudentRow(k, d);
                }
            }
            return { success: true, message: '词汇已移除' };
        },
        async broadcastBank(scope, listId) {
            requireAdminSession();
            const lid = Number(listId);
            let d;
            if (scope === 'template') {
                d = loadAdminTemplate();
                ensureMissingSeedLists(d);
            } else if (scope.startsWith('user:')) {
                const k = scope.slice(5).toLowerCase();
                if (getEdgeUrl() && getEdgeToken()) {
                    const res = await edgeFetch(`/admin/user_wordbanks?username=${encodeURIComponent(k)}`, { method: 'GET' });
                    d = { lists: res.lists || [], words: res.words || [] };
                } else {
                    const map = await this._fetchAllCloudUsers();
                    const row = map.get(k);
                    if (!row) throw new Error('目标账号不存在');
                    d = row.data || cloneSeedData();
                }
            }
            const target = (d.lists || []).find(l => Number(l.id) === lid);
            if (!target) throw new Error('词库单元不存在');
            const words = (d.words || []).filter(w => Number(w.list_id) === lid);
            const pushed = await this._broadcastToStudents(target.name, target.description || '', words);
            return { success: true, pushed_students: pushed, message: `已将该词库单元推送同步至全校 ${pushed} 位学生账号！` };
        },
        async getClasses() {
            requireAdminSession();
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('班级与教师分组需连接服务端 API');
            return await edgeFetch('/admin/classes', { method: 'GET' });
        },
        async createClass(name, teacherId = null) {
            requireAdminSession();
            return await edgeFetch('/admin/classes', {
                method: 'POST',
                body: JSON.stringify({ name, teacher_id: teacherId || null })
            });
        },
        async renameClass(classId, name) {
            requireAdminSession();
            return await edgeFetch('/admin/classes/rename', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, name })
            });
        },
        async assignTeacher(classId, teacherId = null) {
            requireAdminSession();
            return await edgeFetch('/admin/classes/assign_teacher', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, teacher_id: teacherId || null })
            });
        },
        async deleteClass(classId) {
            requireAdminSession();
            return await edgeFetch(`/admin/classes/${encodeURIComponent(classId)}`, { method: 'DELETE' });
        },
        async assignStudent(studentId, classId = null) {
            requireAdminSession();
            return await edgeFetch('/admin/classes/assign_student', {
                method: 'POST',
                body: JSON.stringify({ student_id: studentId, class_id: classId || null })
            });
        },
        async createTeacher(username, password, classId = null) {
            requireAdminSession();
            return await edgeFetch('/admin/teachers', {
                method: 'POST',
                body: JSON.stringify({ username, password, class_id: classId || null })
            });
        },
        async getStudentTracking(username) {
            requireAdminSession();
            return await edgeFetch(`/admin/student_tracking?username=${encodeURIComponent(username)}`, { method: 'GET' });
        },
        async getSecurity() {
            requireAdminSession();
            return await edgeFetch('/admin/security', { method: 'GET' });
        },
        async updateSecurityPolicy(payload) {
            requireAdminSession();
            return await edgeFetch('/admin/security/policy', {
                method: 'POST',
                body: JSON.stringify(payload || {})
            });
        },
        async blockIp(ip, reason = '管理员手动封禁') {
            requireAdminSession();
            return await edgeFetch('/admin/security/block_ip', {
                method: 'POST',
                body: JSON.stringify({ ip, reason })
            });
        },
        async unblockIp(ip) {
            requireAdminSession();
            return await edgeFetch('/admin/security/unblock_ip', {
                method: 'POST',
                body: JSON.stringify({ ip })
            });
        }
    },
    tracking: {
        async recordQuestion(entry) {
            try {
                const store = loadUserStore();
                const nowIso = new Date().toISOString();
                const isCorrect = Boolean(entry?.is_correct);
                const cleanItem = {
                    type: entry?.type || 'vocab',
                    word: String(entry?.word || '').slice(0, 120),
                    meaning: String(entry?.meaning || '').slice(0, 200),
                    prompt: String(entry?.prompt || '').slice(0, 320),
                    chosen: String(entry?.chosen || '').slice(0, 200),
                    correct: String(entry?.correct || '').slice(0, 200),
                    is_correct: isCorrect,
                    diagnosis: String(entry?.diagnosis || '').slice(0, 260),
                    mode: String(entry?.mode || '').slice(0, 80),
                    created_at: nowIso
                };
                if (!Array.isArray(store.question_logs)) store.question_logs = [];
                store.question_logs.unshift(cleanItem);
                if (store.question_logs.length > 500) {
                    store.question_logs = store.question_logs.slice(0, 500);
                }
                if (!isCorrect) {
                    if (!Array.isArray(store.wrong_questions)) store.wrong_questions = [];
                    store.wrong_questions.unshift({
                        type: cleanItem.type,
                        word: cleanItem.word,
                        meaning: cleanItem.meaning,
                        prompt: cleanItem.prompt,
                        chosen: cleanItem.chosen,
                        correct: cleanItem.correct,
                        diagnosis: cleanItem.diagnosis,
                        mode: cleanItem.mode,
                        created_at: nowIso
                    });
                    if (store.wrong_questions.length > 250) {
                        store.wrong_questions = store.wrong_questions.slice(0, 250);
                    }
                }
                await saveUserStore(store);
                if (window.ActivityTracker && typeof ActivityTracker.noteReviewedWord === 'function' && cleanItem.word) {
                    ActivityTracker.noteReviewedWord(cleanItem.word, cleanItem.meaning || cleanItem.correct || '', cleanItem.type);
                }
                return { success: true };
            } catch (e) {
                return { success: false };
            }
        },
        async recordWrong(entry) {
            return await API.tracking.recordQuestion({ ...(entry || {}), is_correct: false });
        },
        async recordSession(payload) {
            if (getEdgeUrl() && getEdgeToken()) {
                // Serialize after any in-flight /sync/store so /student/activity can NEVER overwrite fresh quiz answers!
                await waitForPendingCloudSync();
                return await edgeFetch('/student/activity', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
            }
            return { success: true };
        },
        async submitAntiAddiction(payload) {
            if (getEdgeUrl() && getEdgeToken()) {
                await waitForPendingCloudSync();
                return await edgeFetch('/student/anti_addiction', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
            }
            const passed = String(payload?.action || '') === 'pass' && (Number(payload?.score || 0) / Math.max(1, Number(payload?.total || 10))) >= 0.6;
            if (passed) return { success: true, banned: false };
            const banUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();
            return { success: true, banned: true, ban_until: banUntil, remaining_seconds: 600 };
        },
        async getReviewCheckPool() {
            try {
                const store = loadUserStore();
                const allWords = Array.isArray(store.words) ? store.words : [];
                const qLogs = Array.isArray(store.question_logs) ? store.question_logs : [];
                return { words: allWords, question_logs: qLogs };
            } catch (e) {
                return { words: [], question_logs: [] };
            }
        },
        recordSessionKeepalive(payload) {
            const base = getEdgeUrl();
            const tok = getEdgeToken();
            if (!base || !tok) return;
            try {
                fetch(`${base}/student/activity`, {
                    method: 'POST',
                    keepalive: true,
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${tok}`
                    },
                    body: JSON.stringify(payload || {})
                }).catch(() => {});
            } catch (e) {}
        }
    },
    hub: {
        async listFiles(classId = null) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await edgeFetch(`/hub/files${q}`, { method: 'GET' });
        },
        async uploadFile({ file, title = '', description = '', target_scope = 'class', class_id = '' }) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            const fd = new FormData();
            fd.append('file', file);
            fd.append('title', title);
            fd.append('description', description);
            fd.append('target_scope', target_scope);
            if (class_id !== null && class_id !== undefined && String(class_id) !== '') {
                fd.append('class_id', String(class_id));
            }
            return await edgeFetch('/hub/files', {
                method: 'POST',
                body: fd
            });
        },
        async downloadFile(fileId, filename = 'download') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            const res = await edgeFetch(`/hub/files/${encodeURIComponent(fileId)}/download`, { method: 'GET' });
            if (!res || !res.download_url) throw new Error('获取下载链接失败');
            const a = document.createElement('a');
            a.href = res.download_url;
            a.download = res.filename || filename || 'download';
            a.target = '_blank';
            a.rel = 'noopener';
            document.body.appendChild(a);
            a.click();
            a.remove();
            return { success: true };
        },
        async deleteFile(fileId) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            return await edgeFetch(`/hub/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
        },
        async listMessages() {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            return await edgeFetch('/hub/messages', { method: 'GET' });
        },
        async sendMessage({ recipient_type, recipient_id, subject = '', content }) {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            return await edgeFetch('/hub/messages', {
                method: 'POST',
                body: JSON.stringify({ recipient_type, recipient_id, subject, content })
            });
        },
        async replyMessage(msgId, content, studentId = '') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            return await edgeFetch(`/hub/messages/${encodeURIComponent(msgId)}/reply`, {
                method: 'POST',
                body: JSON.stringify({ content, student_id: studentId })
            });
        },
        async deleteMessage(msgId, studentId = '') {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请通过云端服务端登录账号');
            const q = studentId ? `?student_id=${encodeURIComponent(studentId)}` : '';
            return await edgeFetch(`/hub/messages/${encodeURIComponent(msgId)}${q}`, { method: 'DELETE' });
        }
    },
    g8hw: {
        async bootstrap() {
            if (!getEdgeUrl() || !getEdgeToken()) throw new Error('请先登录授权账号');
            return await edgeFetch('/g8hw/bootstrap', { method: 'GET' });
        },
        async getAdminAccounts() {
            return await edgeFetch('/g8hw/admin/accounts', { method: 'GET' });
        },
        async saveClass(payload) {
            return await edgeFetch('/g8hw/admin/classes', { method: 'POST', body: JSON.stringify(payload) });
        },
        async deleteClass(id) {
            return await edgeFetch(`/g8hw/admin/classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
        },
        async createTeacher(payload) {
            return await edgeFetch('/g8hw/admin/teachers', { method: 'POST', body: JSON.stringify(payload) });
        },
        async updateTeacher(id, payload) {
            return await edgeFetch(`/g8hw/admin/teachers/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) });
        },
        async importStudents(students) {
            return await edgeFetch('/g8hw/admin/students/import', { method: 'POST', body: JSON.stringify({ students }) });
        },
        async deleteUser(id) {
            return await edgeFetch(`/g8hw/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
        },
        async listAssignments() {
            return await edgeFetch('/g8hw/assignments', { method: 'GET' });
        },
        async getAssignment(id) {
            return await edgeFetch(`/g8hw/assignments/${encodeURIComponent(id)}`, { method: 'GET' });
        },
        async createAssignment(payload) {
            return await edgeFetch('/g8hw/assignments', { method: 'POST', body: JSON.stringify(payload) });
        },
        async updateAssignment(id, payload) {
            return await edgeFetch(`/g8hw/assignments/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) });
        },
        async deleteAssignment(id) {
            return await edgeFetch(`/g8hw/assignments/${encodeURIComponent(id)}`, { method: 'DELETE' });
        },
        async saveProgress(id, answers) {
            return await edgeFetch(`/g8hw/assignments/${encodeURIComponent(id)}/save`, { method: 'POST', body: JSON.stringify({ answers }) });
        },
        async submitAssignment(id, answers) {
            return await edgeFetch(`/g8hw/assignments/${encodeURIComponent(id)}/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
        },
        async getTeacherAnalytics(classId = '', assignmentId = '') {
            const params = new URLSearchParams();
            if (classId) params.set('class_id', String(classId));
            if (assignmentId) params.set('assignment_id', String(assignmentId));
            const qs = params.toString() ? `?${params.toString()}` : '';
            return await edgeFetch(`/g8hw/teacher/analytics${qs}`, { method: 'GET' });
        }
    }
};

window.API = API;
window.sounds = sounds;
window.showToast = showToast;
