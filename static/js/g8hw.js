// ============================================================================
// Grade 8 English Winter Vacation Homework Platform (Secret 3-Account Beta)
// Roles:
//   - Admin (Ms. Monica / qpj): Full Accounts & Roster Excel Import, Unified
//     Assignment Publisher (Reading Practice / MAP / SAT / Zhongkao), Student
//     Preview, and Teacher Analytics & Excel Export.
//   - Hidden Preview Teacher (whw_teacher): Scoped Teacher Analytics & Excel Export.
//   - Hidden Preview Student (G80001): Mobile/Desktop Answering, Cloud Save
//     Progress, Instant Auto-Grading & Full Explanations.
// ============================================================================

const G8HWModule = (() => {
    const CAT_META = {
        reading_practice: { label: 'Reading Practice', cn: '阅读理解', color: '#1b4332', bg: '#e8f5ee' },
        map_mock: { label: 'MAP 风格模拟题', cn: 'MAP 自适应模拟', color: '#1e40af', bg: '#e0edff' },
        sat: { label: 'SAT 综合', cn: '词汇 · 阅读 · 语用', color: '#7c2d12', bg: '#ffedd5' },
        zhongkao: { label: '中考英语', cn: '语法 · 完形 · 阅读', color: '#6b21a8', bg: '#f3e8ff' },
    };

    const state = {
        loaded: false,
        role: '',
        profile: null,
        classes: [],
        summary: {},
        activeTab: 'student', // 'accounts' | 'publish' | 'student' | 'analytics'
        // Admin accounts tab
        teachers: [],
        students: [],
        pendingExcelStudents: [],
        studentSearch: '',
        // Publish tab
        assignments: [],
        editingAssignmentId: null,
        draftQuestions: [],
        // Student workspace tab
        studentCatFilter: 'all',
        activeExam: null, // { assignment, submission, answers, currentIdx }
        autoSaveTimer: null,
        // Teacher analytics tab
        analytics: null,
        selectedClassId: '',
        selectedAssignId: '',
    };

    function esc(s) {
        return String(s == null ? '' : s)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function catBadge(cat) {
        const m = CAT_META[cat] || CAT_META.reading_practice;
        return `<span class="g8hw-cat-pill" style="background:${m.bg};color:${m.color};border:1px solid ${m.color}33;">${esc(m.label)}</span>`;
    }

    function fmtTime(iso) {
        if (!iso) return '—';
        try {
            const d = new Date(iso);
            if (isNaN(d.getTime())) return String(iso);
            const mm = String(d.getMonth() + 1).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const hh = String(d.getHours()).padStart(2, '0');
            const mi = String(d.getMinutes()).padStart(2, '0');
            return `${d.getFullYear()}-${mm}-${dd} ${hh}:${mi}`;
        } catch {
            return String(iso);
        }
    }

    // ---- Excel / CSV Helper (uses local SheetJS window.XLSX with CSV fallback) ----
    function parseSpreadsheetFile(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            const isCsv = /\.csv$/i.test(file.name);
            reader.onerror = () => reject(new Error('文件读取失败'));
            reader.onload = (e) => {
                try {
                    if (window.XLSX) {
                        const wb = isCsv
                            ? XLSX.read(e.target.result, { type: 'string' })
                            : XLSX.read(new Uint8Array(e.target.result), { type: 'array' });
                        const firstSheet = wb.Sheets[wb.SheetNames[0]];
                        const jsonRows = XLSX.utils.sheet_to_json(firstSheet, { defval: '' });
                        resolve(jsonRows);
                    } else if (isCsv) {
                        const text = String(e.target.result || '').replace(/^\uFEFF/, '');
                        const lines = text.split(/\r?\n/).filter(l => l.trim());
                        if (lines.length < 2) return resolve([]);
                        const headers = lines[0].split(',').map(h => h.trim().replace(/^"|"$/g, ''));
                        const rows = lines.slice(1).map(line => {
                            const vals = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));
                            const obj = {};
                            headers.forEach((h, i) => { obj[h] = vals[i] || ''; });
                            return obj;
                        });
                        resolve(rows);
                    } else {
                        reject(new Error('Excel 解析器尚未加载，请刷新页面或改用 CSV 格式'));
                    }
                } catch (err) {
                    reject(err);
                }
            };
            if (isCsv) reader.readAsText(file, 'UTF-8');
            else reader.readAsArrayBuffer(file);
        });
    }

    function downloadExcelWorkbook(filename, sheets) {
        if (window.XLSX) {
            const wb = XLSX.utils.book_new();
            sheets.forEach(({ name, rows }) => {
                const ws = XLSX.utils.json_to_sheet(rows.length ? rows : [{ '提示': '暂无数据' }]);
                XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
            });
            XLSX.writeFile(wb, filename);
            return;
        }
        // Fallback UTF-8 BOM CSV for first sheet
        const first = sheets[0]?.rows || [];
        if (!first.length) return showToast('暂无可导出数据', 'warning');
        const cols = Object.keys(first[0]);
        const csv = '\uFEFF' + [
            cols.join(','),
            ...first.map(r => cols.map(c => `"${String(r[c] ?? '').replace(/"/g, '""')}"`).join(','))
        ].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename.replace(/\.xlsx$/i, '.csv');
        a.click();
    }

    // ---- Main Entry Point ----
    async function load() {
        const root = document.getElementById('g8hwWorkspace');
        if (!root) return;
        root.innerHTML = `<div class="content-card" style="padding:2rem;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> 正在安全加载 8 年级英语寒假作业平台...</div>`;
        try {
            const res = await API.g8hw.bootstrap();
            state.loaded = true;
            state.role = res.role;
            state.profile = res.profile;
            state.classes = res.classes || [];
            state.summary = res.summary || {};

            // Pick smart default tab per role
            if (state.role === 'admin') {
                if (!['accounts', 'publish', 'student', 'analytics'].includes(state.activeTab)) state.activeTab = 'accounts';
                else if (state.activeTab === 'student' && !state.activeExam) state.activeTab = 'accounts';
            } else if (state.role === 'teacher') {
                state.activeTab = 'analytics';
            } else {
                state.activeTab = 'student';
            }
            renderShell();
            await loadActiveTabData();
        } catch (err) {
            root.innerHTML = `<div class="content-card" style="padding:2rem;text-align:center;color:#b91c1c;"><i class="fa-solid fa-shield-halved"></i> ${esc(err.message || '无权访问该保密模块')}</div>`;
        }
    }

    function renderShell() {
        const root = document.getElementById('g8hwWorkspace');
        if (!root) return;
        const isAdmin = state.role === 'admin';
        const isTeacher = state.role === 'teacher';
        const isStudent = state.role === 'student';

        const tabs = [];
        if (isAdmin) {
            tabs.push({ id: 'accounts', icon: 'fa-users-gear', label: '账号与名单管理' });
            tabs.push({ id: 'publish', icon: 'fa-paper-plane', label: '统一发布作业' });
            tabs.push({ id: 'analytics', icon: 'fa-chart-column', label: '教师学情与导出' });
            tabs.push({ id: 'student', icon: 'fa-pen-to-square', label: '学生答题预览' });
        } else if (isTeacher) {
            tabs.push({ id: 'analytics', icon: 'fa-chart-column', label: '所教班级学情与 Excel 导出' });
        } else if (isStudent) {
            tabs.push({ id: 'student', icon: 'fa-book-open-reader', label: '我的寒假作业' });
        }

        const roleLabel = isAdmin ? `管理员 · ${esc(state.profile?.display_name || 'Ms.Monica')}`
            : isTeacher ? `任课教师 · ${esc(state.profile?.display_name || '')}`
            : `学号 ${esc(state.profile?.login_id || '')} · ${esc(state.profile?.class_name || '')} (${esc(state.profile?.tier || 'S+')})`;

        const roleIcon = isAdmin ? 'fa-user-shield' : isTeacher ? 'fa-chalkboard-user' : 'fa-user-graduate';

        root.innerHTML = `
            <div class="g8hw-shell">
                <div class="g8hw-hero">
                    <div class="g8hw-masthead-top">
                        <div>
                            <div class="g8hw-badges-row">
                                <span class="g8hw-secret-pill"><i class="fa-solid fa-lock"></i> 保密内测 · 仅管理员与 2 个隐藏测试号可见</span>
                                <span class="g8hw-adaptive-pill"><i class="fa-solid fa-wand-magic-sparkles"></i> 自适应难度系统接口已预留</span>
                            </div>
                            <h2 class="g8hw-title">八年级英语寒假作业平台</h2>
                            <p class="g8hw-sub">Grade 8 Winter Vacation English Portal · Reading Practice · MAP 风格模拟 · SAT · 中考英语</p>
                        </div>
                        <div class="g8hw-role-card">
                            <div class="g8hw-role-avatar"><i class="fa-solid ${roleIcon}"></i></div>
                            <div class="g8hw-role-info">
                                <span class="g8hw-role-kicker">当前身份 · ACTIVE ROLE</span>
                                <strong>${roleLabel}</strong>
                            </div>
                        </div>
                    </div>
                </div>
                <div class="g8hw-tab-strip" id="g8hwTabBar">
                    ${tabs.map(t => `
                        <button type="button" class="g8hw-tab-btn ${state.activeTab === t.id ? 'active' : ''}" data-g8-tab="${t.id}">
                            <i class="fa-solid ${t.icon}"></i> ${t.label}
                        </button>
                    `).join('')}
                    <button type="button" class="btn btn-secondary btn-sm" id="g8hwRefreshBtn" style="margin-left:auto;">
                        <i class="fa-solid fa-rotate-right"></i> 刷新数据
                    </button>
                </div>
                <div id="g8hwTabContent"></div>
            </div>
        `;

        root.querySelectorAll('[data-g8-tab]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.activeTab = btn.getAttribute('data-g8-tab');
                state.activeExam = null;
                renderShell();
                loadActiveTabData();
            });
        });
        const refBtn = document.getElementById('g8hwRefreshBtn');
        if (refBtn) refBtn.addEventListener('click', () => loadActiveTabData());
    }

    async function loadActiveTabData() {
        const container = document.getElementById('g8hwTabContent');
        if (!container) return;
        container.innerHTML = `<div class="content-card" style="padding:1.8rem;text-align:center;color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> 正在加载数据...</div>`;
        try {
            if (state.activeTab === 'accounts') {
                const res = await API.g8hw.getAdminAccounts();
                state.classes = res.classes || [];
                state.teachers = res.teachers || [];
                state.students = res.students || [];
                renderAccountsTab();
            } else if (state.activeTab === 'publish') {
                const [accRes, asgRes] = await Promise.all([
                    API.g8hw.getAdminAccounts(),
                    API.g8hw.listAssignments()
                ]);
                state.classes = accRes.classes || [];
                state.assignments = asgRes.assignments || [];
                renderPublishTab();
            } else if (state.activeTab === 'student') {
                const asgRes = await API.g8hw.listAssignments();
                state.assignments = asgRes.assignments || [];
                if (state.activeExam) renderExamView();
                else renderStudentTab();
            } else if (state.activeTab === 'analytics') {
                const res = await API.g8hw.getTeacherAnalytics(state.selectedClassId, state.selectedAssignId);
                state.analytics = res;
                renderAnalyticsTab();
            }
        } catch (err) {
            container.innerHTML = `<div class="content-card" style="padding:1.8rem;color:#b91c1c;">加载失败：${esc(err.message)}</div>`;
        }
    }

    // =========================================================================
    // TAB 1: ADMIN ACCOUNT & ROSTER MANAGEMENT (Ms. Monica)
    // =========================================================================
    function renderAccountsTab() {
        const el = document.getElementById('g8hwTabContent');
        if (!el) return;

        const filteredStudents = state.students.filter(s => {
            if (!state.studentSearch) return true;
            const q = state.studentSearch.toLowerCase();
            return String(s.login_id).toLowerCase().includes(q) ||
                String(s.display_name).toLowerCase().includes(q) ||
                String(s.class_name).toLowerCase().includes(q) ||
                String(s.tier).toLowerCase().includes(q);
        });

        el.innerHTML = `
            <div class="g8hw-kpi-row">
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-emerald"><i class="fa-solid fa-school"></i></div>
                    <div class="g8hw-kpi-body"><span>八年级班级数</span><strong>${state.classes.length}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-blue"><i class="fa-solid fa-chalkboard-user"></i></div>
                    <div class="g8hw-kpi-body"><span>任课教师账号</span><strong>${state.teachers.length}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-amber"><i class="fa-solid fa-user-graduate"></i></div>
                    <div class="g8hw-kpi-body"><span>已导入学生名单</span><strong>${state.students.length}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-plum"><i class="fa-solid fa-id-card"></i></div>
                    <div class="g8hw-kpi-body"><span>学生登录方式</span><strong style="font-size:1.05rem;">学号登录 (Student ID)</strong></div>
                </div>
            </div>

            <div class="g8hw-grid-2">
                <!-- Left: Create Teacher & Assign Classes -->
                <div class="content-card g8hw-card">
                    <div class="g8hw-card-head">
                        <h3><i class="fa-solid fa-chalkboard-user"></i> 开设任课老师账号与分配班级</h3>
                        <span class="g8hw-muted">由管理员 Ms. Monica 设置初始密码并勾选所教班级</span>
                    </div>
                    <form id="g8hwTeacherForm" class="form-compact">
                        <div class="g8hw-form-row">
                            <div class="field-group">
                                <label>教师登录账号</label>
                                <input type="text" id="g8TeacherLogin" class="form-input" placeholder="如：ms.annie 或 teacher_8a" required>
                            </div>
                            <div class="field-group">
                                <label>教师姓名 / 称呼</label>
                                <input type="text" id="g8TeacherName" class="form-input" placeholder="如：Ms. Annie" required>
                            </div>
                        </div>
                        <div class="field-group">
                            <label>设置初始密码</label>
                            <input type="text" id="g8TeacherPw" class="form-input" placeholder="至少 4 位，如：G8Teach2027!" required>
                        </div>
                        <div class="field-group">
                            <label>分配所教班级（可多选）</label>
                            <div class="g8hw-check-grid" id="g8TeacherClassChecks">
                                ${state.classes.map(c => `
                                    <label class="g8hw-check-chip">
                                        <input type="checkbox" value="${c.id}">
                                        <span>${esc(c.name)} <small>(${esc(c.tier)})</small></span>
                                    </label>
                                `).join('')}
                            </div>
                        </div>
                        <button type="submit" class="btn btn-primary btn-block"><i class="fa-solid fa-user-plus"></i> 保存教师账号并分配班级</button>
                    </form>

                    <div class="g8hw-divider"></div>
                    <h4 style="margin-bottom:0.65rem;">已开设任课老师（${state.teachers.length}）</h4>
                    <div class="g8hw-table-wrap">
                        <table class="g8hw-table">
                            <thead><tr><th>账号</th><th>姓名</th><th>初始密码</th><th>所教班级</th><th>操作</th></tr></thead>
                            <tbody>
                                ${state.teachers.length ? state.teachers.map(t => `
                                    <tr>
                                        <td><code>${esc(t.login_id)}</code></td>
                                        <td><strong>${esc(t.display_name)}</strong></td>
                                        <td><code>${esc(t.initial_password_hint || '已加密')}</code></td>
                                        <td>${(t.assigned_class_names || []).length ? t.assigned_class_names.map(n => `<span class="g8hw-mini-tag">${esc(n)}</span>`).join(' ') : '<span class="g8hw-muted">未分配</span>'}</td>
                                        <td>
                                            ${t.login_id === 'whw_teacher'
                                                ? '<span class="g8hw-mini-tag" style="background:#fef3c7;color:#92400e;">隐藏测试号</span>'
                                                : `<button type="button" class="btn-mini btn-danger-outline" data-g8-del-user="${t.id}">删除</button>`}
                                        </td>
                                    </tr>
                                `).join('') : '<tr><td colspan="5" class="g8hw-empty">暂无教师账号</td></tr>'}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Right: Excel Batch Import Students & Class Creator -->
                <div class="content-card g8hw-card">
                    <div class="g8hw-card-head">
                        <h3><i class="fa-solid fa-file-excel"></i> Excel 批量导入八年级学生名单</h3>
                        <button type="button" class="btn btn-secondary btn-sm" id="btnDlStudentExcelTpl">
                            <i class="fa-solid fa-download"></i> 下载学生名单模板 (.xlsx)
                        </button>
                    </div>
                    <div class="g8hw-format-box">
                        <div class="g8hw-format-title">标准 Excel 表头格式（支持 .xlsx / .xls / .csv）</div>
                        <table class="g8hw-mini-format-tbl">
                            <thead><tr><th>学号</th><th>姓名</th><th>班级</th><th>层级</th><th>初始密码（选填）</th></tr></thead>
                            <tbody>
                                <tr><td>G80101</td><td>林同学</td><td>8-1 H</td><td>H</td><td>留空则默认同学号</td></tr>
                                <tr><td>G80502</td><td>陈同学</td><td>8-5 S+1</td><td>S+</td><td>G80502</td></tr>
                            </tbody>
                        </table>
                    </div>

                    <div class="g8hw-dropzone" id="g8StudentDropzone">
                        <label class="g8hw-dropzone-label" for="g8StudentExcelInput">
                            <div class="g8hw-dropzone-icon"><i class="fa-solid fa-file-excel"></i></div>
                            <div class="g8hw-dropzone-text">
                                <strong>${state.pendingExcelStudents.length ? `已解析 ${state.pendingExcelStudents.length} 名学生（点击可重新选择）` : '点击选择或拖拽学生名单 Excel 文件'}</strong>
                                <span>支持 .xlsx / .xls / .csv · 自动识别学号、姓名、班级与层级</span>
                            </div>
                        </label>
                        <input type="file" id="g8StudentExcelInput" accept=".xlsx,.xls,.csv" style="display:none;">
                        <button type="button" class="btn btn-primary" id="btnConfirmImportStudents" ${state.pendingExcelStudents.length ? '' : 'disabled'}>
                            <i class="fa-solid fa-cloud-arrow-up"></i> 确认导入 (${state.pendingExcelStudents.length} 人)
                        </button>
                    </div>
                    ${state.pendingExcelStudents.length ? `
                        <div class="g8hw-preview-note">已解析 <strong>${state.pendingExcelStudents.length}</strong> 条学生记录（预览前 5 条）：
                            ${state.pendingExcelStudents.slice(0, 5).map(s => `<span class="g8hw-mini-tag">${esc(s.student_id)} · ${esc(s.name)} · ${esc(s.class_name)} (${esc(s.tier)})</span>`).join(' ')}
                        </div>
                    ` : ''}

                    <div class="g8hw-divider"></div>
                    <h4 style="margin-bottom:0.55rem;"><i class="fa-solid fa-layer-group"></i> 八年级班级与层级管理（S / S+ / H）</h4>
                    <form id="g8hwClassForm" class="g8hw-inline-form">
                        <input type="text" id="g8NewClassName" class="form-input" placeholder="如：8-6 S+2 (Mr. Xiao)" required>
                        <select id="g8NewClassTier" class="form-select" style="width:105px;">
                            <option value="S">S 层级</option>
                            <option value="S+">S+ 层级</option>
                            <option value="H">H 层级</option>
                        </select>
                        <button type="submit" class="btn btn-secondary">新增班级</button>
                    </form>
                    <div class="g8hw-class-chips">
                        ${state.classes.map(c => `
                            <span class="g8hw-class-pill">
                                <strong>${esc(c.name)}</strong>
                                <span class="g8hw-tier-tag tier-${esc(c.tier).replace('+', 'plus')}">${esc(c.tier)}</span>
                                ${c.teacher_display_name ? `<small>${esc(c.teacher_display_name)}</small>` : ''}
                                <button type="button" class="g8hw-chip-x" data-g8-del-class="${c.id}" title="删除班级">&times;</button>
                            </span>
                        `).join('')}
                    </div>
                </div>
            </div>

            <!-- Imported Student Roster Table -->
            <div class="content-card g8hw-card" style="margin-top:1.15rem;">
                <div class="g8hw-card-head">
                    <h3><i class="fa-solid fa-address-book"></i> 八年级寒假作业学生花名册（共 ${state.students.length} 人）</h3>
                    <input type="text" id="g8StuSearchInput" class="form-input" style="max-width:260px;" placeholder="按学号、姓名、班级或层级搜索..." value="${esc(state.studentSearch)}">
                </div>
                <div class="g8hw-table-wrap">
                    <table class="g8hw-table">
                        <thead><tr><th>学号 (登录账号)</th><th>姓名</th><th>班级</th><th>层级</th><th>初始密码</th><th>状态</th><th>操作</th></tr></thead>
                        <tbody>
                            ${filteredStudents.length ? filteredStudents.map(s => `
                                <tr>
                                    <td><code><strong>${esc(s.login_id)}</strong></code></td>
                                    <td>${esc(s.display_name)}</td>
                                    <td>${esc(s.class_name || '未分班')}</td>
                                    <td><span class="g8hw-tier-tag tier-${esc(s.tier || 'S').replace('+', 'plus')}">${esc(s.tier || 'S')}</span></td>
                                    <td><code>${esc(s.initial_password_hint || s.login_id)}</code></td>
                                    <td>${s.login_id === 'G80001' ? '<span class="g8hw-mini-tag" style="background:#fef3c7;color:#92400e;">隐藏内测学生</span>' : '<span class="g8hw-mini-tag">已导入</span>'}</td>
                                    <td>
                                        ${s.login_id === 'G80001' ? '<span class="g8hw-muted">保留</span>' : `<button type="button" class="btn-mini btn-danger-outline" data-g8-del-user="${s.id}">移除</button>`}
                                    </td>
                                </tr>
                            `).join('') : '<tr><td colspan="7" class="g8hw-empty">暂无匹配的学生记录，请通过上方 Excel 模板批量导入。</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        // Bind events
        document.getElementById('g8hwTeacherForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const login_id = document.getElementById('g8TeacherLogin').value.trim();
            const display_name = document.getElementById('g8TeacherName').value.trim();
            const password = document.getElementById('g8TeacherPw').value.trim();
            const class_ids = Array.from(document.querySelectorAll('#g8TeacherClassChecks input:checked')).map(i => Number(i.value));
            try {
                const res = await API.g8hw.createTeacher({ login_id, display_name, password, class_ids });
                showToast(res.message || '教师已保存', 'success');
                await loadActiveTabData();
            } catch (err) { showToast(err.message, 'error'); }
        });

        document.getElementById('g8hwClassForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            const name = document.getElementById('g8NewClassName').value.trim();
            const tier = document.getElementById('g8NewClassTier').value;
            try {
                const res = await API.g8hw.saveClass({ name, tier });
                showToast(res.message || '班级已创建', 'success');
                await loadActiveTabData();
            } catch (err) { showToast(err.message, 'error'); }
        });

        document.getElementById('btnDlStudentExcelTpl')?.addEventListener('click', () => {
            downloadExcelWorkbook('8年级英语寒假作业_学生名单导入模板.xlsx', [{
                name: '学生名单',
                rows: [
                    { '学号': 'G80101', '姓名': '示例同学A', '班级': '8-1 H', '层级': 'H', '初始密码': 'G80101' },
                    { '学号': 'G80301', '姓名': '示例同学B', '班级': '8-3 S', '层级': 'S', '初始密码': 'G80301' },
                    { '学号': 'G80501', '姓名': '示例同学C', '班级': '8-5 S+1', '层级': 'S+', '初始密码': '' },
                ]
            }]);
            showToast('学生名单 Excel 模板已下载', 'success');
        });

        const handleStudentExcelFile = async (file) => {
            if (!file) return;
            try {
                const rawRows = await parseSpreadsheetFile(file);
                state.pendingExcelStudents = rawRows.map(r => ({
                    student_id: String(r['学号'] ?? r.student_id ?? r.StudentID ?? r['ID'] ?? '').trim(),
                    name: String(r['姓名'] ?? r.name ?? r.Name ?? '').trim(),
                    class_name: String(r['班级'] ?? r.class_name ?? r.Class ?? '').trim(),
                    tier: String(r['层级'] ?? r.tier ?? r.Tier ?? '').trim().toUpperCase(),
                    password: String(r['初始密码'] ?? r.password ?? r.Password ?? '').trim(),
                })).filter(s => s.student_id && s.name);
                if (!state.pendingExcelStudents.length) {
                    showToast('未解析到有效学生行，请确认包含「学号」与「姓名」列', 'warning');
                } else {
                    showToast(`已成功解析 ${state.pendingExcelStudents.length} 名学生，请点击确认导入`, 'info');
                }
                renderAccountsTab();
            } catch (err) { showToast(`解析失败：${err.message}`, 'error'); }
        };

        document.getElementById('g8StudentExcelInput')?.addEventListener('change', (e) => handleStudentExcelFile(e.target.files?.[0]));
        const dz = document.getElementById('g8StudentDropzone');
        if (dz) {
            dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('is-dragover'); });
            dz.addEventListener('dragleave', () => dz.classList.remove('is-dragover'));
            dz.addEventListener('drop', (e) => {
                e.preventDefault();
                dz.classList.remove('is-dragover');
                handleStudentExcelFile(e.dataTransfer?.files?.[0]);
            });
        }

        document.getElementById('btnConfirmImportStudents')?.addEventListener('click', async () => {
            if (!state.pendingExcelStudents.length) return;
            try {
                const res = await API.g8hw.importStudents(state.pendingExcelStudents);
                state.pendingExcelStudents = [];
                showToast(res.message || '批量导入成功', 'success');
                await loadActiveTabData();
            } catch (err) { showToast(err.message, 'error'); }
        });

        document.getElementById('g8StuSearchInput')?.addEventListener('input', (e) => {
            state.studentSearch = e.target.value;
            renderAccountsTab();
            const inp = document.getElementById('g8StuSearchInput');
            if (inp) { inp.focus(); inp.selectionStart = inp.selectionEnd = inp.value.length; }
        });

        el.querySelectorAll('[data-g8-del-user]').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('确认移除该账号？')) return;
                try {
                    await API.g8hw.deleteUser(btn.getAttribute('data-g8-del-user'));
                    showToast('账号已移除', 'success');
                    await loadActiveTabData();
                } catch (err) { showToast(err.message, 'error'); }
            });
        });

        el.querySelectorAll('[data-g8-del-class]').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('确认删除该班级？')) return;
                try {
                    await API.g8hw.deleteClass(btn.getAttribute('data-g8-del-class'));
                    showToast('班级已删除', 'success');
                    await loadActiveTabData();
                } catch (err) { showToast(err.message, 'error'); }
            });
        });
    }

    // =========================================================================
    // TAB 2: UNIFIED ASSIGNMENT PUBLISHING (Admin / Ms. Monica)
    // =========================================================================
    function renderPublishTab() {
        const el = document.getElementById('g8hwTabContent');
        if (!el) return;

        el.innerHTML = `
            <div class="g8hw-grid-2">
                <!-- Left: Create / Upload Assignment -->
                <div class="content-card g8hw-card">
                    <div class="g8hw-card-head">
                        <h3><i class="fa-solid fa-cloud-arrow-up"></i> ${state.editingAssignmentId ? '编辑寒假作业' : '统一上传题目并发布寒假作业'}</h3>
                        <button type="button" class="btn btn-secondary btn-sm" id="btnDlQuestionExcelTpl">
                            <i class="fa-solid fa-download"></i> 下载题目 Excel 模板 (.xlsx)
                        </button>
                    </div>

                    <form id="g8hwPublishForm" class="form-compact">
                        <div class="g8hw-step-label"><span class="g8hw-step-num">1</span> 基本信息与四大板块</div>
                        <div class="field-group">
                            <label>作业标题</label>
                            <input type="text" id="g8AsgTitle" class="form-input" placeholder="如：Week 1 · SAT 词汇阅读与语用寒假作业" required>
                        </div>
                        <div class="g8hw-form-row">
                            <div class="field-group">
                                <label>题型板块（四大模块）</label>
                                <select id="g8AsgCategory" class="form-select">
                                    <option value="reading_practice">Reading Practice（阅读理解）</option>
                                    <option value="map_mock">MAP 风格模拟题</option>
                                    <option value="sat">SAT（词汇、阅读、语用）</option>
                                    <option value="zhongkao">中考英语</option>
                                </select>
                            </div>
                            <div class="field-group">
                                <label>子分类 / 考点说明（选填）</label>
                                <input type="text" id="g8AsgSubCat" class="form-input" placeholder="如：Vocabulary & Reading / 完形填空">
                            </div>
                        </div>
                        <div class="g8hw-step-label" style="margin-top:0.5rem;"><span class="g8hw-step-num">2</span> 分发对象与截止设置</div>
                        <div class="g8hw-form-row">
                            <div class="field-group">
                                <label>分配方式</label>
                                <select id="g8AsgTargetType" class="form-select">
                                    <option value="all">全年级统一发布 (G8 All)</option>
                                    <option value="tier">按层级分配 (S / S+ / H)</option>
                                    <option value="class">按指定班级分配</option>
                                </select>
                            </div>
                            <div class="field-group" id="g8AsgTargetValWrap" style="display:none;">
                                <label id="g8AsgTargetValLabel">选择目标</label>
                                <select id="g8AsgTargetValue" class="form-select"></select>
                            </div>
                        </div>
                        <div class="g8hw-form-row">
                            <div class="field-group">
                                <label>截止时间（选填）</label>
                                <input type="text" id="g8AsgDue" class="form-input" placeholder="如：2027-02-20 21:00">
                            </div>
                            <div class="field-group">
                                <label>发布状态</label>
                                <select id="g8AsgStatus" class="form-select">
                                    <option value="published">立即发布（学生可见）</option>
                                    <option value="draft">保存草稿（暂不发布）</option>
                                </select>
                            </div>
                        </div>
                        <div class="field-group">
                            <label>作业说明</label>
                            <textarea id="g8AsgDesc" class="form-textarea" rows="2" placeholder="说明本次寒假作业的完成要求、建议时长或注意事项..."></textarea>
                        </div>
                        <label class="g8hw-adaptive-check">
                            <input type="checkbox" id="g8AsgAdaptive">
                            <span><strong>启用自适应难度系统预留标记</strong>（待题库与自适应引擎接入后自动按难度 1–5 阶梯出题）</span>
                        </label>

                        <div class="g8hw-divider"></div>
                        <div class="g8hw-card-head" style="margin-bottom:0.5rem;">
                            <h4>题目列表（当前已加载 ${state.draftQuestions.length} 题）</h4>
                            <div style="display:flex;gap:0.4rem;flex-wrap:wrap;">
                                <label class="btn btn-secondary btn-sm" style="cursor:pointer;margin:0;">
                                    <i class="fa-solid fa-file-excel"></i> Excel 导入题目
                                    <input type="file" id="g8QuestionExcelInput" accept=".xlsx,.xls,.csv" style="display:none;">
                                </label>
                                <button type="button" class="btn btn-secondary btn-sm" id="btnAddBlankQuestion">
                                    <i class="fa-solid fa-plus"></i> 手动加 1 题
                                </button>
                            </div>
                        </div>

                        <div id="g8DraftQuestionsList" class="g8hw-q-draft-list">
                            ${renderDraftQuestionsHtml()}
                        </div>

                        <div style="display:flex;gap:0.6rem;margin-top:0.9rem;">
                            <button type="submit" class="btn btn-primary" style="flex:1;">
                                <i class="fa-solid fa-paper-plane"></i> ${state.editingAssignmentId ? '保存修改' : '发布 / 保存作业'}
                            </button>
                            ${state.editingAssignmentId ? `<button type="button" class="btn btn-secondary" id="btnCancelEditAsg">取消编辑</button>` : ''}
                        </div>
                    </form>
                </div>

                <!-- Right: Published & Draft Assignments List -->
                <div class="content-card g8hw-card">
                    <div class="g8hw-card-head">
                        <h3><i class="fa-solid fa-list-check"></i> 已创建作业列表（${state.assignments.length}）</h3>
                        <span class="g8hw-muted">支持按班级或 S / S+ / H 层级精准分发</span>
                    </div>
                    <div class="g8hw-asg-list">
                        ${state.assignments.length ? state.assignments.map(a => `
                            <div class="g8hw-asg-item cat-${esc(a.category)}">
                                <div class="g8hw-asg-top">
                                    <div>
                                        ${catBadge(a.category)}
                                        <span class="g8hw-mini-tag">${esc(a.target_label)}</span>
                                        ${a.adaptive_enabled ? '<span class="g8hw-mini-tag" style="background:#dbeafe;color:#1e40af;">自适应预留</span>' : ''}
                                        <span class="g8hw-status-pill st-${a.status}">${a.status === 'published' ? '已发布' : a.status === 'draft' ? '草稿' : '已归档'}</span>
                                    </div>
                                    <span class="g8hw-muted">${a.question_count} 题 · ${a.total_points} 分</span>
                                </div>
                                <h4 class="g8hw-asg-title">${esc(a.title)}</h4>
                                ${a.description ? `<p class="g8hw-asg-desc">${esc(a.description)}</p>` : ''}
                                <div class="g8hw-asg-foot">
                                    <span class="g8hw-muted">截止：${esc(a.due_at || '不限')} · 已交 ${a.submission_stats?.submitted || 0} 人</span>
                                    <div style="display:flex;gap:0.4rem;">
                                        <button type="button" class="btn-mini" data-g8-preview-asg="${a.id}">预览答题</button>
                                        <button type="button" class="btn-mini" data-g8-toggle-pub="${a.id}" data-cur-status="${a.status}">${a.status === 'published' ? '撤回草稿' : '立即发布'}</button>
                                        <button type="button" class="btn-mini btn-danger-outline" data-g8-del-asg="${a.id}">删除</button>
                                    </div>
                                </div>
                            </div>
                        `).join('') : '<div class="g8hw-empty">尚未发布任何寒假作业</div>'}
                    </div>
                </div>
            </div>
        `;

        // Wire target_type dynamic selector
        const ttSel = document.getElementById('g8AsgTargetType');
        const tvWrap = document.getElementById('g8AsgTargetValWrap');
        const tvSel = document.getElementById('g8AsgTargetValue');
        const tvLab = document.getElementById('g8AsgTargetValLabel');
        function syncTargetSelect() {
            const v = ttSel.value;
            if (v === 'all') {
                tvWrap.style.display = 'none';
            } else if (v === 'tier') {
                tvWrap.style.display = 'block';
                tvLab.textContent = '选择目标层级';
                tvSel.innerHTML = `<option value="S">S 层级</option><option value="S+">S+ 层级</option><option value="H">H 层级</option>`;
            } else {
                tvWrap.style.display = 'block';
                tvLab.textContent = '选择目标班级';
                tvSel.innerHTML = state.classes.map(c => `<option value="${c.id}">${esc(c.name)} (${esc(c.tier)})</option>`).join('');
            }
        }
        ttSel?.addEventListener('change', syncTargetSelect);
        syncTargetSelect();

        document.getElementById('btnDlQuestionExcelTpl')?.addEventListener('click', () => {
            downloadExcelWorkbook('8年级英语寒假作业_题目上传模板.xlsx', [{
                name: '题目模板',
                rows: [
                    {
                        '题型': 'mcq',
                        '难度(1-5)': 3,
                        '考点': 'Vocabulary in Context',
                        '阅读材料': 'Optional reading passage text...',
                        '题干': 'Which word best fits the blank?',
                        '选项A': 'A. resilient',
                        '选项B': 'B. fragile',
                        '选项C': 'C. vague',
                        '选项D': 'D. passive',
                        '正确答案': 'A',
                        '分值': 5,
                        '解析': 'resilient 意为「有韧性的」，最符合语境。'
                    },
                    {
                        '题型': 'fill_blank',
                        '难度(1-5)': 2,
                        '考点': 'Grammar',
                        '阅读材料': '',
                        '题干': 'The book _______ (which/who) I borrowed yesterday is fascinating.',
                        '选项A': '', '选项B': '', '选项C': '', '选项D': '',
                        '正确答案': 'which|that',
                        '分值': 5,
                        '解析': '先行词 book 指物，定语从句中作宾语可用 which 或 that。'
                    }
                ]
            }]);
            showToast('题目上传 Excel 模板已下载', 'success');
        });

        document.getElementById('g8QuestionExcelInput')?.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
                const rawRows = await parseSpreadsheetFile(file);
                const parsed = rawRows.map((r, idx) => {
                    const qType = String(r['题型'] ?? r.type ?? 'mcq').trim().toLowerCase();
                    const opts = [r['选项A'] ?? r.option_a ?? r.A, r['选项B'] ?? r.option_b ?? r.B, r['选项C'] ?? r.option_c ?? r.C, r['选项D'] ?? r.option_d ?? r.D]
                        .map(x => String(x ?? '').trim()).filter(Boolean);
                    return {
                        id: `q_${Date.now()}_${idx + 1}`,
                        type: ['mcq', 'fill_blank', 'true_false', 'cloze', 'short_answer'].includes(qType) ? qType : 'mcq',
                        difficulty: Number(r['难度(1-5)'] ?? r['难度'] ?? r.difficulty ?? 3) || 3,
                        skill: String(r['考点'] ?? r.skill ?? '').trim(),
                        passage: String(r['阅读材料'] ?? r.passage ?? '').trim(),
                        prompt: String(r['题干'] ?? r.prompt ?? r.question ?? '').trim(),
                        options: opts,
                        answer: String(r['正确答案'] ?? r.answer ?? '').trim(),
                        points: Number(r['分值'] ?? r.points ?? 5) || 5,
                        explanation: String(r['解析'] ?? r.explanation ?? '').trim(),
                    };
                }).filter(q => q.prompt);
                if (!parsed.length) return showToast('Excel 中未解析到有效「题干」列', 'warning');
                state.draftQuestions = state.draftQuestions.concat(parsed);
                showToast(`已从 Excel 导入 ${parsed.length} 道题目`, 'success');
                renderPublishTab();
            } catch (err) { showToast(`题目导入失败：${err.message}`, 'error'); }
        });

        document.getElementById('btnAddBlankQuestion')?.addEventListener('click', () => {
            state.draftQuestions.push({
                id: `q_${Date.now()}_${state.draftQuestions.length + 1}`,
                type: 'mcq',
                difficulty: 3,
                skill: '',
                passage: '',
                prompt: '',
                options: ['A. ', 'B. ', 'C. ', 'D. '],
                answer: 'A',
                points: 5,
                explanation: ''
            });
            renderPublishTab();
        });

        bindDraftQuestionInputs();

        document.getElementById('g8hwPublishForm')?.addEventListener('submit', async (e) => {
            e.preventDefault();
            syncDraftQuestionsFromDom();
            const payload = {
                title: document.getElementById('g8AsgTitle').value.trim(),
                description: document.getElementById('g8AsgDesc').value.trim(),
                category: document.getElementById('g8AsgCategory').value,
                sub_category: document.getElementById('g8AsgSubCat').value.trim(),
                target_type: document.getElementById('g8AsgTargetType').value,
                target_value: document.getElementById('g8AsgTargetType').value === 'all' ? '' : document.getElementById('g8AsgTargetValue').value,
                due_at: document.getElementById('g8AsgDue').value.trim(),
                status: document.getElementById('g8AsgStatus').value,
                adaptive_enabled: document.getElementById('g8AsgAdaptive').checked,
                questions: state.draftQuestions.filter(q => q.prompt && q.prompt.trim()),
            };
            try {
                const res = state.editingAssignmentId
                    ? await API.g8hw.updateAssignment(state.editingAssignmentId, payload)
                    : await API.g8hw.createAssignment(payload);
                state.editingAssignmentId = null;
                state.draftQuestions = [];
                showToast(res.message || '作业已发布', 'success');
                await loadActiveTabData();
            } catch (err) { showToast(err.message, 'error'); }
        });

        el.querySelectorAll('[data-g8-del-asg]').forEach(btn => {
            btn.addEventListener('click', async () => {
                if (!confirm('确认删除该寒假作业及相关作答记录？')) return;
                try {
                    await API.g8hw.deleteAssignment(btn.getAttribute('data-g8-del-asg'));
                    showToast('作业已删除', 'success');
                    await loadActiveTabData();
                } catch (err) { showToast(err.message, 'error'); }
            });
        });

        el.querySelectorAll('[data-g8-toggle-pub]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-g8-toggle-pub');
                const nextStatus = btn.getAttribute('data-cur-status') === 'published' ? 'draft' : 'published';
                try {
                    await API.g8hw.updateAssignment(id, { status: nextStatus });
                    showToast(nextStatus === 'published' ? '已重新发布' : '已撤回为草稿', 'success');
                    await loadActiveTabData();
                } catch (err) { showToast(err.message, 'error'); }
            });
        });

        el.querySelectorAll('[data-g8-preview-asg]').forEach(btn => {
            btn.addEventListener('click', async () => {
                const id = btn.getAttribute('data-g8-preview-asg');
                state.activeTab = 'student';
                renderShell();
                await openExam(id);
            });
        });
    }

    function renderDraftQuestionsHtml() {
        if (!state.draftQuestions.length) {
            return `<div class="g8hw-empty" style="padding:1rem;">暂无题目 —— 可点击上方「Excel 导入题目」或「手动加 1 题」（也可先保存空白作业占位，待题库发送后补齐）。</div>`;
        }
        return state.draftQuestions.map((q, idx) => `
            <div class="g8hw-q-draft-card" data-q-idx="${idx}">
                <div class="g8hw-q-draft-head">
                    <strong>第 ${idx + 1} 题</strong>
                    <div style="display:flex;gap:0.35rem;align-items:center;">
                        <select class="form-select g8-q-type" style="width:110px;padding:0.2rem 0.4rem;font-size:0.8rem;">
                            <option value="mcq" ${q.type === 'mcq' ? 'selected' : ''}>单选题</option>
                            <option value="fill_blank" ${q.type === 'fill_blank' ? 'selected' : ''}>填空题</option>
                            <option value="true_false" ${q.type === 'true_false' ? 'selected' : ''}>判断题</option>
                        </select>
                        <input type="number" class="form-input g8-q-diff" min="1" max="5" value="${q.difficulty || 3}" style="width:62px;padding:0.2rem 0.4rem;font-size:0.8rem;" title="难度 1-5">
                        <button type="button" class="btn-mini btn-danger-outline" data-del-draft-q="${idx}">删</button>
                    </div>
                </div>
                <textarea class="form-textarea g8-q-passage" rows="2" placeholder="阅读材料 / 原文段落（选填）">${esc(q.passage || '')}</textarea>
                <input type="text" class="form-input g8-q-prompt" placeholder="题干（必填）" value="${esc(q.prompt || '')}">
                <div class="g8hw-form-row">
                    <input type="text" class="form-input g8-q-opt0" placeholder="选项 A" value="${esc((q.options || [])[0] || '')}">
                    <input type="text" class="form-input g8-q-opt1" placeholder="选项 B" value="${esc((q.options || [])[1] || '')}">
                </div>
                <div class="g8hw-form-row">
                    <input type="text" class="form-input g8-q-opt2" placeholder="选项 C" value="${esc((q.options || [])[2] || '')}">
                    <input type="text" class="form-input g8-q-opt3" placeholder="选项 D" value="${esc((q.options || [])[3] || '')}">
                </div>
                <div class="g8hw-form-row">
                    <input type="text" class="form-input g8-q-ans" placeholder="正确答案（如 B 或 which|that）" value="${esc(q.answer || '')}">
                    <input type="text" class="form-input g8-q-skill" placeholder="考点（如 Inference）" value="${esc(q.skill || '')}">
                </div>
                <input type="text" class="form-input g8-q-exp" placeholder="题目解析（交卷后展示给学生）" value="${esc(q.explanation || '')}">
            </div>
        `).join('');
    }

    function syncDraftQuestionsFromDom() {
        const cards = document.querySelectorAll('#g8DraftQuestionsList .g8hw-q-draft-card');
        if (!cards.length) return;
        state.draftQuestions = Array.from(cards).map((card, i) => {
            const old = state.draftQuestions[i] || {};
            const opts = [0, 1, 2, 3].map(k => (card.querySelector(`.g8-q-opt${k}`)?.value || '').trim()).filter(Boolean);
            return {
                id: old.id || `q_${Date.now()}_${i + 1}`,
                type: card.querySelector('.g8-q-type')?.value || 'mcq',
                difficulty: Number(card.querySelector('.g8-q-diff')?.value || 3) || 3,
                passage: card.querySelector('.g8-q-passage')?.value.trim() || '',
                prompt: card.querySelector('.g8-q-prompt')?.value.trim() || '',
                options: opts,
                answer: card.querySelector('.g8-q-ans')?.value.trim() || '',
                skill: card.querySelector('.g8-q-skill')?.value.trim() || '',
                points: old.points || 5,
                explanation: card.querySelector('.g8-q-exp')?.value.trim() || '',
            };
        });
    }

    function bindDraftQuestionInputs() {
        document.querySelectorAll('[data-del-draft-q]').forEach(btn => {
            btn.addEventListener('click', () => {
                syncDraftQuestionsFromDom();
                state.draftQuestions.splice(Number(btn.getAttribute('data-del-draft-q')), 1);
                renderPublishTab();
            });
        });
    }

    // =========================================================================
    // TAB 3: STUDENT ANSWERING WORKSPACE (Mobile + Desktop, Auto-Save, Auto-Grade)
    // =========================================================================
    function renderStudentTab() {
        const el = document.getElementById('g8hwTabContent');
        if (!el) return;

        const filtered = state.assignments.filter(a => state.studentCatFilter === 'all' || a.category === state.studentCatFilter);
        const doneCnt = state.assignments.filter(a => a.my_submission?.status === 'submitted').length;
        const progCnt = state.assignments.filter(a => a.my_submission?.status === 'in_progress').length;

        el.innerHTML = `
            <div class="g8hw-kpi-row">
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-emerald"><i class="fa-solid fa-list-check"></i></div>
                    <div class="g8hw-kpi-body"><span>寒假作业总数</span><strong>${state.assignments.length}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-emerald"><i class="fa-solid fa-circle-check"></i></div>
                    <div class="g8hw-kpi-body"><span>已完成交卷</span><strong style="color:#059669;">${doneCnt}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-amber"><i class="fa-solid fa-clock-rotate-left"></i></div>
                    <div class="g8hw-kpi-body"><span>已保存进度</span><strong style="color:#d97706;">${progCnt}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-blue"><i class="fa-solid fa-mobile-screen-button"></i></div>
                    <div class="g8hw-kpi-body"><span>跨设备云端续答</span><strong style="font-size:1rem;">手机 / 电脑实时同步</strong></div>
                </div>
            </div>

            <div class="content-card g8hw-card">
                <div class="g8hw-card-head">
                    <h3><i class="fa-solid fa-layer-group"></i> 寒假作业任务清单</h3>
                    <div class="g8hw-filter-pills">
                        ${[
                            ['all', '全部板块'],
                            ['reading_practice', 'Reading Practice'],
                            ['map_mock', 'MAP 风格模拟'],
                            ['sat', 'SAT'],
                            ['zhongkao', '中考英语']
                        ].map(([k, lbl]) => `
                            <button type="button" class="g8hw-filter-btn ${state.studentCatFilter === k ? 'active' : ''}" data-stu-cat="${k}">${lbl}</button>
                        `).join('')}
                    </div>
                </div>

                <div class="g8hw-stu-grid">
                    ${filtered.length ? filtered.map(a => {
                        const sub = a.my_submission;
                        const isDone = sub?.status === 'submitted';
                        const isProg = sub?.status === 'in_progress';
                        const statusBadge = isDone
                            ? `<span class="g8hw-status-pill st-published">已交卷 · ${sub.score}/${sub.max_score}分 (${sub.accuracy}%)</span>`
                            : isProg
                                ? `<span class="g8hw-status-pill st-progress">作答中 · 已答 ${sub.answered_count}/${a.question_count} 题</span>`
                                : `<span class="g8hw-status-pill st-draft">未开始</span>`;
                        return `
                            <div class="g8hw-stu-card cat-${esc(a.category)}">
                                <div class="g8hw-asg-top">
                                    <div>${catBadge(a.category)} ${a.adaptive_enabled ? '<span class="g8hw-mini-tag" style="background:#dbeafe;color:#1e40af;">自适应接口</span>' : ''}</div>
                                    ${statusBadge}
                                </div>
                                <h4>${esc(a.title)}</h4>
                                <p class="g8hw-asg-desc">${esc(a.description || '点击进入在线作答，支持随时保存进度，交卷即刻判分并显示解析。')}</p>
                                <div class="g8hw-stu-card-meta">
                                    <span><i class="fa-regular fa-rectangle-list"></i> ${a.question_count} 题 / ${a.total_points} 分</span>
                                    <span><i class="fa-regular fa-clock"></i> 截止：${esc(a.due_at || '寒假开学前')}</span>
                                </div>
                                <button type="button" class="btn ${isDone ? 'btn-secondary' : 'btn-primary'} btn-block" data-open-exam="${a.id}">
                                    ${isDone ? '<i class="fa-solid fa-eye"></i> 查看成绩与解析' : isProg ? '<i class="fa-solid fa-play"></i> 继续作答（恢复进度）' : '<i class="fa-solid fa-pen"></i> 开始作答'}
                                </button>
                            </div>
                        `;
                    }).join('') : '<div class="g8hw-empty" style="grid-column:1/-1;">当前板块暂无已发布作业，正式题库发布后将自动显示。</div>'}
                </div>
            </div>
        `;

        el.querySelectorAll('[data-stu-cat]').forEach(btn => {
            btn.addEventListener('click', () => {
                state.studentCatFilter = btn.getAttribute('data-stu-cat');
                renderStudentTab();
            });
        });
        el.querySelectorAll('[data-open-exam]').forEach(btn => {
            btn.addEventListener('click', () => openExam(btn.getAttribute('data-open-exam')));
        });
    }

    async function openExam(assignId) {
        const el = document.getElementById('g8hwTabContent');
        if (el) el.innerHTML = `<div class="content-card" style="padding:2rem;text-align:center;"><i class="fa-solid fa-spinner fa-spin"></i> 正在加载题目与云端进度...</div>`;
        try {
            const res = await API.g8hw.getAssignment(assignId);
            const savedAnswers = (res.submission && res.submission.answers && typeof res.submission.answers === 'object')
                ? { ...res.submission.answers }
                : {};
            state.activeExam = {
                assignment: res.assignment,
                submission: res.submission || null,
                answers: savedAnswers,
                currentIdx: 0,
            };
            renderExamView();
        } catch (err) {
            showToast(err.message, 'error');
            renderStudentTab();
        }
    }

    function renderExamView() {
        const el = document.getElementById('g8hwTabContent');
        const ex = state.activeExam;
        if (!el || !ex) return;
        const asg = ex.assignment;
        const qs = Array.isArray(asg.questions) ? asg.questions : [];
        const isSubmitted = ex.submission && ex.submission.status === 'submitted';

        if (!qs.length) {
            el.innerHTML = `
                <div class="content-card g8hw-card" style="text-align:center;padding:2.5rem;">
                    <h3>${esc(asg.title)}</h3>
                    <p class="g8hw-muted" style="margin:0.8rem 0 1.4rem;">该作业暂未上传具体题目（占位模板），待管理员上传题库后即可开始作答。</p>
                    <button type="button" class="btn btn-secondary" id="btnExamBack">← 返回作业列表</button>
                </div>
            `;
            document.getElementById('btnExamBack')?.addEventListener('click', () => { state.activeExam = null; loadActiveTabData(); });
            return;
        }

        // If already submitted -> show full graded report + explanations!
        if (isSubmitted) {
            const sub = ex.submission;
            const detail = Array.isArray(sub.graded_detail) ? sub.graded_detail : [];
            el.innerHTML = `
                <div class="content-card g8hw-card">
                    <div class="g8hw-exam-topbar">
                        <button type="button" class="btn btn-secondary btn-sm" id="btnExamBack"><i class="fa-solid fa-arrow-left"></i> 返回作业列表</button>
                        <div>${catBadge(asg.category)} <strong>${esc(asg.title)}</strong></div>
                        ${state.role === 'admin' ? '<button type="button" class="btn btn-secondary btn-sm" id="btnAdminRetryPreview">重新测试作答</button>' : ''}
                    </div>
                    <div class="g8hw-score-banner">
                        <div class="g8hw-score-main">
                            <span>客观题自动判分结果</span>
                            <strong>${sub.score} / ${sub.max_score} 分</strong>
                        </div>
                        <div class="g8hw-score-meta">
                            <div><span>正确率</span><strong>${sub.accuracy}%</strong></div>
                            <div><span>错题数</span><strong style="color:#dc2626;">${(sub.wrong_question_ids || []).length} 题</strong></div>
                            <div><span>交卷时间</span><strong>${fmtTime(sub.submitted_at)}</strong></div>
                        </div>
                    </div>

                    <div class="g8hw-review-list">
                        ${detail.map((d, i) => `
                            <div class="g8hw-review-card ${d.is_correct === true ? 'is-ok' : d.is_correct === false ? 'is-wrong' : ''}">
                                <div class="g8hw-review-head">
                                    <strong>第 ${i + 1} 题 ${d.skill ? `· ${esc(d.skill)}` : ''}</strong>
                                    <span class="g8hw-status-pill ${d.is_correct === true ? 'st-published' : d.is_correct === false ? 'st-wrong' : 'st-draft'}">
                                        ${d.is_correct === true ? `✓ 正确 (+${d.points_earned}分)` : d.is_correct === false ? '✗ 错误 (0分)' : '主观参考'}
                                    </span>
                                </div>
                                ${d.passage ? `<div class="g8hw-passage-box">${esc(d.passage)}</div>` : ''}
                                <div class="g8hw-q-prompt-text">${esc(d.prompt)}</div>
                                <div class="g8hw-ans-compare">
                                    <span>你的作答：<strong>${esc(d.user_answer || '未作答')}</strong></span>
                                    <span>正确答案：<strong style="color:#059669;">${esc(d.correct_answer)}</strong></span>
                                </div>
                                <div class="g8hw-exp-box"><strong><i class="fa-regular fa-lightbulb"></i> 题目解析：</strong>${esc(d.explanation || '暂无解析')}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
            document.getElementById('btnExamBack')?.addEventListener('click', () => { state.activeExam = null; loadActiveTabData(); });
            document.getElementById('btnAdminRetryPreview')?.addEventListener('click', () => {
                ex.submission = null;
                ex.answers = {};
                ex.currentIdx = 0;
                renderExamView();
            });
            return;
        }

        // Active Answering View (Responsive Mobile + Desktop)
        const idx = Math.max(0, Math.min(qs.length - 1, ex.currentIdx));
        const q = qs[idx];
        const answeredCount = qs.filter(item => String(ex.answers[item.id] || '').trim() !== '').length;
        const curVal = String(ex.answers[q.id] || '');

        el.innerHTML = `
            <div class="content-card g8hw-card">
                <div class="g8hw-exam-topbar">
                    <button type="button" class="btn btn-secondary btn-sm" id="btnExamBack"><i class="fa-solid fa-arrow-left"></i> 返回</button>
                    <div class="g8hw-exam-title-wrap">
                        ${catBadge(asg.category)}
                        <strong>${esc(asg.title)}</strong>
                        <span class="g8hw-muted">已答 ${answeredCount} / ${qs.length} 题</span>
                    </div>
                    <div style="display:flex;gap:0.45rem;">
                        <button type="button" class="btn btn-secondary btn-sm" id="btnSaveExamProgress"><i class="fa-regular fa-floppy-disk"></i> 保存进度</button>
                        <button type="button" class="btn btn-primary btn-sm" id="btnSubmitExam"><i class="fa-solid fa-check-double"></i> 交卷判分</button>
                    </div>
                </div>

                <div class="g8hw-exam-progress-bar">
                    <div class="g8hw-exam-progress-fill" style="width:${qs.length ? Math.round((answeredCount / qs.length) * 100) : 0}%;"></div>
                </div>

                ${asg.adaptive_enabled ? `
                    <div class="g8hw-adaptive-notice">
                        <i class="fa-solid fa-wand-magic-sparkles"></i>
                        <strong>自适应难度系统接口已就绪</strong> · 当前题目难度 Lv.${q.difficulty || 3}${q.rit_band ? ` (RIT ${esc(q.rit_band)})` : ''} — 完整自适应引擎接入后将实时动态推题。
                    </div>
                ` : ''}

                <!-- Question Palette -->
                <div class="g8hw-palette">
                    ${qs.map((item, i) => {
                        const hasA = String(ex.answers[item.id] || '').trim() !== '';
                        return `<button type="button" class="g8hw-pal-btn ${i === idx ? 'current' : ''} ${hasA ? 'answered' : ''}" data-q-jump="${i}">${i + 1}</button>`;
                    }).join('')}
                </div>

                <!-- Question Stage -->
                <div class="g8hw-exam-stage ${q.passage ? 'has-passage' : ''}">
                    ${q.passage ? `
                        <div class="g8hw-stage-passage">
                            <div class="g8hw-stage-kicker">READING PASSAGE · 阅读材料</div>
                            <div class="g8hw-passage-body">${esc(q.passage)}</div>
                        </div>
                    ` : ''}
                    <div class="g8hw-stage-q">
                        <div class="g8hw-stage-kicker">
                            第 ${idx + 1} / ${qs.length} 题 · ${q.points || 5} 分
                            ${q.skill ? ` · ${esc(q.skill)}` : ''}
                            · 难度 Lv.${q.difficulty || 3}
                        </div>
                        <div class="g8hw-q-prompt-text">${esc(q.prompt)}</div>

                        ${q.type === 'mcq' && Array.isArray(q.options) && q.options.length ? `
                            <div class="g8hw-opt-list">
                                ${q.options.map((opt, oi) => {
                                    const letter = String.fromCharCode(65 + oi);
                                    const isSel = curVal.toUpperCase() === letter || curVal === opt;
                                    return `
                                        <button type="button" class="g8hw-opt-btn ${isSel ? 'selected' : ''}" data-opt-val="${letter}">
                                            <span class="g8hw-opt-key">${letter}</span>
                                            <span>${esc(opt.replace(/^[A-Ha-h][\.\)\s：:]\s*/, ''))}</span>
                                        </button>
                                    `;
                                }).join('')}
                            </div>
                        ` : q.type === 'true_false' ? `
                            <div class="g8hw-opt-list">
                                ${['True', 'False'].map(v => `
                                    <button type="button" class="g8hw-opt-btn ${curVal === v ? 'selected' : ''}" data-opt-val="${v}">
                                        <span class="g8hw-opt-key">${v === 'True' ? 'T' : 'F'}</span>
                                        <span>${v === 'True' ? 'True (正确)' : 'False (错误)'}</span>
                                    </button>
                                `).join('')}
                            </div>
                        ` : `
                            <div class="field-group" style="margin-top:0.8rem;">
                                <label>请输入你的答案：</label>
                                <input type="text" id="g8ExamTextAns" class="form-input" placeholder="在此输入英文答案..." value="${esc(curVal)}">
                            </div>
                        `}

                        <div class="g8hw-exam-nav">
                            <button type="button" class="btn btn-secondary" id="btnExamPrev" ${idx === 0 ? 'disabled' : ''}>← 上一题</button>
                            <button type="button" class="btn btn-primary" id="btnExamNext">${idx === qs.length - 1 ? '交卷并查看解析 →' : '下一题 →'}</button>
                        </div>
                    </div>
                </div>
            </div>
        `;

        const scheduleAutoSave = () => {
            if (state.autoSaveTimer) clearTimeout(state.autoSaveTimer);
            state.autoSaveTimer = setTimeout(() => {
                API.g8hw.saveProgress(asg.id, ex.answers).catch(() => {});
            }, 900);
        };

        document.getElementById('btnExamBack')?.addEventListener('click', async () => {
            try { await API.g8hw.saveProgress(asg.id, ex.answers); } catch {}
            state.activeExam = null;
            loadActiveTabData();
        });

        document.getElementById('btnSaveExamProgress')?.addEventListener('click', async () => {
            try {
                const r = await API.g8hw.saveProgress(asg.id, ex.answers);
                showToast(r.message || '作答进度已保存', 'success');
            } catch (err) { showToast(err.message, 'error'); }
        });

        const doSubmit = async () => {
            if (state.autoSaveTimer) { clearTimeout(state.autoSaveTimer); state.autoSaveTimer = null; }
            const unanswered = qs.length - qs.filter(item => String(ex.answers[item.id] || '').trim() !== '').length;
            const msg = unanswered > 0 ? `还有 ${unanswered} 题未作答，确定现在交卷并自动判分吗？` : '确认交卷并立即查看客观题判分与解析吗？';
            if (!confirm(msg)) return;
            try {
                const r = await API.g8hw.submitAssignment(asg.id, ex.answers);
                ex.submission = r.submission;
                showToast(r.message || '交卷成功！', 'success');
                renderExamView();
            } catch (err) { showToast(err.message, 'error'); }
        };

        document.getElementById('btnSubmitExam')?.addEventListener('click', doSubmit);

        el.querySelectorAll('[data-q-jump]').forEach(btn => {
            btn.addEventListener('click', () => {
                ex.currentIdx = Number(btn.getAttribute('data-q-jump'));
                renderExamView();
            });
        });

        el.querySelectorAll('[data-opt-val]').forEach(btn => {
            btn.addEventListener('click', () => {
                ex.answers[q.id] = btn.getAttribute('data-opt-val');
                scheduleAutoSave();
                renderExamView();
            });
        });

        document.getElementById('g8ExamTextAns')?.addEventListener('input', (e) => {
            ex.answers[q.id] = e.target.value;
            scheduleAutoSave();
        });

        document.getElementById('btnExamPrev')?.addEventListener('click', () => {
            if (ex.currentIdx > 0) { ex.currentIdx--; renderExamView(); }
        });
        document.getElementById('btnExamNext')?.addEventListener('click', () => {
            if (ex.currentIdx < qs.length - 1) { ex.currentIdx++; renderExamView(); }
            else doSubmit();
        });
    }

    // =========================================================================
    // TAB 4: TEACHER ANALYTICS & ONE-CLICK EXCEL EXPORT
    // =========================================================================
    function renderAnalyticsTab() {
        const el = document.getElementById('g8hwTabContent');
        const data = state.analytics;
        if (!el || !data) return;

        const sum = data.summary || {};
        const classes = data.classes || [];
        const assigns = data.assignments || [];
        const stuRows = data.student_rows || [];
        const wrongStats = data.wrong_stats || [];
        const catStats = data.category_stats || [];

        el.innerHTML = `
            <div class="content-card g8hw-card" style="margin-bottom:1rem;">
                <div class="g8hw-card-head" style="margin-bottom:0;">
                    <div class="g8hw-analytics-filters">
                        <div>
                            <label class="g8hw-filter-lbl">筛选班级：</label>
                            <select id="g8AnaClassSel" class="form-select">
                                <option value="">全部所教班级 (${classes.length})</option>
                                ${classes.map(c => `<option value="${c.id}" ${String(state.selectedClassId) === String(c.id) ? 'selected' : ''}>${esc(c.name)} (${esc(c.tier)})</option>`).join('')}
                            </select>
                        </div>
                        <div>
                            <label class="g8hw-filter-lbl">筛选作业：</label>
                            <select id="g8AnaAsgSel" class="form-select">
                                <option value="">全部寒假作业 (${assigns.length})</option>
                                ${assigns.map(a => `<option value="${a.id}" ${String(state.selectedAssignId) === String(a.id) ? 'selected' : ''}>${esc(a.title)}</option>`).join('')}
                            </select>
                        </div>
                    </div>
                    <button type="button" class="btn btn-primary" id="btnExportG8Excel">
                        <i class="fa-solid fa-file-excel"></i> 导出班级成绩与错题 Excel (.xlsx)
                    </button>
                </div>
            </div>

            <div class="g8hw-kpi-row">
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-emerald"><i class="fa-solid fa-users"></i></div>
                    <div class="g8hw-kpi-body"><span>所教班级学生数</span><strong>${sum.total_students || 0}</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-emerald"><i class="fa-solid fa-clipboard-check"></i></div>
                    <div class="g8hw-kpi-body"><span>已完成 / 完成率</span><strong style="color:#059669;">${sum.submitted_count || 0} 人 (${sum.completion_rate || 0}%)</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-blue"><i class="fa-solid fa-chart-line"></i></div>
                    <div class="g8hw-kpi-body"><span>班级平均正确率</span><strong>${sum.avg_accuracy || 0}%</strong></div>
                </div>
                <div class="g8hw-kpi-card">
                    <div class="g8hw-kpi-icon ic-crimson"><i class="fa-solid fa-triangle-exclamation"></i></div>
                    <div class="g8hw-kpi-body"><span>高频错题数</span><strong style="color:#dc2626;">${wrongStats.length} 题</strong></div>
                </div>
            </div>

            ${catStats.length ? `
                <div class="content-card g8hw-card" style="margin-bottom:1rem;">
                    <h4 style="margin-bottom:0.7rem;"><i class="fa-solid fa-chart-pie"></i> 四大板块平均正确率</h4>
                    <div class="g8hw-cat-bar-grid">
                        ${catStats.map(cs => {
                            const m = CAT_META[cs.category] || { label: cs.category, color: '#1b4332', bg: '#e8f5ee' };
                            return `
                                <div class="g8hw-cat-stat-card">
                                    <div style="display:flex;justify-content:space-between;margin-bottom:0.35rem;">
                                        <strong>${esc(m.label)}</strong>
                                        <span>${cs.avg_accuracy}% (${cs.submissions} 份)</span>
                                    </div>
                                    <div style="height:8px;border-radius:999px;background:#e7e2d5;overflow:hidden;"><div style="height:100%;border-radius:999px;width:${Math.min(100, Math.max(0, cs.avg_accuracy))}%;background:${m.color};transition:width 0.3s ease;"></div></div>
                                </div>
                            `;
                        }).join('')}
                    </div>
                </div>
            ` : ''}

            <div class="content-card g8hw-card" style="margin-bottom:1rem;">
                <div class="g8hw-card-head">
                    <h3><i class="fa-solid fa-user-check"></i> 学生完成情况与成绩明细</h3>
                    <span class="g8hw-muted">已提交 ${sum.submitted_count || 0} · 作答中 ${sum.in_progress_count || 0} · 未开始 ${sum.not_started_count || 0}</span>
                </div>
                <div class="g8hw-table-wrap">
                    <table class="g8hw-table">
                        <thead><tr><th>学号</th><th>姓名</th><th>班级</th><th>层级</th><th>完成状态</th><th>得分</th><th>正确率</th><th>错题数</th><th>最近交卷时间</th></tr></thead>
                        <tbody>
                            ${stuRows.length ? stuRows.map(r => `
                                <tr>
                                    <td><code>${esc(r.student_id)}</code></td>
                                    <td><strong>${esc(r.student_name)}</strong></td>
                                    <td>${esc(r.class_name)}</td>
                                    <td><span class="g8hw-tier-tag tier-${esc(r.tier || 'S').replace('+', 'plus')}">${esc(r.tier || 'S')}</span></td>
                                    <td>
                                        ${r.status === 'submitted'
                                            ? `<span class="g8hw-status-pill st-published">已提交 (${r.submitted_assignments}份)</span>`
                                            : r.status === 'in_progress'
                                                ? '<span class="g8hw-status-pill st-progress">作答中</span>'
                                                : '<span class="g8hw-status-pill st-draft">未开始</span>'}
                                    </td>
                                    <td><strong>${r.score}</strong> / ${r.max_score}</td>
                                    <td><strong>${r.accuracy}%</strong></td>
                                    <td style="color:${r.wrong_count > 0 ? '#dc2626' : '#059669'};font-weight:600;">${r.wrong_count}</td>
                                    <td>${fmtTime(r.submitted_at)}</td>
                                </tr>
                            `).join('') : '<tr><td colspan="9" class="g8hw-empty">当前筛选班级暂无学生名单</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>

            <div class="content-card g8hw-card">
                <div class="g8hw-card-head">
                    <h3><i class="fa-solid fa-triangle-exclamation"></i> 班级错题统计排行（按错误率从高到低）</h3>
                    <span class="g8hw-muted">精准定位薄弱考点与高频误选项</span>
                </div>
                <div class="g8hw-table-wrap">
                    <table class="g8hw-table">
                        <thead><tr><th>所属作业</th><th>板块 / 考点</th><th>题干摘要</th><th>错误率</th><th>答错 / 作答</th><th>高频错选</th><th>正确答案</th></tr></thead>
                        <tbody>
                            ${wrongStats.length ? wrongStats.map(w => `
                                <tr>
                                    <td><strong>${esc(w.assignment_title)}</strong></td>
                                    <td>${catBadge(w.category)} <div class="g8hw-muted" style="margin-top:3px;">${esc(w.skill || '综合')} · Lv.${w.difficulty}</div></td>
                                    <td style="max-width:340px;">${esc(w.prompt)}</td>
                                    <td><span class="g8hw-err-heat ${w.error_rate >= 50 ? 'hi' : w.error_rate >= 25 ? 'mid' : 'lo'}">${w.error_rate}%</span></td>
                                    <td>${w.wrong} / ${w.attempts}</td>
                                    <td><code>${esc(w.top_wrong_choice)}</code></td>
                                    <td><strong style="color:#059669;">${esc(w.correct_answer)}</strong></td>
                                </tr>
                            `).join('') : '<tr><td colspan="7" class="g8hw-empty">暂无错题数据（学生提交作业后将自动统计高频错题）。</td></tr>'}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        document.getElementById('g8AnaClassSel')?.addEventListener('change', (e) => {
            state.selectedClassId = e.target.value;
            loadActiveTabData();
        });
        document.getElementById('g8AnaAsgSel')?.addEventListener('change', (e) => {
            state.selectedAssignId = e.target.value;
            loadActiveTabData();
        });
        document.getElementById('btnExportG8Excel')?.addEventListener('click', () => {
            const sheet1 = stuRows.map(r => ({
                '学号': r.student_id,
                '姓名': r.student_name,
                '班级': r.class_name,
                '层级': r.tier,
                '完成状态': r.status === 'submitted' ? '已提交' : r.status === 'in_progress' ? '作答中' : '未开始',
                '已交作业数': r.submitted_assignments,
                '得分': r.score,
                '满分': r.max_score,
                '平均正确率(%)': r.accuracy,
                '错题总数': r.wrong_count,
                '最近交卷时间': fmtTime(r.submitted_at),
            }));
            const sheet2 = wrongStats.map(w => ({
                '作业名称': w.assignment_title,
                '题型板块': (CAT_META[w.category]?.label || w.category),
                '考点': w.skill,
                '难度': `Lv.${w.difficulty}`,
                '题干摘要': w.prompt,
                '错误率(%)': w.error_rate,
                '答错人数': w.wrong,
                '作答总人数': w.attempts,
                '高频误选项': w.top_wrong_choice,
                '正确答案': w.correct_answer,
            }));
            const dateTag = new Date().toISOString().slice(0, 10);
            downloadExcelWorkbook(`8年级英语寒假作业_班级成绩与错题统计_${dateTag}.xlsx`, [
                { name: '班级完成情况与成绩', rows: sheet1 },
                { name: '高频错题统计', rows: sheet2 },
            ]);
            showToast('班级成绩与错题 Excel 报表已导出！', 'success');
        });
    }

    return { load };
})();

window.G8HWModule = G8HWModule;
