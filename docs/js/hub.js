// Class File Sharing & Student-Teacher/Admin Messaging Hub Module

const HubModule = {
    studentFiles: [],
    studentMessages: [],
    studentRecipients: [],

    teacherClassId: null,
    teacherClassName: '',
    teacherFiles: [],
    teacherMessages: [],
    teacherMsgFilter: 'all',

    adminFiles: [],
    adminMessages: [],
    adminClasses: [],
    adminFileFilter: 'all_filter',
    adminMsgFilter: 'to_admin',

    init() {
        // Student Hub controls
        const btnStuRefresh = document.getElementById('btnStuHubRefresh');
        if (btnStuRefresh) btnStuRefresh.addEventListener('click', () => this.loadStudentHub(true));

        const formStuMsg = document.getElementById('formStuHubMessage');
        if (formStuMsg) {
            formStuMsg.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleStudentSendMessage();
            });
        }

        // Teacher Hub controls
        const formTPush = document.getElementById('formTeacherPushFile');
        if (formTPush) {
            formTPush.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleTeacherUploadFile();
            });
        }
        const tFileInput = document.getElementById('teacherPushFileInput');
        if (tFileInput) {
            tFileInput.addEventListener('change', () => this.previewSelectedFile(tFileInput, 'teacherPushFileHint', 'teacherPushFileTitle'));
        }
        document.querySelectorAll('#teacherHubMsgFilterBar .lb-sort-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.teacherMsgFilter = btn.getAttribute('data-tmsg-filter') || 'all';
                document.querySelectorAll('#teacherHubMsgFilterBar .lb-sort-btn').forEach(b => b.classList.toggle('active', b === btn));
                this.renderTeacherMessages();
            });
        });

        // Admin Hub controls
        const formAPush = document.getElementById('formAdminPushFile');
        if (formAPush) {
            formAPush.addEventListener('submit', async (e) => {
                e.preventDefault();
                await this.handleAdminUploadFile();
            });
        }
        const aFileInput = document.getElementById('adminPushFileInput');
        if (aFileInput) {
            aFileInput.addEventListener('change', () => this.previewSelectedFile(aFileInput, 'adminPushFileHint', 'adminPushFileTitle'));
        }
        const aFileFilter = document.getElementById('adminHubFileFilter');
        if (aFileFilter) {
            aFileFilter.addEventListener('change', () => {
                this.adminFileFilter = aFileFilter.value || 'all_filter';
                this.loadAdminFilesOnly();
            });
        }
        document.querySelectorAll('#adminHubMsgFilterBar .lb-sort-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                this.adminMsgFilter = btn.getAttribute('data-amsg-filter') || 'to_admin';
                document.querySelectorAll('#adminHubMsgFilterBar .lb-sort-btn').forEach(b => b.classList.toggle('active', b === btn));
                this.renderAdminMessages();
            });
        });
    },

    esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    fmtTime(ts) {
        if (!ts) return '';
        const raw = String(ts).trim();
        const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
        const dt = new Date(iso);
        if (Number.isNaN(dt.getTime())) return raw.slice(0, 16);
        const pad = (n) => String(n).padStart(2, '0');
        return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())} ${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
    },

    fmtSize(bytes) {
        const n = Math.max(0, Number(bytes || 0));
        if (n < 1024) return `${n} B`;
        if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
        return `${(n / (1024 * 1024)).toFixed(2)} MB`;
    },

    fileIconInfo(filename) {
        const fn = String(filename || '').toLowerCase();
        if (fn.endsWith('.pdf')) return { icon: 'fa-file-pdf', cls: 'is-pdf', label: 'PDF' };
        if (fn.endsWith('.docx') || fn.endsWith('.doc')) return { icon: 'fa-file-word', cls: 'is-doc', label: 'DOCX' };
        if (fn.endsWith('.pptx') || fn.endsWith('.ppt')) return { icon: 'fa-file-powerpoint', cls: 'is-ppt', label: 'PPTX' };
        if (fn.endsWith('.xlsx') || fn.endsWith('.xls') || fn.endsWith('.csv')) return { icon: 'fa-file-excel', cls: 'is-xls', label: '表格' };
        if (fn.endsWith('.png') || fn.endsWith('.jpg') || fn.endsWith('.jpeg')) return { icon: 'fa-file-image', cls: 'is-img', label: '图片' };
        if (fn.endsWith('.mp3')) return { icon: 'fa-file-audio', cls: 'is-media', label: '音频' };
        if (fn.endsWith('.mp4')) return { icon: 'fa-file-video', cls: 'is-media', label: '视频' };
        if (fn.endsWith('.zip')) return { icon: 'fa-file-zipper', cls: 'is-zip', label: '压缩包' };
        return { icon: 'fa-file-lines', cls: 'is-txt', label: '文本' };
    },

    previewSelectedFile(inputEl, hintId, titleId) {
        const hint = document.getElementById(hintId);
        const titleEl = document.getElementById(titleId);
        const f = inputEl?.files?.[0];
        if (!f) {
            if (hint) hint.textContent = '支持 PDF / Word / PPT / Excel / TXT / CSV / 图片 / 音视频 / ZIP，单个文件上限 10 MB';
            return;
        }
        const over = f.size > 10 * 1024 * 1024;
        if (hint) {
            hint.innerHTML = over
                ? `<span style="color:var(--state-error);">已选：${this.esc(f.name)}（${this.fmtSize(f.size)}，超出 10 MB 上限！）</span>`
                : `已选：<strong>${this.esc(f.name)}</strong>（${this.fmtSize(f.size)}）`;
        }
        if (titleEl && !titleEl.value.trim()) {
            titleEl.value = f.name.replace(/\.[^.]+$/, '').slice(0, 120);
        }
    },

    updateBadge(id, count) {
        const el = document.getElementById(id);
        if (!el) return;
        const n = Math.max(0, Number(count || 0));
        if (n > 0) {
            el.textContent = String(n);
            el.style.display = 'inline-flex';
        } else {
            el.style.display = 'none';
        }
    },

    renderFileCards(files, containerEl, { showDelete = false, onDeleted = null } = {}) {
        if (!containerEl) return;
        if (!files.length) {
            containerEl.innerHTML = '<div class="t-empty-box">暂无已推送的资料文件。</div>';
            return;
        }
        containerEl.innerHTML = files.map(f => {
            const ic = this.fileIconInfo(f.original_filename);
            const scopePill = f.target_scope === 'all'
                ? '<span class="hub-scope-pill is-global"><i class="fa-solid fa-globe"></i> 全校所有班级</span>'
                : `<span class="hub-scope-pill is-class">${this.esc(f.class_name || '本班资料')}</span>`;
            const roleTag = f.uploader_role === 'admin'
                ? '<span class="hub-role-tag is-admin">管理员推送</span>'
                : `<span class="hub-role-tag is-teacher">教师 · ${this.esc(f.uploader_username)}</span>`;
            return `
                <div class="hub-file-card">
                    <div class="hub-file-icon ${ic.cls}">
                        <i class="fa-regular ${ic.icon}"></i>
                        <span>${ic.label}</span>
                    </div>
                    <div class="hub-file-body">
                        <div class="hub-file-head">
                            <strong>${this.esc(f.title)}</strong>
                            ${scopePill}
                            ${roleTag}
                        </div>
                        <div class="hub-file-meta">
                            <span><i class="fa-regular fa-file"></i> ${this.esc(f.original_filename)}</span>
                            <span>${this.fmtSize(f.size_bytes)}</span>
                            <span><i class="fa-regular fa-clock"></i> ${this.esc(this.fmtTime(f.created_at))}</span>
                        </div>
                        ${f.description ? `<div class="hub-file-desc">${this.esc(f.description)}</div>` : ''}
                    </div>
                    <div class="hub-file-actions">
                        <button type="button" class="btn btn-primary btn-sm" data-hub-dl="${this.esc(f.id)}" data-hub-fn="${this.esc(f.original_filename)}">
                            <i class="fa-solid fa-download"></i> 下载
                        </button>
                        ${(showDelete && f.can_delete) ? `<button type="button" class="btn-mini is-danger" data-hub-del-file="${this.esc(f.id)}" data-hub-title="${this.esc(f.title)}">删除</button>` : ''}
                    </div>
                </div>
            `;
        }).join('');

        containerEl.querySelectorAll('button[data-hub-dl]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const fid = btn.getAttribute('data-hub-dl');
                const fn = btn.getAttribute('data-hub-fn') || 'download';
                const prevHtml = btn.innerHTML;
                btn.disabled = true;
                btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 获取中...';
                try {
                    await API.hub.downloadFile(fid, fn);
                } catch (err) {
                    showToast(err.message || '下载失败', 'error');
                } finally {
                    btn.disabled = false;
                    btn.innerHTML = prevHtml;
                }
            });
        });

        if (showDelete) {
            containerEl.querySelectorAll('button[data-hub-del-file]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const fid = btn.getAttribute('data-hub-del-file');
                    const title = btn.getAttribute('data-hub-title') || fid;
                    if (!confirm(`确定删除已推送的资料「${title}」吗？删除后学生将无法再下载。`)) return;
                    btn.disabled = true;
                    try {
                        const res = await API.hub.deleteFile(fid);
                        showToast(res.message || '资料已删除', 'success');
                        if (typeof onDeleted === 'function') await onDeleted();
                    } catch (err) {
                        btn.disabled = false;
                        showToast(err.message, 'error');
                    }
                });
            });
        }
    },

    renderMessageCards(messages, containerEl, { viewerRole = 'student', onChanged = null } = {}) {
        if (!containerEl) return;
        if (!messages.length) {
            const emptyMsg = viewerRole === 'student'
                ? '你还没有发送过留言。在左侧选择收件老师或管理员，就可以提问、反馈问题或提交建议。'
                : '当前筛选条件下暂无学生留言。';
            containerEl.innerHTML = `<div class="t-empty-box">${emptyMsg}</div>`;
            return;
        }

        const canReply = viewerRole === 'admin' || viewerRole === 'teacher';
        containerEl.innerHTML = messages.map(m => {
            const replies = Array.isArray(m.replies) ? m.replies : [];
            const isReplied = replies.length > 0;
            const statusPill = isReplied
                ? `<span class="t-status-pill is-approved">已回复 (${replies.length})</span>`
                : '<span class="t-status-pill is-pending">待回复</span>';
            const recPill = m.recipient_type === 'admin'
                ? '<span class="hub-role-tag is-admin">致 · 学校管理员</span>'
                : `<span class="hub-role-tag is-teacher">致 · 教师 ${this.esc(m.recipient_username)}</span>`;
            const stuInfo = viewerRole === 'student'
                ? ''
                : `<strong>${this.esc(m.student_username)}</strong>${m.student_class_name ? `<span class="admin-class-pill" style="margin-left:0.35rem;">${this.esc(m.student_class_name)}</span>` : ''}`;

            const repliesHtml = replies.length
                ? `<div class="hub-replies-thread">${replies.map(rp => `
                        <div class="hub-reply-bubble">
                            <div class="hub-reply-meta">
                                <strong>${rp.author_role === 'admin' ? '学校管理员' : `教师 · ${this.esc(rp.author_username)}`}</strong>
                                <span>${this.esc(this.fmtTime(rp.created_at))}</span>
                            </div>
                            <div class="hub-reply-text">${this.esc(rp.content).replace(/\n/g, '<br>')}</div>
                        </div>
                   `).join('')}</div>`
                : '';

            const replyBoxHtml = canReply
                ? `<div class="hub-reply-composer" id="hubReplyWrap_${this.esc(m.id)}" style="display:none;">
                       <textarea class="form-textarea hub-reply-input" id="hubReplyInput_${this.esc(m.id)}" rows="2" maxlength="1500" placeholder="输入回复内容，学生将在「资料与留言」中实时看到..."></textarea>
                       <div style="display:flex; justify-content:flex-end; gap:0.45rem; margin-top:0.45rem;">
                           <button type="button" class="btn btn-secondary btn-sm" data-hub-cancel-reply="${this.esc(m.id)}">取消</button>
                           <button type="button" class="btn btn-primary btn-sm" data-hub-send-reply="${this.esc(m.id)}" data-stu-id="${this.esc(m.student_id)}"><i class="fa-solid fa-paper-plane"></i> 发送回复</button>
                       </div>
                   </div>`
                : '';

            return `
                <div class="hub-msg-card ${isReplied ? 'is-replied' : 'is-unreplied'}">
                    <div class="hub-msg-head">
                        <div class="hub-msg-head-left">
                            ${stuInfo}
                            ${recPill}
                            ${statusPill}
                            <span class="hub-msg-time"><i class="fa-regular fa-clock"></i> ${this.esc(this.fmtTime(m.created_at))}</span>
                        </div>
                        <div class="hub-msg-actions">
                            ${canReply ? `<button type="button" class="btn-mini is-ok" data-hub-open-reply="${this.esc(m.id)}"><i class="fa-solid fa-reply"></i> 回复</button>` : ''}
                            <button type="button" class="btn-mini is-danger" data-hub-del-msg="${this.esc(m.id)}" data-stu-id="${this.esc(m.student_id)}">删除</button>
                        </div>
                    </div>
                    ${m.subject ? `<div class="hub-msg-subject">${this.esc(m.subject)}</div>` : ''}
                    <div class="hub-msg-content">${this.esc(m.content).replace(/\n/g, '<br>')}</div>
                    ${repliesHtml}
                    ${replyBoxHtml}
                </div>
            `;
        }).join('');

        containerEl.querySelectorAll('button[data-hub-open-reply]').forEach(btn => {
            btn.addEventListener('click', () => {
                const mid = btn.getAttribute('data-hub-open-reply');
                const wrap = document.getElementById(`hubReplyWrap_${mid}`);
                const inp = document.getElementById(`hubReplyInput_${mid}`);
                if (wrap) {
                    const open = wrap.style.display === 'none';
                    wrap.style.display = open ? 'block' : 'none';
                    if (open && inp) inp.focus();
                }
            });
        });

        containerEl.querySelectorAll('button[data-hub-cancel-reply]').forEach(btn => {
            btn.addEventListener('click', () => {
                const mid = btn.getAttribute('data-hub-cancel-reply');
                const wrap = document.getElementById(`hubReplyWrap_${mid}`);
                if (wrap) wrap.style.display = 'none';
            });
        });

        containerEl.querySelectorAll('button[data-hub-send-reply]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const mid = btn.getAttribute('data-hub-send-reply');
                const sid = btn.getAttribute('data-stu-id') || '';
                const inp = document.getElementById(`hubReplyInput_${mid}`);
                const text = (inp?.value || '').trim();
                if (!text) {
                    showToast('请先输入回复内容', 'warning');
                    if (inp) inp.focus();
                    return;
                }
                btn.disabled = true;
                try {
                    const res = await API.hub.replyMessage(mid, text, sid);
                    showToast(res.message || '回复已发送', 'success');
                    if (typeof onChanged === 'function') await onChanged();
                } catch (err) {
                    btn.disabled = false;
                    showToast(err.message, 'error');
                }
            });
        });

        containerEl.querySelectorAll('button[data-hub-del-msg]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const mid = btn.getAttribute('data-hub-del-msg');
                const sid = btn.getAttribute('data-stu-id') || '';
                if (!confirm('确定永久删除这条留言及所有回复吗？')) return;
                btn.disabled = true;
                try {
                    const res = await API.hub.deleteMessage(mid, sid);
                    showToast(res.message || '留言已删除', 'success');
                    if (typeof onChanged === 'function') await onChanged();
                } catch (err) {
                    btn.disabled = false;
                    showToast(err.message, 'error');
                }
            });
        });
    },

    // =========================================================================
    // 1. Student Hub Workspace
    // =========================================================================
    async loadStudentHub(notify = false) {
        if (!window.API || !API.hub) return;
        const filesEl = document.getElementById('stuHubFilesList');
        const msgsEl = document.getElementById('stuHubMessagesList');
        if (filesEl && !this.studentFiles.length) {
            filesEl.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">正在加载班级资料...</div>';
        }
        if (msgsEl && !this.studentMessages.length) {
            msgsEl.innerHTML = '<div style="padding:1.25rem; color:var(--text-muted);">正在加载我的留言...</div>';
        }
        try {
            const [fRes, mRes] = await Promise.all([
                API.hub.listFiles(),
                API.hub.listMessages(),
            ]);
            this.studentFiles = fRes.files || [];
            this.studentMessages = mRes.messages || [];
            this.studentRecipients = mRes.recipients || [];

            const fCnt = document.getElementById('stuHubFileCount');
            if (fCnt) fCnt.textContent = `${this.studentFiles.length} 份资料`;
            const mCnt = document.getElementById('stuHubMsgCount');
            if (mCnt) mCnt.textContent = `${this.studentMessages.length} 条留言`;

            this.renderStudentRecipientsSelect();
            this.renderFileCards(this.studentFiles, filesEl, { showDelete: false });
            this.renderMessageCards(this.studentMessages, msgsEl, {
                viewerRole: 'student',
                onChanged: () => this.loadStudentHub(false),
            });
            if (notify) showToast('资料与留言已刷新', 'success');
        } catch (err) {
            showToast('加载资料与留言失败: ' + err.message, 'error');
        }
    },

    renderStudentRecipientsSelect() {
        const sel = document.getElementById('stuHubRecipientSelect');
        if (!sel) return;
        const prevVal = sel.value;
        if (!this.studentRecipients.length) {
            sel.innerHTML = '<option value="admin:admin">学校管理员（Admin）</option>';
            return;
        }
        sel.innerHTML = this.studentRecipients.map(r => {
            const val = `${r.recipient_type}:${r.recipient_id}`;
            return `<option value="${this.esc(val)}">${this.esc(r.label)}</option>`;
        }).join('');
        if (prevVal && Array.from(sel.options).some(o => o.value === prevVal)) {
            sel.value = prevVal;
        }
    },

    async handleStudentSendMessage() {
        const sel = document.getElementById('stuHubRecipientSelect');
        const subEl = document.getElementById('stuHubMsgSubject');
        const bodyEl = document.getElementById('stuHubMsgContent');
        const btn = document.getElementById('btnStuSendMessage');

        const rawTarget = (sel?.value || 'admin:admin').split(':');
        const recipient_type = rawTarget[0] || 'admin';
        const recipient_id = rawTarget.slice(1).join(':') || 'admin';
        const subject = (subEl?.value || '').trim();
        const content = (bodyEl?.value || '').trim();

        if (content.length < 2) {
            showToast('留言内容至少需要 2 个字', 'warning');
            if (bodyEl) bodyEl.focus();
            return;
        }
        if (btn) btn.disabled = true;
        try {
            const res = await API.hub.sendMessage({ recipient_type, recipient_id, subject, content });
            showToast(res.message || '留言已发送', 'success');
            if (subEl) subEl.value = '';
            if (bodyEl) bodyEl.value = '';
            await this.loadStudentHub(false);
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            if (btn) btn.disabled = false;
        }
    },

    // =========================================================================
    // 2. Teacher Console Sub-Tab: Push Class Files & Reply/Delete Student Notes
    // =========================================================================
    async refreshTeacherUnreadBadge() {
        if (!window.API || !API.hub) return;
        try {
            const res = await API.hub.listMessages();
            this.updateBadge('teacherMsgBadge', res.unreplied_count || 0);
        } catch (e) {}
    },

    async loadTeacherHub(classId, className = '') {
        if (!window.API || !API.hub || !classId) return;
        this.teacherClassId = classId;
        this.teacherClassName = className || '';
        const targetLabel = document.getElementById('teacherPushTargetClassLabel');
        if (targetLabel) targetLabel.textContent = className || `班级 #${classId}`;

        const filesEl = document.getElementById('teacherHubFilesList');
        const msgsEl = document.getElementById('teacherHubMessagesList');
        if (filesEl && !this.teacherFiles.length) {
            filesEl.innerHTML = '<div style="padding:1rem; color:var(--text-muted);">正在加载本班资料...</div>';
        }
        try {
            const [fRes, mRes] = await Promise.all([
                API.hub.listFiles(classId),
                API.hub.listMessages(),
            ]);
            this.teacherFiles = fRes.files || [];
            this.teacherMessages = mRes.messages || [];
            this.updateBadge('teacherMsgBadge', mRes.unreplied_count || 0);

            const fCnt = document.getElementById('teacherHubFileCount');
            if (fCnt) fCnt.textContent = `${this.teacherFiles.length} 份资料`;

            this.renderFileCards(this.teacherFiles, filesEl, {
                showDelete: true,
                onDeleted: () => this.loadTeacherHub(this.teacherClassId, this.teacherClassName),
            });
            this.renderTeacherMessages();
        } catch (err) {
            showToast('加载班级资料与留言失败: ' + err.message, 'error');
        }
    },

    renderTeacherMessages() {
        const msgsEl = document.getElementById('teacherHubMessagesList');
        const cntEl = document.getElementById('teacherHubMsgCount');
        let list = this.teacherMessages.slice();
        if (this.teacherMsgFilter === 'unreplied') {
            list = list.filter(m => !(m.replies && m.replies.length));
        } else if (this.teacherMsgFilter === 'replied') {
            list = list.filter(m => m.replies && m.replies.length > 0);
        }
        if (cntEl) cntEl.textContent = `${list.length} / ${this.teacherMessages.length} 条留言`;
        this.renderMessageCards(list, msgsEl, {
            viewerRole: 'teacher',
            onChanged: () => this.loadTeacherHub(this.teacherClassId, this.teacherClassName),
        });
    },

    async handleTeacherUploadFile() {
        if (!this.teacherClassId) {
            showToast('尚未分配负责班级，无法推送文件', 'warning');
            return;
        }
        const fileEl = document.getElementById('teacherPushFileInput');
        const titleEl = document.getElementById('teacherPushFileTitle');
        const descEl = document.getElementById('teacherPushFileDesc');
        const btn = document.getElementById('btnTeacherPushFile');

        const file = fileEl?.files?.[0];
        if (!file) {
            showToast('请先选择要推送的文件', 'warning');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            showToast('文件大小不能超过 10 MB', 'warning');
            return;
        }
        const prevTxt = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 正在上传推送...';
        }
        try {
            const res = await API.hub.uploadFile({
                file,
                title: (titleEl?.value || '').trim(),
                description: (descEl?.value || '').trim(),
                target_scope: 'class',
                class_id: this.teacherClassId,
            });
            showToast(res.message || '文件已推送至本班', 'success');
            if (fileEl) fileEl.value = '';
            if (titleEl) titleEl.value = '';
            if (descEl) descEl.value = '';
            this.previewSelectedFile(fileEl, 'teacherPushFileHint', 'teacherPushFileTitle');
            await this.loadTeacherHub(this.teacherClassId, this.teacherClassName);
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = prevTxt;
            }
        }
    },

    // =========================================================================
    // 3. Admin Console Sub-Tab: Push Files (Global / Any Class) & Manage Notes
    // =========================================================================
    async refreshAdminUnreadBadge() {
        if (!window.API || !API.hub) return;
        try {
            const res = await API.hub.listMessages();
            this.updateBadge('adminMsgBadge', res.unreplied_count || 0);
        } catch (e) {}
    },

    async loadAdminHub() {
        if (!window.API || !API.hub) return;
        const filesEl = document.getElementById('adminHubFilesList');
        if (filesEl && !this.adminFiles.length) {
            filesEl.innerHTML = '<div style="padding:1rem; color:var(--text-muted);">正在加载全校资料与学生留言...</div>';
        }
        try {
            const clsPromise = (window.AdminModule && AdminModule.classesData?.classes?.length)
                ? Promise.resolve({ classes: AdminModule.classesData.classes })
                : API.admin.getClasses().catch(() => ({ classes: [] }));

            const [clsRes, fRes, mRes] = await Promise.all([
                clsPromise,
                API.hub.listFiles(this.adminFileFilter === 'all_filter' ? null : this.adminFileFilter),
                API.hub.listMessages(),
            ]);
            this.adminClasses = clsRes.classes || [];
            this.adminFiles = fRes.files || [];
            this.adminMessages = mRes.messages || [];
            this.updateBadge('adminMsgBadge', mRes.unreplied_count || 0);

            this.renderAdminClassDropdowns();
            const fCnt = document.getElementById('adminHubFileCount');
            if (fCnt) fCnt.textContent = `${this.adminFiles.length} 份资料`;
            this.renderFileCards(this.adminFiles, filesEl, {
                showDelete: true,
                onDeleted: () => this.loadAdminFilesOnly(),
            });
            this.renderAdminMessages();
        } catch (err) {
            showToast('加载全校资料与留言失败: ' + err.message, 'error');
        }
    },

    async loadAdminFilesOnly() {
        const filesEl = document.getElementById('adminHubFilesList');
        try {
            const fRes = await API.hub.listFiles(this.adminFileFilter === 'all_filter' ? null : this.adminFileFilter);
            this.adminFiles = fRes.files || [];
            const fCnt = document.getElementById('adminHubFileCount');
            if (fCnt) fCnt.textContent = `${this.adminFiles.length} 份资料`;
            this.renderFileCards(this.adminFiles, filesEl, {
                showDelete: true,
                onDeleted: () => this.loadAdminFilesOnly(),
            });
        } catch (err) {
            showToast(err.message, 'error');
        }
    },

    renderAdminClassDropdowns() {
        const targetSel = document.getElementById('adminPushTargetClass');
        const filterSel = document.getElementById('adminHubFileFilter');
        if (targetSel) {
            const prev = targetSel.value;
            targetSel.innerHTML = `<option value="all">🌐 全校所有班级（Global 推送）</option>` +
                this.adminClasses.map(c => `<option value="${this.esc(c.id)}">${this.esc(c.name)}${c.teacher_username ? `（${this.esc(c.teacher_username)}）` : ''}</option>`).join('');
            if (prev && Array.from(targetSel.options).some(o => o.value === prev)) targetSel.value = prev;
        }
        if (filterSel) {
            const prev = filterSel.value || this.adminFileFilter;
            filterSel.innerHTML = `<option value="all_filter">全部资料</option><option value="global">仅全校推送</option>` +
                this.adminClasses.map(c => `<option value="${this.esc(c.id)}">${this.esc(c.name)}</option>`).join('');
            if (prev && Array.from(filterSel.options).some(o => o.value === prev)) filterSel.value = prev;
        }
    },

    renderAdminMessages() {
        const msgsEl = document.getElementById('adminHubMessagesList');
        const cntEl = document.getElementById('adminHubMsgCount');
        let list = this.adminMessages.slice();
        if (this.adminMsgFilter === 'to_admin') {
            list = list.filter(m => m.recipient_type === 'admin');
        } else if (this.adminMsgFilter === 'unreplied') {
            list = list.filter(m => !(m.replies && m.replies.length));
        }
        if (cntEl) cntEl.textContent = `${list.length} / ${this.adminMessages.length} 条留言`;
        this.renderMessageCards(list, msgsEl, {
            viewerRole: 'admin',
            onChanged: () => this.loadAdminHub(),
        });
    },

    async handleAdminUploadFile() {
        const targetSel = document.getElementById('adminPushTargetClass');
        const fileEl = document.getElementById('adminPushFileInput');
        const titleEl = document.getElementById('adminPushFileTitle');
        const descEl = document.getElementById('adminPushFileDesc');
        const btn = document.getElementById('btnAdminPushFile');

        const file = fileEl?.files?.[0];
        if (!file) {
            showToast('请先选择要推送的文件', 'warning');
            return;
        }
        if (file.size > 10 * 1024 * 1024) {
            showToast('文件大小不能超过 10 MB', 'warning');
            return;
        }
        const targetVal = targetSel?.value || 'all';
        const isGlobal = targetVal === 'all';
        const prevTxt = btn ? btn.innerHTML : '';
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> 正在上传推送...';
        }
        try {
            const res = await API.hub.uploadFile({
                file,
                title: (titleEl?.value || '').trim(),
                description: (descEl?.value || '').trim(),
                target_scope: isGlobal ? 'all' : 'class',
                class_id: isGlobal ? '' : targetVal,
            });
            showToast(res.message || '文件推送成功', 'success');
            if (fileEl) fileEl.value = '';
            if (titleEl) titleEl.value = '';
            if (descEl) descEl.value = '';
            this.previewSelectedFile(fileEl, 'adminPushFileHint', 'adminPushFileTitle');
            await this.loadAdminFilesOnly();
        } catch (err) {
            showToast(err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.innerHTML = prevTxt;
            }
        }
    }
};

window.HubModule = HubModule;
