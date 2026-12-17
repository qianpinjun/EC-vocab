// Teacher Console Module: Class Student Management, Class Leaderboard & Homework Announcements

const TeacherModule = {
    classes: [],
    activeClassId: null,
    activeClassName: '',
    activeSubTab: 'students',
    students: [],
    poolStudents: [],
    poolFilter: 'all',
    incomingRequests: [],
    outgoingRequests: [],
    pendingTransferCount: 0,
    modalCtx: null,
    lbSort: 'total',
    announcements: [],

    init() {
        const subTabs = document.querySelectorAll('#teacherSubTabs .lb-sort-btn');
        subTabs.forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-teacher-tab') || 'students';
                this.switchSubTab(target);
            });
        });

        const poolFilterBtns = document.querySelectorAll('#teacherPoolFilterBar .lb-sort-btn');
        poolFilterBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.poolFilter = btn.getAttribute('data-pool-filter') || 'all';
                poolFilterBtns.forEach(b => b.classList.toggle('active', b === btn));
                this.renderStudentPool();
            });
        });

        const poolSearchEl = document.getElementById('teacherPoolSearch');
        if (poolSearchEl) {
            poolSearchEl.addEventListener('input', () => this.renderStudentPool());
        }

        const btnCloseModal = document.getElementById('btnCloseTeacherTransferModal');
        const btnCancelModal = document.getElementById('btnCancelTeacherTransferModal');
        const btnSubmitModal = document.getElementById('btnSubmitTeacherTransferModal');
        const modalEl = document.getElementById('teacherTransferModal');
        if (btnCloseModal) btnCloseModal.addEventListener('click', () => this.closeTransferModal());
        if (btnCancelModal) btnCancelModal.addEventListener('click', () => this.closeTransferModal());
        if (btnSubmitModal) btnSubmitModal.addEventListener('click', () => this.handleSubmitTransferModal());
        if (modalEl) {
            modalEl.addEventListener('click', (e) => {
                if (e.target === modalEl) this.closeTransferModal();
            });
        }

        const classSel = document.getElementById('teacherClassSelect');
        if (classSel) {
            classSel.addEventListener('change', () => {
                this.activeClassId = classSel.value ? Number(classSel.value) : null;
                this.loadAll();
            });
        }

        const searchEl = document.getElementById('teacherStudentSearch');
        if (searchEl) {
            searchEl.addEventListener('input', () => this.renderStudentsTable(searchEl.value.trim().toLowerCase()));
        }

        const btnRefresh = document.getElementById('btnTeacherRefresh');
        if (btnRefresh) {
            btnRefresh.addEventListener('click', () => this.loadAll(true));
        }

        const lbSortBtns = document.querySelectorAll('#teacherLbSortBar .lb-sort-btn');
        lbSortBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                this.lbSort = btn.getAttribute('data-sort') || 'total';
                lbSortBtns.forEach(b => b.classList.toggle('active', b === btn));
                this.loadLeaderboard();
            });
        });

        const annForm = document.getElementById('formTeacherAnnouncement');
        if (annForm) {
            annForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleCreateAnnouncement();
            });
        }
    },

    switchSubTab(target = 'students') {
        this.activeSubTab = target;
        const subTabs = document.querySelectorAll('#teacherSubTabs .lb-sort-btn');
        subTabs.forEach(b => b.classList.toggle('active', (b.getAttribute('data-teacher-tab') || 'students') === target));
        const stuPanel = document.getElementById('teacherPanelStudents');
        const rosterPanel = document.getElementById('teacherPanelRoster');
        const lbPanel = document.getElementById('teacherPanelLeaderboard');
        const annPanel = document.getElementById('teacherPanelAnnouncements');
        const hubPanel = document.getElementById('teacherPanelHub');
        if (stuPanel) stuPanel.style.display = target === 'students' ? 'block' : 'none';
        if (rosterPanel) rosterPanel.style.display = target === 'roster' ? 'block' : 'none';
        if (lbPanel) lbPanel.style.display = target === 'leaderboard' ? 'block' : 'none';
        if (annPanel) annPanel.style.display = target === 'announcements' ? 'block' : 'none';
        if (hubPanel) hubPanel.style.display = target === 'hub' ? 'block' : 'none';
        if (target === 'roster') this.loadStudentPool();
        if (target === 'leaderboard') this.loadLeaderboard();
        if (target === 'announcements') this.loadAnnouncements();
        if (target === 'hub' && window.HubModule) HubModule.loadTeacherHub(this.activeClassId, this.activeClassName);
    },

    updateTransferBadge(count) {
        const n = Math.max(0, Number(count || 0));
        this.pendingTransferCount = n;
        const badge = document.getElementById('teacherTransferBadge');
        if (!badge) return;
        if (n > 0) {
            badge.textContent = String(n);
            badge.style.display = 'inline-flex';
        } else {
            badge.style.display = 'none';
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
        if (!ts) return '';
        const raw = String(ts).trim();
        let iso = raw;
        if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)) {
            iso = raw.replace(' ', 'T') + 'Z';
        }
        const dt = new Date(iso);
        if (Number.isNaN(dt.getTime())) return raw.slice(0, 16);
        const pad = (n) => String(n).padStart(2, '0');
        return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    },

    syncClassSelector() {
        const wrap = document.getElementById('teacherClassSelectWrap');
        const sel = document.getElementById('teacherClassSelect');
        const badge = document.getElementById('teacherActiveClassBadge');
        if (badge) {
            badge.textContent = this.activeClassName || '暂未分配班级';
        }
        if (!sel || !wrap) return;
        if (!this.classes.length) {
            wrap.style.display = 'none';
            sel.innerHTML = '';
            return;
        }
        wrap.style.display = this.classes.length > 1 ? 'flex' : 'none';
        sel.innerHTML = this.classes.map(c =>
            `<option value="${this.esc(c.id)}" ${Number(c.id) === Number(this.activeClassId) ? 'selected' : ''}>${this.esc(c.name)}</option>`
        ).join('');
    },

    async loadAll(notify = false) {
        if (!window.API || !API.teacher) return;
        const tbody = document.getElementById('teacherStudentsBody');
        try {
            let res = null;
            const bootTeacher = window.__EC_BOOT_PAYLOAD__ && window.__EC_BOOT_PAYLOAD__.boot_teacher;
            if (!notify && bootTeacher && (!this.activeClassId || Number(this.activeClassId) === Number(bootTeacher.active_class_id))) {
                res = bootTeacher;
                window.__EC_BOOT_PAYLOAD__.boot_teacher = null;
            } else {
                if (tbody && !this.students.length) {
                    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-muted);">正在载入本班学生数据...</td></tr>';
                }
                res = await API.teacher.overview(this.activeClassId);
            }
            this.classes = res.classes || [];
            this.activeClassId = res.active_class_id ?? null;
            this.activeClassName = res.active_class_name || '';
            this.students = res.students || [];
            if (window.saveSwrBoot) window.saveSwrBoot('boot_teacher', res);

            const sum = res.summary || {};
            const setTxt = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
            setTxt('teacherStatStudents', sum.student_count ?? 0);
            setTxt('teacherStatVocab', sum.total_vocab_reviewed ?? 0);
            setTxt('teacherStatGrammar', sum.total_grammar_completed ?? 0);
            setTxt('teacherStatAnns', sum.announcement_count ?? 0);
            if (typeof sum.pending_transfer_count === 'number') {
                this.updateTransferBadge(sum.pending_transfer_count);
            }

            this.syncClassSelector();

            const emptyBanner = document.getElementById('teacherNoClassBanner');
            const mainWrap = document.getElementById('teacherContentWrap');
            if (!this.activeClassId) {
                if (emptyBanner) emptyBanner.style.display = 'block';
                if (mainWrap) mainWrap.style.display = 'none';
            } else {
                if (emptyBanner) emptyBanner.style.display = 'none';
                if (mainWrap) mainWrap.style.display = 'block';
                const q = (document.getElementById('teacherStudentSearch')?.value || '').trim().toLowerCase();
                this.renderStudentsTable(q);
                if (this.activeSubTab === 'roster') {
                    await this.loadStudentPool();
                } else if (this.activeSubTab === 'leaderboard') {
                    await this.loadLeaderboard();
                } else if (this.activeSubTab === 'announcements') {
                    await this.loadAnnouncements();
                } else if (this.activeSubTab === 'hub' && window.HubModule) {
                    await HubModule.loadTeacherHub(this.activeClassId, this.activeClassName);
                } else if (window.HubModule) {
                    HubModule.refreshTeacherUnreadBadge();
                }
            }
            if (notify) showToast('教师工作台数据已刷新', 'success');
        } catch (err) {
            showToast('加载教师工作台失败: ' + err.message, 'error');
        }
    },

    renderStudentsTable(query = '') {
        const tbody = document.getElementById('teacherStudentsBody');
        if (!tbody) return;
        let list = this.students;
        if (query) {
            list = list.filter(s =>
                String(s.username || '').toLowerCase().includes(query) ||
                String(s.email || '').toLowerCase().includes(query)
            );
        }
        if (!list.length) {
            tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-muted);">
                本班暂无学生。您可以直接前往「选人与转班审批」从全校学生名单中选择本班学生。
                <div style="margin-top:0.7rem;">
                    <button type="button" class="btn btn-primary btn-sm" id="btnGoTeacherRoster"><i class="fa-solid fa-user-plus"></i> 前往选择本班学生</button>
                </div>
            </td></tr>`;
            const goBtn = document.getElementById('btnGoTeacherRoster');
            if (goBtn) goBtn.addEventListener('click', () => this.switchSubTab('roster'));
            return;
        }
        tbody.innerHTML = list.map(s => {
            const statusHtml = s.is_disabled
                ? '<span class="admin-status-pill status-disabled">已停用</span>'
                : '<span class="admin-status-pill status-active">正常</span>';
            const trkBadges = [];
            if (s.over_1h_count > 0) trkBadges.push('<span class="track-alert-pill is-web" title="单次在线超过 1 小时">⏰ 超时>1h</span>');
            if (s.over_30m_game_count > 0) trkBadges.push('<span class="track-alert-pill is-game" title="游玩词汇游戏超过 30 分钟">🎮 词游>30m</span>');
            if (s.idle_timeout_count > 0) trkBadges.push(`<span class="track-alert-pill is-idle" title="15 分钟无操作自动登出">💤 15m静默×${s.idle_timeout_count}</span>`);
            if (s.speed_anomaly_count > 0) trkBadges.push(`<span class="track-alert-pill is-speed" title="短时间刷题速率异常偏高">⚡ 刷题过快×${s.speed_anomaly_count}</span>`);
            if (s.anti_addiction_ban_until && Date.parse(s.anti_addiction_ban_until) > Date.now()) {
                trkBadges.push('<span class="track-alert-pill is-speed" title="正在 10 分钟防沉迷冷却中">🔒 防沉迷冷却中</span>');
            } else if (s.anti_addiction_ban_count > 0) {
                trkBadges.push(`<span class="track-alert-pill is-game" title="30 分钟防沉迷抽测未达 80% 触发 10 分钟封禁">🛡️ 防沉迷封禁×${s.anti_addiction_ban_count}</span>`);
            }
            const trkHtml = trkBadges.length ? `<div style="display:flex; gap:0.3rem; flex-wrap:wrap; margin-top:0.25rem;">${trkBadges.join('')}</div>` : '';
            return `
                <tr class="${s.is_disabled ? 'admin-row-disabled' : ''}">
                    <td>
                        <strong>${this.esc(s.username)}</strong>
                        <div style="font-size:0.76rem; color:var(--text-muted);">${this.esc(s.email || '')}</div>
                        ${trkHtml}
                    </td>
                    <td>${statusHtml}</td>
                    <td class="lb-num">${s.vocab_reviewed}</td>
                    <td class="lb-num">${s.vocab_mastered}</td>
                    <td class="lb-num">${s.grammar_completed}</td>
                    <td class="lb-num">${s.accuracy_pct}%</td>
                    <td class="lb-time">${this.esc(this.fmtTime(s.last_active_at))}</td>
                    <td>
                        <div class="admin-row-actions">
                            <button type="button" class="btn-mini is-ok" data-t-act="tracking" data-id="${this.esc(s.id)}" data-name="${this.esc(s.username)}">学情${(s.total_wrong_count || s.wrong_question_count) ? `(${s.total_wrong_count || s.wrong_question_count})` : ''}</button>
                            <button type="button" class="btn-mini" data-t-act="reset_password" data-id="${this.esc(s.id)}" data-name="${this.esc(s.username)}">改密</button>
                            <button type="button" class="btn-mini" data-t-act="reset_stats" data-id="${this.esc(s.id)}" data-name="${this.esc(s.username)}">清零</button>
                            <button type="button" class="btn-mini ${s.is_disabled ? 'is-ok' : 'is-warn'}" data-t-act="toggle_status" data-id="${this.esc(s.id)}" data-name="${this.esc(s.username)}">${s.is_disabled ? '启用' : '停用'}</button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('button[data-t-act]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const act = btn.getAttribute('data-t-act');
                const uid = btn.getAttribute('data-id');
                const uname = btn.getAttribute('data-name') || uid;
                try {
                    if (act === 'tracking') {
                        if (window.openStudentTrackingModal) window.openStudentTrackingModal(uid, uname, 'teacher');
                    } else if (act === 'reset_password') {
                        const np = prompt(`为本班学生「${uname}」设置新密码（至少 4 位）：`);
                        if (np === null) return;
                        const res = await API.teacher.studentAction(uid, 'reset_password', np);
                        showToast(res.message || '密码已重置', 'success');
                    } else if (act === 'reset_stats') {
                        if (!confirm(`确认将本班学生「${uname}」的刷题统计全部清零吗？`)) return;
                        const stu = this.students.find(s => String(s.id) === String(uid));
                        const prev = stu ? { ...stu } : null;
                        if (stu) {
                            stu.vocab_reviewed = 0;
                            stu.vocab_mastered = 0;
                            stu.grammar_completed = 0;
                            stu.accuracy_pct = 0;
                            const q = (document.getElementById('teacherStudentSearch')?.value || '').trim().toLowerCase();
                            this.renderStudentsTable(q);
                        }
                        try {
                            const res = await API.teacher.studentAction(uid, 'reset_stats');
                            showToast(res.message || '统计已清零', 'success');
                        } catch (err) {
                            if (stu && prev) Object.assign(stu, prev);
                            const q = (document.getElementById('teacherStudentSearch')?.value || '').trim().toLowerCase();
                            this.renderStudentsTable(q);
                            throw err;
                        }
                    } else if (act === 'toggle_status') {
                        const stu = this.students.find(s => String(s.id) === String(uid));
                        const prevDis = stu ? Boolean(stu.is_disabled) : false;
                        if (stu) {
                            stu.is_disabled = !prevDis;
                            const q = (document.getElementById('teacherStudentSearch')?.value || '').trim().toLowerCase();
                            this.renderStudentsTable(q);
                        }
                        try {
                            const res = await API.teacher.studentAction(uid, 'toggle_status');
                            showToast(res.message || '状态已更新', 'success');
                        } catch (err) {
                            if (stu) stu.is_disabled = prevDis;
                            const q = (document.getElementById('teacherStudentSearch')?.value || '').trim().toLowerCase();
                            this.renderStudentsTable(q);
                            throw err;
                        }
                    }
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });
        });
    },

    async loadLeaderboard() {
        const tbody = document.getElementById('teacherLbBody');
        const podium = document.getElementById('teacherLbPodium');
        const totalEl = document.getElementById('teacherLbCount');
        if (!tbody || !this.activeClassId) return;

        tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted);">正在载入本班排行榜...</td></tr>';
        try {
            const res = await API.teacher.leaderboard(this.activeClassId, this.lbSort);
            const entries = res.entries || [];
            if (totalEl) totalEl.textContent = `${this.activeClassName} · ${entries.length} 位同学`;

            if (podium) {
                if (entries.length < 2) {
                    podium.style.display = 'none';
                    podium.innerHTML = '';
                } else {
                    const labels = ['FIRST PLACE · 班榜首', 'SECOND PLACE · 班榜眼', 'THIRD PLACE · 班探花'];
                    podium.style.display = 'grid';
                    podium.innerHTML = entries.slice(0, 3).map((e, i) => `
                        <div class="lb-podium-card rank-${i + 1}">
                            <div class="lb-podium-top">
                                <span class="lb-rank-num">0${e.rank}</span>
                                <span class="lb-rank-label">${labels[i]}</span>
                            </div>
                            <div class="lb-podium-name">${this.esc(e.username)}</div>
                            <div class="lb-podium-stats">
                                <div><span>词汇刷题</span><strong>${e.vocab_reviewed}</strong></div>
                                <div><span>语法刷题</span><strong>${e.grammar_completed}</strong></div>
                                <div><span>综合积分</span><strong>${e.total_score}</strong></div>
                            </div>
                        </div>
                    `).join('');
                }
            }

            if (!entries.length) {
                tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--text-muted);">本班暂无在榜学生</td></tr>';
                return;
            }
            tbody.innerHTML = entries.map(e => {
                const acc = Math.max(0, Math.min(100, Number(e.accuracy_pct || 0)));
                const accClass = acc >= 80 ? 'acc-high' : (acc >= 60 ? 'acc-mid' : 'acc-low');
                const initial = String(e.username || 'S').trim().charAt(0).toUpperCase() || 'S';
                return `
                    <tr>
                        <td class="lb-col-rank"><span class="lb-rank-badge ${e.rank <= 3 ? 'top-' + e.rank : ''}">${e.rank}</span></td>
                        <td class="lb-col-user">
                            <div class="lb-user-cell">
                                <span class="lb-avatar">${this.esc(initial)}</span>
                                <span class="lb-user-name">${this.esc(e.username)}</span>
                            </div>
                        </td>
                        <td class="lb-num"><span class="lb-num-main">${e.vocab_reviewed}</span><span class="lb-num-unit">题</span></td>
                        <td class="lb-num"><span class="lb-num-main">${e.vocab_mastered}</span><span class="lb-num-unit">词</span></td>
                        <td class="lb-num"><span class="lb-num-main">${e.grammar_completed}</span><span class="lb-num-unit">题</span></td>
                        <td class="lb-num">
                            <div class="lb-acc-wrap">
                                <span class="lb-acc-text">${acc}%</span>
                                <div class="lb-acc-bar"><div class="lb-acc-fill ${accClass}" style="width:${acc}%;"></div></div>
                            </div>
                        </td>
                        <td class="lb-num"><span class="lb-score-pill">${e.total_score}</span></td>
                    </tr>
                `;
            }).join('');
        } catch (err) {
            tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:2rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</td></tr>`;
        }
    },

    async loadAnnouncements() {
        const listEl = document.getElementById('teacherAnnouncementsList');
        if (!listEl || !this.activeClassId) return;
        listEl.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">正在加载班级作业公告...</div>';
        try {
            const res = await API.teacher.getAnnouncements(this.activeClassId);
            this.announcements = res.announcements || [];
            const statEl = document.getElementById('teacherStatAnns');
            if (statEl) statEl.textContent = this.announcements.length;
            this.renderAnnouncementsList();
        } catch (err) {
            listEl.innerHTML = `<div style="padding:1.25rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</div>`;
        }
    },

    renderAnnouncementsList() {
        const listEl = document.getElementById('teacherAnnouncementsList');
        if (!listEl) return;
        if (!this.announcements.length) {
            listEl.innerHTML = '<div style="padding:1.5rem; text-align:center; color:var(--text-muted);">本班暂未发布作业公告。在左侧填写作业标题与内容即可下发至本班所有同学的学习台。</div>';
            return;
        }
        listEl.innerHTML = this.announcements.map(a => `
            <div class="hw-ann-card">
                <div class="hw-ann-header">
                    <div>
                        <div class="hw-ann-title">${this.esc(a.title)}</div>
                        <div class="hw-ann-meta">
                            <span><i class="fa-regular fa-user"></i> ${this.esc(a.author_username)}</span>
                            <span><i class="fa-regular fa-clock"></i> ${this.esc(this.fmtExactTime(a.created_at))}</span>
                            ${a.due_note ? `<span class="hw-due-pill"><i class="fa-regular fa-calendar-check"></i> 截止：${this.esc(a.due_note)}</span>` : ''}
                        </div>
                    </div>
                    <button type="button" class="btn-mini is-danger" data-del-ann="${this.esc(a.id)}">删除</button>
                </div>
                <div class="hw-ann-content">${this.esc(a.content).replace(/\n/g, '<br>')}</div>
            </div>
        `).join('');

        listEl.querySelectorAll('button[data-del-ann]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const aid = btn.getAttribute('data-del-ann');
                if (!confirm('确定撤回并删除这条班级作业公告吗？')) return;
                const prevAnns = this.announcements.slice();
                this.announcements = this.announcements.filter(a => String(a.id) !== String(aid));
                const statEl = document.getElementById('teacherStatAnns');
                if (statEl) statEl.textContent = this.announcements.length;
                this.renderAnnouncementsList();
                try {
                    const res = await API.teacher.deleteAnnouncement(aid);
                    showToast(res.message || '公告已删除', 'success');
                } catch (err) {
                    this.announcements = prevAnns;
                    if (statEl) statEl.textContent = this.announcements.length;
                    this.renderAnnouncementsList();
                    showToast(err.message, 'error');
                }
            });
        });
    },

    async handleCreateAnnouncement() {
        if (!this.activeClassId) {
            showToast('尚未分配班级，无法发布公告', 'warning');
            return;
        }
        const titleEl = document.getElementById('teacherAnnTitle');
        const dueEl = document.getElementById('teacherAnnDue');
        const contentEl = document.getElementById('teacherAnnContent');
        const title = (titleEl?.value || '').trim();
        const dueNote = (dueEl?.value || '').trim();
        const content = (contentEl?.value || '').trim();
        if (!title || !content) {
            showToast('请填写公告标题和作业内容', 'warning');
            return;
        }
        try {
            const res = await API.teacher.createAnnouncement(this.activeClassId, title, content, dueNote);
            showToast(res.message || '班级作业公告已发布', 'success');
            if (titleEl) titleEl.value = '';
            if (dueEl) dueEl.value = '';
            if (contentEl) contentEl.value = '';
            await this.loadAnnouncements();
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    // =========================================================================
    // School Student Picker & Teacher-to-Teacher Transfer Requests
    // =========================================================================
    async loadStudentPool() {
        if (!window.API || !API.teacher || !this.activeClassId) return;
        const tbody = document.getElementById('teacherPoolBody');
        const inList = document.getElementById('teacherIncomingList');
        if (tbody && !this.poolStudents.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:2rem; color:var(--text-muted);">正在载入全校学生名单与转班审批...</td></tr>';
        }
        if (inList && !this.incomingRequests.length) {
            inList.innerHTML = '<div style="padding:0.75rem; color:var(--text-muted);">正在检查待审批转班申请...</div>';
        }
        try {
            const res = await API.teacher.getStudentPool(this.activeClassId);
            this.poolStudents = res.students || [];
            this.incomingRequests = res.incoming_requests || [];
            this.outgoingRequests = res.outgoing_requests || [];
            this.updateTransferBadge(res.pending_transfer_count || 0);
            this.renderIncomingRequests();
            this.renderStudentPool();
            this.renderOutgoingRequests();
        } catch (err) {
            if (tbody) {
                tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:2rem; color:var(--state-error);">加载失败：${this.esc(err.message)}</td></tr>`;
            }
            showToast('加载学生名单失败: ' + err.message, 'error');
        }
    },

    renderTransferStatusPill(status) {
        if (status === 'pending') return '<span class="t-status-pill is-pending">待对方核实</span>';
        if (status === 'approved') return '<span class="t-status-pill is-approved">已同意转班</span>';
        if (status === 'rejected') return '<span class="t-status-pill is-rejected">已拒绝</span>';
        return '<span class="t-status-pill is-cancelled">已关闭</span>';
    },

    renderIncomingRequests() {
        const listEl = document.getElementById('teacherIncomingList');
        const cntEl = document.getElementById('teacherIncomingCount');
        const cardEl = document.getElementById('teacherIncomingCard');
        if (!listEl) return;

        const pendingList = this.incomingRequests.filter(r => r.status === 'pending');
        if (cntEl) cntEl.textContent = `${pendingList.length} 条待审批`;
        if (cardEl) cardEl.classList.toggle('has-pending', pendingList.length > 0);

        if (!this.incomingRequests.length) {
            listEl.innerHTML = '<div class="t-empty-box">暂无其他老师发来的转班核实申请。</div>';
            return;
        }

        listEl.innerHTML = this.incomingRequests.map(r => {
            const isPending = r.status === 'pending';
            const actionsHtml = isPending
                ? `<div class="t-req-actions">
                       <button type="button" class="btn btn-primary btn-sm" data-tr-respond="approve" data-req-id="${this.esc(r.id)}" data-stu-id="${this.esc(r.student_id)}"><i class="fa-solid fa-check"></i> 核实属实 · 同意转出</button>
                       <button type="button" class="btn btn-secondary btn-sm is-reject-btn" data-tr-respond="reject" data-req-id="${this.esc(r.id)}" data-stu-id="${this.esc(r.student_id)}"><i class="fa-solid fa-xmark"></i> 核实不符 · 拒绝</button>
                   </div>`
                : `<div class="t-req-resolved-note">
                       ${this.renderTransferStatusPill(r.status)}
                       ${r.response_note ? `<span class="t-req-note-text">备注：${this.esc(r.response_note)}</span>` : ''}
                       ${r.resolved_at ? `<span class="t-req-time">${this.esc(this.fmtExactTime(r.resolved_at))}</span>` : ''}
                   </div>`;

            return `
                <div class="t-req-item ${isPending ? 'is-pending' : 'is-done'}">
                    <div class="t-req-main">
                        <div class="t-req-head">
                            <strong>学生：${this.esc(r.student_username)}</strong>
                            <span class="t-req-route">${this.esc(r.from_class_name || '本班')} &rarr; ${this.esc(r.to_class_name || '目标班')}</span>
                            ${isPending ? '<span class="t-status-pill is-pending">待您核实</span>' : ''}
                        </div>
                        <div class="t-req-meta">
                            <span><i class="fa-regular fa-user"></i> 申请教师：<b>${this.esc(r.to_teacher_username)}</b></span>
                            <span><i class="fa-regular fa-clock"></i> ${this.esc(this.fmtExactTime(r.created_at))}</span>
                        </div>
                        <div class="t-req-reason">申请理由：${this.esc(r.reason)}</div>
                    </div>
                    ${actionsHtml}
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('button[data-tr-respond]').forEach(btn => {
            btn.addEventListener('click', () => {
                const decision = btn.getAttribute('data-tr-respond');
                const reqId = btn.getAttribute('data-req-id');
                const reqObj = this.incomingRequests.find(x => String(x.id) === String(reqId));
                if (reqObj) this.openTransferDecisionModal(reqObj, decision);
            });
        });
    },

    renderStudentPool() {
        const tbody = document.getElementById('teacherPoolBody');
        const cntEl = document.getElementById('teacherPoolCount');
        if (!tbody) return;

        const q = (document.getElementById('teacherPoolSearch')?.value || '').trim().toLowerCase();
        let list = this.poolStudents.slice();
        if (this.poolFilter === 'unassigned') {
            list = list.filter(s => s.status === 'unassigned');
        } else if (this.poolFilter === 'other_teacher') {
            list = list.filter(s => s.status === 'other_teacher');
        } else if (this.poolFilter === 'mine') {
            list = list.filter(s => s.status === 'in_active_class' || s.status === 'my_other_class');
        }
        if (q) {
            list = list.filter(s =>
                String(s.username || '').toLowerCase().includes(q) ||
                String(s.class_name || '').toLowerCase().includes(q) ||
                String(s.teacher_username || '').toLowerCase().includes(q)
            );
        }

        const unassignedTotal = this.poolStudents.filter(s => s.status === 'unassigned').length;
        if (cntEl) cntEl.textContent = `${list.length} / ${this.poolStudents.length} 位学生（未分班 ${unassignedTotal} 人）`;

        if (!list.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:1.75rem; color:var(--text-muted);">当前筛选条件下暂无学生</td></tr>';
            return;
        }

        tbody.innerHTML = list.map(s => {
            let classInfoHtml = '<span style="color:var(--text-muted);">未分班（尚无任课教师）</span>';
            if (s.class_name) {
                const tTxt = s.teacher_username ? ` · ${this.esc(s.teacher_username)}` : ' · 暂无任课教师';
                classInfoHtml = `<span class="admin-class-pill">${this.esc(s.class_name)}</span><span style="font-size:0.82rem; color:var(--text-muted); margin-left:0.35rem;">${tTxt}</span>`;
            }

            let statusPill = '';
            let actionHtml = '';
            if (s.status === 'unassigned') {
                statusPill = '<span class="t-status-pill is-open">可选择</span>';
                actionHtml = `<button type="button" class="btn-mini is-ok" data-pool-act="claim" data-stu-id="${this.esc(s.id)}" data-stu-name="${this.esc(s.username)}"><i class="fa-solid fa-plus"></i> 加入本班</button>`;
            } else if (s.status === 'in_active_class') {
                statusPill = '<span class="t-status-pill is-mine">本班学生</span>';
                actionHtml = `<button type="button" class="btn-mini is-warn" data-pool-act="release" data-stu-id="${this.esc(s.id)}" data-stu-name="${this.esc(s.username)}">移出本班</button>`;
            } else if (s.status === 'my_other_class') {
                statusPill = '<span class="t-status-pill is-mine">我负责的其他班</span>';
                actionHtml = `<button type="button" class="btn-mini is-ok" data-pool-act="claim" data-stu-id="${this.esc(s.id)}" data-stu-name="${this.esc(s.username)}">调入本班</button>`;
            } else {
                statusPill = '<span class="t-status-pill is-locked"><i class="fa-solid fa-lock"></i> 已被其他老师选择</span>';
                if (s.pending_by_me_request_id) {
                    actionHtml = `<span class="t-status-pill is-pending" style="margin-right:0.35rem;">已申请·待审批</span>
                        <button type="button" class="btn-mini" data-pool-act="cancel_req" data-req-id="${this.esc(s.pending_by_me_request_id)}" data-stu-id="${this.esc(s.id)}">撤回</button>`;
                } else {
                    actionHtml = `<button type="button" class="btn-mini is-req" data-pool-act="request" data-stu-id="${this.esc(s.id)}"><i class="fa-regular fa-paper-plane"></i> 申请转入本班</button>`;
                }
            }

            return `
                <tr class="${s.is_disabled ? 'admin-row-disabled' : ''}">
                    <td>
                        <strong>${this.esc(s.username)}</strong>
                        ${s.is_disabled ? '<span class="admin-status-pill status-disabled" style="margin-left:0.35rem;">已停用</span>' : ''}
                    </td>
                    <td>${classInfoHtml}</td>
                    <td>${statusPill}</td>
                    <td style="text-align:right;">
                        <div class="admin-row-actions" style="justify-content:flex-end;">${actionHtml}</div>
                    </td>
                </tr>
            `;
        }).join('');

        tbody.querySelectorAll('button[data-pool-act]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const act = btn.getAttribute('data-pool-act');
                const sid = btn.getAttribute('data-stu-id');
                const sname = btn.getAttribute('data-stu-name') || sid;
                try {
                    if (act === 'claim') {
                        btn.disabled = true;
                        const res = await API.teacher.claimStudent(this.activeClassId, sid);
                        showToast(res.message || `已将「${sname}」加入本班`, 'success');
                        await Promise.all([this.loadStudentPool(), this.loadAll(false)]);
                    } else if (act === 'release') {
                        if (!confirm(`确定将学生「${sname}」移出「${this.activeClassName}」吗？移出后该生将变为未分班状态，其他老师可重新选择。`)) return;
                        btn.disabled = true;
                        const res = await API.teacher.releaseStudent(sid);
                        showToast(res.message || '已移出本班', 'success');
                        await Promise.all([this.loadStudentPool(), this.loadAll(false)]);
                    } else if (act === 'request') {
                        const stuObj = this.poolStudents.find(x => String(x.id) === String(sid));
                        if (stuObj) this.openTransferRequestModal(stuObj);
                    } else if (act === 'cancel_req') {
                        const reqId = btn.getAttribute('data-req-id');
                        if (!confirm('确定撤回这条待审批的转班申请吗？')) return;
                        btn.disabled = true;
                        const res = await API.teacher.cancelTransferRequest(reqId, sid);
                        showToast(res.message || '已撤回申请', 'success');
                        await this.loadStudentPool();
                    }
                } catch (err) {
                    btn.disabled = false;
                    showToast(err.message, 'error');
                }
            });
        });
    },

    renderOutgoingRequests() {
        const listEl = document.getElementById('teacherOutgoingList');
        const cntEl = document.getElementById('teacherOutgoingCount');
        if (!listEl) return;
        if (cntEl) cntEl.textContent = `${this.outgoingRequests.length} 条记录`;
        if (!this.outgoingRequests.length) {
            listEl.innerHTML = '<div class="t-empty-box">您暂未向其他老师发起过转班纠错申请。</div>';
            return;
        }

        listEl.innerHTML = this.outgoingRequests.map(r => {
            const isPending = r.status === 'pending';
            return `
                <div class="t-req-item ${isPending ? 'is-pending' : 'is-done'}">
                    <div class="t-req-main">
                        <div class="t-req-head">
                            <strong>学生：${this.esc(r.student_username)}</strong>
                            <span class="t-req-route">${this.esc(r.from_class_name)}（${this.esc(r.from_teacher_username)}） &rarr; ${this.esc(r.to_class_name)}</span>
                            ${this.renderTransferStatusPill(r.status)}
                        </div>
                        <div class="t-req-meta">
                            <span><i class="fa-regular fa-clock"></i> 提交时间：${this.esc(this.fmtExactTime(r.created_at))}</span>
                            ${r.resolved_at ? `<span>处理时间：${this.esc(this.fmtExactTime(r.resolved_at))}</span>` : ''}
                        </div>
                        <div class="t-req-reason">我的申请理由：${this.esc(r.reason)}</div>
                        ${r.response_note ? `<div class="t-req-note-line">对方回复：${this.esc(r.response_note)}</div>` : ''}
                    </div>
                    ${isPending ? `<div class="t-req-actions"><button type="button" class="btn btn-secondary btn-sm" data-out-cancel="${this.esc(r.id)}" data-stu-id="${this.esc(r.student_id)}">撤回申请</button></div>` : ''}
                </div>
            `;
        }).join('');

        listEl.querySelectorAll('button[data-out-cancel]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const reqId = btn.getAttribute('data-out-cancel');
                const sid = btn.getAttribute('data-stu-id');
                if (!confirm('确定撤回这条待审批的转班申请吗？')) return;
                try {
                    btn.disabled = true;
                    const res = await API.teacher.cancelTransferRequest(reqId, sid);
                    showToast(res.message || '已撤回申请', 'success');
                    await this.loadStudentPool();
                } catch (err) {
                    btn.disabled = false;
                    showToast(err.message, 'error');
                }
            });
        });
    },

    openTransferRequestModal(stuObj) {
        this.modalCtx = { mode: 'create', student: stuObj };
        const modal = document.getElementById('teacherTransferModal');
        const kicker = document.getElementById('tModalKicker');
        const title = document.getElementById('tModalTitle');
        const summary = document.getElementById('tModalSummaryBox');
        const label = document.getElementById('tModalNoteLabel');
        const input = document.getElementById('tModalNoteInput');
        const submitBtn = document.getElementById('btnSubmitTeacherTransferModal');

        if (kicker) kicker.textContent = 'TRANSFER REQUEST · 转班纠错申请';
        if (title) title.textContent = `申请将「${stuObj.username}」转入「${this.activeClassName}」`;
        if (summary) {
            summary.innerHTML = `
                <div><strong>目标学生：</strong>${this.esc(stuObj.username)}</div>
                <div><strong>当前归属：</strong>${this.esc(stuObj.class_name)}（任课教师：<b>${this.esc(stuObj.teacher_username || '对方老师')}</b>）</div>
                <div><strong>申请转入：</strong>${this.esc(this.activeClassName)}</div>
            `;
        }
        if (label) label.textContent = '纠错/转班理由（必填，发送给对方老师核实）';
        if (input) {
            input.value = '';
            input.placeholder = `例如：该生实际是我班（${this.activeClassName}）学生，请您核实确认后同意转出。`;
        }
        if (submitBtn) {
            submitBtn.textContent = '发送转班申请';
            submitBtn.className = 'btn btn-primary';
            submitBtn.disabled = false;
        }
        if (modal) modal.style.display = 'flex';
        if (input) setTimeout(() => input.focus(), 50);
    },

    openTransferDecisionModal(reqObj, decision) {
        this.modalCtx = { mode: 'respond', req: reqObj, decision };
        const isApprove = decision === 'approve';
        const modal = document.getElementById('teacherTransferModal');
        const kicker = document.getElementById('tModalKicker');
        const title = document.getElementById('tModalTitle');
        const summary = document.getElementById('tModalSummaryBox');
        const label = document.getElementById('tModalNoteLabel');
        const input = document.getElementById('tModalNoteInput');
        const submitBtn = document.getElementById('btnSubmitTeacherTransferModal');

        if (kicker) kicker.textContent = isApprove ? 'APPROVE TRANSFER · 同意转出确认' : 'REJECT TRANSFER · 拒绝转班确认';
        if (title) title.textContent = isApprove ? `确认同意「${reqObj.student_username}」转出至「${reqObj.to_class_name}」` : `拒绝「${reqObj.student_username}」的转出申请`;
        if (summary) {
            summary.innerHTML = `
                <div><strong>学生姓名：</strong>${this.esc(reqObj.student_username)}</div>
                <div><strong>申请教师：</strong>${this.esc(reqObj.to_teacher_username)}（目标班级：${this.esc(reqObj.to_class_name)}）</div>
                <div><strong>对方理由：</strong>${this.esc(reqObj.reason)}</div>
            `;
        }
        if (label) label.textContent = isApprove ? '核实备注（选填）' : '拒绝理由（选填，将反馈给对方老师）';
        if (input) {
            input.value = '';
            input.placeholder = isApprove ? '例如：已核实花名册，确系选错，同意转出。' : '例如：已核对本班点名册，该生确在本班上课，无法转出。';
        }
        if (submitBtn) {
            submitBtn.textContent = isApprove ? '确认同意转出' : '确认拒绝申请';
            submitBtn.className = isApprove ? 'btn btn-primary' : 'btn btn-secondary';
            submitBtn.disabled = false;
        }
        if (modal) modal.style.display = 'flex';
        if (input) setTimeout(() => input.focus(), 50);
    },

    closeTransferModal() {
        const modal = document.getElementById('teacherTransferModal');
        if (modal) modal.style.display = 'none';
        this.modalCtx = null;
    },

    async handleSubmitTransferModal() {
        if (!this.modalCtx) return;
        const input = document.getElementById('tModalNoteInput');
        const submitBtn = document.getElementById('btnSubmitTeacherTransferModal');
        const note = (input?.value || '').trim();

        if (this.modalCtx.mode === 'create') {
            if (note.length < 2) {
                showToast('请填写至少 2 个字的申请理由，方便对方老师核实', 'warning');
                if (input) input.focus();
                return;
            }
            try {
                if (submitBtn) submitBtn.disabled = true;
                const res = await API.teacher.createTransferRequest(this.activeClassId, this.modalCtx.student.id, note);
                showToast(res.message || '转班申请已发送', 'success');
                this.closeTransferModal();
                await this.loadStudentPool();
            } catch (err) {
                if (submitBtn) submitBtn.disabled = false;
                showToast(err.message, 'error');
            }
            return;
        }

        if (this.modalCtx.mode === 'respond') {
            try {
                if (submitBtn) submitBtn.disabled = true;
                const { req, decision } = this.modalCtx;
                const res = await API.teacher.respondTransferRequest(req.id, req.student_id, decision, note);
                showToast(res.message || (decision === 'approve' ? '已同意转出' : '已拒绝申请'), 'success');
                this.closeTransferModal();
                await Promise.all([this.loadStudentPool(), this.loadAll(false)]);
            } catch (err) {
                if (submitBtn) submitBtn.disabled = false;
                showToast(err.message, 'error');
            }
        }
    }
};

window.TeacherModule = TeacherModule;
