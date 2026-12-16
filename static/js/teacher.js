// Teacher Console Module: Class Student Management, Class Leaderboard & Homework Announcements

const TeacherModule = {
    classes: [],
    activeClassId: null,
    activeClassName: '',
    activeSubTab: 'students',
    students: [],
    lbSort: 'total',
    announcements: [],

    init() {
        const subTabs = document.querySelectorAll('#teacherSubTabs .lb-sort-btn');
        subTabs.forEach(btn => {
            btn.addEventListener('click', () => {
                const target = btn.getAttribute('data-teacher-tab') || 'students';
                this.activeSubTab = target;
                subTabs.forEach(b => b.classList.toggle('active', b === btn));
                const stuPanel = document.getElementById('teacherPanelStudents');
                const lbPanel = document.getElementById('teacherPanelLeaderboard');
                const annPanel = document.getElementById('teacherPanelAnnouncements');
                if (stuPanel) stuPanel.style.display = target === 'students' ? 'block' : 'none';
                if (lbPanel) lbPanel.style.display = target === 'leaderboard' ? 'block' : 'none';
                if (annPanel) annPanel.style.display = target === 'announcements' ? 'block' : 'none';
                if (target === 'leaderboard') this.loadLeaderboard();
                if (target === 'announcements') this.loadAnnouncements();
            });
        });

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
                if (this.activeSubTab === 'leaderboard') {
                    await this.loadLeaderboard();
                } else if (this.activeSubTab === 'announcements') {
                    await this.loadAnnouncements();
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
            tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:2rem; color:var(--text-muted);">本班暂无已分配学生（请联系管理员在「管理后台 → 班级与教师分组」中分配本班学生）</td></tr>';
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
                trkBadges.push(`<span class="track-alert-pill is-game" title="30 分钟防沉迷抽测未达 60% 触发 10 分钟封禁">🛡️ 防沉迷封禁×${s.anti_addiction_ban_count}</span>`);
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
    }
};

window.TeacherModule = TeacherModule;
