// RESTful API Client & Sound Engine

const API_BASE = '/api';

function getCsrfToken() {
    const match = document.cookie.match(/(?:^|;\s*)ec_csrf_token=([^;]+)/);
    return match ? decodeURIComponent(match[1]) : '';
}

async function fetchJson(endpoint, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const defaultHeaders = {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    };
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
        if (response.status === 401 && !endpoint.startsWith('/auth/login') && !endpoint.startsWith('/auth/register')) {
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
        async register(username, password, email = '') {
            return await fetchJson('/auth/register', {
                method: 'POST',
                body: JSON.stringify({ username, password, email })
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
        async getVacationHw() {
            return await fetchJson('/admin/vacation_hw');
        },
        async saveVacationHw(payload) {
            return await fetchJson('/admin/vacation_hw', {
                method: 'POST',
                body: JSON.stringify(payload || {})
            });
        },
        g9: {
            async getState() {
                return await fetchJson('/admin/g9/state');
            },
            async createClass(name, teacherName = '') {
                return await fetchJson('/admin/g9/classes', {
                    method: 'POST',
                    body: JSON.stringify({ name, teacher_name: teacherName || '' })
                });
            },
            async seedDefaultClasses() {
                return await fetchJson('/admin/g9/classes', {
                    method: 'POST',
                    body: JSON.stringify({ action: 'seed_defaults' })
                });
            },
            async setClassTeacherName(classId, name, teacherName) {
                return await fetchJson('/admin/g9/classes', {
                    method: 'POST',
                    body: JSON.stringify({
                        action: 'set_teacher_name',
                        class_id: classId || null,
                        name: name || '',
                        teacher_name: teacherName || ''
                    })
                });
            },
            async deleteClass(classId) {
                return await fetchJson(`/admin/g9/classes/${encodeURIComponent(classId)}`, { method: 'DELETE' });
            },
            async manageTeacher(payload) {
                return await fetchJson('/admin/g9/teachers', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
            },
            async importStudents(rows) {
                return await fetchJson('/admin/g9/students/import', {
                    method: 'POST',
                    body: JSON.stringify({ rows: Array.isArray(rows) ? rows : [] })
                });
            },
            async updateStudent(studentNo, classId, tier) {
                return await fetchJson('/admin/g9/students/update', {
                    method: 'POST',
                    body: JSON.stringify({ student_no: studentNo, class_id: classId, tier })
                });
            },
            async deleteStudent(studentNo) {
                return await fetchJson(`/admin/g9/students/${encodeURIComponent(studentNo)}`, { method: 'DELETE' });
            },
            async saveAssignment(payload) {
                return await fetchJson('/admin/g9/assignments', {
                    method: 'POST',
                    body: JSON.stringify(payload || {})
                });
            },
            async deleteAssignment(assignmentId) {
                return await fetchJson(`/admin/g9/assignments/${encodeURIComponent(assignmentId)}`, { method: 'DELETE' });
            },
            async saveSubmission(assignmentId, studentNo, answers, submit = false) {
                return await fetchJson('/admin/g9/submissions/save', {
                    method: 'POST',
                    body: JSON.stringify({
                        assignment_id: assignmentId,
                        student_no: studentNo,
                        answers: answers || {},
                        submit: Boolean(submit)
                    })
                });
            }
        }
    }
};

window.API = API;
window.sounds = sounds;
window.showToast = showToast;
