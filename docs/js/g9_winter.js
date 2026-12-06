// Secret Grade 9 English Winter Homework Platform (Ms. Monica / xie & qpj ONLY)
// Strictly mounted inside #adminWorkspace -> #adminPanelVacation (vaulted by NeonShield).

(function () {
    const SHEETJS_CDN = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';

    const CATEGORIES = [
        { id: 'reading_practice', label: 'Reading Practice', short: 'Reading', color: 'cat-reading' },
        { id: 'map_mock', label: 'MAP 风格模拟题', short: 'MAP 模拟', color: 'cat-map' },
        { id: 'sat_vocab_read_lang', label: 'SAT（词汇、阅读、语用）', short: 'SAT 专项', color: 'cat-sat' },
        { id: 'zhongkao', label: '中考英语', short: '中考英语', color: 'cat-zhongkao' }
    ];

    const CAT_MAP = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

    const SAMPLE_TEMPLATES = {
        reading_practice: {
            title: 'G9 Winter Reading Practice · Set 01 (Urban Micro-Forests)',
            category_sub: 'Non-fiction Close Reading',
            instructions: 'Read the short passage carefully and answer the following objective questions. Click "保存进度" anytime to save your work.',
            questions: [
                {
                    id: 'q1',
                    type: 'mcq',
                    tag: 'Main Idea',
                    score: 10,
                    passage: 'Over the past decade, botanists in dense cities have planted "micro-forests"—dense pockets of native trees packed into plots no larger than a tennis court. Unlike traditional parks that rely on manicured lawns, micro-forests mimic natural woodland layers, allowing shrubs, canopy trees, and fungi to cooperate. Within five years, these mini ecosystems can cool surrounding streets by up to 2°C and attract ten times as many pollinators as open grass.',
                    stem: 'What is the primary contrast the author draws between micro-forests and traditional city parks?',
                    options: [
                        { key: 'A', text: 'Micro-forests cost less to purchase land for than sports fields.' },
                        { key: 'B', text: 'Micro-forests replicate multi-layered native ecosystems rather than uniform grass lawns.' },
                        { key: 'C', text: 'Traditional parks provide more shade for nearby streets within five years.' },
                        { key: 'D', text: 'Micro-forests require chemical fertilizers to attract urban pollinators.' }
                    ],
                    answer: 'B',
                    explanation: '文中明确指出 "Unlike traditional parks that rely on manicured lawns, micro-forests mimic natural woodland layers"，即微型森林模仿自然多层次本土生态，而不是整齐修剪的草坪。'
                },
                {
                    id: 'q2',
                    type: 'mcq',
                    tag: 'Detail & Evidence',
                    score: 10,
                    passage: '',
                    stem: 'According to the passage, what measurable effect can a micro-forest achieve within five years?',
                    options: [
                        { key: 'A', text: 'Doubling the size of nearby tennis courts.' },
                        { key: 'B', text: 'Eliminating all urban air pollution.' },
                        { key: 'C', text: 'Lowering nearby street temperatures by as much as 2°C and boosting pollinators.' },
                        { key: 'D', text: 'Replacing fungi with flowering shrubs.' }
                    ],
                    answer: 'C',
                    explanation: '末句给出具体量化效果：五年内可使周边街道降温最高 2°C，且吸引十倍于开放草坪的授粉昆虫。'
                }
            ]
        },
        map_mock: {
            title: 'G9 MAP Reading & Language Usage · Adaptive Mock 01',
            category_sub: 'RIT 225–240 Simulation',
            instructions: 'MAP-style diagnostic questions assessing inference, craft & structure, and academic language conventions.',
            questions: [
                {
                    id: 'q1',
                    type: 'mcq',
                    tag: 'MAP · Inference',
                    score: 10,
                    passage: 'When Mara unfolded the faded lighthouse blueprint, she noticed tiny pencil dates scribbled beside the stairwell: 1948, 1962, 1979. Each date sat next to a slightly higher waterline mark. She closed the roll quietly and looked out toward the rising gray tide.',
                    stem: 'Which inference is best supported by the details in the paragraph?',
                    options: [
                        { key: 'A', text: 'Mara plans to renovate the stairwell with modern lighting.' },
                        { key: 'B', text: 'Storm tides around the lighthouse have reached progressively higher levels over decades.' },
                        { key: 'C', text: 'The original architect forgot to measure the staircase in 1948.' },
                        { key: 'D', text: 'Mara dislikes visiting the coast during winter.' }
                    ],
                    answer: 'B',
                    explanation: '1948、1962、1979 三个年份旁标注的水位线一次比一次高，说明数十年来灯塔周边潮汐水位不断抬升。'
                },
                {
                    id: 'q2',
                    type: 'mcq',
                    tag: 'MAP · Language Conventions',
                    score: 10,
                    passage: '',
                    stem: 'Choose the sentence that uses punctuation correctly to join two closely related independent clauses.',
                    options: [
                        { key: 'A', text: 'The orchestra finished tuning, the conductor raised her baton.' },
                        { key: 'B', text: 'The orchestra finished tuning; the conductor raised her baton.' },
                        { key: 'C', text: 'The orchestra finished tuning: and the conductor raised her baton.' },
                        { key: 'D', text: 'The orchestra finished tuning; because the conductor raised her baton.' }
                    ],
                    answer: 'B',
                    explanation: 'A 项为逗号拼接错误 (comma splice)；C/D 项标点与连词误用；B 项用分号正确连接两个意义紧密的独立分句。'
                }
            ]
        },
        sat_vocab_read_lang: {
            title: 'G9 Digital SAT · 词汇 / 阅读 / 语用 综合套卷 01',
            category_sub: 'Words in Context + Reading + Conventions',
            instructions: 'Digital SAT style module covering Words in Context (词汇), Craft & Structure (阅读), and Standard English Conventions (语用).',
            questions: [
                {
                    id: 'q1',
                    type: 'mcq',
                    tag: 'SAT 词汇 · Words in Context',
                    score: 10,
                    passage: 'Although early critics dismissed the ceramic artist\'s asymmetrical bowls as careless mistakes, museum curators later praised those very irregularities as _______ choices that revealed the warmth of human craft.',
                    stem: 'Which choice completes the text with the most logical and precise word?',
                    options: [
                        { key: 'A', text: 'deliberate' },
                        { key: 'B', text: 'arbitrary' },
                        { key: 'C', text: 'negligent' },
                        { key: 'D', text: 'redundant' }
                    ],
                    answer: 'A',
                    explanation: '由 "Although" 引导让步转折：早期批评者称之为 "careless mistakes"（疏忽失误），策展人则赞美其为“刻意为之的（deliberate）”艺术选择。'
                },
                {
                    id: 'q2',
                    type: 'mcq',
                    tag: 'SAT 阅读 · Command of Evidence',
                    score: 10,
                    passage: 'Marine biologist Dr. Elena Ortiz hypothesized that juvenile sea turtles navigate open oceans by sensing subtle shifts in Earth\'s magnetic field rather than following surface currents alone.',
                    stem: 'Which finding, if true, would most directly support Dr. Ortiz\'s hypothesis?',
                    options: [
                        { key: 'A', text: 'Juvenile turtles swim faster in warm currents than in cold water.' },
                        { key: 'B', text: 'When placed in tanks with artificially altered magnetic fields and still water, juvenile turtles consistently changed swimming direction to match the magnetic shift.' },
                        { key: 'C', text: 'Adult sea turtles often return to the same sandy beaches to nest.' },
                        { key: 'D', text: 'Surface currents near the equator change direction every spring.' }
                    ],
                    answer: 'B',
                    explanation: '控制变量法：在“静水（排除洋流干扰）”且“人为改变磁场”的条件下，幼龟仍随磁场变化调整方向，最直接支持磁场导航假说。'
                },
                {
                    id: 'q3',
                    type: 'mcq',
                    tag: 'SAT 语用 · Standard English Conventions',
                    score: 10,
                    passage: '',
                    stem: 'Studying tree rings from ancient bristlecone pines, _______ can reconstruct rainfall patterns dating back more than four thousand years.',
                    options: [
                        { key: 'A', text: 'drought histories by climatologists' },
                        { key: 'B', text: 'climatologists' },
                        { key: 'C', text: 'the data collected by climatologists' },
                        { key: 'D', text: 'there are climatologists who' }
                    ],
                    answer: 'B',
                    explanation: '悬垂修饰语考点 (Dangling Modifier)：分词短语 "Studying tree rings..." 的逻辑主语必须是执行“研究”动作的人，即 climatologists。'
                }
            ]
        },
        zhongkao: {
            title: '九年级中考英语寒假专项 · 语法选择与语篇填空 01',
            category_sub: '中考核心语法 + 语篇填空',
            instructions: '贴合九年级中考英语命题规范，包含单项选择与首字母/语篇词形填空，交卷后自动判分并显示解析。',
            questions: [
                {
                    id: 'q1',
                    type: 'mcq',
                    tag: '中考 · 宾语从句',
                    score: 10,
                    passage: '',
                    stem: '— Could you tell me _______ the winter reading camp will start?\n— Next Monday morning at the school library.',
                    options: [
                        { key: 'A', text: 'when' },
                        { key: 'B', text: 'where' },
                        { key: 'C', text: 'how long' },
                        { key: 'D', text: 'whether' }
                    ],
                    answer: 'A',
                    explanation: '答句 "Next Monday morning" 回答的是时间，故宾语从句引导词应选 when。'
                },
                {
                    id: 'q2',
                    type: 'mcq',
                    tag: '中考 · 定语从句',
                    score: 10,
                    passage: '',
                    stem: 'The documentary _______ we watched in English class yesterday gave us a vivid look at Dunhuang.',
                    options: [
                        { key: 'A', text: 'who' },
                        { key: 'B', text: 'whose' },
                        { key: 'C', text: 'which' },
                        { key: 'D', text: 'where' }
                    ],
                    answer: 'C',
                    explanation: '先行词 The documentary 为物，从句 watched 缺少宾语，因此选关系代词 which（或 that）。'
                },
                {
                    id: 'q3',
                    type: 'fill',
                    tag: '中考 · 语篇词形填空',
                    score: 10,
                    passage: '',
                    stem: 'With the help of the online platform, students can check their answers _______ (immediate) after submitting their homework.',
                    options: [],
                    answer: 'immediately',
                    explanation: '修饰动词 check 应用副词形式 immediately（立即地）。'
                }
            ]
        }
    };

    const G9WinterModule = {
        loaded: false,
        state: {
            classes: [],
            tier_teachers: { 'S+1': '', 'S+2': '' },
            teachers: [],
            students: [],
            assignments: [],
            submissions: []
        },
        activeModule: 'accounts', // accounts | publish | student | teacher

        // Module 1 state
        parsedImportRows: [],
        studentSearch: '',
        studentClassFilter: 'all',
        studentTierFilter: 'all',
        editingTeacherId: null,

        // Module 2 state
        editingAssignmentId: null,
        draftQuestions: [],
        assignCategoryFilter: 'all',

        // Module 3 state (Student Portal Preview / Live Answering)
        activeStudentNo: '',
        activeAssignmentId: null,
        studentDeviceMode: 'desktop', // desktop | mobile
        studentAnswers: {},
        lastGradingResult: null,

        // Module 4 state (Teacher Dashboard)
        teacherScopeId: 'all', // 'all' or teacher id
        teacherClassFilter: 'all',
        teacherAssignFilter: 'all',
        inspectSubKey: null,

        esc(s) {
            return String(s ?? '')
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;');
        },

        normTier(raw) {
            const t = String(raw || '').trim().toUpperCase().replace(/＋/g, '+').replace(/班/g, '').replace(/[\(（][^\)）]*[\)）]/g, '').replace(/\s+/g, '');
            if (t === 'S+2' || t === 'SPLUS2' || t === 'S_PLUS_2' || t === 'S+2CLASS') return 'S+2';
            if (t === 'S+1' || t === 'SPLUS1' || t === 'S_PLUS_1' || t === 'S+1CLASS' || t === 'S+' || t === 'SPLUS' || t === 'S_PLUS') return 'S+1';
            if (t === 'H') return 'H';
            return 'S';
        },

        splitCombinedClassTier(rawClass, rawTier = '') {
            let cClean = String(rawClass || '').trim().replace(/[\(（][^\)）]*[\)）]\s*$/, '').trim();
            let tStr = String(rawTier || '').trim();
            const m = cClean.match(/^((?:G?9[-\s]?\d+|九[\(（]?\d+[\)）]?班?))\s+(S\s*[+＋]\s*[12]|S\s*[+＋]|H|S)$/i);
            if (m) {
                cClean = m[1].replace(/\s+/g, '').toUpperCase().replace(/^G9/, '9');
                if (!tStr) tStr = m[2];
            }
            const mNum = cClean.match(/^G?9[\s\-_]+(\d+)$/i);
            if (mNum) cClean = `9-${mNum[1]}`;
            return { class_name: cClean, tier: this.normTier(tStr) };
        },

        getTierTeacherName(tier) {
            const t = this.normTier(tier);
            const fromMap = this.state.tier_teachers && this.state.tier_teachers[t];
            if (fromMap) return String(fromMap).trim();
            const cls = (this.state.classes || []).find(c => String(c.name || '').trim().toUpperCase().replace(/＋/g, '+').replace(/\s+/g, '') === t);
            return cls && cls.teacher_username ? String(cls.teacher_username).trim() : '';
        },

        tierLabel(tier) {
            const t = this.normTier(tier);
            const tn = this.getTierTeacherName(t);
            return tn ? `${t}(${tn})` : t;
        },

        formatClassTier(className, tier) {
            const cn = String(className || '').trim();
            const tl = this.tierLabel(tier);
            return cn ? `${cn} ${tl}` : tl;
        },

        tierBadgeHtml(tier) {
            const t = this.normTier(tier);
            const cls = t === 'S+1' ? 'tier-sp' : (t === 'S+2' ? 'tier-sp2' : (t === 'H' ? 'tier-h' : 'tier-s'));
            return `<span class="g9-tier-badge ${cls}">${this.esc(this.tierLabel(t))}</span>`;
        },

        classTierBadgeHtml(className, tier) {
            const t = this.normTier(tier);
            const cls = t === 'S+1' ? 'tier-sp' : (t === 'S+2' ? 'tier-sp2' : (t === 'H' ? 'tier-h' : 'tier-s'));
            return `<span class="g9-tier-badge ${cls}">${this.esc(this.formatClassTier(className, t))}</span>`;
        },

        catBadgeHtml(cat) {
            const meta = CAT_MAP[cat] || { label: cat || 'Reading Practice', color: 'cat-reading' };
            return `<span class="g9-cat-badge ${meta.color}">${this.esc(meta.label)}</span>`;
        },

        fmtTime(ts) {
            if (!ts) return '—';
            const raw = String(ts).trim();
            const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw) ? raw.replace(' ', 'T') + 'Z' : raw;
            const dt = new Date(iso);
            if (Number.isNaN(dt.getTime())) return raw.slice(0, 16);
            const p = (n) => String(n).padStart(2, '0');
            return `${dt.getFullYear()}-${p(dt.getMonth() + 1)}-${p(dt.getDate())} ${p(dt.getHours())}:${p(dt.getMinutes())}`;
        },

        ensureSheetJS() {
            if (window.XLSX) return Promise.resolve(window.XLSX);
            return new Promise((resolve) => {
                const existing = document.querySelector('script[data-sheetjs="1"]');
                if (existing) {
                    existing.addEventListener('load', () => resolve(window.XLSX || null));
                    existing.addEventListener('error', () => resolve(null));
                    return;
                }
                const s = document.createElement('script');
                s.src = SHEETJS_CDN;
                s.async = true;
                s.setAttribute('data-sheetjs', '1');
                s.onload = () => resolve(window.XLSX || null);
                s.onerror = () => resolve(null);
                document.head.appendChild(s);
            });
        },

        applyState(res) {
            if (!res) return;
            this.state = {
                classes: Array.isArray(res.classes) ? res.classes : [],
                tier_teachers: (res.tier_teachers && typeof res.tier_teachers === 'object') ? res.tier_teachers : { 'S+1': '', 'S+2': '' },
                teachers: Array.isArray(res.teachers) ? res.teachers : [],
                students: Array.isArray(res.students) ? res.students : [],
                assignments: Array.isArray(res.assignments) ? res.assignments : [],
                submissions: Array.isArray(res.submissions) ? res.submissions : []
            };
            if (this.activeStudentNo && !this.state.students.some(s => s.student_no === this.activeStudentNo)) {
                this.activeStudentNo = '';
                this.activeAssignmentId = null;
            }
            if (!this.activeStudentNo && this.state.students.length > 0) {
                this.activeStudentNo = this.state.students[0].student_no;
            }
            this.renderAll();
        },

        async load(notify = false) {
            const root = document.getElementById('g9WinterRoot');
            if (!root || !window.API || !API.admin || !API.admin.g9) return;
            if (!this.loaded) {
                root.innerHTML = `<div class="content-card" style="text-align:center; padding:2.5rem; color:var(--text-muted);"><i class="fa-solid fa-spinner fa-spin"></i> 正在加载九年级英语寒假作业绝密平台...</div>`;
            }
            try {
                const res = await API.admin.g9.getState();
                this.loaded = true;
                this.applyState(res);
                if (notify) showToast('九年级寒假作业平台数据已刷新', 'success');
            } catch (err) {
                root.innerHTML = `<div class="content-card" style="text-align:center; padding:2rem; color:var(--danger);">加载九年级平台失败：${this.esc(err.message)}</div>`;
            }
        },

        studentMatchesAssignment(stu, asgn) {
            if (!stu || !asgn) return false;
            if (asgn.status === 'draft') return false;
            const mode = asgn.target_mode || 'all';
            if (mode === 'all') return true;
            if (mode === 'classes') {
                return Array.isArray(asgn.target_classes) && asgn.target_classes.map(Number).includes(Number(stu.class_id));
            }
            if (mode === 'tiers') {
                return Array.isArray(asgn.target_tiers) && asgn.target_tiers.map(t => this.normTier(t)).includes(this.normTier(stu.tier));
            }
            return true;
        },

        getSubmission(assignmentId, studentNo) {
            return this.state.submissions.find(
                s => Number(s.assignment_id) === Number(assignmentId) && String(s.student_no) === String(studentNo)
            ) || null;
        },

        renderAll() {
            const root = document.getElementById('g9WinterRoot');
            if (!root) return;

            const clsCount = this.state.classes.length;
            const tCount = this.state.teachers.length;
            const sCount = this.state.students.length;
            const tierCounts = { S: 0, 'S+1': 0, 'S+2': 0, H: 0 };
            for (const s of this.state.students) {
                const nt = this.normTier(s.tier);
                tierCounts[nt] = (tierCounts[nt] || 0) + 1;
            }
            const aCount = this.state.assignments.length;
            const subSubmitted = this.state.submissions.filter(s => s.status === 'submitted').length;

            root.innerHTML = `
                <div class="g9-secret-hero">
                    <div class="g9-secret-hero-left">
                        <div class="g9-kicker-row">
                            <span class="vac-secret-kicker"><i class="fa-solid fa-shield-halved"></i> SECRET BUILD · 绝密研发环境</span>
                            <span class="g9-owner-pill"><i class="fa-solid fa-user-lock"></i> 仅 Ms. Monica (xie) &amp; qpj 可见</span>
                        </div>
                        <h3 class="g9-hero-title">九年级英语寒假作业平台 · G9 Winter Homework Studio</h3>
                        <p class="g9-hero-desc">
                            全套四端闭环已就绪：Ms. Monica 账号与 Excel 导入 · 4 大题型分班/分层统一发布 · 学生学号手机/电脑答题自动判分 · 任课教师数据看板与 Excel 导出。当前完全隔离在管理员安全沙盒中，普通学生与教师不可见。
                        </p>
                    </div>
                    <div class="g9-hero-actions">
                        <button type="button" class="btn btn-sm vac-secret-btn" id="g9BtnRefresh">
                            <i class="fa-solid fa-rotate"></i> 刷新数据
                        </button>
                    </div>
                </div>

                <div class="g9-kpi-strip">
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">九年级班级</span>
                        <strong class="g9-kpi-val">${clsCount}</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">任课老师账号</span>
                        <strong class="g9-kpi-val">${tCount}</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">九年级学生（学号）</span>
                        <strong class="g9-kpi-val">${sCount}</strong>
                        <span class="g9-kpi-sub">S:${tierCounts.S} · S+1:${tierCounts['S+1']} · S+2:${tierCounts['S+2']} · H:${tierCounts.H}</span>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">已发布寒假作业</span>
                        <strong class="g9-kpi-val accent">${aCount}</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">已交卷自动判分</span>
                        <strong class="g9-kpi-val">${subSubmitted}</strong>
                    </div>
                </div>

                <div class="g9-module-nav" id="g9ModuleNav">
                    <button type="button" class="g9-mod-tab ${this.activeModule === 'accounts' ? 'active' : ''}" data-g9-mod="accounts">
                        <i class="fa-solid fa-users-gear"></i> ① 账号管理 · Ms. Monica
                    </button>
                    <button type="button" class="g9-mod-tab ${this.activeModule === 'publish' ? 'active' : ''}" data-g9-mod="publish">
                        <i class="fa-solid fa-file-circle-plus"></i> ② 统一发布作业 · 4大题型
                    </button>
                    <button type="button" class="g9-mod-tab ${this.activeModule === 'student' ? 'active' : ''}" data-g9-mod="student">
                        <i class="fa-solid fa-mobile-screen-button"></i> ③ 学生答题 · 手机/电脑
                    </button>
                    <button type="button" class="g9-mod-tab ${this.activeModule === 'teacher' ? 'active' : ''}" data-g9-mod="teacher">
                        <i class="fa-solid fa-chart-column"></i> ④ 教师查看 &amp; Excel导出
                    </button>
                </div>

                <div id="g9ModuleStage"></div>
            `;

            root.querySelector('#g9BtnRefresh')?.addEventListener('click', () => this.load(true));
            root.querySelectorAll('[data-g9-mod]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.activeModule = btn.getAttribute('data-g9-mod') || 'accounts';
                    this.renderAll();
                });
            });

            const stage = root.querySelector('#g9ModuleStage');
            if (this.activeModule === 'accounts') this.renderAccountsModule(stage);
            else if (this.activeModule === 'publish') this.renderPublishModule(stage);
            else if (this.activeModule === 'student') this.renderStudentModule(stage);
            else if (this.activeModule === 'teacher') this.renderTeacherModule(stage);
        },

        // =========================================================================
        // MODULE 1: ACCOUNT MANAGEMENT (Ms. Monica: Classes, Teachers, Excel Import)
        // =========================================================================
        renderAccountsModule(stage) {
            const sp1Teacher = this.getTierTeacherName('S+1');
            const sp2Teacher = this.getTierTeacherName('S+2');

            const clsChips = this.state.classes.length
                ? this.state.classes.map(c => {
                    const count = this.state.students.filter(s => Number(s.class_id) === Number(c.id)).length;
                    return `
                        <div class="g9-class-chip">
                            <div>
                                <strong>${this.esc(c.name)}</strong>
                                <span>${count} 人${c.teacher_username ? ' · 任课: ' + this.esc(c.teacher_username) : ' · 未填任课老师'}</span>
                            </div>
                            <div style="display:flex; gap:0.35rem;">
                                <button type="button" class="g9-icon-btn" data-g9-edit-cls-t="${c.id}" data-g9-cls-name="${this.esc(c.name)}" data-g9-cls-t="${this.esc(c.teacher_username || '')}" title="修改该班任课老师姓名"><i class="fa-solid fa-pen" style="font-size:0.72rem;"></i></button>
                                <button type="button" class="g9-icon-btn danger" data-g9-del-cls="${c.id}" title="删除班级">&times;</button>
                            </div>
                        </div>
                    `;
                }).join('')
                : `<div class="g9-empty-inline">暂未创建九年级班级（可直接新建、在上方填写 S+1 / S+2 任课老师，或导入 Excel 自动创建）。</div>`;

            const classCheckboxesHtml = this.state.classes.length
                ? this.state.classes.map(c => `
                    <label class="g9-check-pill">
                        <input type="checkbox" name="g9TeacherCls" value="${c.id}">
                        <span>${this.esc(c.name)}</span>
                    </label>
                `).join('')
                : `<span style="font-size:0.8rem; color:var(--text-muted);">请先在上方创建班级后再勾选分配</span>`;

            const teacherRowsHtml = this.state.teachers.length
                ? this.state.teachers.map(t => {
                    const isEditing = Number(this.editingTeacherId) === Number(t.id);
                    const clsPills = (t.assigned_class_names || []).length
                        ? t.assigned_class_names.map(n => `<span class="admin-class-pill">${this.esc(n)}</span>`).join(' ')
                        : `<span style="color:var(--text-muted); font-size:0.8rem;">未分配班级</span>`;
                    const assignEditor = isEditing ? `
                        <div class="g9-inline-edit-box">
                            <div class="g9-check-pills-wrap">
                                ${this.state.classes.map(c => `
                                    <label class="g9-check-pill">
                                        <input type="checkbox" data-edit-t-cls="${t.id}" value="${c.id}" ${(t.assigned_class_ids || []).includes(Number(c.id)) ? 'checked' : ''}>
                                        <span>${this.esc(c.name)}</span>
                                    </label>
                                `).join('')}
                            </div>
                            <div style="margin-top:0.5rem; display:flex; gap:0.45rem;">
                                <button type="button" class="btn btn-primary btn-sm" data-save-t-cls="${t.id}">保存分班</button>
                                <button type="button" class="btn btn-secondary btn-sm" data-cancel-t-cls="1">取消</button>
                            </div>
                        </div>
                    ` : '';
                    return `
                        <tr>
                            <td>
                                <strong>${this.esc(t.display_name || t.username)}</strong>
                                <div style="font-size:0.78rem; color:var(--text-muted);">账号：<code>${this.esc(t.username)}</code></div>
                            </td>
                            <td>${clsPills}${assignEditor}</td>
                            <td style="text-align:right; white-space:nowrap;">
                                <button type="button" class="btn btn-secondary btn-sm" data-edit-t="${t.id}">分配班级</button>
                                <button type="button" class="btn btn-secondary btn-sm" data-reset-t="${t.id}" data-reset-name="${this.esc(t.display_name || t.username)}">重置密码</button>
                                <button type="button" class="btn btn-secondary btn-sm g9-btn-danger-outline" data-del-t="${t.id}" data-del-name="${this.esc(t.username)}">删除</button>
                            </td>
                        </tr>
                    `;
                }).join('')
                : `<tr><td colspan="3" style="text-align:center; padding:1.5rem; color:var(--text-muted);">暂无九年级任课老师账号，请由 Ms. Monica 在左侧开设。</td></tr>`;

            // Filter students
            const q = this.studentSearch.trim().toLowerCase();
            const filteredStudents = this.state.students.filter(s => {
                if (this.studentClassFilter !== 'all' && String(s.class_id || '') !== String(this.studentClassFilter)) return false;
                if (this.studentTierFilter !== 'all' && this.normTier(s.tier) !== this.studentTierFilter) return false;
                if (q && !`${s.student_no} ${s.name} ${s.class_name}`.toLowerCase().includes(q)) return false;
                return true;
            });

            const stuRowsHtml = filteredStudents.length
                ? filteredStudents.map(s => `
                    <tr>
                        <td><code class="g9-sno-code">${this.esc(s.student_no)}</code></td>
                        <td>
                            <strong>${this.esc(s.name)}</strong>
                            <div style="margin-top:0.2rem;">${this.classTierBadgeHtml(s.class_name, s.tier)}</div>
                        </td>
                        <td>
                            <select class="form-input admin-inline-select" data-stu-cls="${this.esc(s.student_no)}" data-stu-tier="${this.normTier(s.tier)}">
                                <option value="">未分班</option>
                                ${this.state.classes.map(c => `<option value="${c.id}" ${Number(s.class_id) === Number(c.id) ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
                            </select>
                        </td>
                        <td>
                            <select class="form-input admin-inline-select" style="width:142px;" data-stu-tier-sel="${this.esc(s.student_no)}" data-stu-cid="${s.class_id || ''}">
                                ${['S', 'S+1', 'S+2', 'H'].map(tr => `<option value="${tr}" ${this.normTier(s.tier) === tr ? 'selected' : ''}>${this.esc(this.tierLabel(tr))}</option>`).join('')}
                            </select>
                        </td>
                        <td style="text-align:right;">
                            <button type="button" class="btn btn-secondary btn-sm" data-stu-preview="${this.esc(s.student_no)}">以该学号试做</button>
                            <button type="button" class="btn btn-secondary btn-sm g9-btn-danger-outline" data-stu-del="${this.esc(s.student_no)}">移除</button>
                        </td>
                    </tr>
                `).join('')
                : `<tr><td colspan="5" style="text-align:center; padding:1.8rem; color:var(--text-muted);">暂无符合条件的学生记录，可通过上方 Excel 批量导入。</td></tr>`;

            const previewBox = this.parsedImportRows.length ? `
                <div class="g9-import-preview">
                    <div class="g9-import-preview-head">
                        <strong><i class="fa-solid fa-table-list"></i> 已解析 ${this.parsedImportRows.length} 名学生（预览前 8 条）</strong>
                        <div style="display:flex; gap:0.5rem;">
                            <button type="button" class="btn btn-secondary btn-sm" id="g9BtnClearPreview">清空预览</button>
                            <button type="button" class="btn btn-primary btn-sm" id="g9BtnConfirmImport">
                                <i class="fa-solid fa-cloud-arrow-up"></i> 确认批量导入 (${this.parsedImportRows.length} 人)
                            </button>
                        </div>
                    </div>
                    <div class="table-responsive">
                        <table class="data-table">
                            <thead><tr><th>学号</th><th>姓名</th><th>行政班 + 分层显示</th></tr></thead>
                            <tbody>
                                ${this.parsedImportRows.slice(0, 8).map(r => `
                                    <tr>
                                        <td><code>${this.esc(r.student_no)}</code></td>
                                        <td>${this.esc(r.name)}</td>
                                        <td>${this.classTierBadgeHtml(r.class_name, r.tier)}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>
            ` : '';

            stage.innerHTML = `
                <div class="g9-two-col">
                    <!-- Left: Classes + Teacher Creation -->
                    <div class="g9-stack">
                        <div class="content-card">
                            <div class="card-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                                <h3><i class="fa-solid fa-school"></i> 星河湾九年级行政班（9-1 ~ 9-6）与 S+1 / S+2 任课老师</h3>
                                <button type="button" class="btn btn-secondary btn-sm" id="g9BtnSeedDefaultClasses">
                                    <i class="fa-solid fa-wand-magic-sparkles"></i> 一键初始化 9-1 ~ 9-6
                                </button>
                            </div>
                            <div class="g9-splus-setup-grid">
                                <div class="g9-splus-card">
                                    <div class="g9-splus-card-head">
                                        <span class="g9-tier-badge tier-sp">S+1</span>
                                        <span>由 Ms. Monica 填写教师</span>
                                    </div>
                                    <div class="g9-splus-input-row">
                                        <input type="text" id="g9InputSp1Teacher" class="form-input" value="${this.esc(sp1Teacher)}" placeholder="如：Mr. Wang（显示为 9-6 S+1(Mr. Wang)）" style="padding:0.38rem 0.6rem; font-size:0.84rem;">
                                        <button type="button" class="btn btn-primary btn-sm" data-save-tier-teacher="S+1">保存</button>
                                    </div>
                                </div>
                                <div class="g9-splus-card">
                                    <div class="g9-splus-card-head">
                                        <span class="g9-tier-badge tier-sp2">S+2</span>
                                        <span>由 Ms. Monica 填写教师</span>
                                    </div>
                                    <div class="g9-splus-input-row">
                                        <input type="text" id="g9InputSp2Teacher" class="form-input" value="${this.esc(sp2Teacher)}" placeholder="如：Ms. Lin（显示为 9-2 S+2(Ms. Lin)）" style="padding:0.38rem 0.6rem; font-size:0.84rem;">
                                        <button type="button" class="btn btn-primary btn-sm" data-save-tier-teacher="S+2">保存</button>
                                    </div>
                                </div>
                            </div>
                            <form id="g9FormCreateClass" class="g9-inline-form">
                                <input type="text" id="g9NewClassName" class="form-input" placeholder="新建行政班，如：9-1、9-2 ... 9-6" required maxlength="60">
                                <button type="submit" class="btn btn-primary btn-sm">新建班级</button>
                            </form>
                            <div class="g9-class-chips">${clsChips}</div>
                        </div>

                        <div class="content-card">
                            <div class="card-head">
                                <h3><i class="fa-solid fa-chalkboard-user"></i> Ms. Monica 开设任课老师账号</h3>
                            </div>
                            <form id="g9FormCreateTeacher" class="form-compact">
                                <div class="g9-form-row-2">
                                    <div class="field-group">
                                        <label>登录账号名</label>
                                        <input type="text" id="g9NewTUsername" class="form-input" placeholder="例如：ms_lin" required>
                                    </div>
                                    <div class="field-group">
                                        <label>老师姓名 / 称呼</label>
                                        <input type="text" id="g9NewTDisplay" class="form-input" placeholder="例如：Ms. Lin" required>
                                    </div>
                                </div>
                                <div class="field-group">
                                    <label>初始密码（至少 4 位）</label>
                                    <input type="password" id="g9NewTPassword" class="form-input" placeholder="由 Ms. Monica 设置初始密码" required>
                                </div>
                                <div class="field-group">
                                    <label>分配授课班级（可多选）</label>
                                    <div class="g9-check-pills-wrap">${classCheckboxesHtml}</div>
                                </div>
                                <button type="submit" class="btn btn-primary btn-block">开设任课老师账号并分配班级</button>
                            </form>
                        </div>
                    </div>

                    <!-- Right: Teachers Table + Excel Batch Student Import -->
                    <div class="g9-stack">
                        <div class="content-card lb-table-card">
                            <div class="admin-table-bar">
                                <strong>任课老师账号与授课班级（${this.state.teachers.length} 位）</strong>
                            </div>
                            <div class="table-responsive">
                                <table class="data-table lb-table">
                                    <thead>
                                        <tr>
                                            <th>教师信息</th>
                                            <th>负责班级</th>
                                            <th style="text-align:right;">管理操作</th>
                                        </tr>
                                    </thead>
                                    <tbody>${teacherRowsHtml}</tbody>
                                </table>
                            </div>
                        </div>

                        <div class="content-card">
                            <div class="card-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                                <h3><i class="fa-solid fa-file-excel"></i> Excel 批量导入九年级学生名单（学号登录）</h3>
                                <button type="button" class="btn btn-secondary btn-sm" id="g9BtnDownloadStuTpl">
                                    <i class="fa-solid fa-download"></i> 下载 Excel 模板
                                </button>
                            </div>
                            <div class="g9-upload-zone">
                                <input type="file" id="g9ExcelFileInput" accept=".xlsx,.xls,.csv,.tsv,.txt" style="display:none;">
                                <div class="g9-upload-actions">
                                    <button type="button" class="btn btn-primary btn-sm" id="g9BtnPickExcel">
                                        <i class="fa-solid fa-file-arrow-up"></i> 选择 Excel / CSV 文件 (.xlsx / .csv)
                                    </button>
                                    <span class="g9-upload-hint">支持 <code>.xlsx</code> / <code>.xls</code> / <code>.csv</code>；若表格中的班级尚未创建，系统将自动新建。</span>
                                </div>
                            </div>
                            <div class="g9-format-box">
                                <div class="g9-format-box-head">
                                    <strong><i class="fa-solid fa-table-columns"></i> 类型一：学生名单 Excel 导入格式说明（第 1 行为表头）</strong>
                                    <span style="font-size:0.75rem; color:var(--text-muted);">行政班 <code>9-1 ~ 9-6</code> + 层级 <code>S / S+1 / S+2 / H</code></span>
                                </div>
                                <div class="table-responsive">
                                    <table class="g9-format-table">
                                        <thead>
                                            <tr><th>学号 (必填)</th><th>姓名 (必填)</th><th>行政班 (9-1~9-6)</th><th>层级 (S/S+1/S+2/H)</th><th>系统合并显示效果</th></tr>
                                        </thead>
                                        <tbody>
                                            <tr><td>20260901</td><td>张明</td><td>9-6</td><td>S+1</td><td><code>${this.esc(this.formatClassTier('9-6', 'S+1'))}</code></td></tr>
                                            <tr><td>20260902</td><td>李思涵</td><td>9-2</td><td>S+2</td><td><code>${this.esc(this.formatClassTier('9-2', 'S+2'))}</code></td></tr>
                                            <tr><td>20260903</td><td>王宇辰</td><td>9-5</td><td>H</td><td><code>9-5 H</code></td></tr>
                                            <tr><td>20260904</td><td>陈佳怡</td><td>9-1</td><td>S</td><td><code>9-1 S</code></td></tr>
                                        </tbody>
                                    </table>
                                </div>
                                <p class="g9-format-note">
                                    • <strong>两种写法均自动识别：</strong>既可以分两列写（<code>9-6</code> | <code>S+1</code>），也可以直接合并写在「班级」一列（例如 <code>9-5 H</code>、<code>9-6 S+1(Mr. Wang)</code>），系统会自动拆分入库并按 <code>9-6 S+1(老师名)</code> 合并展示。
                                </p>
                            </div>
                            <details class="g9-paste-details">
                                <summary>或直接从 Excel 复制粘贴学生名单（支持分列或合并写，如：学号, 姓名, 9-6 S+1）</summary>
                                <textarea id="g9PasteStudentsText" class="form-textarea" rows="4" placeholder="20260901, 张明, 9-6, S+1&#10;20260902, 李思涵, 9-2, S+2&#10;20260903, 王宇辰, 9-5 H&#10;20260904, 陈佳怡, 9-1 S"></textarea>
                                <div style="margin-top:0.5rem; display:flex; justify-content:flex-end;">
                                    <button type="button" class="btn btn-secondary btn-sm" id="g9BtnParsePaste">解析粘贴名单</button>
                                </div>
                            </details>
                            ${previewBox}
                        </div>
                    </div>
                </div>

                <!-- Full Student Roster -->
                <div class="content-card lb-table-card" style="margin-top:1.15rem;">
                    <div class="admin-table-bar" style="flex-wrap:wrap; gap:0.65rem;">
                        <div class="admin-log-title-wrap">
                            <strong>九年级学生总花名册（学号登录 · 支持随时调整班级与 S / S+1 / S+2 / H 层级）</strong>
                            <span class="admin-log-count">${filteredStudents.length} / ${this.state.students.length} 人</span>
                        </div>
                        <div style="display:flex; gap:0.5rem; flex-wrap:wrap; align-items:center;">
                            <select id="g9FilterStuCls" class="form-input admin-inline-select">
                                <option value="all">全部班级</option>
                                ${this.state.classes.map(c => `<option value="${c.id}" ${String(this.studentClassFilter) === String(c.id) ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
                            </select>
                            <select id="g9FilterStuTier" class="form-input admin-inline-select" style="width:142px;">
                                <option value="all">全部层级</option>
                                ${['S', 'S+1', 'S+2', 'H'].map(tr => `<option value="${tr}" ${this.studentTierFilter === tr ? 'selected' : ''}>${this.esc(this.tierLabel(tr))}</option>`).join('')}
                            </select>
                            <input type="text" id="g9SearchStu" class="form-input" value="${this.esc(this.studentSearch)}" placeholder="按学号或姓名搜索..." style="width:200px; padding:0.38rem 0.65rem;">
                        </div>
                    </div>
                    <div class="table-responsive">
                        <table class="data-table lb-table">
                            <thead>
                                <tr>
                                    <th style="width:140px;">学号（登录账号）</th>
                                    <th>学生姓名</th>
                                    <th style="width:180px;">所属班级</th>
                                    <th style="width:130px;">分层等级</th>
                                    <th style="text-align:right; width:210px;">操作</th>
                                </tr>
                            </thead>
                            <tbody>${stuRowsHtml}</tbody>
                        </table>
                    </div>
                </div>
            `;

            this.bindAccountsEvents(stage);
        },

        bindAccountsEvents(stage) {
            stage.querySelector('#g9BtnSeedDefaultClasses')?.addEventListener('click', async () => {
                try {
                    const res = await API.admin.g9.seedDefaultClasses();
                    showToast(res.message || '9-1 ~ 9-6 行政班已初始化', 'success');
                    this.applyState(res);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });

            stage.querySelectorAll('[data-save-tier-teacher]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const tierName = btn.getAttribute('data-save-tier-teacher');
                    const inputId = tierName === 'S+1' ? '#g9InputSp1Teacher' : '#g9InputSp2Teacher';
                    const tname = (stage.querySelector(inputId)?.value || '').trim();
                    try {
                        const res = await API.admin.g9.setClassTeacherName(null, tierName, tname);
                        showToast(res.message || `已保存 ${tierName} 任课教师`, 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelectorAll('[data-g9-edit-cls-t]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const cid = Number(btn.getAttribute('data-g9-edit-cls-t'));
                    const cname = btn.getAttribute('data-g9-cls-name') || '';
                    const curT = btn.getAttribute('data-g9-cls-t') || '';
                    const nextT = prompt(`请填写「${cname}」的任课老师姓名（由 Ms. Monica 设置）：`, curT);
                    if (nextT === null) return;
                    try {
                        const res = await API.admin.g9.setClassTeacherName(cid, cname, nextT.trim());
                        showToast(res.message || '任课老师姓名已更新', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelector('#g9FormCreateClass')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const name = stage.querySelector('#g9NewClassName')?.value.trim();
                if (!name) return;
                try {
                    const res = await API.admin.g9.createClass(name);
                    showToast(res.message || '班级创建成功', 'success');
                    this.applyState(res);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });

            stage.querySelectorAll('[data-g9-del-cls]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const cid = Number(btn.getAttribute('data-g9-del-cls'));
                    if (!confirm('确定删除该九年级班级吗？（学生学号记录会保留并转为未分班）')) return;
                    try {
                        const res = await API.admin.g9.deleteClass(cid);
                        showToast(res.message || '已删除班级', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelector('#g9FormCreateTeacher')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                const username = stage.querySelector('#g9NewTUsername')?.value.trim();
                const display_name = stage.querySelector('#g9NewTDisplay')?.value.trim();
                const password = stage.querySelector('#g9NewTPassword')?.value.trim();
                const class_ids = Array.from(stage.querySelectorAll('input[name="g9TeacherCls"]:checked')).map(cb => Number(cb.value));
                try {
                    const res = await API.admin.g9.manageTeacher({ action: 'create', username, display_name, password, class_ids });
                    showToast(res.message || '教师账号已创建', 'success');
                    this.applyState(res);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            });

            stage.querySelectorAll('[data-edit-t]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const tid = Number(btn.getAttribute('data-edit-t'));
                    this.editingTeacherId = this.editingTeacherId === tid ? null : tid;
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-cancel-t-cls]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.editingTeacherId = null;
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-save-t-cls]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const tid = Number(btn.getAttribute('data-save-t-cls'));
                    const class_ids = Array.from(stage.querySelectorAll(`input[data-edit-t-cls="${tid}"]:checked`)).map(cb => Number(cb.value));
                    try {
                        const res = await API.admin.g9.manageTeacher({ action: 'assign_classes', teacher_id: tid, class_ids });
                        this.editingTeacherId = null;
                        showToast(res.message || '授课班级已更新', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelectorAll('[data-reset-t]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const tid = Number(btn.getAttribute('data-reset-t'));
                    const tname = btn.getAttribute('data-reset-name') || '';
                    const npw = prompt(`为任课老师「${tname}」设置新密码（至少 4 位）：`);
                    if (npw === null) return;
                    try {
                        const res = await API.admin.g9.manageTeacher({ action: 'reset_password', teacher_id: tid, new_password: npw.trim() });
                        showToast(res.message || '密码已重置', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelectorAll('[data-del-t]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const tid = Number(btn.getAttribute('data-del-t'));
                    const tname = btn.getAttribute('data-del-name') || '';
                    if (!confirm(`确定删除任课老师账号「${tname}」吗？`)) return;
                    try {
                        const res = await API.admin.g9.manageTeacher({ action: 'delete', teacher_id: tid });
                        showToast(res.message || '已删除', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            // Excel template download
            stage.querySelector('#g9BtnDownloadStuTpl')?.addEventListener('click', async () => {
                const sample = [
                    ['学号', '姓名', '班级', '层级'],
                    ['20260901', '张明', '9-6', 'S+1'],
                    ['20260902', '李思涵', '9-2', 'S+2'],
                    ['20260903', '王宇辰', '9-5', 'H'],
                    ['20260904', '陈佳怡', '9-1', 'S']
                ];
                const XLSX = await this.ensureSheetJS();
                if (XLSX) {
                    const wb = XLSX.utils.book_new();
                    const ws = XLSX.utils.aoa_to_sheet(sample);
                    ws['!cols'] = [{ wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }];
                    XLSX.utils.book_append_sheet(wb, ws, 'G9学生名单模板');
                    XLSX.writeFile(wb, 'G9_英语寒假作业_学生名单模板.xlsx');
                } else {
                    const csv = '\uFEFF' + sample.map(r => r.join(',')).join('\r\n');
                    this.triggerDownload(csv, 'G9_英语寒假作业_学生名单模板.csv', 'text/csv;charset=utf-8');
                }
                showToast('学生名单模板（9-1~9-6 + S/S+1/S+2/H）已开始下载', 'success');
            });

            const fileInput = stage.querySelector('#g9ExcelFileInput');
            stage.querySelector('#g9BtnPickExcel')?.addEventListener('click', () => fileInput?.click());
            fileInput?.addEventListener('change', async () => {
                const file = fileInput.files && fileInput.files[0];
                if (!file) return;
                await this.handleStudentFile(file);
                fileInput.value = '';
            });

            stage.querySelector('#g9BtnParsePaste')?.addEventListener('click', () => {
                const txt = stage.querySelector('#g9PasteStudentsText')?.value || '';
                const rows = this.parseDelimitedStudents(txt);
                if (!rows.length) {
                    showToast('未识别到有效学生行，请确保每行包含：学号, 姓名, 班级, 层级', 'warning');
                    return;
                }
                this.parsedImportRows = rows;
                showToast(`已解析 ${rows.length} 条学生记录，请确认导入`, 'success');
                this.renderAll();
            });

            stage.querySelector('#g9BtnClearPreview')?.addEventListener('click', () => {
                this.parsedImportRows = [];
                this.renderAll();
            });

            stage.querySelector('#g9BtnConfirmImport')?.addEventListener('click', async () => {
                if (!this.parsedImportRows.length) return;
                try {
                    const res = await API.admin.g9.importStudents(this.parsedImportRows);
                    this.parsedImportRows = [];
                    showToast(res.message || '批量导入成功', 'success');
                    this.applyState(res);
                } catch (err) {
                    showToast('导入失败：' + err.message, 'error');
                }
            });

            stage.querySelector('#g9FilterStuCls')?.addEventListener('change', (e) => {
                this.studentClassFilter = e.target.value;
                this.renderAll();
            });
            stage.querySelector('#g9FilterStuTier')?.addEventListener('change', (e) => {
                this.studentTierFilter = e.target.value;
                this.renderAll();
            });
            stage.querySelector('#g9SearchStu')?.addEventListener('input', (e) => {
                this.studentSearch = e.target.value;
                const pos = e.target.selectionStart;
                this.renderAll();
                const inp = document.querySelector('#g9SearchStu');
                if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
            });

            stage.querySelectorAll('[data-stu-cls]').forEach(sel => {
                sel.addEventListener('change', async () => {
                    const sno = sel.getAttribute('data-stu-cls');
                    const tier = sel.getAttribute('data-stu-tier');
                    const cid = sel.value ? Number(sel.value) : null;
                    try {
                        const res = await API.admin.g9.updateStudent(sno, cid, tier);
                        showToast('学生班级已更新', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelectorAll('[data-stu-tier-sel]').forEach(sel => {
                sel.addEventListener('change', async () => {
                    const sno = sel.getAttribute('data-stu-tier-sel');
                    const cid = sel.getAttribute('data-stu-cid') ? Number(sel.getAttribute('data-stu-cid')) : null;
                    try {
                        const res = await API.admin.g9.updateStudent(sno, cid, sel.value);
                        showToast('学生分层已更新为 ' + sel.value, 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });

            stage.querySelectorAll('[data-stu-preview]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.activeStudentNo = btn.getAttribute('data-stu-preview') || '';
                    this.activeAssignmentId = null;
                    this.lastGradingResult = null;
                    this.activeModule = 'student';
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-stu-del]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const sno = btn.getAttribute('data-stu-del');
                    if (!confirm(`确定从九年级名单移除学号 ${sno} 吗？`)) return;
                    try {
                        const res = await API.admin.g9.deleteStudent(sno);
                        showToast(res.message || '已移除', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });
        },

        async handleStudentFile(file) {
            const name = (file.name || '').toLowerCase();
            if (name.endsWith('.csv') || name.endsWith('.tsv') || name.endsWith('.txt')) {
                const txt = await file.text();
                const rows = this.parseDelimitedStudents(txt);
                if (!rows.length) {
                    showToast('文件中未解析到有效学生（需含学号和姓名）', 'warning');
                    return;
                }
                this.parsedImportRows = rows;
                showToast(`已从 ${file.name} 解析 ${rows.length} 名学生`, 'success');
                this.renderAll();
                return;
            }
            const XLSX = await this.ensureSheetJS();
            if (!XLSX) {
                showToast('无法加载 Excel 解析库，请先将表格另存为 .csv 文件或直接复制粘贴导入', 'warning');
                return;
            }
            try {
                const buf = await file.arrayBuffer();
                const wb = XLSX.read(buf, { type: 'array' });
                const firstSheet = wb.Sheets[wb.SheetNames[0]];
                const aoa = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: '' });
                const rows = this.mapMatrixToStudents(aoa);
                if (!rows.length) {
                    showToast('Excel 中未解析到有效学生行，请检查列头是否包含学号与姓名', 'warning');
                    return;
                }
                this.parsedImportRows = rows;
                showToast(`已从 Excel 解析 ${rows.length} 名学生，请核对后点击导入`, 'success');
                this.renderAll();
            } catch (err) {
                showToast('解析 Excel 失败：' + err.message, 'error');
            }
        },

        parseDelimitedStudents(text) {
            const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
            const aoa = lines.map(line => {
                if (line.includes('\t')) return line.split('\t').map(x => x.trim());
                if (line.includes('|')) return line.split('|').map(x => x.trim());
                return line.split(/[,，]/).map(x => x.trim());
            });
            return this.mapMatrixToStudents(aoa);
        },

        mapMatrixToStudents(aoa) {
            if (!Array.isArray(aoa) || !aoa.length) return [];
            const header = (aoa[0] || []).map(x => String(x || '').trim().toLowerCase());
            const findCol = (keys, fallback) => {
                const idx = header.findIndex(h => keys.some(k => h.includes(k)));
                return idx >= 0 ? idx : fallback;
            };
            const hasHeader = header.some(h => ['学号', 'student', 'id', '姓名', 'name'].some(k => h.includes(k)));
            const iSno = hasHeader ? findCol(['学号', 'student_no', 'student id', 'no', 'id'], 0) : 0;
            const iName = hasHeader ? findCol(['姓名', 'name', '学生'], 1) : 1;
            const iCls = hasHeader ? findCol(['班级', 'class', '班'], 2) : 2;
            const iTier = hasHeader ? findCol(['层级', '分层', 'tier', 'level', '组'], 3) : 3;

            const startIdx = hasHeader ? 1 : 0;
            const out = [];
            const seen = new Set();
            for (let i = startIdx; i < aoa.length; i++) {
                const r = aoa[i] || [];
                const sno = String(r[iSno] ?? '').trim();
                const sname = String(r[iName] ?? '').trim();
                const parsed = this.splitCombinedClassTier(r[iCls], r[iTier]);
                const cname = parsed.class_name;
                const tier = parsed.tier;
                if (!sno || !sname || seen.has(sno.toLowerCase())) continue;
                seen.add(sno.toLowerCase());
                out.push({ student_no: sno, name: sname, class_name: cname, tier });
            }
            return out;
        },

        // =========================================================================
        // MODULE 2: UNIFIED ASSIGNMENT PUBLISHING (4 Exam Types + Class / S / S+ / H)
        // =========================================================================
        renderPublishModule(stage) {
            const editingAsgn = this.editingAssignmentId
                ? this.state.assignments.find(a => Number(a.id) === Number(this.editingAssignmentId))
                : null;

            const formTitle = editingAsgn ? editingAsgn.title : '';
            const formCat = editingAsgn ? editingAsgn.category : 'reading_practice';
            const formCatSub = editingAsgn ? editingAsgn.category_sub : '';
            const formDue = editingAsgn ? editingAsgn.due_date : '';
            const formInstr = editingAsgn ? editingAsgn.instructions : '';
            const formMode = editingAsgn ? editingAsgn.target_mode : 'all';
            const formClasses = editingAsgn ? (editingAsgn.target_classes || []) : [];
            const formTiers = editingAsgn ? (editingAsgn.target_tiers || []).map(t => this.normTier(t)) : ['S', 'S+1', 'S+2', 'H'];

            if (!this.draftQuestions.length && editingAsgn && Array.isArray(editingAsgn.questions)) {
                this.draftQuestions = JSON.parse(JSON.stringify(editingAsgn.questions));
            }
            if (!this.draftQuestions.length) {
                this.draftQuestions = [this.blankQuestion(1)];
            }

            const qCardsHtml = this.draftQuestions.map((q, idx) => this.renderQuestionEditorCard(q, idx)).join('');

            const filteredAsgns = this.state.assignments.filter(a =>
                this.assignCategoryFilter === 'all' || a.category === this.assignCategoryFilter
            );

            const asgnListHtml = filteredAsgns.length
                ? filteredAsgns.map(a => {
                    const subCount = this.state.submissions.filter(s => Number(s.assignment_id) === Number(a.id) && s.status === 'submitted').length;
                    const targetLabel = a.target_mode === 'all'
                        ? '<span class="g9-target-pill">全部九年级</span>'
                        : a.target_mode === 'tiers'
                            ? (a.target_tiers || []).map(t => this.tierBadgeHtml(t)).join(' ')
                            : (a.target_classes || []).map(cid => {
                                const c = this.state.classes.find(x => Number(x.id) === Number(cid));
                                return `<span class="admin-class-pill">${this.esc(c ? c.name : '班级#' + cid)}</span>`;
                            }).join(' ');
                    return `
                        <div class="g9-asgn-item">
                            <div class="g9-asgn-item-top">
                                <div class="g9-asgn-tags">
                                    ${this.catBadgeHtml(a.category)}
                                    ${a.category_sub ? `<span class="g9-sub-pill">${this.esc(a.category_sub)}</span>` : ''}
                                    ${targetLabel}
                                </div>
                                <div class="g9-asgn-actions">
                                    <button type="button" class="btn btn-secondary btn-sm" data-asgn-try="${a.id}">试做</button>
                                    <button type="button" class="btn btn-secondary btn-sm" data-asgn-edit="${a.id}">编辑</button>
                                    <button type="button" class="btn btn-secondary btn-sm g9-btn-danger-outline" data-asgn-del="${a.id}">删除</button>
                                </div>
                            </div>
                            <h4 class="g9-asgn-title">${this.esc(a.title)}</h4>
                            <div class="g9-asgn-meta">
                                <span><i class="fa-regular fa-circle-question"></i> ${a.question_count} 题 · 总分 ${a.total_score} 分</span>
                                <span><i class="fa-regular fa-clock"></i> 截止：${this.esc(a.due_date || '待定')}</span>
                                <span><i class="fa-solid fa-check-double"></i> 已交卷：${subCount} 人</span>
                            </div>
                        </div>
                    `;
                }).join('')
                : `<div class="g9-empty-inline" style="padding:2rem;">暂无已发布的寒假作业。请在左侧填写题目或一键载入示范套卷进行发布。</div>`;

            stage.innerHTML = `
                <div class="g9-publish-layout">
                    <!-- Left: Assignment Publisher -->
                    <div class="content-card">
                        <div class="card-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                            <h3><i class="fa-solid fa-paper-plane"></i> ${editingAsgn ? '编辑已发布作业' : '统一上传题目并发布寒假作业'}</h3>
                            <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
                                <button type="button" class="btn btn-secondary btn-sm" id="g9BtnLoadSample">
                                    <i class="fa-solid fa-wand-magic-sparkles"></i> 填入当前题型示范题
                                </button>
                                ${editingAsgn ? `<button type="button" class="btn btn-secondary btn-sm" id="g9BtnCancelEditAsgn">新建空白作业</button>` : ''}
                            </div>
                        </div>

                        <form id="g9FormPublishAsgn" class="form-compact">
                            <div class="field-group">
                                <label>作业标题</label>
                                <input type="text" id="g9AsgnTitle" class="form-input" value="${this.esc(formTitle)}" placeholder="例如：寒假作业 Week 1 · SAT 词汇与阅读专项" required maxlength="150">
                            </div>

                            <div class="g9-form-row-2">
                                <div class="field-group">
                                    <label>题型板块（4 大核心题型）</label>
                                    <select id="g9AsgnCategory" class="form-input">
                                        ${CATEGORIES.map(c => `<option value="${c.id}" ${formCat === c.id ? 'selected' : ''}>${this.esc(c.label)}</option>`).join('')}
                                    </select>
                                </div>
                                <div class="field-group">
                                    <label>细分标签（选填，如：词汇/阅读/语用/完形）</label>
                                    <input type="text" id="g9AsgnCatSub" class="form-input" value="${this.esc(formCatSub)}" placeholder="例如：SAT 词汇 + 语用">
                                </div>
                            </div>

                            <div class="g9-form-row-2">
                                <div class="field-group">
                                    <label>分配对象模式</label>
                                    <select id="g9AsgnTargetMode" class="form-input">
                                        <option value="all" ${formMode === 'all' ? 'selected' : ''}>全部九年级学生</option>
                                        <option value="tiers" ${formMode === 'tiers' ? 'selected' : ''}>按层级分配（S / S+1 / S+2 / H）</option>
                                        <option value="classes" ${formMode === 'classes' ? 'selected' : ''}>按班级分配（多选班级）</option>
                                    </select>
                                </div>
                                <div class="field-group">
                                    <label>截止时间（选填）</label>
                                    <input type="text" id="g9AsgnDue" class="form-input" value="${this.esc(formDue)}" placeholder="例如：2027-02-15 20:00">
                                </div>
                            </div>

                            <div class="field-group" id="g9TargetTiersWrap" style="display:${formMode === 'tiers' ? 'block' : 'none'};">
                                <label>选择目标层级（S / S+1 / S+2 / H）</label>
                                <div class="g9-check-pills-wrap">
                                    ${['S', 'S+1', 'S+2', 'H'].map(t => `
                                        <label class="g9-check-pill">
                                            <input type="checkbox" name="g9TargetTier" value="${t}" ${formTiers.includes(t) ? 'checked' : ''}>
                                            <span>${this.esc(this.tierLabel(t))}</span>
                                        </label>
                                    `).join('')}
                                </div>
                            </div>

                            <div class="field-group" id="g9TargetClassesWrap" style="display:${formMode === 'classes' ? 'block' : 'none'};">
                                <label>选择目标班级</label>
                                <div class="g9-check-pills-wrap">
                                    ${this.state.classes.length
                                        ? this.state.classes.map(c => `
                                            <label class="g9-check-pill">
                                                <input type="checkbox" name="g9TargetClass" value="${c.id}" ${formClasses.includes(Number(c.id)) ? 'checked' : ''}>
                                                <span>${this.esc(c.name)}</span>
                                            </label>
                                        `).join('')
                                        : `<span style="font-size:0.8rem; color:var(--text-muted);">请先在「① 账号管理」中创建九年级班级</span>`
                                    }
                                </div>
                            </div>

                            <div class="field-group">
                                <label>作答要求与说明（选填）</label>
                                <textarea id="g9AsgnInstr" class="form-textarea" rows="2" placeholder="例如：建议用时 25 分钟，支持随时保存进度，交卷后自动批改并显示解析。">${this.esc(formInstr)}</textarea>
                            </div>

                            <div class="g9-q-section-head">
                                <strong>题目列表（当前 ${this.draftQuestions.length} 题）</strong>
                                <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
                                    <input type="file" id="g9QImportFile" accept=".xlsx,.xls,.csv,.json" style="display:none;">
                                    <button type="button" class="btn btn-secondary btn-sm" id="g9BtnDownloadQTpl">
                                        <i class="fa-solid fa-download"></i> 下载导题 Excel 模板
                                    </button>
                                    <button type="button" class="btn btn-secondary btn-sm" id="g9BtnImportQFile">
                                        <i class="fa-solid fa-file-import"></i> Excel / JSON 导题
                                    </button>
                                    <button type="button" class="btn btn-secondary btn-sm" id="g9BtnAddQ">
                                        <i class="fa-solid fa-plus"></i> 新增 1 题
                                    </button>
                                </div>
                            </div>

                            <div class="g9-format-box" style="margin-top:0; margin-bottom:0.85rem;">
                                <div class="g9-format-box-head">
                                    <strong><i class="fa-solid fa-file-excel"></i> 类型二：题目 Excel / JSON 批量导入格式说明</strong>
                                    <span style="font-size:0.75rem; color:var(--text-muted);">题型支持：<code>mcq</code>(单选) / <code>multi</code>(多选) / <code>fill</code>(填空) / <code>short</code>(简答)</span>
                                </div>
                                <div class="table-responsive">
                                    <table class="g9-format-table">
                                        <thead>
                                            <tr>
                                                <th>题型</th><th>阅读材料(选填)</th><th>题干(必填)</th><th>选项A</th><th>选项B</th><th>选项C</th><th>选项D</th><th>答案</th><th>分值</th><th>解析</th><th>考点标签</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            <tr>
                                                <td>mcq</td><td>(可放原文段落)</td><td>Which word fits best?</td><td>deliberate</td><td>arbitrary</td><td>negligent</td><td>redundant</td><td>A</td><td>10</td><td>上下文转折选A</td><td>SAT词汇</td>
                                            </tr>
                                            <tr>
                                                <td>fill</td><td>(可留空)</td><td>Check answers ___ (immediate).</td><td></td><td></td><td></td><td></td><td>immediately</td><td>10</td><td>修饰动词用副词</td><td>中考词形</td>
                                            </tr>
                                        </tbody>
                                    </table>
                                </div>
                                <p class="g9-format-note">
                                    • <code>multi</code> 多选题答案用英文逗号分隔（如 <code>A,C</code>）；<code>fill</code> 填空题若有多个等价答案可用 <code>|</code> 分隔（如 <code>colour|color</code>，自动忽略大小写）。
                                </p>
                                <details style="margin-top:0.4rem; font-size:0.76rem;">
                                    <summary style="cursor:pointer; color:#1f4b3c; font-weight:600;">查看 JSON 导题格式示例</summary>
                                    <pre class="g9-format-json">[
  {
    "type": "mcq",
    "passage": "Optional reading passage...",
    "stem": "Question stem text...",
    "options": [{"key":"A","text":"..."},{"key":"B","text":"..."},{"key":"C","text":"..."},{"key":"D","text":"..."}],
    "answer": "A",
    "score": 10,
    "explanation": "答案解析...",
    "tag": "SAT 词汇"
  }
]</pre>
                                </details>
                            </div>

                            <div id="g9QuestionsEditorList" class="g9-q-editor-list">${qCardsHtml}</div>

                            <div style="margin-top:1rem; display:flex; justify-content:flex-end; gap:0.6rem;">
                                <button type="submit" class="btn btn-primary">
                                    <i class="fa-solid fa-cloud-arrow-up"></i> ${editingAsgn ? '保存并更新作业' : '统一发布寒假作业'}
                                </button>
                            </div>
                        </form>
                    </div>

                    <!-- Right: Published Assignments -->
                    <div class="content-card">
                        <div class="card-head" style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:0.5rem;">
                            <h3><i class="fa-solid fa-layer-group"></i> 已发布作业库（${this.state.assignments.length}）</h3>
                            <select id="g9FilterAsgnCat" class="form-input admin-inline-select">
                                <option value="all">全部 4 大题型</option>
                                ${CATEGORIES.map(c => `<option value="${c.id}" ${this.assignCategoryFilter === c.id ? 'selected' : ''}>${this.esc(c.short)}</option>`).join('')}
                            </select>
                        </div>
                        <div class="g9-asgn-list">${asgnListHtml}</div>
                    </div>
                </div>
            `;

            this.bindPublishEvents(stage);
        },

        blankQuestion(num) {
            return {
                id: 'q' + num,
                type: 'mcq',
                tag: '',
                score: 10,
                passage: '',
                stem: '',
                options: [
                    { key: 'A', text: '' },
                    { key: 'B', text: '' },
                    { key: 'C', text: '' },
                    { key: 'D', text: '' }
                ],
                answer: 'A',
                explanation: ''
            };
        },

        renderQuestionEditorCard(q, idx) {
            const opts = Array.isArray(q.options) && q.options.length ? q.options : [
                { key: 'A', text: '' }, { key: 'B', text: '' }, { key: 'C', text: '' }, { key: 'D', text: '' }
            ];
            const showOpts = q.type === 'mcq' || q.type === 'multi';
            const ansVal = Array.isArray(q.answer) ? q.answer.join(',') : String(q.answer || '');
            return `
                <div class="g9-q-edit-card" data-q-idx="${idx}">
                    <div class="g9-q-edit-head">
                        <strong>第 ${idx + 1} 题</strong>
                        <div style="display:flex; gap:0.45rem; align-items:center; flex-wrap:wrap;">
                            <select class="form-input admin-inline-select" data-qf="type" style="width:115px;">
                                <option value="mcq" ${q.type === 'mcq' ? 'selected' : ''}>单选题 (自动判)</option>
                                <option value="multi" ${q.type === 'multi' ? 'selected' : ''}>多选题 (自动判)</option>
                                <option value="fill" ${q.type === 'fill' ? 'selected' : ''}>填空题 (自动判)</option>
                                <option value="short" ${q.type === 'short' ? 'selected' : ''}>简答题</option>
                            </select>
                            <input type="number" class="form-input admin-inline-select" data-qf="score" value="${q.score || 10}" min="1" max="100" style="width:74px;" title="分值">
                            <input type="text" class="form-input admin-inline-select" data-qf="tag" value="${this.esc(q.tag || '')}" placeholder="考点标签(选填)" style="width:140px;">
                            <button type="button" class="g9-icon-btn danger" data-q-remove="${idx}" title="删除此题">&times;</button>
                        </div>
                    </div>
                    <div class="field-group" style="margin-top:0.45rem;">
                        <textarea class="form-textarea" rows="2" data-qf="passage" placeholder="阅读材料 / 原文段落（选填，若本题独立可留空）">${this.esc(q.passage || '')}</textarea>
                    </div>
                    <div class="field-group">
                        <textarea class="form-textarea" rows="2" data-qf="stem" placeholder="题干内容（必填）">${this.esc(q.stem || '')}</textarea>
                    </div>
                    ${showOpts ? `
                        <div class="g9-opt-edit-grid">
                            ${['A', 'B', 'C', 'D'].map((k, oi) => {
                                const found = opts.find(o => o.key === k) || opts[oi] || { key: k, text: '' };
                                return `
                                    <div class="g9-opt-input-row">
                                        <span class="g9-opt-key">${k}</span>
                                        <input type="text" class="form-input" data-q-opt="${k}" value="${this.esc(found.text || '')}" placeholder="选项 ${k} 内容">
                                    </div>
                                `;
                            }).join('')}
                        </div>
                    ` : ''}
                    <div class="g9-form-row-2" style="margin-top:0.45rem;">
                        <div class="field-group">
                            <label>${q.type === 'fill' ? '标准答案（多答案用 | 分隔，忽略大小写）' : q.type === 'multi' ? '标准答案（如 A,C）' : '标准答案（如 A）'}</label>
                            <input type="text" class="form-input" data-qf="answer" value="${this.esc(ansVal)}" placeholder="${q.type === 'fill' ? '例如：immediately' : 'A'}">
                        </div>
                        <div class="field-group">
                            <label>答案解析（交卷后展示给学生）</label>
                            <input type="text" class="form-input" data-qf="explanation" value="${this.esc(q.explanation || '')}" placeholder="简明解析考点与解题思路">
                        </div>
                    </div>
                </div>
            `;
        },

        syncDraftQuestionsFromDom(stage) {
            const cards = stage.querySelectorAll('.g9-q-edit-card');
            if (!cards.length) return;
            const next = [];
            cards.forEach((card, i) => {
                const qtype = card.querySelector('[data-qf="type"]')?.value || 'mcq';
                const score = Number(card.querySelector('[data-qf="score"]')?.value || 10);
                const tag = card.querySelector('[data-qf="tag"]')?.value || '';
                const passage = card.querySelector('[data-qf="passage"]')?.value || '';
                const stem = card.querySelector('[data-qf="stem"]')?.value || '';
                const answerRaw = card.querySelector('[data-qf="answer"]')?.value || '';
                const explanation = card.querySelector('[data-qf="explanation"]')?.value || '';
                const opts = [];
                card.querySelectorAll('[data-q-opt]').forEach(inp => {
                    opts.push({ key: inp.getAttribute('data-q-opt'), text: inp.value || '' });
                });
                next.push({
                    id: 'q' + (i + 1),
                    type: qtype,
                    tag,
                    score: Number.isFinite(score) && score > 0 ? score : 10,
                    passage,
                    stem,
                    options: (qtype === 'mcq' || qtype === 'multi') ? opts : [],
                    answer: qtype === 'multi' ? answerRaw.split(/[,，;\s/]+/).map(x => x.trim().toUpperCase()).filter(Boolean) : answerRaw.trim(),
                    explanation
                });
            });
            this.draftQuestions = next;
        },

        bindPublishEvents(stage) {
            const modeSel = stage.querySelector('#g9AsgnTargetMode');
            modeSel?.addEventListener('change', () => {
                const v = modeSel.value;
                const tw = stage.querySelector('#g9TargetTiersWrap');
                const cw = stage.querySelector('#g9TargetClassesWrap');
                if (tw) tw.style.display = v === 'tiers' ? 'block' : 'none';
                if (cw) cw.style.display = v === 'classes' ? 'block' : 'none';
            });

            stage.querySelectorAll('[data-qf="type"]').forEach(sel => {
                sel.addEventListener('change', () => {
                    this.syncDraftQuestionsFromDom(stage);
                    this.renderAll();
                });
            });

            stage.querySelector('#g9BtnAddQ')?.addEventListener('click', () => {
                this.syncDraftQuestionsFromDom(stage);
                this.draftQuestions.push(this.blankQuestion(this.draftQuestions.length + 1));
                this.renderAll();
            });

            stage.querySelectorAll('[data-q-remove]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.syncDraftQuestionsFromDom(stage);
                    const idx = Number(btn.getAttribute('data-q-remove'));
                    this.draftQuestions.splice(idx, 1);
                    if (!this.draftQuestions.length) this.draftQuestions.push(this.blankQuestion(1));
                    this.renderAll();
                });
            });

            stage.querySelector('#g9BtnLoadSample')?.addEventListener('click', () => {
                const cat = stage.querySelector('#g9AsgnCategory')?.value || 'reading_practice';
                const tpl = SAMPLE_TEMPLATES[cat] || SAMPLE_TEMPLATES.reading_practice;
                this.editingAssignmentId = null;
                this.draftQuestions = JSON.parse(JSON.stringify(tpl.questions));
                this.renderAll();
                const setV = (id, v) => { const el = document.querySelector(id); if (el) el.value = v; };
                setV('#g9AsgnTitle', tpl.title);
                setV('#g9AsgnCategory', cat);
                setV('#g9AsgnCatSub', tpl.category_sub);
                setV('#g9AsgnInstr', tpl.instructions);
                showToast(`已载入「${CAT_MAP[cat]?.label || cat}」示范套卷，可直接修改或点击发布`, 'success');
            });

            stage.querySelector('#g9BtnCancelEditAsgn')?.addEventListener('click', () => {
                this.editingAssignmentId = null;
                this.draftQuestions = [this.blankQuestion(1)];
                this.renderAll();
            });

            // Download Question Excel template
            stage.querySelector('#g9BtnDownloadQTpl')?.addEventListener('click', async () => {
                const sample = [
                    ['题型', '阅读材料', '题干', '选项A', '选项B', '选项C', '选项D', '答案', '分值', '解析', '考点标签'],
                    ['mcq', 'Although early critics dismissed the ceramic bowls as careless mistakes, museum curators later praised those irregularities as _______ choices.', 'Which choice completes the text with the most logical and precise word?', 'deliberate', 'arbitrary', 'negligent', 'redundant', 'A', 10, '由 Although 引导转折，与 careless mistakes 相对，应选 deliberate（刻意为之的）。', 'SAT 词汇'],
                    ['multi', '', 'Which TWO sentences use semicolons correctly?', 'The bell rang; students stood up.', 'Although it rained; we walked.', 'She studied hard; therefore, she succeeded.', 'He bought apples; and pears.', 'A,C', 10, '分号连接两个独立分句，B 和 D 结构错误。', 'MAP 语用'],
                    ['fill', '', 'Students can check their answers _______ (immediate) after submitting.', '', '', '', '', 'immediately', 10, '修饰动词 check 需用副词 immediately。', '中考词形']
                ];
                const XLSX = await this.ensureSheetJS();
                if (XLSX) {
                    const wb = XLSX.utils.book_new();
                    const ws = XLSX.utils.aoa_to_sheet(sample);
                    ws['!cols'] = [{ wch: 10 }, { wch: 30 }, { wch: 34 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 16 }, { wch: 14 }, { wch: 8 }, { wch: 30 }, { wch: 14 }];
                    XLSX.utils.book_append_sheet(wb, ws, 'G9导题模板');
                    XLSX.writeFile(wb, 'G9_英语寒假作业_导题模板.xlsx');
                } else {
                    const csv = '\uFEFF' + sample.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\r\n');
                    this.triggerDownload(csv, 'G9_英语寒假作业_导题模板.csv', 'text/csv;charset=utf-8');
                }
                showToast('题目导入 Excel 模板已开始下载', 'success');
            });

            // Import questions from JSON / CSV / Excel
            const qFileInp = stage.querySelector('#g9QImportFile');
            stage.querySelector('#g9BtnImportQFile')?.addEventListener('click', () => qFileInp?.click());
            qFileInp?.addEventListener('change', async () => {
                const file = qFileInp.files && qFileInp.files[0];
                if (!file) return;
                await this.handleQuestionFileImport(file);
                qFileInp.value = '';
            });

            stage.querySelector('#g9FormPublishAsgn')?.addEventListener('submit', async (e) => {
                e.preventDefault();
                this.syncDraftQuestionsFromDom(stage);
                const title = stage.querySelector('#g9AsgnTitle')?.value.trim();
                const category = stage.querySelector('#g9AsgnCategory')?.value || 'reading_practice';
                const category_sub = stage.querySelector('#g9AsgnCatSub')?.value.trim() || '';
                const target_mode = stage.querySelector('#g9AsgnTargetMode')?.value || 'all';
                const due_date = stage.querySelector('#g9AsgnDue')?.value.trim() || '';
                const instructions = stage.querySelector('#g9AsgnInstr')?.value.trim() || '';
                const target_tiers = Array.from(stage.querySelectorAll('input[name="g9TargetTier"]:checked')).map(cb => cb.value);
                const target_classes = Array.from(stage.querySelectorAll('input[name="g9TargetClass"]:checked')).map(cb => Number(cb.value));

                const validQs = this.draftQuestions.filter(q => String(q.stem || '').trim().length > 0);
                if (!validQs.length) {
                    showToast('请至少填写 1 道有效题干', 'warning');
                    return;
                }
                if (target_mode === 'tiers' && !target_tiers.length) {
                    showToast('按层级分配时，请至少勾选 1 个层级（S / S+1 / S+2 / H）', 'warning');
                    return;
                }
                if (target_mode === 'classes' && !target_classes.length) {
                    showToast('按班级分配时，请至少勾选 1 个九年级班级', 'warning');
                    return;
                }

                try {
                    const res = await API.admin.g9.saveAssignment({
                        id: this.editingAssignmentId || undefined,
                        title,
                        category,
                        category_sub,
                        target_mode,
                        target_classes,
                        target_tiers,
                        due_date,
                        instructions,
                        questions: validQs,
                        status: 'published'
                    });
                    this.editingAssignmentId = null;
                    this.draftQuestions = [this.blankQuestion(1)];
                    showToast(res.message || '作业已发布', 'success');
                    this.applyState(res);
                } catch (err) {
                    showToast('发布失败：' + err.message, 'error');
                }
            });

            stage.querySelector('#g9FilterAsgnCat')?.addEventListener('change', (e) => {
                this.assignCategoryFilter = e.target.value;
                this.renderAll();
            });

            stage.querySelectorAll('[data-asgn-edit]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const aid = Number(btn.getAttribute('data-asgn-edit'));
                    const asgn = this.state.assignments.find(a => Number(a.id) === aid);
                    if (!asgn) return;
                    this.editingAssignmentId = aid;
                    this.draftQuestions = JSON.parse(JSON.stringify(asgn.questions || []));
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-asgn-try]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const aid = Number(btn.getAttribute('data-asgn-try'));
                    this.activeAssignmentId = aid;
                    this.loadStudentAnswersForActive();
                    this.activeModule = 'student';
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-asgn-del]').forEach(btn => {
                btn.addEventListener('click', async () => {
                    const aid = Number(btn.getAttribute('data-asgn-del'));
                    if (!confirm('确定删除该寒假作业及关联的提交记录吗？')) return;
                    try {
                        const res = await API.admin.g9.deleteAssignment(aid);
                        if (Number(this.editingAssignmentId) === aid) {
                            this.editingAssignmentId = null;
                            this.draftQuestions = [this.blankQuestion(1)];
                        }
                        showToast(res.message || '已删除', 'success');
                        this.applyState(res);
                    } catch (err) {
                        showToast(err.message, 'error');
                    }
                });
            });
        },

        async handleQuestionFileImport(file) {
            const lower = (file.name || '').toLowerCase();
            try {
                if (lower.endsWith('.json')) {
                    const parsed = JSON.parse(await file.text());
                    const arr = Array.isArray(parsed) ? parsed : (Array.isArray(parsed.questions) ? parsed.questions : []);
                    if (!arr.length) throw new Error('JSON 中未找到 questions 数组');
                    this.draftQuestions = arr.map((q, i) => ({
                        id: q.id || `q${i + 1}`,
                        type: q.type || 'mcq',
                        tag: q.tag || '',
                        score: Number(q.score || 10),
                        passage: q.passage || '',
                        stem: q.stem || '',
                        options: Array.isArray(q.options) ? q.options : [],
                        answer: q.answer || '',
                        explanation: q.explanation || ''
                    }));
                    showToast(`已从 JSON 导入 ${this.draftQuestions.length} 道题目`, 'success');
                    this.renderAll();
                    return;
                }
                const XLSX = await this.ensureSheetJS();
                let aoa = [];
                if (XLSX && (lower.endsWith('.xlsx') || lower.endsWith('.xls'))) {
                    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
                    aoa = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
                } else {
                    const lines = (await file.text()).replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
                    aoa = lines.map(l => l.split(l.includes('\t') ? '\t' : ',').map(x => x.trim()));
                }
                if (aoa.length < 2) throw new Error('表格至少需要 1 行表头 + 1 行题目');
                const hdr = aoa[0].map(x => String(x || '').trim().toLowerCase());
                const col = (exactKeys, subKeys, def) => {
                    const ex = hdr.findIndex(h => exactKeys.includes(h));
                    if (ex >= 0) return ex;
                    const sub = hdr.findIndex(h => subKeys.some(k => h.includes(k)));
                    return sub >= 0 ? sub : def;
                };
                const mapQType = (raw) => {
                    const t = String(raw || 'mcq').trim().toLowerCase();
                    if (t === 'multi' || t.includes('多选')) return 'multi';
                    if (t === 'fill' || t.includes('填空')) return 'fill';
                    if (t === 'short' || t.includes('简答') || t.includes('主观')) return 'short';
                    return 'mcq';
                };
                const iType = col(['题型', 'type'], ['题型', 'type'], 0);
                const iPassage = col(['阅读材料', '材料', 'passage'], ['材料', '阅读', 'passage'], 1);
                const iStem = col(['题干', 'stem', 'question'], ['题干', 'stem', 'question'], 2);
                const iOptA = col(['选项a', 'option a', 'option_a', 'a'], ['选项a', 'option a', 'option_a'], 3);
                const iOptB = col(['选项b', 'option b', 'option_b', 'b'], ['选项b', 'option b', 'option_b'], 4);
                const iOptC = col(['选项c', 'option c', 'option_c', 'c'], ['选项c', 'option c', 'option_c'], 5);
                const iOptD = col(['选项d', 'option d', 'option_d', 'd'], ['选项d', 'option d', 'option_d'], 6);
                const iAns = col(['答案', '标准答案', 'answer'], ['答案', 'answer'], 7);
                const iScore = col(['分值', 'score'], ['分值', 'score'], 8);
                const iExp = col(['解析', '答案解析', 'explanation'], ['解析', 'explanation'], 9);
                const iTag = col(['考点标签', '标签', '考点', 'tag'], ['标签', '考点', 'tag'], 10);

                const qs = [];
                for (let i = 1; i < aoa.length; i++) {
                    const r = aoa[i] || [];
                    const stem = String(r[iStem] ?? '').trim();
                    if (!stem) continue;
                    const qtype = mapQType(r[iType]);
                    const optA = String(r[iOptA] ?? '').trim();
                    const optB = String(r[iOptB] ?? '').trim();
                    const optC = String(r[iOptC] ?? '').trim();
                    const optD = String(r[iOptD] ?? '').trim();
                    const rawAns = String(r[iAns] ?? '').trim();
                    qs.push({
                        id: `q${qs.length + 1}`,
                        type: qtype,
                        passage: iPassage >= 0 ? String(r[iPassage] ?? '').trim() : '',
                        stem,
                        options: [
                            { key: 'A', text: optA }, { key: 'B', text: optB },
                            { key: 'C', text: optC }, { key: 'D', text: optD }
                        ].filter(o => o.text),
                        answer: qtype === 'multi'
                            ? rawAns.split(/[,，;\s/]+/).map(x => x.trim().toUpperCase()).filter(Boolean)
                            : rawAns,
                        score: Number(r[iScore] || 10) || 10,
                        explanation: String(r[iExp] ?? '').trim(),
                        tag: String(r[iTag] ?? '').trim()
                    });
                }
                if (!qs.length) throw new Error('未解析到有效题干');
                this.draftQuestions = qs;
                showToast(`已从表格导入 ${qs.length} 道题目`, 'success');
                this.renderAll();
            } catch (err) {
                showToast('导题失败：' + err.message, 'error');
            }
        },

        // =========================================================================
        // MODULE 3: STUDENT ANSWERING PORTAL (Student No. Login, Mobile/Desktop, Auto-Grade)
        // =========================================================================
        loadStudentAnswersForActive() {
            this.lastGradingResult = null;
            if (!this.activeAssignmentId || !this.activeStudentNo) {
                this.studentAnswers = {};
                return;
            }
            const sub = this.getSubmission(this.activeAssignmentId, this.activeStudentNo);
            this.studentAnswers = sub && sub.answers ? JSON.parse(JSON.stringify(sub.answers)) : {};
            if (sub && sub.status === 'submitted') {
                this.lastGradingResult = {
                    auto_score: sub.auto_score,
                    max_score: sub.max_score,
                    accuracy_pct: sub.accuracy_pct,
                    grading: sub.grading || []
                };
            }
        },

        renderStudentModule(stage) {
            const stu = this.state.students.find(s => s.student_no === this.activeStudentNo) || null;
            const visibleAsgns = stu
                ? this.state.assignments.filter(a => this.studentMatchesAssignment(stu, a))
                : [];

            const activeAsgn = this.activeAssignmentId
                ? this.state.assignments.find(a => Number(a.id) === Number(this.activeAssignmentId))
                : null;

            let innerContentHtml = '';
            if (!this.state.students.length) {
                innerContentHtml = `
                    <div class="g9-student-empty">
                        <i class="fa-solid fa-id-card"></i>
                        <h4>请先导入九年级学生名单</h4>
                        <p>前往「① 账号管理」通过 Excel 批量导入学生后，即可在此用任意学号登录并完整体验学生答题、进度保存与自动判分。</p>
                    </div>
                `;
            } else if (!stu) {
                innerContentHtml = `
                    <div class="g9-student-empty">
                        <i class="fa-solid fa-user-graduate"></i>
                        <h4>请输入九年级学号登录</h4>
                        <p>在上方输入或选择一个已导入的学生学号，即可查看系统按其班级与 S / S+1 / S+2 / H 层级精准分发的寒假作业。</p>
                    </div>
                `;
            } else if (!activeAsgn) {
                const cards = visibleAsgns.length
                    ? visibleAsgns.map(a => {
                        const sub = this.getSubmission(a.id, stu.student_no);
                        let statusBadge = '<span class="g9-sub-status todo">未开始</span>';
                        if (sub && sub.status === 'submitted') {
                            statusBadge = `<span class="g9-sub-status done">已交卷 · ${sub.auto_score}/${sub.max_score} 分 (${sub.accuracy_pct}%)</span>`;
                        } else if (sub && sub.status === 'in_progress') {
                            statusBadge = `<span class="g9-sub-status prog">答题中 · 已保存进度</span>`;
                        }
                        return `
                            <div class="g9-stu-asgn-card">
                                <div class="g9-stu-asgn-top">
                                    ${this.catBadgeHtml(a.category)}
                                    ${statusBadge}
                                </div>
                                <h4>${this.esc(a.title)}</h4>
                                <p class="g9-stu-asgn-meta">
                                    ${a.question_count} 题 · 总分 ${a.total_score} 分 · 截止：${this.esc(a.due_date || '寒假结束前')}
                                </p>
                                <button type="button" class="btn btn-primary btn-sm" data-stu-open-asgn="${a.id}">
                                    ${sub && sub.status === 'submitted' ? '查看判分与解析' : (sub ? '继续作答' : '开始作答')}
                                </button>
                            </div>
                        `;
                    }).join('')
                    : `<div class="g9-student-empty"><i class="fa-regular fa-folder-open"></i><h4>当前暂无分配给你的寒假作业</h4><p>前往「② 统一发布作业」为「${this.esc(stu.class_name || '全年级')}」或「${this.normTier(stu.tier)} 层级」发布作业即可在此显示。</p></div>`;

                innerContentHtml = `
                    <div class="g9-stu-header-card">
                        <div>
                            <span class="g9-stu-welcome">G9 WINTER STUDY PORTAL · 学号登录</span>
                            <h3>你好，${this.esc(stu.name)}</h3>
                            <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-top:0.35rem;">
                                <span class="admin-class-pill">学号 ${this.esc(stu.student_no)}</span>
                                ${this.classTierBadgeHtml(stu.class_name, stu.tier)}
                            </div>
                        </div>
                        <div class="g9-stu-progress-pill">
                            <span>我的寒假作业</span>
                            <strong>${visibleAsgns.filter(a => this.getSubmission(a.id, stu.student_no)?.status === 'submitted').length} / ${visibleAsgns.length} 已完成</strong>
                        </div>
                    </div>
                    <div class="g9-stu-asgn-grid">${cards}</div>
                `;
            } else {
                const sub = this.getSubmission(activeAsgn.id, stu.student_no);
                const isSubmitted = Boolean(this.lastGradingResult);
                const gradingMap = new Map((this.lastGradingResult?.grading || []).map(g => [String(g.qid), g]));
                const qs = Array.isArray(activeAsgn.questions) ? activeAsgn.questions : [];
                const answeredCount = qs.filter(q => {
                    const v = this.studentAnswers[q.id];
                    return Array.isArray(v) ? v.length > 0 : String(v || '').trim().length > 0;
                }).length;

                const resultBanner = isSubmitted ? `
                    <div class="g9-result-banner">
                        <div>
                            <span class="g9-result-kicker">AUTO-GRADED · 客观题自动判分结果</span>
                            <h3>${this.lastGradingResult.auto_score} / ${this.lastGradingResult.max_score} 分（正确率 ${this.lastGradingResult.accuracy_pct}%）</h3>
                            <p>已同步写入教师后台成绩单与错题统计，下方已为每道题展开标准答案与解析。</p>
                        </div>
                        <button type="button" class="btn btn-secondary btn-sm" id="g9BtnRedoExam">重新作答练习</button>
                    </div>
                ` : '';

                const questionsHtml = qs.map((q, idx) => {
                    const qid = String(q.id || `q${idx + 1}`);
                    const curVal = this.studentAnswers[qid];
                    const g = gradingMap.get(qid);
                    let inputHtml = '';
                    if (q.type === 'mcq') {
                        inputHtml = `<div class="g9-stu-opts">
                            ${(q.options || []).map(o => {
                                const selected = String(curVal || '').toUpperCase() === String(o.key).toUpperCase();
                                let stateCls = selected ? 'selected' : '';
                                if (g) {
                                    if (String(o.key).toUpperCase() === String(g.correct_ans).toUpperCase()) stateCls += ' correct';
                                    else if (selected && !g.is_correct) stateCls += ' wrong';
                                }
                                return `
                                    <button type="button" class="g9-stu-opt-btn ${stateCls}" data-ans-mcq="${this.esc(qid)}" data-ans-val="${this.esc(o.key)}" ${isSubmitted ? 'disabled' : ''}>
                                        <span class="g9-opt-letter">${this.esc(o.key)}</span>
                                        <span>${this.esc(o.text)}</span>
                                    </button>
                                `;
                            }).join('')}
                        </div>`;
                    } else if (q.type === 'multi') {
                        const selSet = new Set(Array.isArray(curVal) ? curVal : []);
                        inputHtml = `<div class="g9-stu-opts">
                            ${(q.options || []).map(o => {
                                const checked = selSet.has(String(o.key).toUpperCase());
                                return `
                                    <label class="g9-stu-opt-btn ${checked ? 'selected' : ''}">
                                        <input type="checkbox" data-ans-multi="${this.esc(qid)}" value="${this.esc(o.key)}" ${checked ? 'checked' : ''} ${isSubmitted ? 'disabled' : ''} style="margin-right:0.4rem;">
                                        <span class="g9-opt-letter">${this.esc(o.key)}</span>
                                        <span>${this.esc(o.text)}</span>
                                    </label>
                                `;
                            }).join('')}
                        </div>`;
                    } else {
                        inputHtml = `
                            <input type="text" class="form-input g9-stu-fill-input" data-ans-text="${this.esc(qid)}"
                                value="${this.esc(curVal || '')}" placeholder="请输入你的答案..." ${isSubmitted ? 'disabled' : ''}>
                        `;
                    }

                    const explanationHtml = g ? `
                        <div class="g9-explain-box ${g.is_correct ? 'ok' : 'bad'}">
                            <div class="g9-explain-head">
                                <strong>${g.is_correct ? '✓ 回答正确' : '✗ 回答有误'}（+${g.earned} / ${g.max} 分）</strong>
                                <span>你的答案：<b>${this.esc(g.student_ans || '未作答')}</b> · 标准答案：<b>${this.esc(g.correct_ans)}</b></span>
                            </div>
                            ${g.explanation ? `<p class="g9-explain-text"><i class="fa-regular fa-lightbulb"></i> 解析：${this.esc(g.explanation)}</p>` : ''}
                        </div>
                    ` : '';

                    return `
                        <div class="g9-stu-q-card">
                            <div class="g9-stu-q-head">
                                <span class="g9-q-num">Q${idx + 1}</span>
                                <span class="g9-q-meta">${q.type === 'mcq' ? '单选' : q.type === 'multi' ? '多选' : q.type === 'fill' ? '填空' : '简答'} · ${q.score} 分${q.tag ? ' · ' + this.esc(q.tag) : ''}</span>
                            </div>
                            ${q.passage ? `<div class="g9-stu-passage">${this.esc(q.passage)}</div>` : ''}
                            <div class="g9-stu-stem">${this.esc(q.stem)}</div>
                            ${inputHtml}
                            ${explanationHtml}
                        </div>
                    `;
                }).join('');

                innerContentHtml = `
                    <div class="g9-exam-topbar">
                        <button type="button" class="btn btn-secondary btn-sm" id="g9BtnBackAsgnList">
                            <i class="fa-solid fa-arrow-left"></i> 返回作业列表
                        </button>
                        <div class="g9-exam-prog">
                            <span>已答 <strong>${answeredCount} / ${qs.length}</strong> 题</span>
                            ${sub && sub.saved_at ? `<span style="color:var(--text-muted);">· 上次保存 ${this.fmtTime(sub.saved_at)}</span>` : ''}
                        </div>
                    </div>
                    <div class="g9-exam-title-block">
                        <div style="display:flex; gap:0.45rem; flex-wrap:wrap; margin-bottom:0.45rem;">
                            ${this.catBadgeHtml(activeAsgn.category)}
                            ${activeAsgn.category_sub ? `<span class="g9-sub-pill">${this.esc(activeAsgn.category_sub)}</span>` : ''}
                        </div>
                        <h3>${this.esc(activeAsgn.title)}</h3>
                        ${activeAsgn.instructions ? `<p>${this.esc(activeAsgn.instructions)}</p>` : ''}
                    </div>
                    ${resultBanner}
                    <div class="g9-stu-q-list">${questionsHtml}</div>
                    ${!isSubmitted ? `
                        <div class="g9-exam-footer-bar">
                            <button type="button" class="btn btn-secondary" id="g9BtnSaveProgress">
                                <i class="fa-regular fa-floppy-disk"></i> 保存进度（稍后继续）
                            </button>
                            <button type="button" class="btn btn-primary" id="g9BtnSubmitExam">
                                <i class="fa-solid fa-paper-plane"></i> 提交试卷并自动判分
                            </button>
                        </div>
                    ` : ''}
                `;
            }

            stage.innerHTML = `
                <div class="content-card g9-stu-toolbar">
                    <form id="g9FormStuLogin" class="g9-stu-login-bar">
                        <label><strong>学生学号登录：</strong></label>
                        <input type="text" id="g9StuLoginInput" class="form-input" value="${this.esc(this.activeStudentNo)}" placeholder="输入学号，如 20260901" style="width:170px;">
                        <button type="submit" class="btn btn-primary btn-sm">登录</button>
                        <select id="g9StuQuickSelect" class="form-input admin-inline-select" style="min-width:210px;">
                            <option value="">— 快速切换已导入学生 —</option>
                            ${this.state.students.map(s => `<option value="${this.esc(s.student_no)}" ${s.student_no === this.activeStudentNo ? 'selected' : ''}>${this.esc(s.student_no)} · ${this.esc(s.name)}（${this.esc(this.formatClassTier(s.class_name, s.tier))}）</option>`).join('')}
                        </select>
                    </form>
                    <div class="lb-sort-bar">
                        <button type="button" class="lb-sort-btn ${this.studentDeviceMode === 'desktop' ? 'active' : ''}" data-g9-dev="desktop">
                            <i class="fa-solid fa-desktop"></i> 电脑视图
                        </button>
                        <button type="button" class="lb-sort-btn ${this.studentDeviceMode === 'mobile' ? 'active' : ''}" data-g9-dev="mobile">
                            <i class="fa-solid fa-mobile-screen"></i> 手机视图
                        </button>
                    </div>
                </div>

                <div class="g9-device-stage ${this.studentDeviceMode === 'mobile' ? 'is-mobile' : ''}">
                    <div class="g9-device-frame">
                        ${innerContentHtml}
                    </div>
                </div>
            `;

            this.bindStudentEvents(stage, activeAsgn);
        },

        bindStudentEvents(stage, activeAsgn) {
            stage.querySelector('#g9FormStuLogin')?.addEventListener('submit', (e) => {
                e.preventDefault();
                const sno = stage.querySelector('#g9StuLoginInput')?.value.trim();
                const found = this.state.students.find(s => s.student_no.toLowerCase() === (sno || '').toLowerCase());
                if (!found) {
                    showToast('未在九年级名单中找到该学号，请核对或先导入名单', 'warning');
                    return;
                }
                this.activeStudentNo = found.student_no;
                this.activeAssignmentId = null;
                this.lastGradingResult = null;
                showToast(`已以学号 ${found.student_no}（${found.name}）登录`, 'success');
                this.renderAll();
            });

            stage.querySelector('#g9StuQuickSelect')?.addEventListener('change', (e) => {
                if (!e.target.value) return;
                this.activeStudentNo = e.target.value;
                this.activeAssignmentId = null;
                this.lastGradingResult = null;
                this.renderAll();
            });

            stage.querySelectorAll('[data-g9-dev]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.studentDeviceMode = btn.getAttribute('data-g9-dev') || 'desktop';
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-stu-open-asgn]').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.activeAssignmentId = Number(btn.getAttribute('data-stu-open-asgn'));
                    this.loadStudentAnswersForActive();
                    this.renderAll();
                });
            });

            stage.querySelector('#g9BtnBackAsgnList')?.addEventListener('click', () => {
                this.activeAssignmentId = null;
                this.lastGradingResult = null;
                this.renderAll();
            });

            stage.querySelector('#g9BtnRedoExam')?.addEventListener('click', () => {
                this.lastGradingResult = null;
                this.renderAll();
            });

            stage.querySelectorAll('[data-ans-mcq]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const qid = btn.getAttribute('data-ans-mcq');
                    const val = btn.getAttribute('data-ans-val');
                    this.studentAnswers[qid] = val;
                    this.renderAll();
                });
            });

            stage.querySelectorAll('[data-ans-multi]').forEach(cb => {
                cb.addEventListener('change', () => {
                    const qid = cb.getAttribute('data-ans-multi');
                    const checked = Array.from(stage.querySelectorAll(`[data-ans-multi="${qid}"]:checked`)).map(x => x.value);
                    this.studentAnswers[qid] = checked;
                });
            });

            stage.querySelectorAll('[data-ans-text]').forEach(inp => {
                inp.addEventListener('input', () => {
                    this.studentAnswers[inp.getAttribute('data-ans-text')] = inp.value;
                });
            });

            const doSave = async (submit) => {
                if (!activeAsgn || !this.activeStudentNo) return;
                try {
                    const res = await API.admin.g9.saveSubmission(activeAsgn.id, this.activeStudentNo, this.studentAnswers, submit);
                    if (submit) {
                        this.lastGradingResult = {
                            auto_score: res.auto_score,
                            max_score: res.max_score,
                            accuracy_pct: res.accuracy_pct,
                            grading: res.grading || []
                        };
                    }
                    showToast(res.message || (submit ? '已交卷并自动判分' : '进度已保存'), 'success');
                    this.applyState(res);
                } catch (err) {
                    showToast(err.message, 'error');
                }
            };

            stage.querySelector('#g9BtnSaveProgress')?.addEventListener('click', () => doSave(false));
            stage.querySelector('#g9BtnSubmitExam')?.addEventListener('click', () => {
                if (!confirm('确认交卷吗？系统将立即对客观题自动判分并显示答案解析。')) return;
                doSave(true);
            });
        },

        // =========================================================================
        // MODULE 4: TEACHER ANALYTICS DASHBOARD & EXCEL EXPORT
        // =========================================================================
        buildTeacherAnalytics() {
            const teacher = this.teacherScopeId !== 'all'
                ? this.state.teachers.find(t => String(t.id) === String(this.teacherScopeId))
                : null;
            const allowedClassIds = teacher ? (teacher.assigned_class_ids || []).map(Number) : null;

            const scopedClasses = this.state.classes.filter(c =>
                allowedClassIds === null || allowedClassIds.includes(Number(c.id))
            );

            let activeClsFilter = this.teacherClassFilter;
            if (activeClsFilter !== 'all' && !scopedClasses.some(c => String(c.id) === String(activeClsFilter))) {
                activeClsFilter = 'all';
            }

            const scopedStudents = this.state.students.filter(s => {
                if (allowedClassIds !== null && !allowedClassIds.includes(Number(s.class_id))) return false;
                if (activeClsFilter !== 'all' && String(s.class_id || '') !== String(activeClsFilter)) return false;
                return true;
            });

            const scopedAsgns = this.state.assignments.filter(a =>
                this.teacherAssignFilter === 'all' || String(a.id) === String(this.teacherAssignFilter)
            );

            const rows = [];
            let totalExpected = 0;
            let submittedCount = 0;
            let inProgCount = 0;
            let notStartedCount = 0;
            const submittedScores = [];

            // Mistake aggregation: key = `${aid}:${qid}`
            const mistakeMap = new Map();

            for (const asgn of scopedAsgns) {
                const qMap = new Map((asgn.questions || []).map(q => [String(q.id), q]));
                for (const stu of scopedStudents) {
                    if (!this.studentMatchesAssignment(stu, asgn)) continue;
                    totalExpected++;
                    const sub = this.getSubmission(asgn.id, stu.student_no);
                    const status = sub ? sub.status : 'not_started';
                    if (status === 'submitted') {
                        submittedCount++;
                        submittedScores.push(Number(sub.auto_score || 0));
                        for (const g of (sub.grading || [])) {
                            const key = `${asgn.id}:${g.qid}`;
                            if (!mistakeMap.has(key)) {
                                const qObj = qMap.get(String(g.qid)) || {};
                                mistakeMap.set(key, {
                                    assignment_title: asgn.title,
                                    category_label: asgn.category_label,
                                    qid: g.qid,
                                    tag: g.tag || qObj.tag || '',
                                    stem: qObj.stem || g.qid,
                                    correct_ans: g.correct_ans || '',
                                    attempts: 0,
                                    wrong: 0,
                                    wrongDist: {}
                                });
                            }
                            const rec = mistakeMap.get(key);
                            rec.attempts++;
                            if (!g.is_correct) {
                                rec.wrong++;
                                const wa = g.student_ans || '未作答';
                                rec.wrongDist[wa] = (rec.wrongDist[wa] || 0) + 1;
                            }
                        }
                    } else if (status === 'in_progress') {
                        inProgCount++;
                    } else {
                        notStartedCount++;
                    }

                    rows.push({
                        student_no: stu.student_no,
                        student_name: stu.name,
                        class_name: stu.class_name || '未分班',
                        tier: this.normTier(stu.tier),
                        assignment_id: asgn.id,
                        assignment_title: asgn.title,
                        category_label: asgn.category_label,
                        status,
                        auto_score: sub && status === 'submitted' ? sub.auto_score : null,
                        max_score: asgn.total_score,
                        accuracy_pct: sub && status === 'submitted' ? sub.accuracy_pct : null,
                        time_label: sub ? this.fmtTime(sub.submitted_at || sub.saved_at) : '—'
                    });
                }
            }

            const mistakes = Array.from(mistakeMap.values())
                .filter(m => m.attempts > 0)
                .map(m => ({
                    ...m,
                    error_rate: Math.round((m.wrong / m.attempts) * 100),
                    top_wrong: Object.entries(m.wrongDist).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k}(${v}人)`).join(' / ')
                }))
                .sort((a, b) => (b.error_rate - a.error_rate) || (b.wrong - a.wrong));

            const avgScore = submittedScores.length
                ? (submittedScores.reduce((a, b) => a + b, 0) / submittedScores.length).toFixed(1)
                : '—';
            const maxScoreVal = submittedScores.length ? Math.max(...submittedScores) : '—';
            const minScoreVal = submittedScores.length ? Math.min(...submittedScores) : '—';
            const completionPct = totalExpected > 0 ? Math.round((submittedCount / totalExpected) * 100) : 0;

            return {
                teacher,
                scopedClasses,
                rows,
                mistakes,
                kpi: { totalExpected, submittedCount, inProgCount, notStartedCount, completionPct, avgScore, maxScoreVal, minScoreVal }
            };
        },

        renderTeacherModule(stage) {
            const data = this.buildTeacherAnalytics();
            const { kpi, rows, mistakes, scopedClasses, teacher } = data;

            const rowsHtml = rows.length
                ? rows.map(r => {
                    const stBadge = r.status === 'submitted'
                        ? '<span class="g9-sub-status done">已交卷</span>'
                        : r.status === 'in_progress'
                            ? '<span class="g9-sub-status prog">答题中</span>'
                            : '<span class="g9-sub-status todo">未开始</span>';
                    return `
                        <tr>
                            <td><code>${this.esc(r.student_no)}</code></td>
                            <td><strong>${this.esc(r.student_name)}</strong></td>
                            <td colspan="2">${this.classTierBadgeHtml(r.class_name === '未分班' ? '' : r.class_name, r.tier)}</td>
                            <td>
                                <div>${this.esc(r.assignment_title)}</div>
                                <span style="font-size:0.75rem; color:var(--text-muted);">${this.esc(r.category_label)}</span>
                            </td>
                            <td>${stBadge}</td>
                            <td class="lb-num-head"><strong>${r.auto_score !== null ? `${r.auto_score} / ${r.max_score}` : '—'}</strong></td>
                            <td class="lb-num-head">${r.accuracy_pct !== null ? r.accuracy_pct + '%' : '—'}</td>
                            <td style="text-align:right; font-size:0.8rem; color:var(--text-muted);">${this.esc(r.time_label)}</td>
                        </tr>
                    `;
                }).join('')
                : `<tr><td colspan="9" style="text-align:center; padding:1.8rem; color:var(--text-muted);">当前筛选条件下暂无应交作业记录。</td></tr>`;

            const mistakesHtml = mistakes.length
                ? mistakes.map((m, idx) => `
                    <div class="g9-mistake-row">
                        <div class="g9-mistake-rank">#${idx + 1}</div>
                        <div class="g9-mistake-body">
                            <div class="g9-mistake-meta">
                                <span class="g9-sub-pill">${this.esc(m.assignment_title)}</span>
                                ${m.tag ? `<span class="admin-class-pill">${this.esc(m.tag)}</span>` : ''}
                                <span style="font-size:0.78rem; color:var(--text-muted);">标准答案：<b>${this.esc(m.correct_ans)}</b></span>
                            </div>
                            <div class="g9-mistake-stem">${this.esc(m.stem)}</div>
                            <div class="g9-mistake-bar-row">
                                <div class="g9-mistake-track"><div class="g9-mistake-fill" style="width:${m.error_rate}%;"></div></div>
                                <strong>错误率 ${m.error_rate}%（${m.wrong}/${m.attempts} 人）</strong>
                            </div>
                            ${m.top_wrong ? `<div style="font-size:0.78rem; color:var(--text-muted); margin-top:0.2rem;">高频错选：${this.esc(m.top_wrong)}</div>` : ''}
                        </div>
                    </div>
                `).join('')
                : `<div class="g9-empty-inline" style="padding:1.5rem;">暂无已交卷记录，学生提交作业后系统会自动汇总高频错题。</div>`;

            stage.innerHTML = `
                <div class="content-card g9-teacher-filter-bar">
                    <div class="g9-filter-controls">
                        <label>
                            <span>任课老师视角</span>
                            <select id="g9TeacherScopeSel" class="form-input admin-inline-select">
                                <option value="all" ${this.teacherScopeId === 'all' ? 'selected' : ''}>全部班级（Ms. Monica 总览）</option>
                                ${this.state.teachers.map(t => `<option value="${t.id}" ${String(this.teacherScopeId) === String(t.id) ? 'selected' : ''}>${this.esc(t.display_name || t.username)}（${(t.assigned_class_names || []).join(' / ') || '未分班'}）</option>`).join('')}
                            </select>
                        </label>
                        <label>
                            <span>班级筛选</span>
                            <select id="g9TeacherClassSel" class="form-input admin-inline-select">
                                <option value="all">${teacher ? '所教全部班级' : '全部九年级班级'}</option>
                                ${scopedClasses.map(c => `<option value="${c.id}" ${String(this.teacherClassFilter) === String(c.id) ? 'selected' : ''}>${this.esc(c.name)}</option>`).join('')}
                            </select>
                        </label>
                        <label>
                            <span>作业筛选</span>
                            <select id="g9TeacherAsgnSel" class="form-input admin-inline-select">
                                <option value="all">全部寒假作业</option>
                                ${this.state.assignments.map(a => `<option value="${a.id}" ${String(this.teacherAssignFilter) === String(a.id) ? 'selected' : ''}>${this.esc(a.title)}</option>`).join('')}
                            </select>
                        </label>
                    </div>
                    <button type="button" class="btn btn-primary btn-sm" id="g9BtnExportExcel">
                        <i class="fa-solid fa-file-excel"></i> 导出班级成绩与错题 Excel
                    </button>
                </div>

                <div class="g9-kpi-strip" style="margin-top:0.9rem;">
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">应交人次</span>
                        <strong class="g9-kpi-val">${kpi.totalExpected}</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">已交 / 答题中 / 未开始</span>
                        <strong class="g9-kpi-val" style="font-size:1.15rem;">${kpi.submittedCount} / ${kpi.inProgCount} / ${kpi.notStartedCount}</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">作业完成率</span>
                        <strong class="g9-kpi-val accent">${kpi.completionPct}%</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">客观题均分</span>
                        <strong class="g9-kpi-val">${kpi.avgScore}</strong>
                    </div>
                    <div class="g9-kpi-cell">
                        <span class="g9-kpi-label">最高分 / 最低分</span>
                        <strong class="g9-kpi-val" style="font-size:1.15rem;">${kpi.maxScoreVal} / ${kpi.minScoreVal}</strong>
                    </div>
                </div>

                <div class="content-card lb-table-card" style="margin-top:1rem;">
                    <div class="admin-table-bar">
                        <strong>所教班级完成情况与成绩明细（共 ${rows.length} 条）</strong>
                    </div>
                    <div class="table-responsive">
                        <table class="data-table lb-table">
                            <thead>
                                <tr>
                                    <th>学号</th>
                                    <th>姓名</th>
                                    <th colspan="2">班级与层级</th>
                                    <th>作业名称</th>
                                    <th>状态</th>
                                    <th class="lb-num-head">得分</th>
                                    <th class="lb-num-head">正确率</th>
                                    <th style="text-align:right;">提交/保存时间</th>
                                </tr>
                            </thead>
                            <tbody>${rowsHtml}</tbody>
                        </table>
                    </div>
                </div>

                <div class="content-card" style="margin-top:1rem;">
                    <div class="card-head">
                        <h3><i class="fa-solid fa-triangle-exclamation"></i> 班级高频错题统计（按错误率排序）</h3>
                    </div>
                    <div class="g9-mistake-list">${mistakesHtml}</div>
                </div>
            `;

            stage.querySelector('#g9TeacherScopeSel')?.addEventListener('change', (e) => {
                this.teacherScopeId = e.target.value;
                this.teacherClassFilter = 'all';
                this.renderAll();
            });
            stage.querySelector('#g9TeacherClassSel')?.addEventListener('change', (e) => {
                this.teacherClassFilter = e.target.value;
                this.renderAll();
            });
            stage.querySelector('#g9TeacherAsgnSel')?.addEventListener('change', (e) => {
                this.teacherAssignFilter = e.target.value;
                this.renderAll();
            });
            stage.querySelector('#g9BtnExportExcel')?.addEventListener('click', () => this.exportTeacherExcel(data));
        },

        async exportTeacherExcel(data) {
            const { rows, mistakes, teacher } = data;
            const scoreSheet = [
                ['学号', '姓名', '班级', '层级', '作业名称', '题型板块', '完成状态', '得分', '满分', '正确率(%)', '提交/保存时间'],
                ...rows.map(r => [
                    r.student_no,
                    r.student_name,
                    this.formatClassTier(r.class_name === '未分班' ? '' : r.class_name, r.tier),
                    this.tierLabel(r.tier),
                    r.assignment_title,
                    r.category_label,
                    r.status === 'submitted' ? '已交卷' : (r.status === 'in_progress' ? '答题中' : '未开始'),
                    r.auto_score !== null ? r.auto_score : '',
                    r.max_score,
                    r.accuracy_pct !== null ? r.accuracy_pct : '',
                    r.time_label
                ])
            ];
            const mistakeSheet = [
                ['排名', '作业名称', '题号', '考点标签', '题干', '标准答案', '作答人数', '错题人数', '错误率(%)', '高频错选分布'],
                ...mistakes.map((m, i) => [
                    i + 1,
                    m.assignment_title,
                    m.qid,
                    m.tag,
                    m.stem,
                    m.correct_ans,
                    m.attempts,
                    m.wrong,
                    m.error_rate,
                    m.top_wrong
                ])
            ];

            const tag = teacher ? (teacher.display_name || teacher.username) : '全年级';
            const stamp = new Date().toISOString().slice(0, 10);
            const XLSX = await this.ensureSheetJS();
            if (XLSX) {
                const wb = XLSX.utils.book_new();
                const ws1 = XLSX.utils.aoa_to_sheet(scoreSheet);
                const ws2 = XLSX.utils.aoa_to_sheet(mistakeSheet);
                XLSX.utils.book_append_sheet(wb, ws1, '班级成绩明细');
                XLSX.utils.book_append_sheet(wb, ws2, '高频错题统计');
                XLSX.writeFile(wb, `G9寒假作业统计_${tag}_${stamp}.xlsx`);
            } else {
                // Built-in UTF-8 Excel XML fallback (opens directly in Excel with 2 sheets)
                const xmlEsc = (v) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
                const buildSheetXml = (name, aoa) => `
                    <Worksheet ss:Name="${xmlEsc(name)}"><Table>
                        ${aoa.map(row => `<Row>${row.map(c => `<Cell><Data ss:Type="String">${xmlEsc(c)}</Data></Cell>`).join('')}</Row>`).join('')}
                    </Table></Worksheet>
                `;
                const xml = `<?xml version="1.0" encoding="UTF-8"?>
                    <?mso-application progid="Excel.Sheet"?>
                    <Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet">
                        ${buildSheetXml('班级成绩明细', scoreSheet)}
                        ${buildSheetXml('高频错题统计', mistakeSheet)}
                    </Workbook>`;
                this.triggerDownload(xml, `G9寒假作业统计_${tag}_${stamp}.xls`, 'application/vnd.ms-excel;charset=utf-8');
            }
            showToast('班级成绩与高频错题 Excel 已导出！', 'success');
        },

        triggerDownload(content, filename, mime) {
            const blob = new Blob([content], { type: mime });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }
    };

    window.G9WinterModule = G9WinterModule;
})();
