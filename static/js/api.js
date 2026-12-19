// RESTful API Client & Sound Engine

const API_BASE = '/api';

function getCsrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)ec_csrf_token=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

async function fetchJson(endpoint, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const isForm = (typeof FormData !== 'undefined') && (options.body instanceof FormData);
    const defaultHeaders = {
        'Accept': 'application/json'
    };
    if (!isForm) {
        defaultHeaders['Content-Type'] = 'application/json';
    }
    if (method !== 'GET' && method !== 'HEAD') {
        const csrf = getCsrfToken();
        if (csrf) defaultHeaders['X-CSRF-Token'] = csrf;
    }

    options.headers = {
        ...defaultHeaders,
        ...(options.headers || {})
    };
    options.credentials = 'same-origin';

    const response = await fetch(`${API_BASE}${endpoint}`, options);
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
        if (data && data.neon_easter_egg && window.NeonShield) {
            NeonShield.handleServerPayload(data);
        }
        if (data && data.anti_addiction_banned && data.ban_until) {
            try { localStorage.setItem('ec_aa_ban_until_v1', String(data.ban_until)); } catch (e) {}
            if (window.ActivityTracker && typeof ActivityTracker.renderLoginCooldownBanner === 'function') {
                ActivityTracker.renderLoginCooldownBanner();
            }
        }
        if ((response.status === 401 || (response.status === 403 && data.anti_addiction_banned)) && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/register')) {
            if (typeof window.forceSessionLogout === 'function') {
                window.forceSessionLogout(data.error || '账号登录状态已失效或已被管理员停用');
            }
        }
        throw new Error(data.error || `请求失败 (${response.status})`);
    }

    return data;
}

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

const API = {
    auth: {
        async status(opts = {}) {
            if (!opts.light && window.__EC_PREFETCH_AUTH__) {
                const pf = window.__EC_PREFETCH_AUTH__;
                window.__EC_PREFETCH_AUTH__ = null;
                try {
                    const pre = await pf;
                    if (pre && pre.ok && pre.data) return pre.data;
                } catch (e) {}
            }
            return await fetchJson('/auth/status');
        },
        async login(username, password) {
            return await fetchJson('/auth/login', {
                method: 'POST',
                body: JSON.stringify({ username, password })
            });
        },
        async regPolicy() {
            try {
                return await fetchJson('/auth/reg_policy');
            } catch (e) {
                return { success: true, registration_locked: false, invite_required: false };
            }
        },
        async register(username, password, email = '', inviteCode = '') {
            return await fetchJson('/auth/register', {
                method: 'POST',
                body: JSON.stringify({ username, password, email, invite_code: inviteCode })
            });
        },
        async logout() {
            return await fetchJson('/auth/logout', { method: 'POST' });
        }
    },
    vocab: {
        async getLists() {
            return await fetchJson('/lists');
        },
        async createList(name, description) {
            return await fetchJson('/lists', {
                method: 'POST',
                body: JSON.stringify({ name, description })
            });
        },
        async deleteList(listId) {
            return await fetchJson(`/lists/${listId}`, { method: 'DELETE' });
        },
        async getWords(listId) {
            return await fetchJson(`/lists/${listId}/words`);
        },
        async addWord(listId, data) {
            return await fetchJson(`/lists/${listId}/words`, {
                method: 'POST',
                body: JSON.stringify(data)
            });
        },
        async batchAddWords(listId, text) {
            return await fetchJson(`/lists/${listId}/words/batch`, {
                method: 'POST',
                body: JSON.stringify({ text })
            });
        },
        async deleteWord(wordId) {
            return await fetchJson(`/words/${wordId}`, { method: 'DELETE' });
        }
    },
    quiz: {
        async start(listId) {
            return await fetchJson('/quiz/start', {
                method: 'POST',
                body: JSON.stringify({ list_id: listId })
            });
        },
        async startCustom(listIds, questionCount = 20, prioritizeWeak = false) {
            return await fetchJson('/quiz/start_custom', {
                method: 'POST',
                body: JSON.stringify({
                    list_ids: listIds,
                    question_count: questionCount,
                    prioritize_weak: Boolean(prioritizeWeak)
                })
            });
        },
        async submitAnswer(wordId, isCorrect, chosenWord, chosenMeaning, context) {
            return await fetchJson('/quiz/submit_answer', {
                method: 'POST',
                body: JSON.stringify({
                    word_id: wordId,
                    is_correct: isCorrect,
                    chosen_word: chosenWord,
                    chosen_meaning: chosenMeaning,
                    context: context
                })
            });
        },
        async roundComplete(roundNumber, mistakes, listId, totalCount) {
            return await fetchJson('/quiz/round_complete', {
                method: 'POST',
                body: JSON.stringify({
                    round_number: roundNumber,
                    mistakes: mistakes,
                    list_id: listId,
                    total_count: totalCount
                })
            });
        },
        async nextRound(roundNumber, mistakeWords, listId) {
            return await fetchJson('/quiz/next_round', {
                method: 'POST',
                body: JSON.stringify({
                    round_number: roundNumber,
                    mistake_words: mistakeWords,
                    list_id: listId
                })
            });
        }
    },
    story: {
        async generate(words, themeId = null) {
            return await fetchJson('/story/generate', {
                method: 'POST',
                body: JSON.stringify({ words, theme_id: themeId })
            });
        }
    },
    grammar: {
        async record(questionId, topicId, isCorrect) {
            return await fetchJson('/grammar/record', {
                method: 'POST',
                body: JSON.stringify({
                    question_id: questionId,
                    topic_id: topicId,
                    is_correct: Boolean(isCorrect)
                })
            });
        }
    },
    stats: {
        async me() {
            return await fetchJson('/stats/me');
        }
    },
    leaderboard: {
        async get(sortBy = 'total', scope = 'school') {
            return await fetchJson(`/leaderboard?sort=${encodeURIComponent(sortBy)}&scope=${encodeURIComponent(scope)}`);
        }
    },
    student: {
        async getAnnouncements() {
            return await fetchJson('/student/announcements');
        }
    },
    teacher: {
        async overview(classId = null) {
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await fetchJson(`/teacher/overview${q}`);
        },
        async leaderboard(classId = null, sortBy = 'total') {
            const params = new URLSearchParams({ sort: sortBy });
            if (classId) params.set('class_id', String(classId));
            return await fetchJson(`/teacher/leaderboard?${params.toString()}`);
        },
        async studentAction(targetId, action, newPassword = '') {
            return await fetchJson('/teacher/student_action', {
                method: 'POST',
                body: JSON.stringify({ target_id: targetId, action, new_password: newPassword })
            });
        },
        async getAnnouncements(classId = null) {
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await fetchJson(`/teacher/announcements${q}`);
        },
        async createAnnouncement(classId, title, content, dueNote = '') {
            return await fetchJson('/teacher/announcements', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, title, content, due_note: dueNote })
            });
        },
        async deleteAnnouncement(annId) {
            return await fetchJson(`/teacher/announcements/${encodeURIComponent(annId)}`, { method: 'DELETE' });
        },
        async getStudentTracking(username) {
            return await fetchJson(`/teacher/student_tracking?username=${encodeURIComponent(username)}`);
        },
        async getStudentPool(classId = null) {
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await fetchJson(`/teacher/student_pool${q}`);
        },
        async claimStudent(classId, studentId) {
            return await fetchJson('/teacher/claim_student', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, student_id: studentId })
            });
        },
        async releaseStudent(studentId) {
            return await fetchJson('/teacher/release_student', {
                method: 'POST',
                body: JSON.stringify({ student_id: studentId })
            });
        },
        async createTransferRequest(classId, studentId, reason) {
            return await fetchJson('/teacher/transfer_requests', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, student_id: studentId, reason })
            });
        },
        async respondTransferRequest(requestId, studentId, decision, responseNote = '') {
            return await fetchJson('/teacher/transfer_requests/respond', {
                method: 'POST',
                body: JSON.stringify({ request_id: requestId, student_id: studentId, decision, response_note: responseNote })
            });
        },
        async cancelTransferRequest(requestId, studentId) {
            return await fetchJson('/teacher/transfer_requests/cancel', {
                method: 'POST',
                body: JSON.stringify({ request_id: requestId, student_id: studentId })
            });
        }
    },
    admin: {
        async overview() {
            return await fetchJson('/admin/overview');
        },
        async getLoginLogs(username = '', limit = 150) {
            const params = new URLSearchParams();
            if (username) params.set('username', username);
            if (limit) params.set('limit', String(limit));
            return await fetchJson(`/admin/login_logs?${params.toString()}`);
        },
        async resetPassword(userId, newPassword) {
            return await fetchJson(`/admin/users/${userId}/reset_password`, {
                method: 'POST',
                body: JSON.stringify({ new_password: newPassword })
            });
        },
        async toggleStatus(userId) {
            return await fetchJson(`/admin/users/${userId}/toggle_status`, { method: 'POST' });
        },
        async resetStats(userId) {
            return await fetchJson(`/admin/users/${userId}/reset_stats`, { method: 'POST' });
        },
        async deleteUser(userId) {
            return await fetchJson(`/admin/users/${userId}`, { method: 'DELETE' });
        },
        async getWordbanks(scope = 'template') {
            return await fetchJson(`/admin/wordbanks?scope=${encodeURIComponent(scope)}`);
        },
        async createWordbank(scope, name, description, batchText, pushToAll) {
            return await fetchJson('/admin/wordbanks', {
                method: 'POST',
                body: JSON.stringify({
                    scope,
                    name,
                    description,
                    batch_text: batchText,
                    push_to_all: Boolean(pushToAll)
                })
            });
        },
        async deleteWordbank(scope, listId) {
            return await fetchJson(`/admin/wordbanks/${listId}?scope=${encodeURIComponent(scope)}`, {
                method: 'DELETE'
            });
        },
        async getBankWords(scope, listId) {
            return await fetchJson(`/admin/wordbanks/${listId}/words?scope=${encodeURIComponent(scope)}`);
        },
        async addBankWords(scope, listId, batchText, syncAll = false) {
            return await fetchJson(`/admin/wordbanks/${listId}/words`, {
                method: 'POST',
                body: JSON.stringify({ scope, batch_text: batchText, sync_all: Boolean(syncAll) })
            });
        },
        async deleteBankWord(scope, listId, wordId) {
            return await fetchJson(`/admin/wordbanks/${listId}/words/${wordId}?scope=${encodeURIComponent(scope)}`, {
                method: 'DELETE'
            });
        },
        async broadcastBank(scope, listId) {
            return await fetchJson(`/admin/wordbanks/${listId}/broadcast`, {
                method: 'POST',
                body: JSON.stringify({ scope })
            });
        },
        async getClasses() {
            return await fetchJson('/admin/classes');
        },
        async createClass(name, teacherId = null) {
            return await fetchJson('/admin/classes', {
                method: 'POST',
                body: JSON.stringify({ name, teacher_id: teacherId || null })
            });
        },
        async renameClass(classId, name) {
            return await fetchJson('/admin/classes/rename', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, name })
            });
        },
        async assignTeacher(classId, teacherId = null) {
            return await fetchJson('/admin/classes/assign_teacher', {
                method: 'POST',
                body: JSON.stringify({ class_id: classId, teacher_id: teacherId || null })
            });
        },
        async deleteClass(classId) {
            return await fetchJson(`/admin/classes/${encodeURIComponent(classId)}`, { method: 'DELETE' });
        },
        async assignStudent(studentId, classId = null) {
            return await fetchJson('/admin/classes/assign_student', {
                method: 'POST',
                body: JSON.stringify({ student_id: studentId, class_id: classId || null })
            });
        },
        async createTeacher(username, password, classId = null) {
            return await fetchJson('/admin/teachers', {
                method: 'POST',
                body: JSON.stringify({ username, password, class_id: classId || null })
            });
        },
        async getStudentTracking(username) {
            return await fetchJson(`/admin/student_tracking?username=${encodeURIComponent(username)}`);
        },
        async getSecurity() {
            return await fetchJson('/admin/security');
        },
        async updateSecurityPolicy(payload) {
            return await fetchJson('/admin/security/policy', {
                method: 'POST',
                body: JSON.stringify(payload || {})
            });
        },
        async blockIp(ip, reason = '管理员手动封禁') {
            return await fetchJson('/admin/security/block_ip', {
                method: 'POST',
                body: JSON.stringify({ ip, reason })
            });
        },
        async unblockIp(ip) {
            return await fetchJson('/admin/security/unblock_ip', {
                method: 'POST',
                body: JSON.stringify({ ip })
            });
        }
    },
    tracking: {
        async recordQuestion(entry) {
            try {
                if (window.ActivityTracker && typeof ActivityTracker.noteReviewedWord === 'function' && entry?.word) {
                    ActivityTracker.noteReviewedWord(entry.word, entry.meaning || entry.correct || '', entry.type || 'vocab');
                }
                return await fetchJson('/student/question_log', {
                    method: 'POST',
                    body: JSON.stringify(entry || {})
                });
            } catch (e) {
                return { success: false };
            }
        },
        async submitAntiAddiction(payload) {
            try {
                return await fetchJson('/student/anti_addiction', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
            } catch (e) {
                return { success: false };
            }
        },
        async getReviewCheckPool() {
            try {
                const listsRes = await API.vocab.getLists();
                const lists = Array.isArray(listsRes?.lists) ? listsRes.lists : [];
                const allWords = [];
                for (const l of lists.slice(0, 8)) {
                    const wr = await API.vocab.getWords(l.id).catch(() => null);
                    if (wr && Array.isArray(wr.words)) allWords.push(...wr.words);
                }
                return { words: allWords, question_logs: [] };
            } catch (e) {
                return { words: [], question_logs: [] };
            }
        },
        async recordWrong(entry) {
            try {
                return await fetchJson('/student/wrong_question', {
                    method: 'POST',
                    body: JSON.stringify(entry || {})
                });
            } catch (e) {
                return { success: false };
            }
        },
        async recordSession(payload) {
            try {
                return await fetchJson('/student/activity', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
            } catch (e) {
                return { success: false };
            }
        },
        recordSessionKeepalive(payload) {
            try {
                fetch(`${API_BASE}/student/activity`, {
                    method: 'POST',
                    keepalive: true,
                    headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': getCsrfToken() },
                    body: JSON.stringify(payload || {})
                }).catch(() => {});
            } catch (e) {}
        }
    },
    hub: {
        async listFiles(classId = null) {
            const q = classId ? `?class_id=${encodeURIComponent(classId)}` : '';
            return await fetchJson(`/hub/files${q}`);
        },
        async uploadFile({ file, title = '', description = '', target_scope = 'class', class_id = '' }) {
            const fd = new FormData();
            fd.append('file', file);
            fd.append('title', title);
            fd.append('description', description);
            fd.append('target_scope', target_scope);
            if (class_id !== null && class_id !== undefined && String(class_id) !== '') {
                fd.append('class_id', String(class_id));
            }
            return await fetchJson('/hub/files', {
                method: 'POST',
                body: fd
            });
        },
        async downloadFile(fileId, filename = 'download') {
            const res = await fetch(`${API_BASE}/hub/files/${encodeURIComponent(fileId)}/download`, {
                method: 'GET',
                credentials: 'same-origin'
            });
            if (!res.ok) {
                const err = await res.json().catch(() => ({}));
                if (err && err.neon_easter_egg && window.NeonShield) {
                    NeonShield.handleServerPayload(err);
                }
                throw new Error(err.error || `下载失败 (${res.status})`);
            }
            const blob = await res.blob();
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename || 'download';
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 5000);
            return { success: true };
        },
        async deleteFile(fileId) {
            return await fetchJson(`/hub/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
        },
        async listMessages() {
            return await fetchJson('/hub/messages');
        },
        async sendMessage({ recipient_type, recipient_id, subject = '', content }) {
            return await fetchJson('/hub/messages', {
                method: 'POST',
                body: JSON.stringify({ recipient_type, recipient_id, subject, content })
            });
        },
        async replyMessage(msgId, content, studentId = '') {
            return await fetchJson(`/hub/messages/${encodeURIComponent(msgId)}/reply`, {
                method: 'POST',
                body: JSON.stringify({ content, student_id: studentId })
            });
        },
        async deleteMessage(msgId, studentId = '') {
            const q = studentId ? `?student_id=${encodeURIComponent(studentId)}` : '';
            return await fetchJson(`/hub/messages/${encodeURIComponent(msgId)}${q}`, { method: 'DELETE' });
        }
    },
    g8hw: {
        async bootstrap() {
            return await fetchJson('/g8hw/bootstrap');
        },
        async getAdminAccounts() {
            return await fetchJson('/g8hw/admin/accounts');
        },
        async saveClass(payload) {
            return await fetchJson('/g8hw/admin/classes', { method: 'POST', body: JSON.stringify(payload) });
        },
        async deleteClass(id) {
            return await fetchJson(`/g8hw/admin/classes/${encodeURIComponent(id)}`, { method: 'DELETE' });
        },
        async createTeacher(payload) {
            return await fetchJson('/g8hw/admin/teachers', { method: 'POST', body: JSON.stringify(payload) });
        },
        async updateTeacher(id, payload) {
            return await fetchJson(`/g8hw/admin/teachers/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) });
        },
        async importStudents(students) {
            return await fetchJson('/g8hw/admin/students/import', { method: 'POST', body: JSON.stringify({ students }) });
        },
        async deleteUser(id) {
            return await fetchJson(`/g8hw/admin/users/${encodeURIComponent(id)}`, { method: 'DELETE' });
        },
        async listAssignments() {
            return await fetchJson('/g8hw/assignments');
        },
        async getAssignment(id) {
            return await fetchJson(`/g8hw/assignments/${encodeURIComponent(id)}`);
        },
        async createAssignment(payload) {
            return await fetchJson('/g8hw/assignments', { method: 'POST', body: JSON.stringify(payload) });
        },
        async updateAssignment(id, payload) {
            return await fetchJson(`/g8hw/assignments/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(payload) });
        },
        async deleteAssignment(id) {
            return await fetchJson(`/g8hw/assignments/${encodeURIComponent(id)}`, { method: 'DELETE' });
        },
        async saveProgress(id, answers) {
            return await fetchJson(`/g8hw/assignments/${encodeURIComponent(id)}/save`, { method: 'POST', body: JSON.stringify({ answers }) });
        },
        async submitAssignment(id, answers) {
            return await fetchJson(`/g8hw/assignments/${encodeURIComponent(id)}/submit`, { method: 'POST', body: JSON.stringify({ answers }) });
        },
        async getTeacherAnalytics(classId = '', assignmentId = '') {
            const params = new URLSearchParams();
            if (classId) params.set('class_id', String(classId));
            if (assignmentId) params.set('assignment_id', String(assignmentId));
            const qs = params.toString() ? `?${params.toString()}` : '';
            return await fetchJson(`/g8hw/teacher/analytics${qs}`);
        }
    }
};

window.API = API;
window.sounds = sounds;
window.showToast = showToast;
