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

    start(user) {
        this.stop();
        if (!user || user.is_admin || user.is_teacher || user.role === 'teacher') return;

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
            this.alertsTriggered = new Set(Array.isArray(restored.alerts) ? restored.alerts : []);
        } else {
            this.sessionId = `sess_${nowMs}_${Math.random().toString(36).slice(2, 7)}`;
            this.startedAt = new Date(nowMs).toISOString();
            this.activeSeconds = 0;
            this.idleSeconds = 0;
            this.gameSeconds = 0;
            this.alertsTriggered = new Set();
        }

        this._persistSession();
        this._bindInteractionListeners();
        this.tickTimer = setInterval(() => this._tick(), 1000);
        this._updateLiveGameTimerBadge();
    },

    stop() {
        if (this.tickTimer) {
            clearInterval(this.tickTimer);
            this.tickTimer = null;
        }
        this.active = false;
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
    }
};

window.ActivityTracker = ActivityTracker;
