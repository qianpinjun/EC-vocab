// ============================================================================
// EC Language Lab — Student Activity, Logout, Inactivity & Overtime Tracker
//   1. Tracks active web duration & exact logout timestamp
//   2. Counts 15 minutes of continuous inactivity (idle_timeout_15m) into the
//      logged session and signs out cleanly
//   3. Detects & alerts when a student stays on the web > 1 hour (3600s)
//   4. Detects & alerts when a student plays vocab games > 30 minutes (1800s)
// ============================================================================

const ActivityTracker = {
    IDLE_SOFT_SEC: 60,             // After 60s of no input, time counts as idle (not active/game!)
    IDLE_TIMEOUT_SEC: 15 * 60,     // 15 minutes doing nothing -> counted once (never double-counted) & auto-logout
    WEB_OVERTIME_SEC: 60 * 60,     // 1 hour on the web -> alert + teacher/admin flag
    GAME_OVERTIME_SEC: 30 * 60,    // 30 minutes playing games -> alert + teacher/admin flag
    AA_CHECK_INTERVAL_SEC: 30 * 60,// Every 30 minutes -> mandatory 10-question review quiz (>=80% or 10m ban)
    AA_QUESTION_COUNT: 10,
    AA_PASS_SCORE: 8,              // 80% of 10 questions
    FIRST_CHECKPOINT_SEC: 20,      // Early checkpoint at 20s so short Safari/WeChat visits never show 0s
    CHECKPOINT_INTERVAL_SEC: 60,   // Ongoing silent server checkpoint every 60s

    active: false,
    username: '',
    sessionId: '',
    startedAt: '',
    lastInteractionMs: 0,
    lastActivityTickMs: 0,
    currentIdleRunCredited: 0,
    activeSeconds: 0,
    idleSeconds: 0,
    gameSeconds: 0,
    alertsTriggered: new Set(),
    tickTimer: null,
    secondsSinceCheckpoint: 0,
    firstCheckpointSent: false,
    listenersBound: false,
    idleFired: false,

    // Anti-Addiction 30-min verification state
    aaVerifiedMilestone: 0,
    aaCheckActive: false,
    aaQuestions: [],
    aaIndex: 0,
    aaScore: 0,
    aaLocked: false,
    aaTargetMilestone: 0,
    aaCooldownTimer: null,

    start(user) {
        this.stop();
        if (!user || user.is_admin || user.is_teacher || user.role === 'teacher') {
            try { localStorage.removeItem('ec_aa_ban_until_v1'); } catch (e) {}
            return;
        }
        try { localStorage.removeItem('ec_aa_ban_until_v1'); } catch (e) {}

        const uname = String(user.username || '').trim();
        if (!uname) return;

        // Restore same-tab session counters across F5 refresh so 1h web / 30m game timers can't be bypassed by refreshing!
        const restored = this._readPersistedSession(uname);
        const nowMs = Date.now();
        this.active = true;
        this.username = uname;
        this.idleFired = false;
        this.lastInteractionMs = nowMs;
        this.lastActivityTickMs = nowMs;
        this.currentIdleRunCredited = 0;
        this.secondsSinceCheckpoint = 0;
        this.firstCheckpointSent = false;

        if (restored) {
            this.sessionId = restored.sessionId;
            this.startedAt = restored.startedAt;
            this.activeSeconds = Number(restored.activeSeconds) || 0;
            this.idleSeconds = Number(restored.idleSeconds) || 0;
            this.gameSeconds = Number(restored.gameSeconds) || 0;
            this.aaVerifiedMilestone = Number(restored.aaVerifiedMilestone) || 0;
            this.alertsTriggered = new Set(Array.isArray(restored.alerts) ? restored.alerts : []);
        } else {
            this.sessionId = `sess_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
            this.startedAt = new Date(nowMs).toISOString();
            this.activeSeconds = 0;
            this.idleSeconds = 0;
            this.gameSeconds = 0;
            this.aaVerifiedMilestone = 0;
            this.alertsTriggered = new Set();
        }
        this.aaCheckActive = false;

        this._persistSession();
        this._bindInteractionListeners();
        this.tickTimer = setInterval(() => this._tick(), 1000);
        this._updateLiveGameTimerBadge();

        // Resume unfinished 30-min anti-addiction verification across F5 refreshes (prevents skipping!)
        this._maybeResumePendingAntiAddiction(uname);
    },

    stop() {
        if (this.tickTimer) {
            clearInterval(this.tickTimer);
            this.tickTimer = null;
        }
        this.active = false;
        this.aaCheckActive = false;
        const aaModal = document.getElementById('antiAddictionModal');
        if (aaModal) aaModal.style.display = 'none';
    },

    _readPersistedSession(uname) {
        try {
            const raw = sessionStorage.getItem('ec_activity_session_v1');
            if (!raw) return null;
            const d = JSON.parse(raw);
            if (!d || String(d.username || '').toLowerCase() !== uname.toLowerCase()) return null;
            if (d.savedAt && Date.now() - Number(d.savedAt) > 12 * 60 * 60 * 1000) return null;
            return d;
        } catch (e) {
            return null;
        }
    },

    _persistSession() {
        if (!this.active) return;
        try {
            sessionStorage.setItem('ec_activity_session_v1', JSON.stringify({
                username: this.username,
                sessionId: this.sessionId,
                startedAt: this.startedAt,
                activeSeconds: this.activeSeconds,
                idleSeconds: this.idleSeconds,
                gameSeconds: this.gameSeconds,
                aaVerifiedMilestone: this.aaVerifiedMilestone,
                alerts: Array.from(this.alertsTriggered),
                savedAt: Date.now()
            }));
        } catch (e) {}
    },

    _clearPersistedSession() {
        try { sessionStorage.removeItem('ec_activity_session_v1'); } catch (e) {}
    },

    _bindInteractionListeners() {
        if (this.listenersBound) return;
        this.listenersBound = true;
        const markInteraction = () => {
            if (!this.active) return;
            const now = Date.now();
            if (now - this.lastInteractionMs > 2000) {
                this.lastInteractionMs = now;
                this.currentIdleRunCredited = 0;
            }
        };
        ['pointerdown', 'keydown', 'touchstart', 'wheel'].forEach(ev => {
            window.addEventListener(ev, markInteraction, { passive: true });
        });
        window.addEventListener('pagehide', () => {
            if (this.active) {
                this._sendBeaconSnapshot('tab_close');
            }
        });
    },

    _tick() {
        if (!this.active) return;
        const now = Date.now();
        const rawDeltaSec = Math.max(1, Math.round((now - this.lastActivityTickMs) / 1000));
        this.lastActivityTickMs = now;

        // While the mandatory 30-min anti-addiction quiz is open, pause extra web/game/idle accumulation
        if (this.aaCheckActive) return;

        const idleElapsedSec = Math.floor((now - this.lastInteractionMs) / 1000);

        // 1. 15-minute continuous inactivity rule:
        //    Credit ONLY the uncredited remainder of the 15-minute idle stretch (ZERO double-counting!),
        //    even if the laptop slept for hours (capped strictly at 15 min = 900s).
        if (idleElapsedSec >= this.IDLE_TIMEOUT_SEC && !this.idleFired) {
            this.idleFired = true;
            const remainingIdleToCredit = Math.max(0, this.IDLE_TIMEOUT_SEC - this.currentIdleRunCredited);
            this.idleSeconds += remainingIdleToCredit;
            this.currentIdleRunCredited = this.IDLE_TIMEOUT_SEC;
            this._persistSession();
            this._triggerIdleTimeoutLogout();
            return;
        }

        // 2. Mutually exclusive active vs idle accounting (web_seconds === active + idle, never double-counted!)
        if (document.visibilityState === 'visible' && idleElapsedSec < this.IDLE_SOFT_SEC) {
            const activeAdd = Math.min(rawDeltaSec, 15);
            this.activeSeconds += activeAdd;
            if (window.VocabGamesModule && typeof VocabGamesModule.isPlayingGame === 'function' && VocabGamesModule.isPlayingGame()) {
                this.gameSeconds += activeAdd;
            }
        } else if (idleElapsedSec >= this.IDLE_SOFT_SEC) {
            const maxCreditable = Math.max(0, Math.min(idleElapsedSec, this.IDLE_TIMEOUT_SEC) - this.currentIdleRunCredited);
            const idleAdd = Math.min(rawDeltaSec, maxCreditable);
            if (idleAdd > 0) {
                this.idleSeconds += idleAdd;
                this.currentIdleRunCredited += idleAdd;
            }
        }

        const totalWebSec = this.activeSeconds + this.idleSeconds;

        // 3. Over 1 hour on the web alert (> 3600s)
        if (totalWebSec >= this.WEB_OVERTIME_SEC && !this.alertsTriggered.has('over_1h_web')) {
            this.alertsTriggered.add('over_1h_web');
            this._showOvertimeNotice(
                'over_1h_web',
                '已连续在线超过 1 小时，请注意休息保护视力！系统已同步记录本次学习时长。'
            );
            this._flushToServer('over_1h_alert');
        }

        // 4. Kept playing games for 30 minutes alert (> 1800s)
        if (this.gameSeconds >= this.GAME_OVERTIME_SEC && !this.alertsTriggered.has('over_30m_games')) {
            this.alertsTriggered.add('over_30m_games');
            this._showOvertimeNotice(
                'over_30m_games',
                '词汇游戏累计游玩已超过 30 分钟！建议先休息或切换回语境测验 / 语法练习，系统已记录本次词游时长。'
            );
            this._flushToServer('over_30m_game_alert');
        }

        // 4.5 Anti-Addiction 30-minute active study check (every 30m -> 10 questions, >=80% to pass or 10m ban!)
        const studyMilestone = Math.floor(this.activeSeconds / this.AA_CHECK_INTERVAL_SEC);
        if (studyMilestone > this.aaVerifiedMilestone && !this.aaCheckActive) {
            this.triggerAntiAddictionCheck(studyMilestone);
            return;
        }

        this._updateLiveGameTimerBadge();
        this._persistSession();

        // 5. Periodic silent checkpoint (early 20s checkpoint + every 60s after)
        this.secondsSinceCheckpoint += Math.min(rawDeltaSec, 60);
        const nextInterval = this.firstCheckpointSent ? this.CHECKPOINT_INTERVAL_SEC : this.FIRST_CHECKPOINT_SEC;
        if (this.secondsSinceCheckpoint >= nextInterval) {
            this.secondsSinceCheckpoint = 0;
            this.firstCheckpointSent = true;
            this._flushToServer('active_checkpoint');
        }
    },

    _updateLiveGameTimerBadge() {
        const el = document.getElementById('vgLiveGameTimer');
        if (!el) return;
        const mm = String(Math.floor(this.gameSeconds / 60)).padStart(2, '0');
        const ss = String(this.gameSeconds % 60).padStart(2, '0');
        el.textContent = `词游计时 ${mm}:${ss} / 30:00`;
        el.classList.toggle('is-overtime', this.gameSeconds >= this.GAME_OVERTIME_SEC);
    },

    _showOvertimeNotice(code, message) {
        if (typeof showToast === 'function') {
            showToast(message, 'warning');
        }
        const bar = document.getElementById('activityOvertimeBanner');
        const txt = document.getElementById('activityOvertimeText');
        if (bar && txt) {
            txt.textContent = message;
            bar.style.display = 'flex';
        }
    },

    _buildPayload(reason, includeLogoutAt = false) {
        const nowIso = new Date().toISOString();
        const totalWeb = this.activeSeconds + this.idleSeconds;
        return {
            session_id: this.sessionId,
            started_at: this.startedAt,
            logout_at: includeLogoutAt ? nowIso : '',
            reason,
            web_seconds: totalWeb,
            active_seconds: this.activeSeconds,
            idle_seconds: this.idleSeconds,
            game_seconds: this.gameSeconds,
            alerts: Array.from(this.alertsTriggered)
        };
    },

    async _flushToServer(reason, includeLogoutAt = false) {
        if (!window.API || !API.tracking || typeof API.tracking.recordSession !== 'function') return;
        try {
            await API.tracking.recordSession(this._buildPayload(reason, includeLogoutAt));
        } catch (e) {}
    },

    _sendBeaconSnapshot(reason) {
        if (!window.API || !API.tracking || typeof API.tracking.recordSessionKeepalive !== 'function') return;
        try {
            API.tracking.recordSessionKeepalive(this._buildPayload(reason, true));
        } catch (e) {}
    },

    async recordLogout(reason = 'manual_logout') {
        if (!this.active) return;
        // Credit only the uncredited remainder of an idle stretch up to 15 min (never double-count!)
        const idleElapsedSec = Math.floor((Date.now() - this.lastInteractionMs) / 1000);
        if (idleElapsedSec >= this.IDLE_TIMEOUT_SEC && !this.idleFired) {
            const rem = Math.max(0, this.IDLE_TIMEOUT_SEC - this.currentIdleRunCredited);
            this.idleSeconds += rem;
            this.currentIdleRunCredited = this.IDLE_TIMEOUT_SEC;
        }
        await this._flushToServer(reason, true);
        this.stop();
        this._clearPersistedSession();
    },

    async _triggerIdleTimeoutLogout() {
        await this._flushToServer('idle_timeout_15m', true);
        this.stop();
        this._clearPersistedSession();
        if (window.VocabGamesModule) VocabGamesModule.stopAllGames();
        try {
            if (window.API && API.auth && typeof API.auth.logout === 'function') {
                await API.auth.logout();
            }
        } catch (e) {}
        if (typeof window.forceSessionLogout === 'function') {
            window.forceSessionLogout('已连续 15 分钟无任何操作，系统已将该 15 分钟计入在线记录并自动退出登录');
        }
    },

    // ==================== ANTI-ADDICTION 30-MIN 10-QUESTION VERIFICATION ====================
    noteReviewedWord(word, meaning = '', type = 'vocab') {
        const w = String(word || '').trim();
        if (!w || type === 'grammar') return;
        try {
            const raw = localStorage.getItem('ec_aa_recent_words_v1');
            const arr = raw ? JSON.parse(raw) : [];
            const list = Array.isArray(arr) ? arr : [];
            const nowMs = Date.now();
            const key = w.toLowerCase();
            const filtered = list.filter(item =>
                item && String(item.word || '').toLowerCase() !== key && (nowMs - Number(item.ts || 0)) <= 2 * 60 * 60 * 1000
            );
            filtered.unshift({ word: w, meaning: String(meaning || '').trim(), ts: nowMs });
            localStorage.setItem('ec_aa_recent_words_v1', JSON.stringify(filtered.slice(0, 60)));
        } catch (e) {}
    },

    _readRecentReviewedWords() {
        try {
            const raw = localStorage.getItem('ec_aa_recent_words_v1');
            const arr = raw ? JSON.parse(raw) : [];
            const nowMs = Date.now();
            return Array.isArray(arr)
                ? arr.filter(x => x && x.word && (nowMs - Number(x.ts || 0)) <= 2 * 60 * 60 * 1000)
                : [];
        } catch (e) {
            return [];
        }
    },

    _savePendingCheck(state) {
        try {
            if (!state) localStorage.removeItem('ec_aa_pending_v1');
            else localStorage.setItem('ec_aa_pending_v1', JSON.stringify(state));
        } catch (e) {}
    },

    _maybeResumePendingAntiAddiction(uname) {
        try {
            const raw = localStorage.getItem('ec_aa_pending_v1');
            if (!raw) return;
            const st = JSON.parse(raw);
            if (!st || String(st.username || '').toLowerCase() !== String(uname || '').toLowerCase()) return;
            if (st.savedAt && (Date.now() - Number(st.savedAt)) > 60 * 60 * 1000) {
                this._savePendingCheck(null);
                return;
            }
            if (Array.isArray(st.questions) && st.questions.length === this.AA_QUESTION_COUNT) {
                this.aaCheckActive = true;
                this.aaTargetMilestone = Number(st.milestone) || 1;
                this.aaQuestions = st.questions;
                this.aaIndex = Math.min(Number(st.index) || 0, this.aaQuestions.length - 1);
                this.aaScore = Number(st.score) || 0;
                this.aaLocked = false;
                this._openAntiAddictionModal();
            }
        } catch (e) {}
    },

    _shuffle(arr) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    },

    _esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    async triggerAntiAddictionCheck(milestone = 1) {
        if (this.aaCheckActive) return;
        this.aaCheckActive = true;
        this.aaTargetMilestone = Math.max(1, Number(milestone) || 1);
        this.aaIndex = 0;
        this.aaScore = 0;
        this.aaLocked = false;
        if (window.VocabGamesModule) VocabGamesModule.stopAllGames();

        const poolData = (window.API && API.tracking && typeof API.tracking.getReviewCheckPool === 'function')
            ? await API.tracking.getReviewCheckPool()
            : { words: [], question_logs: [] };
        const allWordsRaw = Array.isArray(poolData.words) ? poolData.words : [];
        const qLogs = Array.isArray(poolData.question_logs) ? poolData.question_logs : [];

        const dictMap = new Map();
        for (const w of allWordsRaw) {
            const k = String(w?.word || '').trim().toLowerCase();
            const m = String(w?.meaning || '').trim();
            if (!k || !m) continue;
            if (!dictMap.has(k)) {
                dictMap.set(k, {
                    word: String(w.word).trim(),
                    meaning: m,
                    wrong_count: Number(w.wrong_count || 0),
                    correct_count: Number(w.correct_count || 0)
                });
            }
        }
        if (dictMap.size < 10 && window.EC_SEED_DATA && Array.isArray(window.EC_SEED_DATA.words)) {
            for (const w of window.EC_SEED_DATA.words) {
                const k = String(w?.word || '').trim().toLowerCase();
                const m = String(w?.meaning || '').trim();
                if (k && m && !dictMap.has(k)) {
                    dictMap.set(k, { word: String(w.word).trim(), meaning: m, wrong_count: 0, correct_count: 0 });
                }
            }
        }

        // Priority 1: words JUST reviewed in this session / recent question_logs
        const selected = [];
        const usedKeys = new Set();
        const tryAdd = (wObj, tag) => {
            if (selected.length >= this.AA_QUESTION_COUNT) return;
            const k = String(wObj?.word || '').trim().toLowerCase();
            const m = String(wObj?.meaning || '').trim();
            if (!k || !m || usedKeys.has(k)) return;
            usedKeys.add(k);
            selected.push({ word: String(wObj.word).trim(), meaning: m, tag });
        };

        for (const rw of this._readRecentReviewedWords()) {
            const fromDict = dictMap.get(String(rw.word || '').toLowerCase());
            tryAdd(fromDict || rw, '刚刚复习');
        }
        for (const ql of qLogs) {
            if (ql.type === 'grammar') continue;
            const fromDict = dictMap.get(String(ql.word || '').toLowerCase());
            tryAdd(fromDict || { word: ql.word, meaning: ql.meaning }, '近期做过');
        }

        // Priority 2: previously practiced / weak words
        const allDictArr = Array.from(dictMap.values());
        const practiced = this._shuffle(allDictArr.filter(w => (w.wrong_count + w.correct_count) > 0));
        for (const w of practiced) tryAdd(w, '已练词库');

        // Priority 3: top up to exactly 10 from full bank
        for (const w of this._shuffle(allDictArr)) tryAdd(w, '课程核心词');

        const distractorsPool = allDictArr.length >= 4 ? allDictArr : selected;
        this.aaQuestions = selected.slice(0, this.AA_QUESTION_COUNT).map((item, idx) => {
            const askMeaning = idx % 2 === 0;
            const others = this._shuffle(distractorsPool.filter(d => d.word.toLowerCase() !== item.word.toLowerCase())).slice(0, 3);
            const rawOpts = this._shuffle([
                { text: askMeaning ? item.meaning : item.word, is_correct: true },
                ...others.map(o => ({ text: askMeaning ? o.meaning : o.word, is_correct: false }))
            ]);
            return {
                word: item.word,
                meaning: item.meaning,
                tag: item.tag,
                prompt: askMeaning
                    ? `请选出单词「${item.word}」最准确的中文释义：`
                    : `哪个英文单词对应释义「${item.meaning}」？`,
                correctText: askMeaning ? item.meaning : item.word,
                options: rawOpts
            };
        });

        this._savePendingCheck({
            username: this.username,
            milestone: this.aaTargetMilestone,
            questions: this.aaQuestions,
            index: 0,
            score: 0,
            savedAt: Date.now()
        });
        this._openAntiAddictionModal();
    },

    _openAntiAddictionModal() {
        const modal = document.getElementById('antiAddictionModal');
        if (!modal) return;
        if (window.VocabGamesModule && typeof VocabGamesModule.stopAllGames === 'function') {
            VocabGamesModule.stopAllGames();
        }
        const mins = this.aaTargetMilestone * 30;
        const titleEl = document.getElementById('aaModalTitle');
        if (titleEl) titleEl.textContent = `连续学习已满 ${mins} 分钟 · 防沉迷复习抽测（10 题）`;
        const qStage = document.getElementById('aaQuestionStage');
        const rStage = document.getElementById('aaResultStage');
        if (qStage) qStage.style.display = 'block';
        if (rStage) rStage.style.display = 'none';
        modal.style.display = 'flex';
        this._renderAntiAddictionQuestion();
    },

    _renderAntiAddictionQuestion() {
        const total = this.aaQuestions.length;
        const q = this.aaQuestions[this.aaIndex];
        if (!q) {
            this._finishAntiAddictionCheck();
            return;
        }
        const pct = Math.round((this.aaIndex / total) * 100);
        const fill = document.getElementById('aaProgressFill');
        const pTxt = document.getElementById('aaProgressText');
        const sTxt = document.getElementById('aaScoreLiveText');
        const badge = document.getElementById('aaQuestionBadge');
        const promptEl = document.getElementById('aaQuestionPrompt');
        const grid = document.getElementById('aaOptionsGrid');
        const fb = document.getElementById('aaFeedbackLine');

        if (fill) fill.style.width = `${pct}%`;
        if (pTxt) pTxt.textContent = `第 ${this.aaIndex + 1} / ${total} 题`;
        if (sTxt) sTxt.innerHTML = `当前答对 <b>${this.aaScore}</b> 题（达标线 ${this.AA_PASS_SCORE} 题 / 80%）`;
        if (badge) badge.textContent = q.tag || '复习抽测';
        if (promptEl) promptEl.textContent = q.prompt;
        if (fb) fb.style.display = 'none';

        const letters = ['A', 'B', 'C', 'D'];
        if (grid) {
            grid.innerHTML = q.options.map((opt, idx) => `
                <button type="button" class="aa-option-btn" data-aa-idx="${idx}">
                    <span class="aa-opt-letter">${letters[idx] || ''}</span>
                    <span>${this._esc(opt.text)}</span>
                </button>
            `).join('');
            grid.querySelectorAll('.aa-option-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    const idx = Number(btn.getAttribute('data-aa-idx'));
                    this._handleAntiAddictionAnswer(idx, btn);
                });
            });
        }
    },

    _handleAntiAddictionAnswer(idx, btnEl) {
        if (this.aaLocked) return;
        this.aaLocked = true;
        const q = this.aaQuestions[this.aaIndex];
        const opt = q.options[idx];
        const isCorrect = Boolean(opt && opt.is_correct);

        const allBtns = document.querySelectorAll('#aaOptionsGrid .aa-option-btn');
        allBtns.forEach((b, i) => {
            b.disabled = true;
            if (q.options[i] && q.options[i].is_correct) b.classList.add('is-correct');
        });
        if (!isCorrect && btnEl) btnEl.classList.add('is-wrong');

        const fb = document.getElementById('aaFeedbackLine');
        if (isCorrect) {
            this.aaScore++;
            if (window.sounds) sounds.playCorrect();
            if (fb) {
                fb.className = 'aa-feedback-line is-ok';
                fb.textContent = `✓ 回答正确！${q.word} = ${q.meaning}`;
                fb.style.display = 'block';
            }
        } else {
            if (window.sounds) sounds.playWrong();
            if (fb) {
                fb.className = 'aa-feedback-line is-err';
                fb.textContent = `✕ 答错了，正确答案：${q.correctText}`;
                fb.style.display = 'block';
            }
        }

        if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
            API.tracking.recordQuestion({
                type: 'vocab',
                word: q.word,
                meaning: q.meaning,
                prompt: q.prompt,
                chosen: opt ? opt.text : '',
                correct: q.correctText,
                is_correct: isCorrect,
                mode: '防沉迷 30 分钟抽测'
            });
        }

        this.aaIndex++;
        this._savePendingCheck({
            username: this.username,
            milestone: this.aaTargetMilestone,
            questions: this.aaQuestions,
            index: this.aaIndex,
            score: this.aaScore,
            savedAt: Date.now()
        });

        setTimeout(() => {
            this.aaLocked = false;
            if (this.aaIndex >= this.aaQuestions.length) {
                this._finishAntiAddictionCheck();
            } else {
                this._renderAntiAddictionQuestion();
            }
        }, 700);
    },

    async _finishAntiAddictionCheck() {
        const total = this.aaQuestions.length || this.AA_QUESTION_COUNT;
        const score = this.aaScore;
        const pct = Math.round((score / total) * 100);
        const passed = pct >= 80;

        const fill = document.getElementById('aaProgressFill');
        if (fill) fill.style.width = '100%';
        const qStage = document.getElementById('aaQuestionStage');
        const rStage = document.getElementById('aaResultStage');
        const iconEl = document.getElementById('aaResultIcon');
        const titleEl = document.getElementById('aaResultTitle');
        const descEl = document.getElementById('aaResultDesc');
        const contBtn = document.getElementById('btnAaContinue');

        if (qStage) qStage.style.display = 'none';
        if (rStage) rStage.style.display = 'block';
        this._savePendingCheck(null);

        if (passed) {
            this.aaVerifiedMilestone = this.aaTargetMilestone;
            this._persistSession();
            if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-circle-check" style="color:#1b6b45;"></i>';
            if (titleEl) titleEl.textContent = `核验通过！得分 ${score} / ${total}（${pct}%）`;
            if (descEl) descEl.textContent = '专注度与复习效果达标！继续保持高效学习，下一次防沉迷抽测将在 30 分钟后进行。';
            if (contBtn) {
                contBtn.style.display = 'inline-flex';
                contBtn.onclick = () => {
                    const modal = document.getElementById('antiAddictionModal');
                    if (modal) modal.style.display = 'none';
                    this.aaCheckActive = false;
                    this.lastInteractionMs = Date.now();
                    this.lastActivityTickMs = Date.now();
                };
            }
            if (window.API && API.tracking && typeof API.tracking.submitAntiAddiction === 'function') {
                API.tracking.submitAntiAddiction({ action: 'pass', score, total, pct }).catch(() => {});
            }
        } else {
            if (iconEl) iconEl.innerHTML = '<i class="fa-solid fa-shield-xmark" style="color:#b91c1c;"></i>';
            if (titleEl) titleEl.textContent = `未达标（${score} / ${total} · ${pct}% < 80%）`;
            if (descEl) descEl.textContent = '为了保护视力与学习效率，已触发防沉迷强制休息 10 分钟，系统正在为您退出登录，10 分钟后可重新登录继续学习。';
            if (contBtn) contBtn.style.display = 'none';

            let banUntil = new Date(Date.now() + 10 * 60 * 1000).toISOString();
            try {
                if (window.API && API.tracking && typeof API.tracking.submitAntiAddiction === 'function') {
                    const res = await API.tracking.submitAntiAddiction({ action: 'fail_ban', score, total, pct });
                    if (res && res.ban_until) banUntil = res.ban_until;
                }
            } catch (e) {}
            try { localStorage.setItem('ec_aa_ban_until_v1', banUntil); } catch (e) {}
            await this._flushToServer('manual_logout', true).catch(() => {});

            setTimeout(async () => {
                const modal = document.getElementById('antiAddictionModal');
                if (modal) modal.style.display = 'none';
                this.aaCheckActive = false;
                this.stop();
                this._clearPersistedSession();
                try { if (window.API && API.auth) await API.auth.logout(); } catch (e) {}
                if (typeof window.forceSessionLogout === 'function') {
                    window.forceSessionLogout(`防沉迷抽测未达 80%（得分 ${score}/${total}），请休息 10 分钟后再登录！`);
                }
                this.renderLoginCooldownBanner();
            }, 2400);
        }
    },

    renderLoginCooldownBanner() {
        const banner = document.getElementById('aaLoginCooldownBanner');
        const txt = document.getElementById('aaLoginCooldownText');
        if (!banner || !txt) return;
        if (this.aaCooldownTimer) {
            clearInterval(this.aaCooldownTimer);
            this.aaCooldownTimer = null;
        }
        const tickBanner = () => {
            let raw = '';
            try { raw = localStorage.getItem('ec_aa_ban_until_v1') || ''; } catch (e) {}
            const untilMs = raw ? Date.parse(raw) : 0;
            const remSec = untilMs ? Math.ceil((untilMs - Date.now()) / 1000) : 0;
            if (remSec <= 0) {
                banner.style.display = 'none';
                try { localStorage.removeItem('ec_aa_ban_until_v1'); } catch (e) {}
                if (this.aaCooldownTimer) {
                    clearInterval(this.aaCooldownTimer);
                    this.aaCooldownTimer = null;
                }
                return;
            }
            const mm = String(Math.floor(remSec / 60)).padStart(2, '0');
            const ss = String(remSec % 60).padStart(2, '0');
            banner.style.display = 'block';
            txt.innerHTML = `上次 30 分钟复习抽测未达 80%，已进入 10 分钟防沉迷休息冷却。剩余时间：<b>${mm}:${ss}</b>（期间无法登录，请先离开屏幕休息一下）。`;
        };
        tickBanner();
        let raw = '';
        try { raw = localStorage.getItem('ec_aa_ban_until_v1') || ''; } catch (e) {}
        if (raw && Date.parse(raw) > Date.now()) {
            this.aaCooldownTimer = setInterval(tickBanner, 1000);
        }
    }
};

window.ActivityTracker = ActivityTracker;
