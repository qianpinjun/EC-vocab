// Main Application Coordinator: Auth Gate -> Entry Mode Portal -> Vocab Studio / Grammar Studio

document.addEventListener('DOMContentLoaded', async () => {
    initTabs();
    initPortal();
    VocabModule.init();
    if (window.VocabGamesModule) VocabGamesModule.init();
    QuizModule.init();
    if (window.GrammarModule) GrammarModule.init();
    if (window.LeaderboardModule) LeaderboardModule.init();
    if (window.AdminModule) AdminModule.init();
    if (window.TeacherModule) TeacherModule.init();
    if (window.HubModule) HubModule.init();
    if (window.OnboardingModule) OnboardingModule.init();
    initAuth();
    if (window.NeonShield) NeonShield.boot();
    await checkAuthAndBoot();
});

let _sessionWatchTimer = null;
let _sessionCheckInFlight = false;
let _isSessionActive = false;
let _lastSessionVerifiedAt = 0;

function stopSessionWatchdog() {
    if (_sessionWatchTimer) {
        clearInterval(_sessionWatchTimer);
        _sessionWatchTimer = null;
    }
    _isSessionActive = false;
    _lastSessionVerifiedAt = 0;
}

function forceSessionLogout(reason = '该账号已被管理员停用或登录状态已失效，已强制退出登录') {
    const wasActive = _isSessionActive;
    stopSessionWatchdog();
    if (window.QuizModule && QuizModule.autoNextTimer) {
        clearTimeout(QuizModule.autoNextTimer);
        QuizModule.autoNextTimer = null;
    }
    if (window.QuizModule && typeof QuizModule.clearActiveQuizState === 'function') {
        QuizModule.clearActiveQuizState();
    }
    if (window.GrammarModule && typeof GrammarModule.clearActiveGrammarState === 'function') {
        GrammarModule.clearActiveGrammarState();
    }
    if (window.VocabGamesModule) VocabGamesModule.stopAllGames();
    if (window.ActivityTracker) ActivityTracker.stop();
    const otBar = document.getElementById('activityOvertimeBanner');
    if (otBar) otBar.style.display = 'none';
    if (window.GrammarVideoPlayer) GrammarVideoPlayer.stop();
    if (window.StorySpeech) StorySpeech.stop(true);
    if (window.OnboardingModule) OnboardingModule.finish(false);
    if (window.VocabModule && typeof VocabModule.reset === 'function') VocabModule.reset();

    // Close any open modals immediately
    document.querySelectorAll('.modal-overlay').forEach(m => { m.style.display = 'none'; });

    const startCard = document.getElementById('quizStartCard');
    const arena = document.getElementById('quizArena');
    const resultCard = document.getElementById('quizResultCard');
    if (startCard) startCard.style.display = 'block';
    if (arena) arena.style.display = 'none';
    if (resultCard) resultCard.style.display = 'none';

    setAuthenticatedUI(null);
    if (wasActive && typeof showToast === 'function') {
        showToast(reason, 'error');
    }
}

window.forceSessionLogout = forceSessionLogout;

async function verifyLiveSessionNow() {
    if (!_isSessionActive || _sessionCheckInFlight) return;
    if (Date.now() - _lastSessionVerifiedAt < 30000) return;
    _sessionCheckInFlight = true;
    try {
        const res = await API.auth.status({ light: true });
        if (!res || !res.logged_in || !res.user) {
            forceSessionLogout('该账号已被管理员停用或登录状态已失效，已强制退出登录');
        } else {
            _lastSessionVerifiedAt = Date.now();
        }
    } catch (e) {
        // Network hiccup: don't spuriously kick out; 401/403 is already handled inside API client
    } finally {
        _sessionCheckInFlight = false;
    }
}

function startSessionWatchdog(user) {
    stopSessionWatchdog();
    if (!user) return;
    _isSessionActive = true;
    _lastSessionVerifiedAt = Date.now();
    // Periodically verify active non-admin sessions (every 90s while tab is visible) with lightweight ping
    // Sized cleanly for 200-360 simultaneous students without wasting Supabase Edge quota
    if (!user.is_admin) {
        _sessionWatchTimer = setInterval(() => {
            if (document.visibilityState === 'visible') {
                verifyLiveSessionNow();
            }
        }, 90000);
    }
}

document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && _isSessionActive) {
        verifyLiveSessionNow();
    }
});

window.addEventListener('focus', () => {
    if (_isSessionActive) {
        verifyLiveSessionNow();
    }
});

function switchMode(mode, subTab = 'vocab', opts = {}) {
    if (window.NeonShield) {
        if (!NeonShield.isLoggedInVerified()) {
            NeonShield.showEasterEgg({ reason: 'Console Login-Gate Bypass Attempt' });
            return;
        }
        if (mode === 'admin' && !NeonShield.isAdminVerified()) {
            NeonShield.showEasterEgg({ reason: 'Unauthorized Admin Console Escalation' });
            return;
        }
        if (mode === 'teacher' && !NeonShield.isTeacherVerified()) {
            NeonShield.showEasterEgg({ reason: 'Unauthorized Teacher Console Escalation' });
            return;
        }
    }
    if (_isSessionActive && mode !== 'admin' && mode !== 'teacher') {
        verifyLiveSessionNow();
    }
    const portal = document.getElementById('modePortal');
    const vocabWs = document.getElementById('vocabWorkspace');
    const grammarWs = document.getElementById('grammarWorkspace');
    const rankingWs = document.getElementById('leaderboardWorkspace');
    const hubWs = document.getElementById('hubWorkspace');
    const adminWs = document.getElementById('adminWorkspace');
    const teacherWs = document.getElementById('teacherWorkspace');
    const g8hwWs = document.getElementById('g8hwWorkspace');
    const navButtons = document.querySelectorAll('#mainNav .segment-btn');

    if (mode !== 'grammar' && window.GrammarVideoPlayer) {
        GrammarVideoPlayer.stop();
    }
    if ((mode !== 'vocab' || subTab !== 'quiz') && window.QuizModule && QuizModule.autoNextTimer) {
        clearTimeout(QuizModule.autoNextTimer);
        QuizModule.autoNextTimer = null;
    }
    if ((mode !== 'vocab' || subTab !== 'quiz') && window.VocabGamesModule) {
        VocabGamesModule.stopAllGames();
    }
    if (window.StorySpeech) {
        StorySpeech.stop(true);
    }

    if (portal) portal.style.display = mode === 'portal' ? 'block' : 'none';
    if (vocabWs) vocabWs.style.display = mode === 'vocab' ? 'block' : 'none';
    if (grammarWs) grammarWs.style.display = mode === 'grammar' ? 'block' : 'none';
    if (rankingWs) rankingWs.style.display = mode === 'ranking' ? 'block' : 'none';
    if (hubWs) hubWs.style.display = mode === 'hub' ? 'block' : 'none';
    if (adminWs) adminWs.style.display = mode === 'admin' ? 'block' : 'none';
    if (teacherWs) teacherWs.style.display = mode === 'teacher' ? 'block' : 'none';
    if (g8hwWs) g8hwWs.style.display = mode === 'g8hw' ? 'block' : 'none';

    saveActiveTab(mode, subTab);

    navButtons.forEach(b => {
        const bMode = b.getAttribute('data-mode');
        const bTab = b.getAttribute('data-tab');
        if (mode === 'vocab') {
            b.classList.toggle('active', bMode === 'vocab' && bTab === subTab);
        } else {
            b.classList.toggle('active', bMode === mode);
        }
    });

    if (mode === 'portal') {
        if (window.LeaderboardModule) LeaderboardModule.loadMySummary();
        loadStudentAnnouncements();
    } else if (mode === 'vocab') {
        const panes = document.querySelectorAll('#vocabWorkspace .view-panel');
        panes.forEach(p => p.classList.remove('active'));
        const targetPane = document.getElementById(`tab${subTab.charAt(0).toUpperCase() + subTab.slice(1)}`);
        if (targetPane) targetPane.classList.add('active');
        if (subTab === 'vocab') {
            VocabModule.loadLists();
        }
    } else if (mode === 'grammar' && window.GrammarModule) {
        if (!opts.preserveGrammarView && !(typeof GrammarModule.isQuizActive === 'function' && GrammarModule.isQuizActive())) {
            GrammarModule.resetToHub();
        }
    } else if (mode === 'ranking' && window.LeaderboardModule) {
        LeaderboardModule.loadLeaderboard(LeaderboardModule.currentSort);
    } else if (mode === 'hub' && window.HubModule) {
        HubModule.loadStudentHub();
    } else if (mode === 'admin' && window.AdminModule) {
        AdminModule.loadAll();
    } else if (mode === 'teacher' && window.TeacherModule) {
        TeacherModule.loadAll();
    } else if (mode === 'g8hw' && window.G8HWModule) {
        G8HWModule.load();
    }
}

function escPortalHtml(s) {
    return String(s || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function fmtAnnTime(ts) {
    if (!ts) return '';
    const raw = String(ts).trim();
    const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
    const dt = new Date(iso);
    if (Number.isNaN(dt.getTime())) return raw.slice(0, 16);
    const pad = (n) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

async function loadStudentAnnouncements() {
    const box = document.getElementById('portalAnnouncementsBox');
    if (!box) return;
    const user = window.EC_CURRENT_USER;
    if (!user || user.is_admin || user.is_teacher || !window.API || !API.student) {
        box.style.display = 'none';
        return;
    }
    try {
        let res = null;
        if (window.__EC_BOOT_PAYLOAD__ && window.__EC_BOOT_PAYLOAD__.boot_announcements) {
            res = window.__EC_BOOT_PAYLOAD__.boot_announcements;
            window.__EC_BOOT_PAYLOAD__.boot_announcements = null;
        } else {
            res = await API.student.getAnnouncements();
        }
        if (!res || !res.class_id) {
            box.style.display = 'none';
            return;
        }
        const anns = Array.isArray(res.announcements) ? res.announcements : [];
        const badgeEl = document.getElementById('portalClassBadge');
        const teacherEl = document.getElementById('portalTeacherLabel');
        const listEl = document.getElementById('portalAnnouncementsList');
        if (window.saveSwrBoot) window.saveSwrBoot('boot_announcements', res);
        if (badgeEl) badgeEl.textContent = res.class_name || '我的班级';
        if (teacherEl) teacherEl.textContent = res.teacher_username ? `任课教师：${res.teacher_username}` : '';
        box.style.display = 'block';
        if (!listEl) return;
        if (!anns.length) {
            listEl.innerHTML = '<div class="hw-portal-empty">本班老师暂未发布新的作业公告，继续保持每日词汇与语法打卡吧！</div>';
            return;
        }
        listEl.innerHTML = anns.map(a => `
            <div class="hw-portal-item">
                <div class="hw-portal-item-top">
                    <strong class="hw-portal-title">${escPortalHtml(a.title)}</strong>
                    <div class="hw-portal-tags">
                        ${a.due_note ? `<span class="hw-due-pill"><i class="fa-regular fa-calendar-check"></i> 截止：${escPortalHtml(a.due_note)}</span>` : ''}
                        <span class="hw-time-text">${escPortalHtml(fmtAnnTime(a.created_at))}</span>
                    </div>
                </div>
                <div class="hw-portal-content">${escPortalHtml(a.content).replace(/\n/g, '<br>')}</div>
            </div>
        `).join('');
    } catch (e) {
        box.style.display = 'none';
    }
}

function initPortal() {
    const btnVocab = document.getElementById('portalBtnVocab');
    const btnGrammar = document.getElementById('portalBtnGrammar');
    const btnRanking = document.getElementById('portalBtnRanking');
    const btnAdmin = document.getElementById('portalBtnAdmin');
    const btnTeacher = document.getElementById('portalBtnTeacher');
    if (btnVocab) {
        btnVocab.addEventListener('click', () => switchMode('vocab', 'vocab'));
    }
    if (btnGrammar) {
        btnGrammar.addEventListener('click', () => switchMode('grammar'));
    }
    if (btnRanking) {
        btnRanking.addEventListener('click', () => switchMode('ranking'));
    }
    if (btnAdmin) {
        btnAdmin.addEventListener('click', () => switchMode('admin'));
    }
    if (btnTeacher) {
        btnTeacher.addEventListener('click', () => switchMode('teacher'));
    }
}

window.switchMode = switchMode;

const SWR_USER_KEY = 'ec_swr_user_v1';
const SWR_BOOT_KEY = 'ec_swr_boot_v1';
const ACTIVE_TAB_KEY = 'ec_active_tab_v1';

function saveActiveTab(mode, subTab = 'vocab') {
    try {
        sessionStorage.setItem(ACTIVE_TAB_KEY, JSON.stringify({ mode, subTab }));
    } catch (e) {}
}

function readActiveTab() {
    try {
        const raw = sessionStorage.getItem(ACTIVE_TAB_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed && parsed.mode ? parsed : null;
    } catch (e) {
        return null;
    }
}

function saveSwrSession(user) {
    try {
        if (user && user.username) {
            sessionStorage.setItem(SWR_USER_KEY, JSON.stringify(user));
            sessionStorage.setItem('ec_session_hint_v1', '1');
        } else {
            clearSwrCache();
        }
    } catch (e) {}
}

function saveSwrBoot(slot, data) {
    try {
        if (!slot || !data) return;
        const prev = JSON.parse(sessionStorage.getItem(SWR_BOOT_KEY) || '{}');
        prev[slot] = data;
        sessionStorage.setItem(SWR_BOOT_KEY, JSON.stringify(prev));
    } catch (e) {}
}

function clearSwrCache() {
    try {
        sessionStorage.removeItem(SWR_USER_KEY);
        sessionStorage.removeItem(SWR_BOOT_KEY);
        sessionStorage.removeItem('ec_session_hint_v1');
        sessionStorage.removeItem(ACTIVE_TAB_KEY);
        sessionStorage.removeItem('ec_active_quiz_v1');
    } catch (e) {}
}

function readSwrSession() {
    try {
        const rawUser = sessionStorage.getItem(SWR_USER_KEY);
        if (!rawUser) return null;
        const user = JSON.parse(rawUser);
        if (!user || !user.username) return null;
        // On GitHub Pages / Cloudflare Edge mode, require a live non-expired JWT before instant SWR paint
        const cfg = window.EC_CLOUD_CONFIG || {};
        if (cfg.EDGE_FUNCTION_URL) {
            const tok = sessionStorage.getItem('ec_edge_jwt_v1') || localStorage.getItem('ec_edge_jwt_v1') || '';
            if (!tok) return null;
            const parts = tok.split('.');
            if (parts.length !== 3) return null;
            const pad = '='.repeat((4 - (parts[1].length % 4)) % 4);
            const claims = JSON.parse(atob((parts[1] + pad).replace(/-/g, '+').replace(/_/g, '/')));
            if (!claims || (claims.exp && claims.exp < Math.floor(Date.now() / 1000))) return null;
            if (String(claims.sub || '').toLowerCase() !== String(user.username || '').toLowerCase() &&
                String(claims.display_name || '').toLowerCase() !== String(user.username || '').toLowerCase()) {
                return null;
            }
        }
        let boot = null;
        try {
            boot = JSON.parse(sessionStorage.getItem(SWR_BOOT_KEY) || 'null');
        } catch (e) {}
        return { user, boot };
    } catch (e) {
        return null;
    }
}

window.saveSwrBoot = saveSwrBoot;

function setAuthenticatedUI(user) {
    window.EC_CURRENT_USER = user || null;
    // Clear pre-paint boot splash BEFORE NeonShield arms so logged-out state reveals #authGate cleanly
    document.documentElement.classList.remove('ec-auth-checking');
    const bootSplash = document.getElementById('ecBootSplash');
    if (bootSplash) bootSplash.style.display = 'none';
    saveSwrSession(user);
    if (window.NeonShield) NeonShield.syncAuth(user);
    const authGate = document.getElementById('authGate');
    const mainNav = document.getElementById('mainNav');
    const userHeaderBox = document.getElementById('userHeaderBox');
    const mainWorkspace = document.getElementById('mainWorkspace');
    const usernameText = document.getElementById('currentUsernameText');
    const navBtnAdmin = document.getElementById('navBtnAdmin');
    const portalBtnAdmin = document.getElementById('portalBtnAdmin');
    const navBtnTeacher = document.getElementById('navBtnTeacher');
    const portalBtnTeacher = document.getElementById('portalBtnTeacher');
    const annBox = document.getElementById('portalAnnouncementsBox');

    if (user) {
        const isAdmin = Boolean(user.is_admin);
        const isTeacher = Boolean(!isAdmin && (user.is_teacher || user.role === 'teacher'));
        const canG8HW = Boolean(isAdmin || user.can_access_g8hw);
        const isSecretG8Only = Boolean(!isAdmin && user.can_access_g8hw);
        if (authGate) authGate.style.display = 'none';
        if (mainNav) mainNav.style.display = 'flex';
        if (userHeaderBox) userHeaderBox.style.display = 'flex';
        if (mainWorkspace) mainWorkspace.style.display = 'block';
        if (usernameText) {
            if (isAdmin) usernameText.textContent = `${user.username} · 管理员`;
            else if (isTeacher) usernameText.textContent = `${user.username} · 教师`;
            else if (user.class_name) usernameText.textContent = `${user.username} · ${user.class_name}`;
            else usernameText.textContent = user.username;
        }
        if (navBtnAdmin) navBtnAdmin.style.display = isAdmin ? 'inline-flex' : 'none';
        if (portalBtnAdmin) portalBtnAdmin.style.display = isAdmin ? 'flex' : 'none';
        if (navBtnTeacher) navBtnTeacher.style.display = isTeacher ? 'inline-flex' : 'none';
        if (portalBtnTeacher) portalBtnTeacher.style.display = isTeacher ? 'flex' : 'none';
        const navBtnG8HW = document.getElementById('navBtnG8HW');
        if (navBtnG8HW) navBtnG8HW.style.display = canG8HW ? 'inline-flex' : 'none';
        const navBtnHub = document.getElementById('navBtnHub');
        if (navBtnHub) navBtnHub.style.display = (isAdmin || isTeacher) ? 'none' : 'inline-flex';
        const btnGuide = document.getElementById('btnOpenGuide');
        if (btnGuide) btnGuide.style.display = (isAdmin || isTeacher) ? 'none' : 'inline-flex';
        if (window.LeaderboardModule && typeof LeaderboardModule.syncScopeControls === 'function') {
            LeaderboardModule.syncScopeControls(user);
        }
        startSessionWatchdog(user);
        if (window.ActivityTracker) ActivityTracker.start(user);
        const resumedQuiz = window.QuizModule && typeof QuizModule.tryRestoreActiveQuiz === 'function'
            ? QuizModule.tryRestoreActiveQuiz(user)
            : false;
        const resumedGrammar = !resumedQuiz && window.GrammarModule && typeof GrammarModule.tryRestoreActiveQuiz === 'function'
            ? GrammarModule.tryRestoreActiveQuiz(user)
            : false;
        if (resumedQuiz) {
            switchMode('vocab', 'quiz');
        } else if (resumedGrammar) {
            switchMode('grammar', 'vocab', { preserveGrammarView: true });
        } else {
            const savedTab = readActiveTab();
            const canUseTab = savedTab && (
                savedTab.mode === 'portal' ||
                savedTab.mode === 'vocab' ||
                savedTab.mode === 'grammar' ||
                savedTab.mode === 'ranking' ||
                (savedTab.mode === 'hub' && !isAdmin && !isTeacher) ||
                (savedTab.mode === 'admin' && isAdmin) ||
                (savedTab.mode === 'teacher' && isTeacher) ||
                (savedTab.mode === 'g8hw' && canG8HW)
            );
            if (isSecretG8Only) {
                switchMode('g8hw');
            } else if (canUseTab) {
                switchMode(savedTab.mode, savedTab.subTab || 'vocab');
            } else if (isAdmin) {
                switchMode('admin');
            } else if (isTeacher) {
                switchMode('teacher');
            } else {
                switchMode('portal');
            }
        }
    } else {
        stopSessionWatchdog();
        if (window.ActivityTracker) ActivityTracker.stop();
        if (window.VocabGamesModule) VocabGamesModule.stopAllGames();
        const otBar = document.getElementById('activityOvertimeBanner');
        if (otBar) otBar.style.display = 'none';
        if (window.OnboardingModule) OnboardingModule.finish(false);
        if (authGate) authGate.style.display = 'block';
        if (window.ActivityTracker && typeof ActivityTracker.renderLoginCooldownBanner === 'function') {
            ActivityTracker.renderLoginCooldownBanner();
        }
        if (mainNav) mainNav.style.display = 'none';
        if (userHeaderBox) userHeaderBox.style.display = 'none';
        if (mainWorkspace) mainWorkspace.style.display = 'none';
        if (usernameText) usernameText.textContent = '';
        if (navBtnAdmin) navBtnAdmin.style.display = 'none';
        if (portalBtnAdmin) portalBtnAdmin.style.display = 'none';
        if (navBtnTeacher) navBtnTeacher.style.display = 'none';
        if (portalBtnTeacher) portalBtnTeacher.style.display = 'none';
        const navBtnG8HW = document.getElementById('navBtnG8HW');
        if (navBtnG8HW) navBtnG8HW.style.display = 'none';
        if (annBox) annBox.style.display = 'none';
    }
}

async function checkAuthAndBoot() {
    // 1. Instant Stale-While-Revalidate restore for same-tab refreshes (0ms login flash, 0ms spinner!)
    const swr = readSwrSession();
    if (swr && swr.user) {
        if (swr.boot) {
            window.__EC_BOOT_PAYLOAD__ = {
                boot_teacher: swr.boot.boot_teacher || null,
                boot_admin: swr.boot.boot_admin || null,
                boot_announcements: swr.boot.boot_announcements || null
            };
        }
        setAuthenticatedUI(swr.user);
        const isStu = !swr.user.is_admin && !swr.user.is_teacher && swr.user.role !== 'teacher';
        if (isStu) {
            VocabModule.loadLists().catch(() => {});
        }

        // Background Zero-Trust server revalidation (already started at t=0ms in <head>!)
        try {
            const res = await API.auth.status({ boot: true });
            if (!res || !res.logged_in || !res.user) {
                clearSwrCache();
                forceSessionLogout('登录状态已失效，请重新登录');
                return;
            }
            _lastSessionVerifiedAt = Date.now();
            window.EC_CURRENT_USER = res.user;
            saveSwrSession(res.user);
            // Silently refresh live data in place if fresh boot payload arrived
            if (res.user.is_teacher && window.TeacherModule && window.__EC_BOOT_PAYLOAD__?.boot_teacher) {
                TeacherModule.loadAll(false);
            } else if (res.user.is_admin && window.AdminModule && window.__EC_BOOT_PAYLOAD__?.boot_admin) {
                AdminModule.loadAll(false);
            } else if (!res.user.is_admin && !res.user.is_teacher && window.__EC_BOOT_PAYLOAD__?.boot_announcements) {
                loadStudentAnnouncements();
            }
        } catch (e) {
            // Keep UI responsive on transient offline hiccup; next API call or watchdog enforces live status
        }
        return;
    }

    // 2. Fresh session boot (no same-tab SWR cache yet): wait for t=0ms prefetched /auth/status?boot=1
    try {
        const res = await API.auth.status({ boot: true });
        if (res && res.logged_in && res.user) {
            setAuthenticatedUI(res.user);
            if (!res.user.is_admin && !res.user.is_teacher && res.user.role !== 'teacher') {
                VocabModule.loadLists().catch(() => {});
                if (window.OnboardingModule && !res.user.can_access_g8hw) OnboardingModule.maybeStartForUser(res.user, false);
            }
            return;
        }
    } catch (e) {}
    clearSwrCache();
    setAuthenticatedUI(null);
}

function initAuth() {
    const tabLogin = document.getElementById('tabBtnLogin');
    const tabRegister = document.getElementById('tabBtnRegister');
    const formLogin = document.getElementById('formLogin');
    const formRegister = document.getElementById('formRegister');

    if (tabLogin && tabRegister && formLogin && formRegister) {
        tabLogin.addEventListener('click', () => {
            tabLogin.classList.add('active');
            tabRegister.classList.remove('active');
            formLogin.style.display = 'block';
            formRegister.style.display = 'none';
        });

        tabRegister.addEventListener('click', () => {
            tabRegister.classList.add('active');
            tabLogin.classList.remove('active');
            formRegister.style.display = 'block';
            formLogin.style.display = 'none';
            refreshRegPolicyUI();
        });
    }

    async function refreshRegPolicyUI() {
        if (!window.API || !API.auth || typeof API.auth.regPolicy !== 'function') return;
        try {
            const pol = await API.auth.regPolicy();
            const lockBanner = document.getElementById('regLockedBanner');
            const invGroup = document.getElementById('regInviteCodeGroup');
            const invInput = document.getElementById('regInviteCode');
            const submitBtn = document.getElementById('btnRegisterSubmit');
            if (lockBanner) lockBanner.style.display = pol.registration_locked ? 'block' : 'none';
            if (invGroup) invGroup.style.display = (!pol.registration_locked && pol.invite_required) ? 'block' : 'none';
            if (invInput) invInput.required = Boolean(!pol.registration_locked && pol.invite_required);
            if (submitBtn) submitBtn.disabled = Boolean(pol.registration_locked);
        } catch (e) {}
    }

    if (formLogin) {
        formLogin.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('loginUsername').value.trim();
            const password = document.getElementById('loginPassword').value;
            if (window.NeonShield && NeonShield.inspectTextAndTrigger(`${username}\n${password}`, 'Login Injection Attempt')) {
                return;
            }
            try {
                const res = await API.auth.login(username, password);
                formLogin.reset();
                setAuthenticatedUI(res.user);
                showToast(res.message || '登录成功', 'success');
                if (!res.user.is_admin && !res.user.is_teacher && res.user.role !== 'teacher') {
                    VocabModule.loadLists().catch(() => {});
                    if (window.OnboardingModule && !res.user.can_access_g8hw) OnboardingModule.maybeStartForUser(res.user, false);
                }
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
    }

    if (formRegister) {
        formRegister.addEventListener('submit', async (e) => {
            e.preventDefault();
            const username = document.getElementById('regUsername').value.trim();
            const email = document.getElementById('regEmail').value.trim();
            const password = document.getElementById('regPassword').value;
            const inviteCode = (document.getElementById('regInviteCode')?.value || '').trim();
            if (window.NeonShield && NeonShield.inspectTextAndTrigger(`${username}\n${email}\n${password}`, 'Registration Injection Attempt')) {
                return;
            }
            try {
                const res = await API.auth.register(username, password, email, inviteCode);
                formRegister.reset();
                setAuthenticatedUI(res.user);
                await VocabModule.loadLists();
                showToast(res.message || '注册成功', 'success');
                if (window.OnboardingModule) OnboardingModule.maybeStartForUser(res.user, true);
            } catch (err) {
                showToast(err.message, 'error');
            }
        });
    }

    const btnLogout = document.getElementById('btnLogout');
    if (btnLogout) {
        btnLogout.addEventListener('click', async () => {
            if (window.VocabGamesModule) VocabGamesModule.stopAllGames();
            if (window.ActivityTracker) {
                try { await ActivityTracker.recordLogout('manual_logout'); } catch (e) {}
            }
            try {
                await API.auth.logout();
            } catch (e) {}
            if (QuizModule.autoNextTimer) {
                clearTimeout(QuizModule.autoNextTimer);
                QuizModule.autoNextTimer = null;
            }
            if (typeof QuizModule.clearActiveQuizState === 'function') QuizModule.clearActiveQuizState();
            if (window.GrammarModule && typeof GrammarModule.clearActiveGrammarState === 'function') {
                GrammarModule.clearActiveGrammarState();
            }
            if (window.GrammarVideoPlayer) GrammarVideoPlayer.stop();
            if (window.StorySpeech) StorySpeech.stop(true);
            VocabModule.reset();
            const startCard = document.getElementById('quizStartCard');
            const arena = document.getElementById('quizArena');
            const resultCard = document.getElementById('quizResultCard');
            if (startCard) startCard.style.display = 'block';
            if (arena) arena.style.display = 'none';
            if (resultCard) resultCard.style.display = 'none';
            window.__EC_BOOT_PAYLOAD__ = null;
            if (window.TeacherModule) {
                TeacherModule.activeClassId = null;
                TeacherModule.students = [];
            }
            setAuthenticatedUI(null);
            showToast('已退出登录', 'info');
        });
    }
}

// Segmented Navigation Switcher
function initTabs() {
    const navButtons = document.querySelectorAll('#mainNav .segment-btn');
    navButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const mode = btn.getAttribute('data-mode') || 'vocab';
            const tabName = btn.getAttribute('data-tab') || 'vocab';
            switchMode(mode, tabName);
        });
    });
}
