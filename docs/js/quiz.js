// Quiz Engine, Error Review, Narrative Story & Adaptive Challenge

const QuizModule = {
    currentListId: null,
    currentMode: 'unit', // 'unit' | 'selftest'
    selfTestLists: [],
    selfTestSelectedIds: new Set(),
    selfTestCountMode: '20', // numeric string or 'all'
    lastSelfTestConfig: null,
    currentRound: 1,
    questions: [],
    currentIndex: 0,
    roundMistakes: [],
    isAnswering: false,
    autoNextTimer: null,
    currentStoryText: '',
    currentStoryEnglish: '',
    currentStoryWords: [],
    isGeneratingAiStory: false,

    init() {
        this.bindEvents();
    },

    bindEvents() {
        // Mode Switch: Single Unit vs Self-Test
        const modeBtns = document.querySelectorAll('#quizModeSwitch .quiz-mode-btn');
        modeBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const mode = btn.getAttribute('data-quiz-mode') || 'unit';
                this.setStartMode(mode);
            });
        });

        // Self-Test Quick Pool Actions
        const btnStAll = document.getElementById('btnStSelectAll');
        if (btnStAll) {
            btnStAll.addEventListener('click', () => {
                this.selfTestSelectedIds = new Set(this.selfTestLists.filter(l => (l.word_count || 0) > 0).map(l => Number(l.id)));
                this.renderSelfTestPool();
            });
        }
        const btnStPackets = document.getElementById('btnStSelectPackets');
        if (btnStPackets) {
            btnStPackets.addEventListener('click', () => {
                this.selfTestSelectedIds = new Set(
                    this.selfTestLists
                        .filter(l => /packet\s*[1-4]/i.test(l.name || '') && (l.word_count || 0) > 0)
                        .map(l => Number(l.id))
                );
                this.renderSelfTestPool();
            });
        }
        const btnStClear = document.getElementById('btnStClearPool');
        if (btnStClear) {
            btnStClear.addEventListener('click', () => {
                this.selfTestSelectedIds.clear();
                this.renderSelfTestPool();
            });
        }

        // Self-Test Question Count Presets & Custom Numeric Input
        const countInput = document.getElementById('selfTestCountInput');
        const presetBtns = document.querySelectorAll('#selfTestCountPresets .st-count-pill');
        presetBtns.forEach(btn => {
            btn.addEventListener('click', () => {
                const val = btn.getAttribute('data-st-count') || '20';
                this.selfTestCountMode = val;
                presetBtns.forEach(b => b.classList.toggle('active', b === btn));
                if (countInput && val !== 'all') {
                    countInput.value = val;
                }
                this.updateSelfTestSummary();
            });
        });
        if (countInput) {
            countInput.addEventListener('input', () => {
                const raw = parseInt(countInput.value, 10);
                this.selfTestCountMode = Number.isFinite(raw) && raw > 0 ? String(raw) : '1';
                presetBtns.forEach(b => b.classList.toggle('active', b.getAttribute('data-st-count') === this.selfTestCountMode));
                this.updateSelfTestSummary();
            });
        }

        // Launch Self-Test
        const btnLaunchSelfTest = document.getElementById('btnLaunchSelfTest');
        if (btnLaunchSelfTest) {
            btnLaunchSelfTest.addEventListener('click', () => {
                this.startSelfTest();
            });
        }

        // Exit Arena back to Start/Self-Test Panel
        const btnExitArena = document.getElementById('btnQuizExitToStart');
        if (btnExitArena) {
            btnExitArena.addEventListener('click', () => {
                if (this.autoNextTimer) {
                    clearTimeout(this.autoNextTimer);
                    this.autoNextTimer = null;
                }
                this.clearActiveQuizState();
                document.getElementById('quizArena').style.display = 'none';
                document.getElementById('quizResultCard').style.display = 'none';
                document.getElementById('quizStartCard').style.display = 'block';
            });
        }

        // Self-Test Result Actions
        const btnStAgain = document.getElementById('btnSelfTestAgain');
        if (btnStAgain) {
            btnStAgain.addEventListener('click', () => {
                this.startSelfTest(this.lastSelfTestConfig);
            });
        }
        const btnStBackConfig = document.getElementById('btnSelfTestBackConfig');
        if (btnStBackConfig) {
            btnStBackConfig.addEventListener('click', () => {
                document.getElementById('quizResultCard').style.display = 'none';
                document.getElementById('quizArena').style.display = 'none';
                document.getElementById('quizStartCard').style.display = 'block';
                this.setStartMode('selftest');
            });
        }

        // Launch Quiz
        const btnLaunch = document.getElementById('btnLaunchQuiz');
        if (btnLaunch) {
            btnLaunch.addEventListener('click', () => {
                const listSelect = document.getElementById('quizListSelect');
                const listId = listSelect ? parseInt(listSelect.value) : null;
                if (!listId) {
                    showToast('请先选择一个训练单元', 'warning');
                    return;
                }
                this.startRound1(listId);
            });
        }

        // Toggle Chinese hint button
        const btnToggle = document.getElementById('btnToggleCnHint');
        if (btnToggle) {
            btnToggle.addEventListener('click', () => {
                const cnBox = document.getElementById('qScenarioCn');
                const btnText = document.getElementById('hintBtnText');
                if (!cnBox) return;
                if (cnBox.style.display === 'none') {
                    cnBox.style.display = 'block';
                    if (btnText) btnText.textContent = '隐藏中文提示';
                } else {
                    cnBox.style.display = 'none';
                    if (btnText) btnText.textContent = '查看中文情境提示 (已屏蔽答案)';
                }
            });
        }

        // Next Question button in feedback banner
        const btnNext = document.getElementById('btnNextQuestion');
        if (btnNext) {
            btnNext.addEventListener('click', () => {
                this.nextQuestion();
            });
        }

        // Enter Penalty Round (Rounds > 1)
        const btnPenaltyRound = document.getElementById('btnEnterPenaltyRound');
        if (btnPenaltyRound) {
            btnPenaltyRound.addEventListener('click', () => {
                this.startPenaltyNextRound();
            });
        }

        // Victory screen action
        const btnBackVocab = document.getElementById('btnBackToVocab');
        if (btnBackVocab) {
            btnBackVocab.addEventListener('click', () => {
                const vocabBtn = document.querySelector('.segment-btn[data-tab="vocab"]');
                if (vocabBtn) vocabBtn.click();
            });
        }

        // Story actions: Theme Switch, Browser Local AI, Speak & Copy
        const themeSel = document.getElementById('storyThemeSelect');
        if (themeSel) {
            themeSel.addEventListener('change', () => {
                this.regenerateCuratedStory(themeSel.value);
            });
        }

        const btnAi = document.getElementById('btnAiStory');
        if (btnAi) {
            btnAi.addEventListener('click', () => {
                this.runLocalAiStory();
            });
        }

        const btnSpeak = document.getElementById('btnSpeakStory');
        if (btnSpeak) {
            btnSpeak.addEventListener('click', () => {
                this.speakStory();
            });
        }

        const btnStop = document.getElementById('btnStopStory');
        if (btnStop) {
            btnStop.addEventListener('click', () => {
                if (window.StorySpeech) StorySpeech.stop();
            });
        }

        const btnCopy = document.getElementById('btnCopyStory');
        if (btnCopy) {
            btnCopy.addEventListener('click', () => {
                if (this.currentStoryText) {
                    navigator.clipboard.writeText(this.currentStoryText)
                        .then(() => showToast('故事全文已复制到剪贴板', 'success'))
                        .catch(() => showToast('复制失败，请手动选择复制', 'warning'));
                }
            });
        }
    },

    setStartMode(mode = 'unit') {
        const valid = ['unit', 'selftest', 'flashcards', 'games'].includes(mode) ? mode : 'unit';
        document.querySelectorAll('#quizModeSwitch .quiz-mode-btn').forEach(btn => {
            btn.classList.toggle('active', btn.getAttribute('data-quiz-mode') === valid);
        });
        const unitPanel = document.getElementById('quizUnitModePanel');
        const stPanel = document.getElementById('quizSelfTestPanel');
        const fcPanel = document.getElementById('quizFlashcardsPanel');
        const gmPanel = document.getElementById('quizGamesPanel');
        if (unitPanel) unitPanel.style.display = valid === 'unit' ? 'block' : 'none';
        if (stPanel) stPanel.style.display = valid === 'selftest' ? 'block' : 'none';
        if (fcPanel) fcPanel.style.display = valid === 'flashcards' ? 'block' : 'none';
        if (gmPanel) gmPanel.style.display = valid === 'games' ? 'block' : 'none';

        if (valid !== 'games' && window.VocabGamesModule) {
            VocabGamesModule.stopAllGames();
        }
        if (valid === 'selftest') {
            this.renderSelfTestPool();
        } else if (valid === 'flashcards' && window.VocabGamesModule) {
            VocabGamesModule.startFlashcards();
        } else if (valid === 'games' && window.VocabGamesModule) {
            VocabGamesModule.showGameLobby();
        }
    },

    syncSelfTestLists(lists, preferredId = null) {
        this.selfTestLists = Array.isArray(lists) ? lists : [];
        if (window.VocabGamesModule && typeof VocabGamesModule.syncLists === 'function') {
            VocabGamesModule.syncLists(this.selfTestLists, preferredId);
        }
        const validIds = new Set(this.selfTestLists.map(l => Number(l.id)));
        // Drop deleted IDs
        this.selfTestSelectedIds = new Set(
            Array.from(this.selfTestSelectedIds).filter(id => validIds.has(id))
        );
        // Default initial selection: Packet 4 if present, else preferredId / first non-empty list
        if (this.selfTestSelectedIds.size === 0 && this.selfTestLists.length > 0) {
            const p4 = this.selfTestLists.find(l => /packet\s*4/i.test(l.name || '') && (l.word_count || 0) > 0);
            if (p4) {
                this.selfTestSelectedIds.add(Number(p4.id));
            } else if (preferredId && validIds.has(Number(preferredId))) {
                this.selfTestSelectedIds.add(Number(preferredId));
            } else {
                const firstNonEmpty = this.selfTestLists.find(l => (l.word_count || 0) > 0) || this.selfTestLists[0];
                if (firstNonEmpty) this.selfTestSelectedIds.add(Number(firstNonEmpty.id));
            }
        }
        this.renderSelfTestPool();
    },

    renderSelfTestPool() {
        const grid = document.getElementById('selfTestPoolGrid');
        if (!grid) return;
        if (!this.selfTestLists.length) {
            grid.innerHTML = '<div style="font-size:0.84rem; color:var(--text-muted); padding:0.5rem 0;">暂无可用词库，请先在「词汇库」中录入单词。</div>';
            this.updateSelfTestSummary();
            return;
        }
        grid.innerHTML = this.selfTestLists.map(l => {
            const lid = Number(l.id);
            const selected = this.selfTestSelectedIds.has(lid);
            const wc = l.word_count || 0;
            return `
                <button type="button" class="st-pool-chip ${selected ? 'selected' : ''}" data-st-lid="${lid}" title="${escapeHtml(l.name)}">
                    <span class="st-pool-chip-left">
                        <span class="st-pool-check"><i class="fa-solid fa-check"></i></span>
                        <span class="st-pool-name">${escapeHtml(l.name)}</span>
                    </span>
                    <span class="st-pool-count">${wc} 词</span>
                </button>
            `;
        }).join('');

        grid.querySelectorAll('[data-st-lid]').forEach(btn => {
            btn.addEventListener('click', () => {
                const lid = Number(btn.getAttribute('data-st-lid'));
                if (this.selfTestSelectedIds.has(lid)) this.selfTestSelectedIds.delete(lid);
                else this.selfTestSelectedIds.add(lid);
                this.renderSelfTestPool();
            });
        });

        this.updateSelfTestSummary();
    },

    updateSelfTestSummary() {
        const summaryEl = document.getElementById('selfTestPoolSummary');
        const launchBtn = document.getElementById('btnLaunchSelfTest');
        const selectedLists = this.selfTestLists.filter(l => this.selfTestSelectedIds.has(Number(l.id)));
        const rawTotal = selectedLists.reduce((acc, l) => acc + (Number(l.word_count) || 0), 0);
        const countInput = document.getElementById('selfTestCountInput');

        let requestedLabel = '全部';
        if (this.selfTestCountMode !== 'all') {
            const n = Math.max(1, parseInt(countInput ? countInput.value : this.selfTestCountMode, 10) || 20);
            const effective = rawTotal > 0 ? Math.min(n, rawTotal) : n;
            requestedLabel = rawTotal > 0 && n > rawTotal ? `${effective} 题（已按词池上限调整）` : `${effective} 题`;
        } else if (rawTotal > 0) {
            requestedLabel = `全部 ${rawTotal} 词`;
        }

        if (summaryEl) {
            summaryEl.textContent = selectedLists.length
                ? `已选 ${selectedLists.length} 个单元 · 词池约 ${rawTotal} 词`
                : '请至少勾选 1 个词库单元';
        }
        if (launchBtn) {
            launchBtn.disabled = selectedLists.length === 0 || rawTotal === 0;
            launchBtn.innerHTML = selectedLists.length && rawTotal > 0
                ? `<i class="fa-solid fa-bolt"></i> 开始自主自测（${requestedLabel}）`
                : '<i class="fa-solid fa-bolt"></i> 请先选择有词的单元';
        }
    },

    async startSelfTest(overrideConfig = null) {
        if (this.autoNextTimer) {
            clearTimeout(this.autoNextTimer);
            this.autoNextTimer = null;
        }
        const listIds = overrideConfig
            ? overrideConfig.listIds
            : Array.from(this.selfTestSelectedIds);
        if (!listIds || !listIds.length) {
            showToast('请至少勾选 1 个考查词库单元', 'warning');
            return;
        }
        const countInput = document.getElementById('selfTestCountInput');
        const questionCount = overrideConfig
            ? overrideConfig.questionCount
            : (this.selfTestCountMode === 'all' ? 'all' : Math.max(1, parseInt(countInput ? countInput.value : this.selfTestCountMode, 10) || 20));
        const prioritizeWeak = overrideConfig
            ? overrideConfig.prioritizeWeak
            : Boolean(document.getElementById('selfTestPrioritizeWeak')?.checked);

        this.lastSelfTestConfig = { listIds: listIds.slice(), questionCount, prioritizeWeak };
        this.currentMode = 'selftest';
        this.currentListId = listIds[0];
        this.currentRound = 1;
        this.roundMistakes = [];

        try {
            const res = await API.quiz.startCustom(listIds, questionCount, prioritizeWeak);
            this.questions = res.questions || [];
            if (!this.questions.length) {
                showToast('所选词池中暂无可用词汇', 'warning');
                return;
            }
            this.showArena();
            const poolSize = res.pool_size || this.questions.length;
            this.updateRoundHeader('自主自测', `词池 ${poolSize} 词 · 随机抽取 ${this.questions.length} 题`);
            this.currentIndex = 0;
            this.loadQuestion(0);
        } catch (e) {
            showToast(e.message, 'error');
        }
    },

    async startRound1(listId) {
        if (this.autoNextTimer) {
            clearTimeout(this.autoNextTimer);
            this.autoNextTimer = null;
        }
        this.currentMode = 'unit';
        this.currentListId = listId;
        this.currentRound = 1;
        this.roundMistakes = [];

        try {
            const res = await API.quiz.start(listId);
            this.questions = res.questions || [];
            if (this.questions.length === 0) {
                showToast('该单元中暂无词汇', 'warning');
                return;
            }

            this.showArena();
            this.updateRoundHeader('第 1 轮', '全量语境考查');
            this.currentIndex = 0;
            this.loadQuestion(0);
        } catch (e) {
            showToast(e.message, 'error');
        }
    },

    showArena() {
        document.getElementById('quizStartCard').style.display = 'none';
        document.getElementById('quizResultCard').style.display = 'none';
        document.getElementById('quizArena').style.display = 'block';
    },

    updateRoundHeader(badgeText, descText) {
        const badge = document.getElementById('arenaRoundBadge');
        const desc = document.getElementById('arenaRoundDesc');
        if (badge) badge.textContent = badgeText;
        if (desc) desc.textContent = descText;
    },

    saveActiveQuizState() {
        try {
            if (!this.questions || !this.questions.length || this.currentIndex >= this.questions.length) {
                this.clearActiveQuizState();
                return;
            }
            const user = window.EC_CURRENT_USER;
            const payload = {
                username: user ? String(user.username || '').toLowerCase() : '',
                currentMode: this.currentMode,
                currentListId: this.currentListId,
                currentRound: this.currentRound,
                roundBadge: document.getElementById('arenaRoundBadge')?.textContent || '',
                roundDesc: document.getElementById('arenaRoundDesc')?.textContent || '',
                questions: this.questions,
                currentIndex: this.currentIndex,
                roundMistakes: this.roundMistakes,
                lastSelfTestConfig: this.lastSelfTestConfig,
                savedAt: Date.now()
            };
            sessionStorage.setItem('ec_active_quiz_v1', JSON.stringify(payload));
        } catch (e) {}
    },

    clearActiveQuizState() {
        try {
            sessionStorage.removeItem('ec_active_quiz_v1');
        } catch (e) {}
    },

    tryRestoreActiveQuiz(user) {
        try {
            const raw = sessionStorage.getItem('ec_active_quiz_v1');
            if (!raw) return false;
            const st = JSON.parse(raw);
            if (!st || !Array.isArray(st.questions) || !st.questions.length) return false;
            const uname = user ? String(user.username || '').toLowerCase() : '';
            if (st.username && uname && st.username !== uname) return false;
            if (st.savedAt && Date.now() - Number(st.savedAt) > 6 * 60 * 60 * 1000) {
                this.clearActiveQuizState();
                return false;
            }
            const idx = Number(st.currentIndex) || 0;
            if (idx < 0 || idx >= st.questions.length) {
                this.clearActiveQuizState();
                return false;
            }
            this.currentMode = st.currentMode || 'unit';
            this.currentListId = st.currentListId ?? null;
            this.currentRound = Number(st.currentRound) || 1;
            this.questions = st.questions;
            this.currentIndex = idx;
            this.roundMistakes = Array.isArray(st.roundMistakes) ? st.roundMistakes : [];
            this.lastSelfTestConfig = st.lastSelfTestConfig || null;

            this.showArena();
            this.updateRoundHeader(
                st.roundBadge || (this.currentMode === 'selftest' ? '自主自测' : `第 ${this.currentRound} 轮`),
                st.roundDesc || '已恢复刷新前进度'
            );
            this.loadQuestion(idx);
            if (typeof showToast === 'function') {
                showToast(`已自动恢复刷新前的测试进度（第 ${idx + 1} / ${this.questions.length} 题）`, 'info');
            }
            return true;
        } catch (e) {
            return false;
        }
    },

    loadQuestion(index) {
        if (index >= this.questions.length) {
            this.finishCurrentRound();
            return;
        }

        this.currentIndex = index;
        this.isAnswering = false;
        this.saveActiveQuizState();

        const q = this.questions[index];

        // Progress indicators
        document.getElementById('qCurrentIndex').textContent = index + 1;
        document.getElementById('qTotalCount').textContent = this.questions.length;
        document.getElementById('qMistakeCount').textContent = this.roundMistakes.length;

        const percent = Math.round(((index) / this.questions.length) * 100);
        document.getElementById('qProgressFill').style.width = `${percent}%`;

        // Scenario text
        document.getElementById('qCategoryTag').textContent = q.category || '语境情境';
        document.getElementById('qScenarioEn').innerHTML = escapeHtml(q.scenario_en).replace(/\[\s*______\s*\]/g, '<span style="color:#2563eb; text-decoration: underline; font-weight:700;">[ ______ ]</span>');
        
        // Chinese hint: strictly hidden by default, cloze-masked if expanded
        const cnBox = document.getElementById('qScenarioCn');
        if (cnBox) {
            cnBox.style.display = 'none';
            cnBox.textContent = q.scenario_cn_cloze || q.scenario_cn || '';
        }
        const hintBtnText = document.getElementById('hintBtnText');
        if (hintBtnText) hintBtnText.textContent = '查看中文情境提示 (已屏蔽答案)';

        // Options: Strictly English words only during questioning
        const optionsGrid = document.getElementById('optionsGrid');
        optionsGrid.innerHTML = '';
        document.getElementById('feedbackBanner').style.display = 'none';

        q.options.forEach(opt => {
            const btn = document.createElement('button');
            btn.className = 'option-btn';
            btn.innerHTML = `
                <span class="opt-label">${opt.label}</span>
                <div class="opt-content">
                    <span class="opt-word">${escapeHtml(opt.word)}</span>
                    <span class="opt-meaning" style="display: none;">${escapeHtml(opt.meaning)}</span>
                </div>
            `;

            btn.addEventListener('click', () => {
                if (this.isAnswering) return;
                this.handleSelectOption(btn, opt, q);
            });

            optionsGrid.appendChild(btn);
        });
    },

    async handleSelectOption(btnElem, chosenOpt, question) {
        this.isAnswering = true;
        const isCorrect = chosenOpt.is_correct;

        // Disable all option buttons and reveal meanings
        const allBtns = document.querySelectorAll('.option-btn');
        allBtns.forEach(b => {
            b.disabled = true;
            b.classList.add('opt-revealed');
            const meaningEl = b.querySelector('.opt-meaning');
            if (meaningEl) meaningEl.style.display = 'block';
        });

        // Reveal full Chinese translation
        const cnBox = document.getElementById('qScenarioCn');
        if (cnBox) {
            cnBox.style.display = 'block';
            cnBox.textContent = question.scenario_cn_full || question.scenario_cn || '';
            const btnText = document.getElementById('hintBtnText');
            if (btnText) btnText.textContent = '完整语境译文 (已公布)';
        }

        const banner = document.getElementById('feedbackBanner');
        const feedbackContent = document.getElementById('feedbackContent');
        const sa = window.VOCAB_SYN_ANT && window.VOCAB_SYN_ANT[String(question.target_word || '').toLowerCase()];
        const customSyn = String(question.synonyms || '').trim();
        const customAnt = String(question.antonyms || '').trim();
        const bankSyn = sa ? (sa.synonyms || []).map(s => s.split('/')[0].trim()).join(', ') : '';
        const bankAnt = sa ? (sa.antonyms || []).map(a => a.split('/')[0].trim()).join(', ') : '';
        const synTxt = customSyn || bankSyn;
        const antTxt = customAnt || bankAnt;
        let saNote = '';
        if (synTxt || antTxt) {
            saNote = `<div class="quiz-synant-note">${synTxt ? `<span><strong>Syn:</strong> ${escapeHtml(synTxt)}</span>` : ''}${antTxt ? `<span><strong>Ant:</strong> ${escapeHtml(antTxt)}</span>` : ''}</div>`;
        }

        if (isCorrect) {
            btnElem.classList.add('opt-correct');
            banner.className = 'feedback-card correct';
            banner.style.display = 'flex';
            feedbackContent.innerHTML = `<strong>回答正确</strong> — ${escapeHtml(question.target_word)}: ${escapeHtml(question.correct_meaning)}${saNote}`;
            sounds.playCorrect();
        } else {
            btnElem.classList.add('opt-wrong');
            // Highlight correct one
            allBtns.forEach(b => {
                const optWord = b.querySelector('.opt-word')?.textContent;
                if (optWord === question.target_word) {
                    b.classList.add('opt-correct');
                }
            });

            banner.className = 'feedback-card wrong';
            banner.style.display = 'flex';
            feedbackContent.innerHTML = `<strong>选错</strong> — 正确答案是 <strong>${escapeHtml(question.target_word)}</strong>（${escapeHtml(question.correct_meaning)}）${saNote}`;
            sounds.playWrong();

            // Record mistake into list
            this.roundMistakes.push({
                word_id: question.word_id,
                word: question.target_word,
                correct_meaning: question.correct_meaning,
                chosen_word: chosenOpt.word,
                chosen_meaning: chosenOpt.meaning,
                context: question.scenario_en
            });
            document.getElementById('qMistakeCount').textContent = this.roundMistakes.length;
        }

        // Log EVERY question gone over (correct & wrong) to persistent question logs (+ wrong archive when wrong)
        if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
            API.tracking.recordQuestion({
                type: 'vocab',
                word: question.target_word || '',
                meaning: question.correct_meaning || '',
                prompt: question.scenario_en || '',
                chosen: `${chosenOpt.word || ''} (${chosenOpt.meaning || ''})`,
                correct: `${question.target_word || ''} (${question.correct_meaning || ''})`,
                is_correct: Boolean(isCorrect),
                mode: this.currentMode === 'selftest' ? '自主自测' : `单单元通关 · 第 ${this.currentRound} 轮`
            });
        }

        // Persist progress right after answering (advance saved pointer to next question so refresh won't repeat this question)
        try {
            const origIdx = this.currentIndex;
            this.currentIndex = origIdx + 1;
            this.saveActiveQuizState();
            this.currentIndex = origIdx;
        } catch (e) {}

        // Report to backend
        try {
            await API.quiz.submitAnswer(
                question.word_id,
                isCorrect,
                chosenOpt.word,
                chosenOpt.meaning,
                question.scenario_en
            );
        } catch (e) {
            console.error(e);
        }

        // Auto proceed to next question
        const pauseTime = isCorrect ? 1500 : 2500;
        if (this.autoNextTimer) {
            clearTimeout(this.autoNextTimer);
        }
        this.autoNextTimer = setTimeout(() => {
            this.autoNextTimer = null;
            if (this.isAnswering) {
                this.nextQuestion();
            }
        }, pauseTime);
    },

    nextQuestion() {
        if (this.autoNextTimer) {
            clearTimeout(this.autoNextTimer);
            this.autoNextTimer = null;
        }
        this.currentIndex++;
        this.loadQuestion(this.currentIndex);
    },

    async finishCurrentRound() {
        this.clearActiveQuizState();
        document.getElementById('quizArena').style.display = 'none';
        const resultCard = document.getElementById('quizResultCard');
        resultCard.style.display = 'block';

        const totalQ = this.questions.length;
        const mistakesCount = this.roundMistakes.length;
        const correctCount = totalQ - mistakesCount;

        document.getElementById('resTotalQ').textContent = totalQ;
        document.getElementById('resCorrectQ').textContent = correctCount;
        document.getElementById('resMistakesQ').textContent = mistakesCount;

        // Call backend round complete
        try {
            const res = await API.quiz.roundComplete(
                this.currentRound,
                this.roundMistakes,
                this.currentListId,
                totalQ
            );

            this.renderRoundResult(res);
        } catch (e) {
            showToast(e.message, 'error');
        }
    },

    renderRoundResult(data) {
        const allCorrect = data.all_correct;
        const mistakesCount = this.roundMistakes.length;

        const titleElem = document.getElementById('resultTitle');
        const subElem = document.getElementById('resultSubtitle');

        const mistakeSection = document.getElementById('mistakeReviewSection');
        const storySection = document.getElementById('absurdStorySection');
        const penaltySection = document.getElementById('penaltySection');
        const victorySection = document.getElementById('victorySection');
        const selfTestActions = document.getElementById('selfTestResultActions');

        // Reset visibility
        mistakeSection.style.display = 'none';
        storySection.style.display = 'none';
        penaltySection.style.display = 'none';
        victorySection.style.display = 'none';
        if (selfTestActions) {
            selfTestActions.style.display = this.currentMode === 'selftest' ? 'flex' : 'none';
        }

        const totalQ = this.questions.length || 1;
        const accPct = Math.round(((totalQ - mistakesCount) / totalQ) * 100);

        if (allCorrect) {
            titleElem.textContent = this.currentMode === 'selftest'
                ? '自主自测：100% 全对通过！'
                : `第 ${this.currentRound} 轮：全对通过`;
            subElem.textContent = `恭喜！本轮共测 ${this.questions.length} 题，正确率 100%。`;
            victorySection.style.display = 'block';
            return;
        }

        // If mistakes exist:
        titleElem.textContent = this.currentMode === 'selftest'
            ? `自主自测完成 · 正确率 ${accPct}%`
            : `第 ${this.currentRound} 轮训练完成`;
        subElem.textContent = `共测试 ${this.questions.length} 词，发现 ${mistakesCount} 个需攻克的弱项词汇。`;

        // 1. Render Mistake List
        mistakeSection.style.display = 'block';
        const tbody = document.getElementById('mistakeTableBody');
        tbody.innerHTML = '';
        this.roundMistakes.forEach((m, idx) => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td><strong>${idx + 1}. <span class="word-term">${escapeHtml(m.word)}</span></strong></td>
                <td><span style="color:#059669; font-weight:600;">${escapeHtml(m.correct_meaning)}</span></td>
                <td><span style="color:#dc2626; font-weight:600;">${escapeHtml(m.chosen_word)}</span> <small class="text-muted">(${escapeHtml(m.chosen_meaning)})</small></td>
                <td><small class="text-muted">${escapeHtml(m.context || '')}</small></td>
            `;
            tbody.appendChild(tr);
        });

        // 2. Render Contextual Story (Round 1 only)
        if (this.currentRound === 1 && data.story) {
            storySection.style.display = 'block';
            this.currentStoryWords = (data.story.words && data.story.words.length)
                ? data.story.words
                : (data.mistakes || []).map(m => ({ word: m.word, meaning: m.correct_meaning }));
            this.renderStoryPayload(data.story);
        }

        // 3. Render Next Round (Round 1 has NO +2 penalty; +2 penalty only applies from Round 2 mistakes onward)
        penaltySection.style.display = 'block';
        const btnPenalty = document.getElementById('btnEnterPenaltyRound');
        if (this.currentRound === 1) {
            document.getElementById('penaltyExplain').innerHTML =
                `第 1 轮答错 <strong>${mistakesCount}</strong> 个词。<br>` +
                `<strong>第 1 轮不触发加罚</strong>：第 2 轮将<strong>仅重测这 ${mistakesCount} 个错词</strong>（不额外加词），帮你结合上方离奇故事先彻底记住；若第 2 轮及以后仍有错题，才按“每错 1 题加罚 2 词”强化！`;
            if (btnPenalty) btnPenalty.textContent = `进入第 2 轮错词重测（仅 ${mistakesCount} 题 · 不加罚）`;
        } else {
            const neededPenaltyWords = mistakesCount * 2;
            document.getElementById('penaltyExplain').innerHTML =
                `第 ${this.currentRound} 轮答错 <strong>${mistakesCount}</strong> 个词。<br>` +
                `根据后续轮次规则，第 ${this.currentRound + 1} 轮将重测这 ${mistakesCount} 个错词，并<strong>额外加罚引入 ${neededPenaltyWords} 个随机词汇</strong>（每错 1 个加 2 个）继续强化，直到全对！`;
            if (btnPenalty) btnPenalty.textContent = `进入第 ${this.currentRound + 1} 轮加罚强化训练`;
        }
    },

    renderStoryPayload(story) {
        if (!story) return;
        if (window.StorySpeech) StorySpeech.stop(true);
        document.getElementById('storyBookTitle').textContent = story.title || '错词语境融合小故事';
        const themeSel = document.getElementById('storyThemeSelect');
        if (themeSel && story.theme_id) {
            themeSel.value = story.theme_id;
        }
        const badge = document.getElementById('storyEngineBadge');
        if (badge) {
            badge.textContent = story.engine_label || (story.engine === 'local_ai'
                ? '🧠 Qwen2.5-0.5B 浏览器本地 AI 创作'
                : '语法精校故事引擎 · 即时生成');
            badge.classList.toggle('is-ai', story.engine === 'local_ai');
        }

        const storyBox = document.getElementById('storyContentBox');
        storyBox.innerHTML = '';
        let rawTextAll = '';
        let rawEnglishOnly = '';

        (story.paragraphs || []).forEach(p => {
            const pDiv = document.createElement('div');
            pDiv.className = 'story-para';
            pDiv.innerHTML = `
                <div class="story-en-line">${p.html_en || escapeHtml(p.en)}</div>
                <div class="story-cn-line">${p.html_cn || escapeHtml(p.cn)}</div>
            `;
            storyBox.appendChild(pDiv);
            rawTextAll += p.en + '\n' + (p.cn || '') + '\n\n';
            rawEnglishOnly += p.en + ' ';
        });

        this.currentStoryText = `${story.title}\n\n${rawTextAll.trim()}`;
        this.currentStoryEnglish = rawEnglishOnly.trim();
    },

    async regenerateCuratedStory(themeId) {
        if (!this.currentStoryWords.length) return;
        try {
            if (window.StoryStudio && typeof window.StoryStudio.generateCurated === 'function') {
                const story = window.StoryStudio.generateCurated(this.currentStoryWords, themeId);
                this.renderStoryPayload(story);
                return;
            }
            if (API.story && API.story.generate) {
                const res = await API.story.generate(this.currentStoryWords, themeId);
                if (res && res.story) this.renderStoryPayload(res.story);
            }
        } catch (e) {
            showToast('切换主题失败: ' + e.message, 'error');
        }
    },

    async runLocalAiStory() {
        if (!this.currentStoryWords.length) return;
        if (!window.StoryStudio || typeof window.StoryStudio.generateCurated !== 'function') {
            showToast('离奇脑洞故事模块未就绪，请刷新页面后重试', 'error');
            return;
        }
        const themeSel = document.getElementById('storyThemeSelect');
        const themeId = themeSel ? themeSel.value : 'alien_cafeteria';
        const remixStory = window.StoryStudio.generateCurated(this.currentStoryWords, themeId, { remix: true });
        if (remixStory) {
            this.renderStoryPayload(remixStory);
            showToast('已即时生成全新离奇脑洞剧情（无需下载模型）！', 'success');
        }
    },

    async startPenaltyNextRound() {
        if (window.StorySpeech) StorySpeech.stop(true);
        if (this.autoNextTimer) {
            clearTimeout(this.autoNextTimer);
            this.autoNextTimer = null;
        }
        const nextRoundNum = this.currentRound + 1;
        
        try {
            const mistakeWords = this.roundMistakes.map(m => ({
                id: m.word_id,
                word: m.word,
                meaning: m.correct_meaning
            }));

            const res = await API.quiz.nextRound(nextRoundNum, mistakeWords, this.currentListId);
            this.currentRound = nextRoundNum;
            this.questions = res.questions || [];
            this.roundMistakes = [];

            this.showArena();
            const addedCount = Number(res.penalty_added_count || 0);
            this.updateRoundHeader(
                `第 ${this.currentRound} 轮`,
                addedCount > 0
                    ? `错词消灭战（原错词 ${res.base_error_count} + 加罚生词 ${addedCount}）`
                    : `第 1 轮错词专项重测（共 ${res.base_error_count} 题 · 无加罚）`
            );
            this.currentIndex = 0;
            this.loadQuestion(0);

            showToast(
                addedCount > 0
                    ? `第 ${this.currentRound} 轮加罚强化开启（共 ${this.questions.length} 题）`
                    : `第 ${this.currentRound} 轮错词重测开启（共 ${this.questions.length} 题 · 不加罚）`,
                'info'
            );
        } catch (e) {
            showToast(e.message, 'error');
        }
    },

    speakStory() {
        const textToRead = this.currentStoryEnglish || this.currentStoryText;
        if (!textToRead) return;
        if (window.StorySpeech) {
            StorySpeech.toggle('quiz', textToRead);
            return;
        }
        if (!('speechSynthesis' in window)) {
            showToast('当前浏览器不支持语音朗读', 'warning');
            return;
        }
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(textToRead);
        utterance.lang = 'en-US';
        utterance.rate = 0.94;
        window.speechSynthesis.speak(utterance);
        showToast('正在朗读英文故事...', 'info');
    }
};

window.QuizModule = QuizModule;
