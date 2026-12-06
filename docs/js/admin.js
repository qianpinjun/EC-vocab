// School Admin Console Module: Account Status Monitoring & Global/Per-User Word Bank Control

const AdminModule = {
    accounts: [],
    loginLogs: [],
    loginStatusFilter: 'all',
    classesData: { classes: [], teachers: [], students: [] },
    vacationItems: [],
    activeVacationClassId: null,
    vacationEditorOpen: false,
    vacationPreviewChecks: {},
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
                const vacPanel = document.getElementById('adminPanelVacation');
                if (accPanel) accPanel.style.display = target === 'accounts' ? 'block' : 'none';
                if (clsPanel) clsPanel.style.display = target === 'classes' ? 'block' : 'none';
                if (logPanel) logPanel.style.display = target === 'logins' ? 'block' : 'none';
                if (bankPanel) bankPanel.style.display = target === 'banks' ? 'block' : 'none';
                if (vacPanel) vacPanel.style.display = target === 'vacation' ? 'block' : 'none';
                if (target === 'classes') this.loadClasses();
                if (target === 'logins') this.loadLoginLogs();
                if (target === 'banks') this.loadWordbanks();
                if (target === 'vacation') this.loadVacationHw();
            });
        });

        const btnVacToggle = document.getElementById('btnVacToggleEditor');
        if (btnVacToggle) {
            btnVacToggle.addEventListener('click', () => this.toggleVacationEditor());
        }
        const btnVacClose = document.getElementById('btnVacCloseEditor');
        if (btnVacClose) {
            btnVacClose.addEventListener('click', () => this.toggleVacationEditor(false));
        }
        const formVacSave = document.getElementById('formAdminVacationHw');
        if (formVacSave) {
            formVacSave.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleSaveVacationHw(false);
            });
        }
        const btnVacSyncAll = document.getElementById('btnVacSyncAll');
        if (btnVacSyncAll) {
            btnVacSyncAll.addEventListener('click', async () => {
                await this.handleSaveVacationHw(true);
            });
        }
        const btnVacClearBlank = document.getElementById('btnVacClearBlank');
        if (btnVacClearBlank) {
            btnVacClearBlank.addEventListener('click', async () => {
                await this.handleClearVacationHw();
            });
        }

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
            } else if (this.activeSubTab === 'vacation') {
                await this.loadVacationHw();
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
            const res = await API.admin.getLoginLogs('', 200);
            this.loginLogs = Array.isArray(res.logs) ? res.logs : [];
            this.renderLoginLogsTable();
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:1.75rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</td></tr>`;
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

        tbody.innerHTML = rows.map(r => {
            const ok = r.success !== false;
            const iconCls = this.deviceIcon(r.device_label);
            const ipVal = r.ip_address || 'unknown';
            const devLabel = r.device_label || 'Unknown Device';
            const uaTitle = r.user_agent ? `原始 User-Agent: ${r.user_agent}` : devLabel;
            const statusPill = ok
                ? '<span class="admin-status-pill status-active">成功</span>'
                : '<span class="admin-status-pill status-disabled">失败</span>';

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
                    <td><code class="admin-ip-chip">${this.esc(ipVal)}</code></td>
                    <td style="text-align:right;">${statusPill}</td>
                </tr>
            `;
        }).join('');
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
                        <button type="button" class="btn-mini" data-act="logs" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}" title="查看登录时间、设备与 IP">日志</button>
                        ${isTeacher ? '' : `<button type="button" class="btn-mini" data-act="banks" data-id="${this.esc(a.id)}">词库</button>`}
                        <button type="button" class="btn-mini" data-act="pwd" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">改密</button>
                        ${isTeacher ? '' : `<button type="button" class="btn-mini" data-act="reset" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">清零</button>`}
                        <button type="button" class="btn-mini ${a.is_disabled ? 'is-ok' : 'is-warn'}" data-act="toggle" data-id="${this.esc(a.id)}">${a.is_disabled ? '启用' : '停用'}</button>
                        <button type="button" class="btn-mini is-danger" data-act="del" data-id="${this.esc(a.id)}" data-name="${this.esc(a.username)}">删除</button>
                    </div>
                `;

            return `
                <tr class="${a.is_disabled ? 'admin-row-disabled' : ''}">
                    <td>
                        <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
                            <strong>${this.esc(a.username)}</strong>
                            ${classTagHtml}
                        </div>
                        <div style="font-size:0.76rem; color:var(--text-muted);">${this.esc(a.email || '')}</div>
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
                    if (act === 'logs') {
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
                        const res = await API.admin.resetStats(uid);
                        showToast(res.message || '统计已清零', 'success');
                        await this.loadAll();
                    } else if (act === 'toggle') {
                        const res = await API.admin.toggleStatus(uid);
                        showToast(res.message || '状态已更新', 'success');
                        await this.loadAll();
                    } else if (act === 'del') {
                        if (!confirm(`确定永久删除账号「${uname}」及其全部个人词库吗？此操作不可恢复！`)) return;
                        const res = await API.admin.deleteUser(uid);
                        showToast(res.message || '账号已删除', 'success');
                        await this.loadAll();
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

    async loadClasses() {
        const grid = document.getElementById('adminClassesGrid');
        const tbody = document.getElementById('adminStudentGroupBody');
        if (!grid && !tbody) return;
        if (grid) grid.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">正在载入班级与教师配置...</div>';
        if (tbody) tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1.5rem; color:var(--text-muted);">正在载入学生分组列表...</td></tr>';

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
                        <button type="button" class="btn-mini is-danger" data-del-cls="${this.esc(c.id)}" data-cls-name="${this.esc(c.name)}">删除</button>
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
                try {
                    const res = await API.admin.assignTeacher(cid, tid);
                    showToast(res.message || '任课教师已更新', 'success');
                    await this.loadClasses();
                } catch (err) {
                    showToast(err.message, 'error');
                    await this.loadClasses();
                }
            });
        });

        grid.querySelectorAll('button[data-del-cls]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const cid = btn.getAttribute('data-del-cls');
                const cname = btn.getAttribute('data-cls-name') || '';
                if (!confirm(`确定删除班级「${cname}」吗？该班学生的账号与学习进度会保留，仅变为“未分班”。`)) return;
                try {
                    const res = await API.admin.deleteClass(cid);
                    showToast(res.message || '班级已删除', 'success');
                    await this.loadClasses();
                    await this.loadAll();
                } catch (err) {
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
                <tr class="${s.is_disabled ? 'admin-row-disabled' : ''}">
                    <td><strong>${this.esc(s.username)}</strong></td>
                    <td>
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
                try {
                    const res = await API.admin.assignStudent(sid, cid);
                    showToast(res.message || '学生分组已保存', 'success');
                    await this.loadClasses();
                } catch (err) {
                    showToast(err.message, 'error');
                    await this.loadClasses();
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

    // =========================================================================
    // SECRET ADMIN-ONLY G9 WINTER HOMEWORK PLATFORM (Visible ONLY to Ms. Monica / xie & qpj)
    // =========================================================================
    async loadVacationHw() {
        if (window.G9WinterModule && document.getElementById('g9WinterRoot')) {
            await window.G9WinterModule.load();
            return;
        }
        const previewEl = document.getElementById('adminVacStudentPreview');
        const pillsEl = document.getElementById('adminVacClassPills');
        if (!previewEl || !window.API || !API.admin || typeof API.admin.getVacationHw !== 'function') return;
        if (pillsEl) {
            pillsEl.innerHTML = '<span style="font-size:0.84rem; color:var(--text-muted);">正在加载各班假期作业...</span>';
        }
        try {
            const res = await API.admin.getVacationHw();
            this.vacationItems = Array.isArray(res.items) ? res.items : [];
            if (this.vacationItems.length > 0) {
                const exists = this.vacationItems.some(it => Number(it.class_id) === Number(this.activeVacationClassId));
                if (!exists) this.activeVacationClassId = Number(this.vacationItems[0].class_id);
            } else {
                this.activeVacationClassId = null;
            }
            this.renderVacationClassPills();
            this.renderVacationPreview();
            if (this.vacationEditorOpen) this.populateVacationEditor();
        } catch (err) {
            if (pillsEl) pillsEl.innerHTML = '';
            previewEl.innerHTML = `<div style="padding:2rem; text-align:center; color:var(--state-error);">加载失败：${this.esc(err.message)}</div>`;
        }
    },

    getActiveVacationItem() {
        if (!this.vacationItems.length) return null;
        return this.vacationItems.find(it => Number(it.class_id) === Number(this.activeVacationClassId)) || this.vacationItems[0];
    },

    renderVacationClassPills() {
        const pillsEl = document.getElementById('adminVacClassPills');
        if (!pillsEl) return;
        if (!this.vacationItems.length) {
            pillsEl.innerHTML = '<div style="font-size:0.86rem; color:var(--text-muted);">暂无班级，请先在「班级与教师分组」中创建班级。</div>';
            return;
        }
        pillsEl.innerHTML = this.vacationItems.map(item => {
            const isActive = Number(item.class_id) === Number(this.activeVacationClassId);
            const dotCls = item.has_content ? 'vac-pill-dot filled' : 'vac-pill-dot';
            const statusTxt = item.has_content ? '已填写' : '待填入';
            const teacherTxt = item.teacher_username ? this.esc(item.teacher_username) : '未指定教师';
            return `
                <button type="button" class="vac-class-pill ${isActive ? 'active' : ''}" data-vac-cid="${item.class_id}">
                    <span class="${dotCls}" title="${statusTxt}"></span>
                    <div>
                        <div class="vac-pill-name">${this.esc(item.class_name)}</div>
                        <div class="vac-pill-meta">${teacherTxt} · ${item.student_count || 0} 人 · ${statusTxt}</div>
                    </div>
                </button>
            `;
        }).join('');

        pillsEl.querySelectorAll('[data-vac-cid]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.activeVacationClassId = Number(btn.getAttribute('data-vac-cid'));
                this.renderVacationClassPills();
                this.renderVacationPreview();
                if (this.vacationEditorOpen) this.populateVacationEditor();
            });
        });
    },

    renderVacationPreview() {
        const previewEl = document.getElementById('adminVacStudentPreview');
        const statusPill = document.getElementById('vacActiveStatusPill');
        if (!previewEl) return;
        const item = this.getActiveVacationItem();
        if (!item) {
            if (statusPill) statusPill.textContent = '暂无班级';
            previewEl.innerHTML = '<div style="padding:2.2rem; text-align:center; color:var(--text-muted);">请先在「班级与教师分组」中创建班级后再预览假期作业平台。</div>';
            return;
        }

        if (statusPill) {
            statusPill.textContent = item.has_content
                ? `${item.class_name} · 已保存草稿`
                : `${item.class_name} · 留白待填入`;
        }

        const cid = Number(item.class_id);
        const checkedSet = this.vacationPreviewChecks[cid] || new Set();
        const checklist = Array.isArray(item.checklist) ? item.checklist : [];
        const checkedCount = checklist.filter((_, idx) => checkedSet.has(idx)).length;

        const displayTitle = (item.term_title || '').trim() || '2026 假期英语作业清单';
        const displayDue = (item.due_date || '').trim() || '待定（暂未公布）';
        const teacherLabel = item.teacher_username ? `任课教师：${item.teacher_username}` : '任课教师：待指定';
        const updatedNote = item.updated_at
            ? `草稿更新于 ${this.fmtExactTime(item.updated_at)}`
            : '当前为初始空白模板 · 等待管理员填入具体作业';

        const cards = [
            {
                num: '01',
                title: '词汇任务 · Vocabulary',
                icon: 'fa-solid fa-book-open',
                value: item.vocab_hw,
                emptyTitle: '词汇作业暂未填写',
                emptyHint: '可填写假期需背诵的 Packet / Unit 词表、每日刷题目标或词测要求。'
            },
            {
                num: '02',
                title: '语法与讲义 · Grammar & Packet',
                icon: 'fa-solid fa-pen-ruler',
                value: item.grammar_hw,
                emptyTitle: '语法与讲义任务暂未填写',
                emptyHint: '可填写定语从句专项、纸质讲义页码或平台刷题通关要求。'
            },
            {
                num: '03',
                title: '阅读与写作 · Reading & Writing',
                icon: 'fa-solid fa-feather-pointed',
                value: item.reading_hw,
                emptyTitle: '阅读与写作任务暂未填写',
                emptyHint: '可填写原版书阅读章节、读后感字数或范文精读安排。'
            },
            {
                num: '04',
                title: '补充说明与提交要求 · Notes',
                icon: 'fa-solid fa-clipboard-check',
                value: item.extra_notes,
                emptyTitle: '补充说明暂未填写',
                emptyHint: '可填写开学检查方式、提交格式、答疑安排或其他注意事项。'
            }
        ];

        const cardsHtml = cards.map(card => {
            const text = String(card.value || '').trim();
            const isFilled = text.length > 0;
            return `
                <div class="vac-hw-card">
                    <div class="vac-hw-card-head">
                        <div class="vac-hw-card-title">
                            <span class="vac-hw-num">${card.num}</span>
                            <span>${card.title}</span>
                        </div>
                        <span class="vac-hw-status ${isFilled ? 'filled' : ''}">${isFilled ? '已填写' : '留白'}</span>
                    </div>
                    ${isFilled
                        ? `<div class="vac-hw-content">${this.esc(text)}</div>`
                        : `<div class="vac-empty-slot">
                               <i class="${card.icon}"></i>
                               <strong>${card.emptyTitle}</strong>
                               <span>${card.emptyHint}</span>
                           </div>`
                    }
                </div>
            `;
        }).join('');

        let checklistBodyHtml = '';
        if (!checklist.length) {
            checklistBodyHtml = `
                <div class="vac-empty-slot" style="padding:0.95rem 1rem;">
                    <i class="fa-regular fa-square-check"></i>
                    <strong>自查打卡清单留白</strong>
                    <span>管理员后续可按行录入任务条目，开放后每位同学可在页面上逐项打钩追踪进度。</span>
                </div>
            `;
        } else {
            checklistBodyHtml = `
                <div class="vac-checklist-items">
                    ${checklist.map((entry, idx) => {
                        const isChecked = checkedSet.has(idx);
                        return `
                            <label class="vac-check-item ${isChecked ? 'checked' : ''}">
                                <input type="checkbox" data-vac-check-idx="${idx}" ${isChecked ? 'checked' : ''}>
                                <span>${this.esc(entry)}</span>
                            </label>
                        `;
                    }).join('')}
                </div>
            `;
        }

        previewEl.innerHTML = `
            <div class="vac-preview-chrome">
                <div class="vac-chrome-left">
                    <span class="vac-chrome-dots"><span></span><span></span><span></span></span>
                    <span>学生端页面预览 · ${this.esc(item.class_name)}</span>
                </div>
                <span class="vac-chrome-badge">
                    <i class="fa-solid fa-eye-slash"></i> 绝密预览中 · 学生与教师不可见
                </span>
            </div>
            <div class="vac-preview-body">
                <div class="vac-masthead">
                    <div>
                        <div class="vac-masthead-tags">
                            <span class="vac-masthead-kicker">VACATION STUDY HUB · 假期作业平台</span>
                            <span class="admin-class-pill">${this.esc(item.class_name)}</span>
                            <span class="admin-status-pill role-teacher">${this.esc(teacherLabel)}</span>
                        </div>
                        <h3 class="vac-masthead-title">${this.esc(displayTitle)}</h3>
                        <p class="vac-masthead-sub">${this.esc(updatedNote)}</p>
                    </div>
                    <div class="vac-masthead-ledger">
                        <div class="vac-ledger-pill">
                            <span>提交截止时间</span>
                            <strong>${this.esc(displayDue)}</strong>
                        </div>
                        <div class="vac-ledger-pill">
                            <span>自查清单进度</span>
                            <strong>${checklist.length ? `${checkedCount} / ${checklist.length} 项` : '待配置'}</strong>
                        </div>
                    </div>
                </div>

                <div class="vac-grid-4">
                    ${cardsHtml}
                </div>

                <div class="vac-checklist-box">
                    <div class="vac-checklist-head">
                        <h4><i class="fa-solid fa-list-check"></i> 学生假期完成进度自查清单</h4>
                        <span style="font-size:0.78rem; color:var(--text-muted);">${checklist.length ? `预览模式可点击勾选（共 ${checklist.length} 项）` : '暂未设置条目'}</span>
                    </div>
                    ${checklistBodyHtml}
                </div>
            </div>
        `;

        previewEl.querySelectorAll('[data-vac-check-idx]').forEach(cb => {
            cb.addEventListener('change', () => {
                const idx = Number(cb.getAttribute('data-vac-check-idx'));
                if (!this.vacationPreviewChecks[cid]) this.vacationPreviewChecks[cid] = new Set();
                if (cb.checked) this.vacationPreviewChecks[cid].add(idx);
                else this.vacationPreviewChecks[cid].delete(idx);
                this.renderVacationPreview();
            });
        });
    },

    toggleVacationEditor(forceState = null) {
        const card = document.getElementById('adminVacEditorCard');
        const toggleBtn = document.getElementById('btnVacToggleEditor');
        if (!card) return;
        this.vacationEditorOpen = forceState === null ? !this.vacationEditorOpen : Boolean(forceState);
        card.style.display = this.vacationEditorOpen ? 'block' : 'none';
        if (toggleBtn) {
            toggleBtn.innerHTML = this.vacationEditorOpen
                ? '<i class="fa-solid fa-chevron-up"></i> 收起草稿编辑器'
                : '<i class="fa-solid fa-pen-to-square"></i> 编辑本班假期作业';
        }
        if (this.vacationEditorOpen) {
            this.populateVacationEditor();
            card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
    },

    populateVacationEditor() {
        const item = this.getActiveVacationItem();
        if (!item) return;
        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
        const titleEl = document.getElementById('vacEditorClassTitle');
        if (titleEl) titleEl.textContent = `编辑「${item.class_name}」假期作业草稿（仅管理员可见）`;
        setVal('vacInputTermTitle', item.term_title);
        setVal('vacInputDueDate', item.due_date);
        setVal('vacInputVocab', item.vocab_hw);
        setVal('vacInputGrammar', item.grammar_hw);
        setVal('vacInputReading', item.reading_hw);
        setVal('vacInputNotes', item.extra_notes);
        setVal('vacInputChecklist', Array.isArray(item.checklist) ? item.checklist.join('\n') : '');
    },

    async handleSaveVacationHw(applyAll = false) {
        const item = this.getActiveVacationItem();
        if (!item && !applyAll) {
            showToast('请先选择一个班级', 'warning');
            return;
        }
        const getVal = (id) => (document.getElementById(id)?.value || '').trim();
        const checklist = getVal('vacInputChecklist')
            .split(/\r?\n/)
            .map(s => s.trim())
            .filter(Boolean);

        if (applyAll && !confirm('确定将当前编辑器中的内容一键同步覆盖到全部班级吗？（仍仅管理员可见）')) {
            return;
        }
        try {
            const res = await API.admin.saveVacationHw({
                class_id: item ? item.class_id : null,
                apply_all: Boolean(applyAll),
                term_title: getVal('vacInputTermTitle'),
                due_date: getVal('vacInputDueDate'),
                vocab_hw: getVal('vacInputVocab'),
                grammar_hw: getVal('vacInputGrammar'),
                reading_hw: getVal('vacInputReading'),
                extra_notes: getVal('vacInputNotes'),
                checklist
            });
            if (Array.isArray(res.items)) {
                this.vacationItems = res.items;
            }
            this.renderVacationClassPills();
            this.renderVacationPreview();
            showToast(res.message || '假期作业草稿已保存', 'success');
        } catch (err) {
            showToast('保存失败：' + err.message, 'error');
        }
    },

    async handleClearVacationHw() {
        const item = this.getActiveVacationItem();
        if (!item) return;
        if (!confirm(`确定清空「${item.class_name}」的假期作业并恢复为留白状态吗？`)) return;
        try {
            const res = await API.admin.saveVacationHw({
                class_id: item.class_id,
                apply_all: false,
                term_title: '',
                due_date: '',
                vocab_hw: '',
                grammar_hw: '',
                reading_hw: '',
                extra_notes: '',
                checklist: []
            });
            if (Array.isArray(res.items)) {
                this.vacationItems = res.items;
            }
            this.populateVacationEditor();
            this.renderVacationClassPills();
            this.renderVacationPreview();
            showToast(`已将「${item.class_name}」恢复为留白状态`, 'success');
        } catch (err) {
            showToast('清空失败：' + err.message, 'error');
        }
    }
};

window.AdminModule = AdminModule;
