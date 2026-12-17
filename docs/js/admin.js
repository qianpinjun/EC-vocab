// School Admin Console Module: Account Status Monitoring & Global/Per-User Word Bank Control

const AdminModule = {
    accounts: [],
    loginLogs: [],
    loginStatusFilter: 'all',
    securityPolicy: { registration_locked: false, invite_code: '', blocked_ips: [] },
    currentAdminIp: '',
    classesData: { classes: [], teachers: [], students: [] },
    activeSubTab: 'accounts',
    currentScope: 'template',
    currentBanks: [],
    selectedListId: null,
    selectedListName: '',

    init() {
        const subTabs = document.querySelectorAll('#adminSubTabs .lb-sort-btn');
        subTabs.forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-admin-tab') || 'accounts';
                this.activeSubTab = target;
                subTabs.forEach(b => b.classList.toggle('active', b === btn));
                const accPanel = document.getElementById('adminPanelAccounts');
                const clsPanel = document.getElementById('adminPanelClasses');
                const logPanel = document.getElementById('adminPanelLogins');
                const bankPanel = document.getElementById('adminPanelBanks');
                const hubPanel = document.getElementById('adminPanelHub');
                if (accPanel) accPanel.style.display = target === 'accounts' ? 'block' : 'none';
                if (clsPanel) clsPanel.style.display = target === 'classes' ? 'block' : 'none';
                if (logPanel) logPanel.style.display = target === 'logins' ? 'block' : 'none';
                if (bankPanel) bankPanel.style.display = target === 'banks' ? 'block' : 'none';
                if (hubPanel) hubPanel.style.display = target === 'hub' ? 'block' : 'none';
                if (target === 'classes') this.loadClasses();
                if (target === 'logins') this.loadLoginLogs();
                if (target === 'banks') this.loadWordbanks();
                if (target === 'hub' && window.HubModule) HubModule.loadAdminHub();
            });
        });

        const formCreateClass = document.getElementById('formAdminCreateClass');
        if (formCreateClass) {
            formCreateClass.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleCreateClass();
            });
        }

        const formCreateTeacher = document.getElementById('formAdminCreateTeacher');
        if (formCreateTeacher) {
            formCreateTeacher.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleCreateTeacher();
            });
        }

        const stuGroupSearch = document.getElementById('adminStudentGroupSearch');
        if (stuGroupSearch) {
            stuGroupSearch.addEventListener('input', () => this.renderStudentGroupingTable(stuGroupSearch.value.trim().toLowerCase()));
        }

        const searchEl = document.getElementById('adminAccountSearch');
        if (searchEl) {
            searchEl.addEventListener('input', () => this.renderAccountsTable(searchEl.value.trim().toLowerCase()));
        }

        const logSearchEl = document.getElementById('adminLoginSearch');
        if (logSearchEl) {
            logSearchEl.addEventListener('input', () => this.renderLoginLogsTable());
        }

        const logStatusBtns = document.querySelectorAll('#adminLoginStatusFilter .lb-sort-btn');
        logStatusBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.loginStatusFilter = btn.getAttribute('data-log-status') || 'all';
                logStatusBtns.forEach(b => b.classList.toggle('active', b === btn));
                this.renderLoginLogsTable();
            });
        });

        const clearLogBtn = document.getElementById('btnAdminClearLogFilter');
        if (clearLogBtn) {
            clearLogBtn.addEventListener('click', () => {
                if (logSearchEl) logSearchEl.value = '';
                this.loginStatusFilter = 'all';
                logStatusBtns.forEach(b => b.classList.toggle('active', b.getAttribute('data-log-status') === 'all'));
                this.renderLoginLogsTable();
            });
        }

        const btnRefresh = document.getElementById('btnAdminRefresh');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => this.loadAll(true));
        }

        const btnSaveSec = document.getElementById('btnAdminSaveSecPolicy');
        if (btnSaveSec) {
            btnSaveSec.addEventListener('click', () => this.handleSaveSecurityPolicy());
        }
        const regLockToggle = document.getElementById('adminRegLockToggle');
        if (regLockToggle) {
            regLockToggle.addEventListener('change', () => this.handleSaveSecurityPolicy());
        }
        const btnBlockIp = document.getElementById('btnAdminBlockIp');
        if (btnBlockIp) {
            btnBlockIp.addEventListener('click', async () => {
                const inp = document.getElementById('adminBlockIpInput');
                const targetIp = (inp?.value || '').trim();
                if (!targetIp) {
                    showToast('请先输入要封禁的 IP 地址', 'warning');
                    return;
                }
                await this.handleBlockIp(targetIp, '管理员手动封禁');
                if (inp) inp.value = '';
            });
        }

        const scopeSel = document.getElementById('adminBankScopeSelect');
        if (scopeSel) {
            scopeSel.addEventListener('change', () => {
                this.currentScope = scopeSel.value;
                this.selectedListId = null;
                this.renderWordEditorClosed();
                this.loadWordbanks();
            });
        }

        const createForm = document.getElementById('formAdminCreateBank');
        if (createForm) {
            createForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleCreateWordbank();
            });
        }

        const addWordsForm = document.getElementById('formAdminAddWords');
        if (addWordsForm) {
            addWordsForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleAddWordsToBank();
            });
        }
    },

    esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    fmtTime(ts) {
        if (!ts) return '—';
        if (window.LeaderboardModule && typeof LeaderboardModule.formatTime === 'function') {
            return LeaderboardModule.formatTime(ts);
        }
        return String(ts).slice(0, 16);
    },

    fmtExactTime(ts) {
        if (!ts) return '—';
        const raw = String(ts).trim();
        let iso = raw;
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) {
            iso = raw.replace(' ', 'T') + 'Z';
        }
        const dt = new Date(iso);
        if (Number.isNaN(dt.getTime())) return raw.slice(0, 19);
        const pad = (n) => String(n).padStart(2, '0');
        return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}:${pad(dt.getSeconds())}`;
    },

    deviceIcon(label) {
        const low = String(label || '').toLowerCase();
        if (low.includes('iphone') || low.includes('android phone')) return 'fa-solid fa-mobile-screen';
        if (low.includes('ipad') || low.includes('tablet')) return 'fa-solid fa-tablet-screen-button';
        if (low.includes('mac') || low.includes('windows') || low.includes('chromebook') || low.includes('linux')) {
            return 'fa-solid fa-laptop';
        }
        return 'fa-solid fa-desktop';
    },

    eventTagHtml(eventType) {
        const ev = String(eventType || 'login').toLowerCase();
        if (ev === 'register') return '<span class="admin-event-tag ev-register">新注册</span>';
        if (ev === 'failed') return '<span class="admin-event-tag ev-failed">密码错误</span>';
        if (ev === 'disabled') return '<span class="admin-event-tag ev-disabled">停用拦截</span>';
        if (ev === 'hack_attempt') return '<span class="admin-event-tag ev-disabled">入侵拦截</span>';
        if (ev === 'speed_anomaly') return '<span class="admin-event-tag ev-disabled">异常刷题速率</span>';
        if (ev === 'anti_addiction_ban') return '<span class="admin-event-tag ev-disabled">防沉迷封禁10m</span>';
        if (ev === 'anti_addiction_pass') return '<span class="admin-event-tag ev-resume">防沉迷抽测通过</span>';
        if (ev === 'session_resume') return '<span class="admin-event-tag ev-resume">自动续登</span>';
        if (ev === 'tab_close') return '<span class="admin-event-tag ev-leave">关闭离开</span>';
        if (ev === 'logout') return '<span class="admin-event-tag ev-login">主动登出</span>';
        if (ev === 'idle_timeout') return '<span class="admin-event-tag ev-failed">15m无操作登出</span>';
        return '<span class="admin-event-tag ev-login">登录</span>';
    },

    async loadAll(notify = false) {
        if (!window.API || !API.admin) return;
        try {
            let res = null;
            if (!notify && window.__EC_BOOT_PAYLOAD__ && window.__EC_BOOT_PAYLOAD__.boot_admin) {
                res = window.__EC_BOOT_PAYLOAD__.boot_admin;
                window.__EC_BOOT_PAYLOAD__.boot_admin = null;
                if (res && res.summary && res.summary.template_list_count === undefined && window.EC_SEED_DATA) {
                    res.summary.template_list_count = (window.EC_SEED_DATA.lists || []).length;
                    res.summary.template_word_count = (window.EC_SEED_DATA.words || []).length;
                }
            } else {
                res = await API.admin.overview();
            }
            this.accounts = res.accounts || [];
            if (window.saveSwrBoot) window.saveSwrBoot('boot_admin', res);
            const sum = res.summary || {};

            const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
            setTxt('adminStatStudents', sum.student_count ?? 0);
            setTxt('adminStatVocab', sum.total_vocab_reviewed ?? 0);
            setTxt('adminStatGrammar', sum.total_grammar_completed ?? 0);
            setTxt('adminStatBanks', `${sum.template_list_count ?? 0} 单元 / ${sum.template_word_count ?? 0} 词`);

            this.populateScopeDropdown();
            const q = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
            this.renderAccountsTable(q);
            if (this.activeSubTab === 'classes') {
                await this.loadClasses();
            } else if (this.activeSubTab === 'logins') {
                await this.loadLoginLogs();
            } else if (this.activeSubTab === 'banks') {
                await this.loadWordbanks();
            } else if (this.activeSubTab === 'hub' && window.HubModule) {
                await HubModule.loadAdminHub();
            } else if (window.HubModule) {
                HubModule.refreshAdminUnreadBadge();
            }
            if (notify) showToast('管理后台数据已刷新', 'success');
        } catch (err) {
            showToast('加载管理后台失败: ' + err.message, 'error');
        }
    },

    async loadLoginLogs() {
        const tbody = document.getElementById('adminLoginLogsBody');
        if (!tbody || !window.API || !API.admin || typeof API.admin.getLoginLogs !== 'function') return;
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:1.75rem; color:var(--text-muted);">正在加载登录详情记录...</td></tr>';
        try {
            const [res, secRes] = await Promise.all([
                API.admin.getLoginLogs('', 200),
                (typeof API.admin.getSecurity === 'function' ? API.admin.getSecurity().catch(() => null) : Promise.resolve(null)),
            ]);
            if (secRes && secRes.policy) {
                this.securityPolicy = secRes.policy;
                this.currentAdminIp = secRes.current_admin_ip || '';
                this.renderSecurityShield();
            }
            this.loginLogs = Array.isArray(res.logs) ? res.logs : [];
            this.renderLoginLogsTable();
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.75rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</td></tr>`;
        }
    },

    renderSecurityShield() {
        const pol = this.securityPolicy || { registration_locked: false, invite_code: '', blocked_ips: [] };
        const toggle = document.getElementById('adminRegLockToggle');
        const invInput = document.getElementById('adminInviteCodeInput');
        const pill = document.getElementById('adminSecStatusPill');
        const listEl = document.getElementById('adminBlockedIpsList');
        if (toggle) toggle.checked = Boolean(pol.registration_locked);
        if (invInput && document.activeElement !== invInput) invInput.value = pol.invite_code || '';
        const blocked = Array.isArray(pol.blocked_ips) ? pol.blocked_ips : [];
        if (pill) {
            const parts = [];
            if (pol.registration_locked) parts.push('注册已锁定');
            else if (pol.invite_code) parts.push('邀请码保护中');
            else parts.push('自由注册');
            parts.push(`已封禁 ${blocked.length} 个 IP`);
            pill.textContent = parts.join(' · ');
        }
        if (listEl) {
            if (!blocked.length) {
                listEl.innerHTML = '<span style="font-size:0.78rem; color:var(--text-muted);">当前黑名单为空（可在下方日志中一键封禁可疑 IP）</span>';
            } else {
                listEl.innerHTML = blocked.map(b => `
                    <span class="sec-blocked-chip" title="${this.esc(b.reason || '')}">
                        <code>${this.esc(b.ip)}</code>
                        <button type="button" data-unblock-ip="${this.esc(b.ip)}" title="解除封禁">&times;</button>
                    </span>
                `).join('');
                listEl.querySelectorAll('button[data-unblock-ip]').forEach(btn => {
                    btn.addEventListener('click', async () => {
                        const ip = btn.getAttribute('data-unblock-ip');
                        if (!confirm(`确定解除对 IP「${ip}」的封禁吗？`)) return;
                        try {
                            const res = await API.admin.unblockIp(ip);
                            if (res.policy) this.securityPolicy = res.policy;
                            this.renderSecurityShield();
                            this.renderLoginLogsTable();
                            showToast(res.message || '已解封', 'success');
                        } catch (err) {
                            showToast(err.message, 'error');
                        }
                    });
                });
            }
        }
    },

    async handleSaveSecurityPolicy() {
        const toggle = document.getElementById('adminRegLockToggle');
        const invInput = document.getElementById('adminInviteCodeInput');
        try {
            const res = await API.admin.updateSecurityPolicy({
                registration_locked: Boolean(toggle?.checked),
                invite_code: (invInput?.value || '').trim(),
            });
            if (res.policy) this.securityPolicy = res.policy;
            this.renderSecurityShield();
            showToast(res.message || '安全策略已保存', 'success');
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    async handleBlockIp(ip, reason = '管理员手动封禁') {
        if (!confirm(`确认永久封禁 IP「${ip}」吗？封禁后该 IP 的所有请求将被防火墙立即拦截。`)) return;
        try {
            const res = await API.admin.blockIp(ip, reason);
            if (res.policy) this.securityPolicy = res.policy;
            this.renderSecurityShield();
            this.renderLoginLogsTable();
            showToast(res.message || `已封禁 IP ${ip}`, 'success');
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    renderLoginLogsTable() {
        const tbody = document.getElementById('adminLoginLogsBody');
        if (!tbody) return;
        const q = (document.getElementById('adminLoginSearch')?.value || '').trim().toLowerCase();
        const status = this.loginStatusFilter || 'all';
        const clearBtn = document.getElementById('btnAdminClearLogFilter');
        if (clearBtn) {
            clearBtn.style.display = (q || status !== 'all') ? 'inline-flex' : 'none';
        }

        let rows = this.loginLogs.slice();
        if (status === 'ok') {
            rows = rows.filter(r => r.success !== false);
        } else if (status === 'fail') {
            rows = rows.filter(r => r.success === false);
        }
        if (q) {
            rows = rows.filter(r =>
                String(r.username || '').toLowerCase().includes(q) ||
                String(r.ip_address || '').toLowerCase().includes(q) ||
                String(r.device_label || '').toLowerCase().includes(q) ||
                String(r.user_agent || '').toLowerCase().includes(q)
            );
        }

        const countEl = document.getElementById('adminLoginCount');
        if (countEl) {
            countEl.textContent = (q || status !== 'all')
                ? `${rows.length} / ${this.loginLogs.length} 条记录`
                : `${rows.length} 条记录`;
        }

        if (!rows.length) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:2rem; color:var(--text-muted);">暂无匹配的登录日志记录（账号完成登录后将自动在此记录时间、设备与 IP）</td></tr>';
            return;
        }

        const blockedSet = new Set((this.securityPolicy?.blocked_ips || []).map(b => String(b.ip || '').trim()));
        tbody.innerHTML = rows.map(r => {
            const ok = r.success !== false;
            const iconCls = this.deviceIcon(r.device_label);
            const ipVal = r.ip_address || 'unknown';
            const devLabel = r.device_label || 'Unknown Device';
            const uaTitle = r.user_agent ? `原始 User-Agent: ${r.user_agent}` : devLabel;
            const statusPill = ok
                ? '<span class="admin-status-pill status-active">成功</span>'
                : '<span class="admin-status-pill status-disabled">失败</span>';
            const isBlocked = blockedSet.has(ipVal);
            const canBlock = ipVal && ipVal !== 'unknown' && ipVal !== this.currentAdminIp;
            const ipAction = isBlocked
                ? '<span class="t-status-pill is-rejected" style="margin-left:0.3rem; font-size:0.68rem;">已封禁</span>'
                : (canBlock ? `<button type="button" class="btn-mini is-danger" style="margin-left:0.35rem; padding:0.12rem 0.4rem; font-size:0.7rem;" data-log-block-ip="${this.esc(ipVal)}">封禁</button>` : '');

            return `
                <tr class="${ok ? '' : 'admin-log-row-fail'}">
                    <td class="admin-log-time">${this.esc(this.fmtExactTime(r.created_at))}</td>
                    <td>
                        <div class="admin-log-user">
                            <strong>${this.esc(r.username)}</strong>
                            ${this.eventTagHtml(r.event_type)}
                        </div>
                    </td>
                    <td>
                        <div class="admin-device-cell" title="${this.esc(uaTitle)}">
                            <i class="${iconCls}"></i>
                            <span>${this.esc(devLabel)}</span>
                        </div>
                    </td>
                    <td><code class="admin-ip-chip">${this.esc(ipVal)}</code>${ipAction}</td>
                    <td style="text-align:right;">${statusPill}</td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('button[data-log-block-ip]').forEach(btn => {
            btn.addEventListener('click', () => {
                const ip = btn.getAttribute('data-log-block-ip');
                if (ip) this.handleBlockIp(ip, '安全日志一键封禁');
            });
        });
    },

    openLogsForUser(username) {
        const logTabBtn = document.querySelector('#adminSubTabs .lb-sort-btn[data-admin-tab="logins"]');
        const logSearchEl = document.getElementById('adminLoginSearch');
        const clearBtn = document.getElementById('btnAdminClearLogFilter');
        const logStatusBtns = document.querySelectorAll('#adminLoginStatusFilter .lb-sort-btn');
        this.loginStatusFilter = 'all';
        logStatusBtns.forEach(b => b.classList.toggle('active', b.getAttribute('data-log-status') === 'all'));
        if (logSearchEl) logSearchEl.value = username || '';
        if (clearBtn) clearBtn.style.display = username ? 'inline-flex' : 'none';
        if (logTabBtn) logTabBtn.click();
    },

    populateScopeDropdown() {
        const sel = document.getElementById('adminBankScopeSelect');
        if (!sel) return;
        const prev = this.currentScope || 'template';
        sel.innerHTML = `<option value="template">全校默认公共词库模板（所有新注册学生继承）</option>`;
        this.accounts.forEach(acc => {
            if (acc.is_admin || acc.is_teacher || acc.role === 'teacher') return;
            const opt = document.createElement('option');
            opt.value = `user:${acc.id}`;
            opt.textContent = `学生个人词库：${acc.username}（${acc.list_count} 单元 · ${acc.word_count} 词）`;
            sel.appendChild(opt);
        });
        const exists = Array.from(sel.options).some(o => o.value === prev);
        this.currentScope = exists ? prev : 'template';
        sel.value = this.currentScope;
    },

    renderAccountsTable(query = '') {
        const tbody = document.getElementById('adminAccountsBody');
        if (!tbody) return;
        let list = this.accounts;
        if (query) {
            list = list.filter(a =>
                String(a.username || '').toLowerCase().includes(query) ||
                String(a.email || '').toLowerCase().includes(query) ||
                String(a.last_login_ip || '').toLowerCase().includes(query) ||
                String(a.last_login_device || '').toLowerCase().includes(query)
            );
        }
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:2rem; color:var(--text-muted);">暂无匹配的账号记录</td></tr>';
            return;
        }

        tbody.innerHTML = list.map(a => {
            const isTeacher = Boolean(a.is_teacher || a.role === 'teacher');
            const statusHtml = a.is_admin
                ? '<span class="admin-status-pill role-admin">管理员</span>'
                : (isTeacher
                    ? (a.is_disabled
                        ? '<span class="admin-status-pill status-disabled">教师·停用</span>'
                        : '<span class="admin-status-pill role-teacher">教师</span>')
                    : (a.is_disabled
                        ? '<span class="admin-status-pill status-disabled">已停用</span>'
                        : '<span class="admin-status-pill status-active">正常</span>'));

            const classTagHtml = (!a.is_admin && !isTeacher && a.class_name)
                ? `<span class="admin-class-pill">${this.esc(a.class_name)}</span>`
                : '';

            const loginMetaParts = [a.last_login_device, a.last_login_ip].filter(Boolean);
            const loginMetaText = loginMetaParts.join(' · ');
            const loginMetaHtml = loginMetaText
                ? `<div class="admin-last-login-meta" title="${this.esc('最近登录：' + (a.last_login_at ? this.fmtExactTime(a.last_login_at) + ' · ' : '') + loginMetaText)}">${this.esc(loginMetaText)}</div>`
                : '';

            const actionsHtml = a.is_admin
                ? `
                    <div class="admin-row-actions">
                        <button type="button" class="btn-mini" data-act="logs" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">日志</button>
                    </div>
                `
                : `
                    <div class="admin-row-actions">
                        ${isTeacher ? '' : `<button type="button" class="btn-mini is-ok" data-act="tracking" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}" title="查看全部做题日志、错题与在线时长">学情${(a.total_wrong_count || a.wrong_question_count) ? `(${a.total_wrong_count || a.wrong_question_count})` : ''}</button>`}
                        <button type="button" class="btn-mini" data-act="logs" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}" title="查看登录时间、设备与 IP">日志</button>
                        ${isTeacher ? '' : `<button type="button" class="btn-mini" data-act="banks" data-id="${this.esc(a.id)}">词库</button>`}
                        <button type="button" class="btn-mini" data-act="pwd" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">改密</button>
                        ${isTeacher ? '' : `<button type="button" class="btn-mini" data-act="reset" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">清零</button>`}
                        <button type="button" class="btn-mini ${a.is_disabled ? 'is-ok' : 'is-warn'}" data-act="toggle" data-id="${this.esc(a.id)}">${a.is_disabled ? '启用' : '停用'}</button>
                        <button type="button" class="btn-mini is-danger" data-act="del" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">删除</button>
                    </div>
                `;

            const trkBadges = [];
            if (!a.is_admin && !isTeacher) {
                if (a.over_1h_count > 0) trkBadges.push(`<span class="track-alert-pill is-web" title="单次在线超过 1 小时">⏰ 超时>1h</span>`);
                if (a.over_30m_game_count > 0) trkBadges.push(`<span class="track-alert-pill is-game" title="游玩词汇游戏超过 30 分钟">🎮 词游>30m</span>`);
                if (a.idle_timeout_count > 0) trkBadges.push(`<span class="track-alert-pill is-idle" title="15 分钟无操作自动登出">💤 15m静默×${a.idle_timeout_count}</span>`);
                if (a.speed_anomaly_count > 0) trkBadges.push(`<span class="track-alert-pill is-speed" title="短时间刷题速率异常偏高">⚡ 刷题过快×${a.speed_anomaly_count}</span>`);
                if (a.anti_addiction_ban_until && Date.parse(a.anti_addiction_ban_until) > Date.now()) {
                    trkBadges.push(`<span class="track-alert-pill is-speed" title="正在 10 分钟防沉迷冷却中">🔒 防沉迷冷却中</span>`);
                } else if (a.anti_addiction_ban_count > 0) {
                    trkBadges.push(`<span class="track-alert-pill is-game" title="30 分钟防沉迷抽测未达 80% 触发 10 分钟封禁">🛡️ 防沉迷封禁×${a.anti_addiction_ban_count}</span>`);
                }
            }
            const trkBadgesHtml = trkBadges.length ? `<div style="display:flex; gap:0.3rem; flex-wrap:wrap; margin-top:0.25rem;">${trkBadges.join('')}</div>` : '';

            return `
                <tr class="${a.is_disabled ? 'admin-row-disabled' : ''}">
                    <td>
                        <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                            <strong>${this.esc(a.username)}</strong>
                            ${classTagHtml}
                        </div>
                        <div style="font-size:0.76rem; color:var(--text-muted);">${this.esc(a.email || '')}</div>
                        ${trkBadgesHtml}
                    </td>
                    <td>${statusHtml}</td>
                    <td class="lb-num">${a.vocab_reviewed}</td>
                    <td class="lb-num">${a.vocab_mastered}</td>
                    <td class="lb-num">${a.grammar_completed}</td>
                    <td class="lb-num">${a.accuracy_pct}%</td>
                    <td class="lb-num">${a.list_count} / ${a.word_count}</td>
                    <td class="lb-time">
                        <div>${this.esc(this.fmtTime(a.last_active_at || a.last_login_at))}</div>
                        ${loginMetaHtml}
                    </td>
                    <td>${actionsHtml}</td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('button[data-act]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const act = btn.getAttribute('data-act');
                const uid = btn.getAttribute('data-id');
                const uname = btn.getAttribute('data-name') || uid;

                try {
                    if (act === 'tracking') {
                        this.openStudentTrackingModal(uid, uname, 'admin');
                    } else if (act === 'logs') {
                        this.openLogsForUser(uname);
                    } else if (act === 'banks') {
                        this.currentScope = `user:${uid}`;
                        const bankTabBtn = document.querySelector('#adminSubTabs .lb-sort-btn[data-admin-tab="banks"]');
                        if (bankTabBtn) bankTabBtn.click();
                        const sel = document.getElementById('adminBankScopeSelect');
                        if (sel) sel.value = this.currentScope;
                        this.selectedListId = null;
                        this.renderWordEditorClosed();
                        await this.loadWordbanks();
                    } else if (act === 'pwd') {
                        const np = prompt(`为同学「${uname}」设置新密码（至少 4 位）：`);
                        if (np === null) return;
                        const res = await API.admin.resetPassword(uid, np);
                        showToast(res.message || '密码已重置', 'success');
                    } else if (act === 'reset') {
                        if (!confirm(`确认将「${uname}」的词汇与语法刷题统计全部清零吗？`)) return;
                        const target = this.accounts.find(a => String(a.id) === String(uid));
                        const prevSnap = target ? { ...target } : null;
                        if (target) {
                            target.vocab_reviewed = 0;
                            target.vocab_mastered = 0;
                            target.grammar_completed = 0;
                            target.accuracy_pct = 0;
                            const q = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
                            this.renderAccountsTable(q);
                        }
                        try {
                            const res = await API.admin.resetStats(uid);
                            showToast(res.message || '统计已清零', 'success');
                        } catch (err) {
                            if (target && prevSnap) Object.assign(target, prevSnap);
                            const q = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
                            this.renderAccountsTable(q);
                            throw err;
                        }
                    } else if (act === 'toggle') {
                        const target = this.accounts.find(a => String(a.id) === String(uid));
                        const prevDisabled = target ? Boolean(target.is_disabled) : false;
                        if (target) {
                            target.is_disabled = !prevDisabled;
                            const q = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
                            this.renderAccountsTable(q);
                        }
                        // Also mirror status immediately into classesData if loaded
                        const stuEntry = (this.classesData?.students || []).find(s => String(s.id) === String(uid));
                        if (stuEntry) stuEntry.is_disabled = !prevDisabled;
                        try {
                            const res = await API.admin.toggleStatus(uid);
                            showToast(res.message || '状态已更新', 'success');
                        } catch (err) {
                            if (target) target.is_disabled = prevDisabled;
                            if (stuEntry) stuEntry.is_disabled = prevDisabled;
                            const q = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
                            this.renderAccountsTable(q);
                            throw err;
                        }
                    } else if (act === 'del') {
                        if (!confirm(`确定永久删除账号「${uname}」及其全部个人词库吗？此操作不可恢复！`)) return;
                        const prevAccounts = this.accounts.slice();
                        this.accounts = this.accounts.filter(a => String(a.id) !== String(uid));
                        const q = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
                        this.renderAccountsTable(q);
                        const statEl = document.getElementById('adminStatStudents');
                        if (statEl) statEl.textContent = this.accounts.filter(a => !a.is_admin && !a.is_teacher && a.role !== 'teacher').length;
                        try {
                            const res = await API.admin.deleteUser(uid);
                            showToast(res.message || '账号已删除', 'success');
                            this.populateScopeDropdown();
                        } catch (err) {
                            this.accounts = prevAccounts;
                            this.renderAccountsTable(q);
                            throw err;
                        }
                    }
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });
    },

    async loadWordbanks() {
        const listWrap = document.getElementById('adminBanksList');
        if (!listWrap) return;
        listWrap.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">正在载入词库单元...</div>';
        try {
            const res = await API.admin.getWordbanks(this.currentScope);
            this.currentBanks = res.lists || [];
            this.renderWordbanksList();
        } catch (err) {
            listWrap.innerHTML = `<div style="padding:1.25rem; color:var(--state-error);">载入失败：${this.esc(err.message)}</div>`;
        }
    },

    renderWordbanksList() {
        const listWrap = document.getElementById('adminBanksList');
        if (!listWrap) return;
        if (!this.currentBanks.length) {
            listWrap.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">该范围下暂无词库单元，可在左侧新建。</div>';
            return;
        }
        listWrap.innerHTML = this.currentBanks.map(b => `
            <div class="admin-bank-item ${String(this.selectedListId) === String(b.id) ? 'is-selected' : ''}">
                <div class="admin-bank-info">
                    <strong>${this.esc(b.name)}</strong>
                    <div class="admin-bank-meta">${this.esc(b.description || '无描述')} · <b>${b.word_count} 词</b></div>
                </div>
                <div class="admin-row-actions">
                    <button type="button" class="btn-mini" data-bank-act="open" data-lid="${this.esc(b.id)}" data-name="${this.esc(b.name)}">管理词汇</button>
                    <button type="button" class="btn-mini is-ok" data-bank-act="broadcast" data-lid="${this.esc(b.id)}" data-name="${this.esc(b.name)}" title="推送该单元及全部词汇给所有现有学生">推送全校</button>
                    <button type="button" class="btn-mini is-danger" data-bank-act="del" data-lid="${this.esc(b.id)}" data-name="${this.esc(b.name)}">删除</button>
                </div>
            </div>
        `).join('');

        listWrap.querySelectorAll('button[data-bank-act]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const act = btn.getAttribute('data-bank-act');
                const lid = btn.getAttribute('data-lid');
                const name = btn.getAttribute('data-name') || '';
                try {
                    if (act === 'open') {
                        this.selectedListId = lid;
                        this.selectedListName = name;
                        this.renderWordbanksList();
                        await this.loadWordsInSelectedBank();
                    } else if (act === 'broadcast') {
                        if (!confirm(`确认将词库单元「${name}」同步推送给全校所有现有学生账号吗？（已有同名单元时会自动合并新增词汇，不重复）`)) return;
                        const res = await API.admin.broadcastBank(this.currentScope, lid);
                        showToast(res.message || '推送完成', 'success');
                        await this.loadAll();
                    } else if (act === 'del') {
                        if (!confirm(`确定删除词库单元「${name}」及其所有词汇吗？`)) return;
                        const res = await API.admin.deleteWordbank(this.currentScope, lid);
                        showToast(res.message || '已删除', 'success');
                        if (String(this.selectedListId) === String(lid)) {
                            this.selectedListId = null;
                            this.renderWordEditorClosed();
                        }
                        await this.loadAll();
                    }
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });
    },

    renderWordEditorClosed() {
        const box = document.getElementById('adminBankWordsBox');
        if (box) box.style.display = 'none';
    },

    async loadWordsInSelectedBank() {
        const box = document.getElementById('adminBankWordsBox');
        const title = document.getElementById('adminSelectedBankTitle');
        const tbody = document.getElementById('adminBankWordsBody');
        if (!box || !tbody || !this.selectedListId) return;

        box.style.display = 'block';
        if (title) title.textContent = `当前编辑单元：${this.selectedListName}`;
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1.25rem; color:var(--text-muted);">载入词汇中...</td></tr>';

        try {
            const res = await API.admin.getBankWords(this.currentScope, this.selectedListId);
            const words = res.words || [];
            if (!words.length) {
                tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1.25rem; color:var(--text-muted);">该单元暂无词汇，请在上方批量录入。</td></tr>';
                return;
            }
            tbody.innerHTML = words.map(w => `
                <tr>
                    <td><strong>${this.esc(w.word)}</strong></td>
                    <td>${this.esc(w.meaning)}</td>
                    <td style="font-size:0.82rem; color:var(--text-secondary);">${this.esc(w.example_en || '（自动匹配情境）')}</td>
                    <td style="text-align:right;">
                        <button type="button" class="btn-mini is-danger" data-del-wid="${this.esc(w.id)}">移除</button>
                    </td>
                </tr>
            `).join('');

            tbody.querySelectorAll('button[data-del-wid]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const wid = btn.getAttribute('data-del-wid');
                    try {
                        await API.admin.deleteBankWord(this.currentScope, this.selectedListId, wid);
                        showToast('词汇已移除', 'success');
                        await this.loadWordsInSelectedBank();
                        await this.loadWordbanks();
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:1.25rem; color:var(--state-error);">${this.esc(err.message)}</td></tr>`;
        }
    },

    async handleCreateWordbank() {
        const nameEl = document.getElementById('adminNewBankName');
        const descEl = document.getElementById('adminNewBankDesc');
        const batchEl = document.getElementById('adminNewBankBatch');
        const pushEl = document.getElementById('adminNewBankPushAll');

        const name = (nameEl?.value || '').trim();
        const desc = (descEl?.value || '').trim();
        const batch = (batchEl?.value || '').trim();
        const pushAll = Boolean(pushEl && pushEl.checked);
        if (!name) {
            showToast('请输入新词库单元名称', 'warning');
            return;
        }
        try {
            const res = await API.admin.createWordbank(this.currentScope, name, desc, batch, pushAll);
            showToast(res.message || '词库单元已创建', 'success');
            if (nameEl) nameEl.value = '';
            if (descEl) descEl.value = '';
            if (batchEl) batchEl.value = '';
            await this.loadAll();
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    async handleAddWordsToBank() {
        if (!this.selectedListId) return;
        const textEl = document.getElementById('adminAddWordsText');
        const syncEl = document.getElementById('adminAddWordsSyncAll');
        const raw = (textEl?.value || '').trim();
        if (!raw) {
            showToast('请先输入要录入的词汇行', 'warning');
            return;
        }
        try {
            const res = await API.admin.addBankWords(this.currentScope, this.selectedListId, raw, Boolean(syncEl && syncEl.checked));
            showToast(res.message || '录入成功', 'success');
            if (textEl) textEl.value = '';
            await this.loadWordsInSelectedBank();
            await this.loadWordbanks();
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    async loadClasses(silent = false) {
        const grid = document.getElementById('adminClassesGrid');
        const tbody = document.getElementById('adminStudentGroupBody');
        if (!grid && !tbody) return;
        const hasExisting = (this.classesData?.classes?.length || 0) > 0 || (this.classesData?.students?.length || 0) > 0;
        if (!silent && !hasExisting) {
            if (grid) grid.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">正在载入班级与教师配置...</div>';
            if (tbody) tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1.5rem; color:var(--text-muted);">正在载入学生分组列表...</td></tr>';
        }

        try {
            const res = await API.admin.getClasses();
            this.classesData = {
                classes: res.classes || [],
                teachers: res.teachers || [],
                students: res.students || []
            };
            this.populateClassTeacherSelects();
            this.renderClassesGrid();
            const q = (document.getElementById('adminStudentGroupSearch')?.value || '').trim().toLowerCase();
            this.renderStudentGroupingTable(q);
        } catch (err) {
            if (grid) grid.innerHTML = `<div style="padding:1.25rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</div>`;
            if (tbody) tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:1.5rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</td></tr>`;
        }
    },

    populateClassTeacherSelects() {
        const newClassTeacherSel = document.getElementById('adminNewClassTeacher');
        if (newClassTeacherSel) {
            newClassTeacherSel.innerHTML = `<option value="">暂不指定教师</option>` +
                this.classesData.teachers.map(t => `<option value="${this.esc(t.id)}">${this.esc(t.username)}${t.is_disabled ? ' (已停用)' : ''}</option>`).join('');
        }
        const newTeacherClassSel = document.getElementById('adminNewTeacherClass');
        if (newTeacherClassSel) {
            newTeacherClassSel.innerHTML = `<option value="">暂不绑定班级</option>` +
                this.classesData.classes.map(c => `<option value="${this.esc(c.id)}">${this.esc(c.name)}</option>`).join('');
        }
    },

    renderClassesGrid() {
        const grid = document.getElementById('adminClassesGrid');
        if (!grid) return;
        const { classes, teachers } = this.classesData;
        if (!classes.length) {
            grid.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">暂无班级，请在左侧新建班级。</div>';
            return;
        }
        grid.innerHTML = classes.map(c => {
            const opts = `<option value="">未指派教师</option>` + teachers.map(t =>
                `<option value="${this.esc(t.id)}" ${String(c.teacher_user_id || '') === String(t.id) ? 'selected' : ''}>${this.esc(t.username)}${t.is_disabled ? ' (停用)' : ''}</option>`
            ).join('');
            return `
                <div class="admin-class-card">
                    <div class="admin-class-card-top">
                        <div>
                            <div class="admin-class-name">${this.esc(c.name)}</div>
                            <div class="admin-class-meta">
                                <span><i class="fa-solid fa-user-graduate"></i> ${c.student_count || 0} 位学生</span>
                                <span><i class="fa-solid fa-bullhorn"></i> ${c.announcement_count || 0} 条公告</span>
                            </div>
                        </div>
                        <div style="display:flex; gap:0.35rem; flex-shrink:0;">
                            <button type="button" class="btn-mini" data-rename-cls="${this.esc(c.id)}" data-cls-name="${this.esc(c.name)}">改名</button>
                            <button type="button" class="btn-mini is-danger" data-del-cls="${this.esc(c.id)}" data-cls-name="${this.esc(c.name)}">删除</button>
                        </div>
                    </div>
                    <div class="admin-class-teacher-row">
                        <label>任课教师</label>
                        <select class="form-input admin-inline-select" data-assign-teacher-cls="${this.esc(c.id)}">${opts}</select>
                    </div>
                </div>
            `;
        }).join('');

        grid.querySelectorAll('select[data-assign-teacher-cls]').forEach(sel => {
            sel.addEventListener('change', async () => {
                const cid = sel.getAttribute('data-assign-teacher-cls');
                const tid = sel.value || null;
                const clsObj = this.classesData.classes.find(c => String(c.id) === String(cid));
                const prevTid = clsObj ? clsObj.teacher_user_id : null;
                const prevTname = clsObj ? clsObj.teacher_username : '';
                const teacherObj = tid ? this.classesData.teachers.find(t => String(t.id) === String(tid)) : null;

                // 0ms optimistic update: update class card & student dropdown labels without blanking page
                if (clsObj) {
                    clsObj.teacher_user_id = tid;
                    clsObj.teacher_username = teacherObj ? teacherObj.username : '';
                    const q = (document.getElementById('adminStudentGroupSearch')?.value || '').trim().toLowerCase();
                    this.renderStudentGroupingTable(q);
                }
                try {
                    const res = await API.admin.assignTeacher(cid, tid);
                    showToast(res.message || '任课教师已更新', 'success');
                } catch (err) {
                    if (clsObj) {
                        clsObj.teacher_user_id = prevTid;
                        clsObj.teacher_username = prevTname;
                    }
                    this.renderClassesGrid();
                    const q = (document.getElementById('adminStudentGroupSearch')?.value || '').trim().toLowerCase();
                    this.renderStudentGroupingTable(q);
                    showToast(err.message, 'error');
                }
            });
        });

        grid.querySelectorAll('button[data-rename-cls]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const cid = btn.getAttribute('data-rename-cls');
                const oldName = btn.getAttribute('data-cls-name') || '';
                const input = prompt(`重命名班级「${oldName}」（不超过 60 字）：`, oldName);
                if (input === null) return;
                const nextName = input.trim();
                if (!nextName) {
                    showToast('班级名称不能为空', 'error');
                    return;
                }
                if (nextName.length > 60) {
                    showToast('班级名称不能超过 60 字', 'error');
                    return;
                }
                if (nextName === oldName) return;

                const clsObj = this.classesData.classes.find(c => String(c.id) === String(cid));
                const prevStudents = this.classesData.students.map(s => ({ id: s.id, class_name: s.class_name }));
                const prevAccounts = this.accounts.map(a => ({ id: a.id, class_name: a.class_name }));

                // 0ms optimistic update across class cards, dropdowns, student grouping & accounts overview
                if (clsObj) clsObj.name = nextName;
                this.classesData.students.forEach(s => {
                    if (String(s.class_id || '') === String(cid)) s.class_name = nextName;
                });
                this.accounts.forEach(a => {
                    if (String(a.class_id || '') === String(cid)) a.class_name = nextName;
                });
                this.populateClassTeacherSelects();
                this.renderClassesGrid();
                const q = (document.getElementById('adminStudentGroupSearch')?.value || '').trim().toLowerCase();
                this.renderStudentGroupingTable(q);
                const aq = (document.getElementById('adminAccountSearch')?.value || '').trim().toLowerCase();
                this.renderAccountsTable(aq);

                try {
                    const res = await API.admin.renameClass(cid, nextName);
                    showToast(res.message || `班级已重命名为「${nextName}」`, 'success');
                } catch (err) {
                    if (clsObj) clsObj.name = oldName;
                    prevStudents.forEach(ps => {
                        const s = this.classesData.students.find(x => String(x.id) === String(ps.id));
                        if (s) s.class_name = ps.class_name;
                    });
                    prevAccounts.forEach(pa => {
                        const a = this.accounts.find(x => String(x.id) === String(pa.id));
                        if (a) a.class_name = pa.class_name;
                    });
                    this.populateClassTeacherSelects();
                    this.renderClassesGrid();
                    this.renderStudentGroupingTable(q);
                    this.renderAccountsTable(aq);
                    showToast(err.message, 'error');
                }
            });
        });

        grid.querySelectorAll('button[data-del-cls]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const cid = btn.getAttribute('data-del-cls');
                const cname = btn.getAttribute('data-cls-name') || '';
                if (!confirm(`确定删除班级「${cname}」吗？该班学生的账号与学习进度会保留，仅变为“未分班”。`)) return;
                const prevClasses = this.classesData.classes.slice();
                const prevStudents = this.classesData.students.map(s => ({ ...s }));
                this.classesData.classes = this.classesData.classes.filter(c => String(c.id) !== String(cid));
                this.classesData.students.forEach(s => {
                    if (String(s.class_id || '') === String(cid)) {
                        s.class_id = null;
                        s.class_name = '';
                    }
                });
                this.accounts.forEach(a => {
                    if (String(a.class_id || '') === String(cid)) {
                        a.class_id = null;
                        a.class_name = '';
                    }
                });
                this.populateClassTeacherSelects();
                this.renderClassesGrid();
                const q = (document.getElementById('adminStudentGroupSearch')?.value || '').trim().toLowerCase();
                this.renderStudentGroupingTable(q);
                try {
                    const res = await API.admin.deleteClass(cid);
                    showToast(res.message || '班级已删除', 'success');
                } catch (err) {
                    this.classesData.classes = prevClasses;
                    this.classesData.students = prevStudents;
                    this.populateClassTeacherSelects();
                    this.renderClassesGrid();
                    this.renderStudentGroupingTable(q);
                    showToast(err.message, 'error');
                }
            });
        });
    },

    renderStudentGroupingTable(query = '') {
        const tbody = document.getElementById('adminStudentGroupBody');
        if (!tbody) return;
        const { classes, students } = this.classesData;
        let list = students;
        if (query) {
            list = list.filter(s =>
                String(s.username || '').toLowerCase().includes(query) ||
                String(s.class_name || '').toLowerCase().includes(query)
            );
        }
        const countEl = document.getElementById('adminStudentGroupCount');
        if (countEl) {
            const assignedCnt = students.filter(s => s.class_id).length;
            countEl.textContent = `已分班 ${assignedCnt} / 共 ${students.length} 位学生`;
        }
        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1.75rem; color:var(--text-muted);">暂无匹配的学生账号</td></tr>';
            return;
        }
        tbody.innerHTML = list.map(s => {
            const opts = `<option value="">未分班</option>` + classes.map(c =>
                `<option value="${this.esc(c.id)}" ${String(s.class_id || '') === String(c.id) ? 'selected' : ''}>${this.esc(c.name)}${c.teacher_username ? ' (' + this.esc(c.teacher_username) + ')' : ''}</option>`
            ).join('');
            return `
                <tr class="${s.is_disabled ? 'admin-row-disabled' : ''}" data-stu-row="${this.esc(s.id)}">
                    <td><strong>${this.esc(s.username)}</strong></td>
                    <td data-stu-pill-cell>
                        ${s.class_name
                            ? `<span class="admin-class-pill">${this.esc(s.class_name)}</span>`
                            : '<span style="color:var(--text-muted); font-size:0.84rem;">未分班</span>'}
                    </td>
                    <td>
                        ${s.is_disabled
                            ? '<span class="admin-status-pill status-disabled">已停用</span>'
                            : '<span class="admin-status-pill status-active">正常</span>'}
                    </td>
                    <td style="text-align:right;">
                        <select class="form-input admin-inline-select" data-assign-stu="${this.esc(s.id)}">${opts}</select>
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('select[data-assign-stu]').forEach(sel => {
            sel.addEventListener('change', async () => {
                const sid = sel.getAttribute('data-assign-stu');
                const cid = sel.value ? Number(sel.value) : null;
                const stu = this.classesData.students.find(s => String(s.id) === String(sid));
                const prevCid = stu ? stu.class_id : null;
                const prevCname = stu ? stu.class_name : '';
                const newCls = cid ? this.classesData.classes.find(c => Number(c.id) === cid) : null;
                const newCname = newCls ? newCls.name : '';

                // 0ms optimistic DOM update in-place: ZERO table wipe, ZERO scroll jump!
                const applyLocalAssign = (targetCid, targetCname) => {
                    if (stu) {
                        const oldId = stu.class_id ? Number(stu.class_id) : null;
                        if (oldId && oldId !== targetCid) {
                            const oldCls = this.classesData.classes.find(c => Number(c.id) === oldId);
                            if (oldCls) oldCls.student_count = Math.max(0, (oldCls.student_count || 0) - 1);
                        }
                        if (targetCid && oldId !== targetCid) {
                            const dstCls = this.classesData.classes.find(c => Number(c.id) === targetCid);
                            if (dstCls) dstCls.student_count = (dstCls.student_count || 0) + 1;
                        }
                        stu.class_id = targetCid;
                        stu.class_name = targetCname;
                    }
                    const acc = this.accounts.find(a => String(a.id) === String(sid));
                    if (acc) {
                        acc.class_id = targetCid;
                        acc.class_name = targetCname;
                    }
                    const row = sel.closest('tr');
                    const pillCell = row ? row.querySelector('[data-stu-pill-cell]') : null;
                    if (pillCell) {
                        pillCell.innerHTML = targetCname
                            ? `<span class="admin-class-pill">${this.esc(targetCname)}</span>`
                            : '<span style="color:var(--text-muted); font-size:0.84rem;">未分班</span>';
                    }
                    sel.value = targetCid ? String(targetCid) : '';
                    const cEl = document.getElementById('adminStudentGroupCount');
                    if (cEl) {
                        const assignedCnt = this.classesData.students.filter(s => s.class_id).length;
                        cEl.textContent = `已分班 ${assignedCnt} / 共 ${this.classesData.students.length} 位学生`;
                    }
                    this.renderClassesGrid();
                };

                applyLocalAssign(cid, newCname);
                sel.style.opacity = '0.65';
                try {
                    const res = await API.admin.assignStudent(sid, cid);
                    sel.style.opacity = '';
                    showToast(res.message || '学生分组已保存', 'success');
                } catch (err) {
                    sel.style.opacity = '';
                    applyLocalAssign(prevCid, prevCname);
                    showToast(err.message, 'error');
                }
            });
        });
    },

    async handleCreateClass() {
        const nameEl = document.getElementById('adminNewClassName');
        const teacherEl = document.getElementById('adminNewClassTeacher');
        const name = (nameEl?.value || '').trim();
        const tid = teacherEl?.value || null;
        if (!name) {
            showToast('请输入新班级名称', 'warning');
            return;
        }
        try {
            const res = await API.admin.createClass(name, tid);
            showToast(res.message || '班级创建成功', 'success');
            if (nameEl) nameEl.value = '';
            await this.loadClasses();
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    async handleCreateTeacher() {
        const unameEl = document.getElementById('adminNewTeacherUsername');
        const pwEl = document.getElementById('adminNewTeacherPassword');
        const clsEl = document.getElementById('adminNewTeacherClass');
        const uname = (unameEl?.value || '').trim();
        const pw = (pwEl?.value || '').trim();
        const cid = clsEl?.value ? Number(clsEl.value) : null;
        if (!uname || !pw) {
            showToast('请输入教师账号名和初始密码', 'warning');
            return;
        }
        try {
            const res = await API.admin.createTeacher(uname, pw, cid);
            showToast(res.message || '教师账号创建成功', 'success');
            if (unameEl) unameEl.value = '';
            if (pwEl) pwEl.value = '';
            await this.loadClasses();
            await this.loadAll();
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    fmtDuration(sec) {
        const s = Math.max(0, Math.round(Number(sec || 0)));
        if (s < 60) return `${s} 秒`;
        const h = Math.floor(s / 3600);
        const m = Math.floor((s % 3600) / 60);
        const rem = s % 60;
        if (h > 0) return `${h} 小时 ${m} 分`;
        return rem > 0 ? `${m} 分 ${rem} 秒` : `${m} 分钟`;
    },

    async openStudentTrackingModal(studentId, studentName, roleMode = 'admin') {
        const modal = document.getElementById('studentTrackingModal');
        if (!modal) return;
        modal.style.display = 'flex';
        document.getElementById('trackingModalTitle').textContent = `学情与做题日志 · ${studentName || studentId}`;
        document.getElementById('trackingModalSub').textContent = '完整记录学生刷过的每一道词汇 / 闪卡词游 / 语法题（含正误与精确时间），以及登出、15 分钟静默与超长时长预警。';
        const qLogsListEl = document.getElementById('trackingQLogsList');
        if (qLogsListEl) qLogsListEl.innerHTML = '<div style="padding:1.25rem; text-align:center; color:var(--text-muted);">正在加载学生做题日志与在线记录...</div>';
        document.getElementById('trackingWrongsList').innerHTML = '<div style="padding:1.25rem; text-align:center; color:var(--text-muted);">正在加载学生错题记录...</div>';
        document.getElementById('trackingSessionsList').innerHTML = '';

        // Wire modal close & tab switches once
        const closeBtn = document.getElementById('btnCloseTrackingModal');
        if (closeBtn) closeBtn.onclick = () => { modal.style.display = 'none'; };
        modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };

        const tabBtns = document.querySelectorAll('#trackingModalTabs .lb-sort-btn');
        const qLogsPane = document.getElementById('trackingQLogsPane');
        const wrongsPane = document.getElementById('trackingWrongsPane');
        const sessPane = document.getElementById('trackingSessionsPane');
        tabBtns.forEach(b => {
            b.onclick = () => {
                const t = b.getAttribute('data-trk-tab');
                tabBtns.forEach(x => x.classList.toggle('active', x === b));
                if (qLogsPane) qLogsPane.style.display = t === 'qlogs' ? 'block' : 'none';
                if (wrongsPane) wrongsPane.style.display = t === 'wrongs' ? 'block' : 'none';
                if (sessPane) sessPane.style.display = t === 'sessions' ? 'block' : 'none';
            };
        });
        tabBtns[0]?.click();

        try {
            const res = roleMode === 'teacher'
                ? await API.teacher.getStudentTracking(studentId)
                : await API.admin.getStudentTracking(studentId);
            const sum = res.summary || {};
            const hist = res.historical_stats || null;
            const wrongs = Array.isArray(res.wrong_questions) ? res.wrong_questions : [];
            const qLogs = Array.isArray(res.question_logs) ? res.question_logs : [];
            const sessions = Array.isArray(res.activity_sessions) ? res.activity_sessions : [];
            const loginHist = Array.isArray(res.login_history) ? res.login_history : [];
            const histTotalQ = hist ? Number(hist.total_questions || 0) : 0;
            const histTotalW = hist ? Number(hist.total_wrong || 0) : 0;
            const histPracticedWords = (hist && Array.isArray(hist.historical_practiced_words)) ? hist.historical_practiced_words : [];
            const histWrongWords = (hist && Array.isArray(hist.historical_wrong_words)) ? hist.historical_wrong_words : [];
            const histGrammarIds = (hist && Array.isArray(hist.historical_grammar_ids)) ? hist.historical_grammar_ids : [];
            const trackedWebSec = Number(sum.total_web_seconds || 0);
            const trackedGameSec = Number(sum.total_game_seconds || 0);

            const displayTotalQ = hist ? histTotalQ : qLogs.length;
            const displayTotalW = hist ? Math.max(histTotalW, wrongs.length) : wrongs.length;
            document.getElementById('trkStatWrongs').textContent = `${displayTotalQ} 题 / ${displayTotalW} 错`;
            document.getElementById('trkStatWebTime').textContent = (trackedWebSec === 0 && histTotalQ > 0)
                ? '历史未计时'
                : this.fmtDuration(trackedWebSec);
            document.getElementById('trkStatGameTime').textContent = (trackedGameSec === 0 && sessions.length === 0 && histTotalQ > 0)
                ? '—'
                : this.fmtDuration(trackedGameSec);
            document.getElementById('trkStatLastLogout').textContent = sum.last_logout_at
                ? this.fmtExactTime(sum.last_logout_at)
                : (hist?.last_active_at ? `最近做题 ${this.fmtTime(hist.last_active_at)}` : '—');

            const alertWrap = document.getElementById('trackingAlertSummary');
            const allAlerts = Array.isArray(res.activity_alerts) ? res.activity_alerts : [];
            const speedAlerts = allAlerts.filter(a => a && a.code === 'speed_anomaly');
            const aaAlerts = allAlerts.filter(a => a && (a.code === 'anti_addiction_ban' || a.code === 'anti_addiction_pass'));
            const speedCount = Math.max(Number(sum.speed_anomaly_count || 0), speedAlerts.length);
            const aaBanCount = Math.max(Number(sum.anti_addiction_ban_count || 0), aaAlerts.filter(a => a.code === 'anti_addiction_ban').length);
            if (alertWrap) {
                const pills = [];
                if (sum.over_1h_count > 0) pills.push(`<span class="track-alert-pill is-web">⏰ 在线超 1 小时预警：${sum.over_1h_count} 次</span>`);
                if (sum.over_30m_game_count > 0) pills.push(`<span class="track-alert-pill is-game">🎮 词游超 30 分钟预警：${sum.over_30m_game_count} 次</span>`);
                if (sum.idle_timeout_count > 0) pills.push(`<span class="track-alert-pill is-idle">💤 15 分钟无操作登出（已计入时长）：${sum.idle_timeout_count} 次</span>`);
                if (speedCount > 0) pills.push(`<span class="track-alert-pill is-speed">⚡ 异常刷题速率预警：${speedCount} 次</span>`);
                if (aaBanCount > 0) pills.push(`<span class="track-alert-pill is-speed">🛡️ 防沉迷 30m 抽测未过封禁：${aaBanCount} 次</span>`);
                alertWrap.innerHTML = pills.join('');
                alertWrap.style.display = pills.length ? 'flex' : 'none';
            }

            const typeLabels = { vocab: '词汇测验', vocab_game: '闪卡/词游', grammar: '语法 Packet 4' };

            const buildHistPracticedSection = () => {
                if (!hist || histTotalQ <= 0) return '';
                const showVocabHist = (qTypeFilter === 'all' || qTypeFilter === 'vocab') && histPracticedWords.length > 0;
                const showGrammarHist = (qTypeFilter === 'all' || qTypeFilter === 'grammar') && (histGrammarIds.length > 0 || Number(hist.grammar_completed || 0) > 0);
                if (!showVocabHist && !showGrammarHist) return '';

                let filteredWords = histPracticedWords.slice();
                if (qResFilter === 'wrong') filteredWords = filteredWords.filter(w => Number(w.wrong_count || 0) > 0);
                else if (qResFilter === 'correct') filteredWords = filteredWords.filter(w => Number(w.correct_count || 0) > 0);

                const vocabCardsHtml = (showVocabHist && filteredWords.length > 0) ? `
                    <div style="display:flex; flex-direction:column; gap:0.38rem; margin-top:0.55rem;">
                        ${filteredWords.map(hw => `
                            <div class="tracking-item-card" style="margin:0; padding:0.48rem 0.72rem;">
                                <div class="tracking-item-head">
                                    <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
                                        <span class="domain-tag">历史词汇</span>
                                        <strong>${this.esc(hw.word)}</strong>
                                        <span style="color:var(--text-secondary); font-size:0.82rem;">${this.esc(hw.meaning || '')}</span>
                                    </div>
                                    <div style="display:flex; align-items:center; gap:0.4rem; font-size:0.75rem; flex-shrink:0;">
                                        <span class="tracking-correct">对 ${hw.correct_count} 次</span>
                                        ${hw.wrong_count > 0 ? `<span class="tracking-chosen">错 ${hw.wrong_count} 次</span>` : ''}
                                        ${hw.mastered ? '<span class="admin-status-pill status-active" style="font-size:0.68rem; padding:0.05rem 0.4rem;">已掌握</span>' : '<span class="admin-status-pill status-disabled" style="font-size:0.68rem; padding:0.05rem 0.4rem;">待巩固</span>'}
                                    </div>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                ` : '';

                const grammarPillsHtml = (showGrammarHist && qResFilter !== 'wrong') ? `
                    <div style="margin-top:0.65rem; padding-top:0.55rem; border-top:1px dashed #d6cbb8;">
                        <div style="font-size:0.78rem; color:var(--text-secondary); margin-bottom:0.35rem;">
                            <strong>历史语法 Packet 4</strong> · 累计作答 <b>${hist.grammar_completed || 0}</b> 题（对 ${hist.grammar_correct || 0} / 错 ${hist.grammar_wrong || 0}）${histGrammarIds.length ? ` · 已覆盖 ${histGrammarIds.length} 道不重复题` : ''}
                        </div>
                        ${histGrammarIds.length ? `<div style="display:flex; flex-wrap:wrap; gap:0.3rem;">${histGrammarIds.map(gid => `<span class="domain-tag" style="font-size:0.7rem;">${this.esc(gid.toUpperCase())}</span>`).join('')}</div>` : ''}
                    </div>
                ` : '';

                if (!vocabCardsHtml && !grammarPillsHtml) return '';

                return `
                    <div class="tracking-hist-card" style="margin-top:${qLogs.length ? '0.75rem' : '0'};">
                        <div class="tracking-hist-card-head">
                            <strong><i class="fa-solid fa-clock-rotate-left"></i> 历史累计刷题明细（不含逐秒时间戳）</strong>
                            <span style="font-size:0.74rem; color:var(--text-muted);">已覆盖 ${hist.practiced_word_count || 0} 个词汇 · 历史错词 ${hist.wrong_word_count || 0} 个</span>
                        </div>
                        <div class="tracking-hist-metrics">
                            <span>词汇刷题：<b>${hist.vocab_reviewed || 0} 题</b>（对 ${hist.vocab_correct || 0} / 错 ${hist.vocab_wrong || 0}）</span>
                            <span>已掌握：<b>${hist.vocab_mastered || 0} 词</b></span>
                            <span>语法刷题：<b>${hist.grammar_completed || 0} 题</b>（对 ${hist.grammar_correct || 0} / 错 ${hist.grammar_wrong || 0}）</span>
                        </div>
                        ${vocabCardsHtml}
                        ${grammarPillsHtml}
                    </div>
                `;
            };

            // Render Tab 0: Full chronological question logs (both correct & wrong) + historical practiced明细
            let qTypeFilter = 'all';
            let qResFilter = 'all';
            const renderQLogs = () => {
                if (!qLogsListEl) return;
                let rows = qLogs.slice();
                if (qTypeFilter !== 'all') rows = rows.filter(r => r.type === qTypeFilter);
                if (qResFilter === 'correct') rows = rows.filter(r => r.is_correct === true);
                else if (qResFilter === 'wrong') rows = rows.filter(r => !r.is_correct);

                const countEl = document.getElementById('trackingQLogCount');
                if (countEl) {
                    const okN = rows.filter(r => r.is_correct === true).length;
                    const errN = rows.length - okN;
                    countEl.textContent = rows.length > 0
                        ? `逐题日志 ${rows.length} 条 · 对 ${okN} / 错 ${errN}`
                        : (histTotalQ > 0 ? `历史累计 ${histTotalQ} 题（新增做题按秒显示于上方）` : '共 0 条');
                }

                const histHtml = buildHistPracticedSection();
                if (!rows.length && !histHtml) {
                    qLogsListEl.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted);">暂无该条件下的做题记录。</div>';
                    return;
                }
                const liveRowsHtml = rows.map(q => {
                    const ok = q.is_correct === true;
                    const resBadge = ok
                        ? '<span class="admin-status-pill status-active" style="font-size:0.7rem; padding:0.1rem 0.45rem;">✓ 正确</span>'
                        : '<span class="admin-status-pill status-disabled" style="font-size:0.7rem; padding:0.1rem 0.45rem;">✕ 错误</span>';
                    return `
                        <div class="tracking-item-card" style="${ok ? '' : 'border-color:#fecaca; background:#fffafa;'}">
                            <div class="tracking-item-head">
                                <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
                                    ${resBadge}
                                    <span class="domain-tag">${this.esc(typeLabels[q.type] || q.mode || '题目')}</span>
                                    <strong>${this.esc(q.word || '')}</strong>
                                    ${q.mode ? `<span style="font-size:0.75rem; color:var(--text-muted);">· ${this.esc(q.mode)}</span>` : ''}
                                </div>
                                <span style="font-size:0.75rem; color:var(--text-muted);">${this.esc(this.fmtExactTime(q.created_at))}</span>
                            </div>
                            ${q.prompt ? `<div style="color:var(--text-secondary); margin:0.2rem 0;">${this.esc(q.prompt)}</div>` : ''}
                            <div class="tracking-item-diff">
                                <span class="${ok ? 'tracking-correct' : 'tracking-chosen'}">学生作答：${this.esc(q.chosen || '—')}</span>
                                ${ok ? '' : `<span class="tracking-correct">正确答案：${this.esc(q.correct || q.meaning || '—')}</span>`}
                            </div>
                            ${(!ok && q.diagnosis) ? `<div style="font-size:0.78rem; color:var(--text-muted); margin-top:0.25rem;">诊断：${this.esc(q.diagnosis)}</div>` : ''}
                        </div>
                    `;
                }).join('');
                qLogsListEl.innerHTML = liveRowsHtml + histHtml;
            };

            const qTypeBtns = document.querySelectorAll('#trackingQLogFilter .st-quick-btn[data-qtype]');
            const qResBtns = document.querySelectorAll('#trackingQLogFilter .st-quick-btn[data-qres]');
            qTypeBtns.forEach(btn => {
                btn.onclick = () => {
                    qTypeFilter = btn.getAttribute('data-qtype') || 'all';
                    qTypeBtns.forEach(x => x.classList.toggle('active', x === btn));
                    renderQLogs();
                };
            });
            qResBtns.forEach(btn => {
                btn.onclick = () => {
                    qResFilter = btn.getAttribute('data-qres') || 'all';
                    qResBtns.forEach(x => x.classList.toggle('active', x === btn));
                    renderQLogs();
                };
            });
            qTypeBtns.forEach((b, i) => b.classList.toggle('active', i === 0));
            qResBtns.forEach((b, i) => b.classList.toggle('active', i === 0));
            renderQLogs();

            const renderWrongs = (filterType = 'all') => {
                const listEl = document.getElementById('trackingWrongsList');
                const rows = filterType === 'all' ? wrongs : wrongs.filter(w => w.type === filterType);
                const showHistWords = (filterType === 'all' || filterType === 'vocab') && histWrongWords.length > 0;
                const histWordsHtml = showHistWords ? `
                    <div class="tracking-hist-card" style="margin-top:${rows.length ? '0.75rem' : '0'};">
                        <div class="tracking-hist-card-head">
                            <strong><i class="fa-solid fa-book-bookmark"></i> 历史累计错词明细（共 ${histWrongWords.length} 个词曾答错）</strong>
                            <span style="font-size:0.74rem; color:var(--text-muted);">按历史错误次数排序</span>
                        </div>
                        <div style="display:flex; flex-direction:column; gap:0.4rem; margin-top:0.45rem;">
                            ${histWrongWords.map(hw => `
                                <div class="tracking-item-card" style="margin:0; padding:0.5rem 0.7rem;">
                                    <div class="tracking-item-head">
                                        <div>
                                            <strong>${this.esc(hw.word)}</strong>
                                            <span style="color:var(--text-secondary); margin-left:0.4rem;">${this.esc(hw.meaning || '')}</span>
                                        </div>
                                        <div style="display:flex; align-items:center; gap:0.4rem; font-size:0.75rem;">
                                            <span class="tracking-chosen">错 ${hw.wrong_count} 次</span>
                                            <span class="tracking-correct">对 ${hw.correct_count} 次</span>
                                            ${hw.mastered ? '<span class="admin-status-pill status-active" style="font-size:0.68rem; padding:0.05rem 0.4rem;">已掌握</span>' : '<span class="admin-status-pill status-disabled" style="font-size:0.68rem; padding:0.05rem 0.4rem;">待巩固</span>'}
                                        </div>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                ` : '';
                if (!rows.length && !histWordsHtml) {
                    listEl.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted);">暂无该类别的错题记录。</div>';
                    return;
                }
                const liveHtml = rows.map(w => `
                    <div class="tracking-item-card">
                        <div class="tracking-item-head">
                            <div>
                                <span class="domain-tag">${this.esc(typeLabels[w.type] || w.mode || '错题')}</span>
                                <strong style="margin-left:0.35rem;">${this.esc(w.word || '')}</strong>
                                ${w.mode ? `<span style="font-size:0.76rem; color:var(--text-muted); margin-left:0.35rem;">· ${this.esc(w.mode)}</span>` : ''}
                            </div>
                            <span style="font-size:0.75rem; color:var(--text-muted);">${this.esc(this.fmtExactTime(w.created_at))}</span>
                        </div>
                        ${w.prompt ? `<div style="color:var(--text-secondary); margin:0.2rem 0;">${this.esc(w.prompt)}</div>` : ''}
                        <div class="tracking-item-diff">
                            <span class="tracking-chosen">学生作答：${this.esc(w.chosen || '—')}</span>
                            <span class="tracking-correct">正确答案：${this.esc(w.correct || w.meaning || '—')}</span>
                        </div>
                        ${w.diagnosis ? `<div style="font-size:0.78rem; color:var(--text-muted); margin-top:0.25rem;">诊断：${this.esc(w.diagnosis)}</div>` : ''}
                    </div>
                `).join('');
                listEl.innerHTML = liveHtml + histWordsHtml;
            };

            const filterBtns = document.querySelectorAll('#trackingWrongFilter .st-quick-btn');
            filterBtns.forEach(btn => {
                btn.onclick = () => {
                    filterBtns.forEach(x => x.classList.toggle('active', x === btn));
                    renderWrongs(btn.getAttribute('data-wfilter') || 'all');
                };
            });
            filterBtns.forEach((b, i) => b.classList.toggle('active', i === 0));
            renderWrongs('all');

            // Render sessions & overtime/idle/speed alerts + historical login/activity timeline
            const sListEl = document.getElementById('trackingSessionsList');
            const speedCardsHtml = speedAlerts.map(a => `
                <div class="tracking-item-card" style="border-color:#fca5a5; background:#fff5f5;">
                    <div class="tracking-item-head">
                        <strong style="color:#991b1b;">⚡ 异常刷题速率预警</strong>
                        <span style="font-size:0.75rem; color:var(--text-muted);">${this.esc(this.fmtExactTime(a.created_at))}</span>
                    </div>
                    <div class="tracking-item-diff">
                        <span>近 5 分钟词汇增量：<b>+${Number(a.vocab_5m || a.delta_v || 0)} 题</b></span>
                        <span>近 5 分钟语法增量：<b>+${Number(a.grammar_5m || a.delta_g || 0)} 题</b></span>
                        <span>本次提交增量：<b>词汇 +${Number(a.delta_v || 0)} / 语法 +${Number(a.delta_g || 0)}</b></span>
                    </div>
                </div>
            `).join('') + aaAlerts.map(a => {
                const isBan = a.code === 'anti_addiction_ban';
                const scoreTxt = (a.total > 0) ? `得分 ${Number(a.score || 0)} / ${Number(a.total || 10)}（${Number(a.pct || 0)}%）` : '';
                return `
                    <div class="tracking-item-card" style="${isBan ? 'border-color:#fca5a5; background:#fff5f5;' : 'border-color:#bbf7d0; background:#f0fdf4;'}">
                        <div class="tracking-item-head">
                            <strong style="color:${isBan ? '#991b1b' : '#166534'};">${isBan ? '🛡️ 防沉迷 30 分钟抽测未达标 · 封禁 10 分钟' : '🛡️ 防沉迷 30 分钟抽测通过'}</strong>
                            <span style="font-size:0.75rem; color:var(--text-muted);">${this.esc(this.fmtExactTime(a.created_at))}</span>
                        </div>
                        ${scoreTxt ? `<div class="tracking-item-diff"><span>${this.esc(scoreTxt)}</span>${a.ban_until ? `<span>解封时间：<b>${this.esc(this.fmtExactTime(a.ban_until))}</b></span>` : ''}</div>` : ''}
                    </div>
                `;
            }).join('');

            const loginTimelineHtml = loginHist.length > 0 ? `
                <div class="tracking-hist-card" style="margin-top:${(sessions.length || speedCardsHtml) ? '0.75rem' : '0'};">
                    <div class="tracking-hist-card-head">
                        <strong><i class="fa-solid fa-right-to-bracket"></i> 登录与学习活跃时间线（最近 ${loginHist.length} 条）</strong>
                        ${hist?.last_active_at ? `<span style="font-size:0.74rem; color:var(--text-muted);">最近做题时间：${this.esc(this.fmtExactTime(hist.last_active_at))}</span>` : ''}
                    </div>
                    ${(!sessions.length && histTotalQ > 0) ? '<div style="font-size:0.78rem; color:var(--text-muted); margin-bottom:0.45rem;">注：该同学此前的刷题完成于在线时长计时上线前，以下为其登录与做题时间记录；后续访问将自动精确计时并记录登出。</div>' : ''}
                    <div style="display:flex; flex-direction:column; gap:0.35rem;">
                        ${loginHist.slice(0, 12).map(lg => `
                            <div class="tracking-item-card" style="margin:0; padding:0.45rem 0.7rem;">
                                <div class="tracking-item-head">
                                    <div style="display:flex; align-items:center; gap:0.35rem; flex-wrap:wrap;">
                                        ${this.eventTagHtml(lg.event_type)}
                                        <span style="font-size:0.8rem; color:var(--text-secondary);">${this.esc(lg.device_label || 'Unknown Device')}</span>
                                        ${lg.ip_address ? `<code class="admin-ip-chip" style="font-size:0.72rem;">${this.esc(lg.ip_address)}</code>` : ''}
                                    </div>
                                    <span style="font-size:0.75rem; color:var(--text-muted);">${this.esc(this.fmtExactTime(lg.created_at))}</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            ` : '';

            if (!sessions.length && !speedCardsHtml && !loginTimelineHtml) {
                sListEl.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted);">暂无在线会话与登录记录。</div>';
            } else {
                const reasonLabel = (r) => {
                    if (r === 'manual_logout') return '主动退出登录';
                    if (r === 'idle_timeout_15m') return '15 分钟无操作自动登出（已计入 15m）';
                    if (r === 'tab_close') return '关闭标签页离开';
                    if (r === 'over_1h_alert') return '触发在线超 1 小时预警';
                    if (r === 'over_30m_game_alert') return '触发词游超 30 分钟预警';
                    if (r === 'server_sync_tracked') return '服务端自动估算学习会话';
                    return '在线学习中 / 定时快照';
                };
                const sessionsHtml = sessions.map(s => {
                    const flags = Array.isArray(s.alerts) ? s.alerts : [];
                    const pills = [];
                    if (flags.includes('over_1h_web') || Number(s.web_seconds || 0) >= 3600) pills.push('<span class="track-alert-pill is-web">⏰ 在线 >1h</span>');
                    if (flags.includes('over_30m_games') || Number(s.game_seconds || 0) >= 1800) pills.push('<span class="track-alert-pill is-game">🎮 词游 >30m</span>');
                    if (flags.includes('idle_timeout_15m') || s.reason === 'idle_timeout_15m' || Number(s.idle_seconds || 0) >= 900) pills.push('<span class="track-alert-pill is-idle">💤 含 15m 无操作</span>');
                    return `
                        <div class="tracking-item-card">
                            <div class="tracking-item-head">
                                <strong>${this.esc(reasonLabel(s.reason))}</strong>
                                <span style="font-size:0.75rem; color:var(--text-muted);">开始：${this.esc(this.fmtExactTime(s.started_at))} ${s.logout_at ? `→ 登出：${this.esc(this.fmtExactTime(s.logout_at))}` : ''}</span>
                            </div>
                            <div class="tracking-item-diff">
                                <span>总在线：<b>${this.fmtDuration(s.web_seconds)}</b></span>
                                <span>有效操作：<b>${this.fmtDuration(s.active_seconds)}</b></span>
                                <span>无操作计入：<b>${this.fmtDuration(s.idle_seconds)}</b></span>
                                <span>词游时长：<b>${this.fmtDuration(s.game_seconds)}</b></span>
                            </div>
                            ${pills.length ? `<div style="display:flex; gap:0.35rem; flex-wrap:wrap; margin-top:0.35rem;">${pills.join('')}</div>` : ''}
                        </div>
                    `;
                }).join('');
                sListEl.innerHTML = speedCardsHtml + sessionsHtml + loginTimelineHtml;
            }
        } catch (err) {
            const errHtml = `<div style="padding:1.25rem; text-align:center; color:var(--state-error);">加载失败：${this.esc(err.message)}</div>`;
            if (qLogsListEl) qLogsListEl.innerHTML = errHtml;
            document.getElementById('trackingWrongsList').innerHTML = errHtml;
        }
    }
};

window.openStudentTrackingModal = (sid, sname, roleMode) => AdminModule.openStudentTrackingModal(sid, sname, roleMode);
window.AdminModule = AdminModule;
