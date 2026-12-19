// ============================================================================
// EC Language Lab — Quizlet-Style Flashcards & Interactive Vocab Games
//   1. Flashcards (3D Flip, Speech, Know It / Still Learning, Shuffle, Retry)
//   2. Match Game (Quizlet-style 12-tile speed matching with 0.1s timer & combos)
//   3. Meteor Rain / Gravity Defense (Falling word asteroids — Tap OR Type mode!)
// All wrong cards / missed matches / dropped meteors log into API.tracking.recordWrong
// ============================================================================

const VocabGamesModule = {
    lists: [],
    currentListId: null,
    currentWords: [],

    // Flashcards state
    fcDeck: [],
    fcIndex: 0,
    fcFlipped: false,
    fcKnowSet: new Set(),
    fcLearnList: [],
    fcOnlyUnmastered: false,

    // Active game state ('none' | 'match' | 'meteor')
    activeGame: 'none',

    // Match game state
    matchTiles: [],
    matchSelectedIdx: null,
    matchMatchedIds: new Set(),
    matchStartTime: 0,
    matchPenaltyMs: 0,
    matchTimerInterval: null,
    matchCombo: 0,
    matchMistakes: 0,
    matchLock: false,

    // Meteor Rain (Gravity) state
    meteorRunning: false,
    meteorMode: 'tap', // 'tap' | 'type'
    meteorRafId: null,
    meteorLastFrame: 0,
    meteorSpawnAccum: 0,
    meteorItems: [],
    meteorNextId: 1,
    meteorLockedId: null,
    meteorManualLockId: null,
    meteorScore: 0,
    meteorCombo: 0,
    meteorLives: 3,
    meteorWave: 1,
    meteorDefeated: 0,
    meteorPoolIdx: 0,
    meteorShuffledPool: [],

    init() {
        this.bindEvents();
    },

    isPlayingGame() {
        const vocabWs = document.getElementById('vocabWorkspace');
        const tabQuiz = document.getElementById('tabQuiz');
        const gamesPanel = document.getElementById('quizGamesPanel');
        const visible = Boolean(
            vocabWs && vocabWs.style.display !== 'none' &&
            tabQuiz && tabQuiz.classList.contains('active') &&
            gamesPanel && gamesPanel.style.display !== 'none'
        );
        if (!visible) return false;
        return this.activeGame === 'match' || (this.activeGame === 'meteor' && this.meteorRunning);
    },

    stopAllGames() {
        if (this.matchTimerInterval) {
            clearInterval(this.matchTimerInterval);
            this.matchTimerInterval = null;
        }
        this.meteorRunning = false;
        this.meteorLockedId = null;
        this.meteorManualLockId = null;
        if (this.meteorRafId) {
            cancelAnimationFrame(this.meteorRafId);
            this.meteorRafId = null;
        }
        this.activeGame = 'none';
    },

    esc(s) {
        return String(s || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    },

    shuffle(arr) {
        const copy = arr.slice();
        for (let i = copy.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            [copy[i], copy[j]] = [copy[j], copy[i]];
        }
        return copy;
    },

    speakWord(text) {
        if (!text || !window.speechSynthesis) return;
        try {
            window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(String(text));
            u.lang = 'en-US';
            u.rate = 0.92;
            window.speechSynthesis.speak(u);
        } catch (e) {}
    },

    syncLists(lists, preferredId = null) {
        this.lists = Array.isArray(lists) ? lists : [];
        const selects = [
            document.getElementById('fcListSelect'),
            document.getElementById('gameListSelect')
        ];
        selects.forEach(sel => {
            if (!sel) return;
            const prev = sel.value;
            sel.innerHTML = this.lists.map(l =>
                `<option value="${l.id}">${this.esc(l.name)} (${l.word_count || 0} 词)</option>`
            ).join('');
            const p4 = this.lists.find(l => /packet\s*4/i.test(l.name || '') && (l.word_count || 0) >= 6);
            const firstReal = this.lists.find(l => !String(l.name || '').includes('测试专用') && (l.word_count || 0) >= 6);
            const isPrevTest = prev && this.lists.some(l => String(l.id) === String(prev) && String(l.name || '').includes('测试专用'));
            if (prev && !isPrevTest && this.lists.some(l => String(l.id) === String(prev))) {
                sel.value = prev;
            } else if (p4) {
                sel.value = String(p4.id);
            } else if (firstReal) {
                sel.value = String(firstReal.id);
            } else if (preferredId && this.lists.some(l => String(l.id) === String(preferredId))) {
                sel.value = String(preferredId);
            }
        });
    },

    async loadWordsForList(listId) {
        if (!listId) return [];
        const res = await API.vocab.getWords(Number(listId));
        this.currentListId = Number(listId);
        this.currentWords = Array.isArray(res.words) ? res.words : [];
        return this.currentWords;
    },

    bindEvents() {
        // Flashcard controls
        const fcSelect = document.getElementById('fcListSelect');
        if (fcSelect) {
            fcSelect.addEventListener('change', () => this.startFlashcards(fcSelect.value));
        }
        const fcUnmastered = document.getElementById('fcOnlyUnmastered');
        if (fcUnmastered) {
            fcUnmastered.addEventListener('change', () => {
                this.fcOnlyUnmastered = fcUnmastered.checked;
                this.buildFlashcardDeck(false);
            });
        }
        const btnFcShuffle = document.getElementById('btnFcShuffle');
        if (btnFcShuffle) {
            btnFcShuffle.addEventListener('click', () => {
                this.fcDeck = this.shuffle(this.fcDeck);
                this.fcIndex = 0;
                this.fcFlipped = false;
                this.renderFlashcard();
                showToast('闪卡已打乱顺序', 'info');
            });
        }
        const btnFcFlip = document.getElementById('fcCardScene');
        if (btnFcFlip) {
            btnFcFlip.addEventListener('click', (e) => {
                if (e.target.closest('button')) return;
                this.flipFlashcard();
            });
        }
        const btnFcSpeak = document.getElementById('btnFcSpeak');
        if (btnFcSpeak) {
            btnFcSpeak.addEventListener('click', (e) => {
                e.stopPropagation();
                const card = this.fcDeck[this.fcIndex];
                if (card) this.speakWord(card.word);
            });
        }
        const btnFcLearn = document.getElementById('btnFcStillLearning');
        if (btnFcLearn) btnFcLearn.addEventListener('click', () => this.gradeFlashcard(false));
        const btnFcKnow = document.getElementById('btnFcKnowIt');
        if (btnFcKnow) btnFcKnow.addEventListener('click', () => this.gradeFlashcard(true));
        const btnFcRetryWeak = document.getElementById('btnFcRetryWeak');
        if (btnFcRetryWeak) {
            btnFcRetryWeak.addEventListener('click', () => {
                if (!this.fcLearnList.length) return;
                this.fcDeck = this.shuffle(this.fcLearnList.slice());
                this.fcLearnList = [];
                this.fcKnowSet.clear();
                this.fcIndex = 0;
                this.fcFlipped = false;
                this.renderFlashcard();
            });
        }
        const btnFcRestart = document.getElementById('btnFcRestartAll');
        if (btnFcRestart) btnFcRestart.addEventListener('click', () => this.buildFlashcardDeck(true));

        // Keyboard shortcuts for flashcards (only when flashcards panel is visible)
        document.addEventListener('keydown', (e) => {
            const fcPanel = document.getElementById('quizFlashcardsPanel');
            if (!fcPanel || fcPanel.style.display === 'none') return;
            const activeEl = document.activeElement;
            if (activeEl && (activeEl.tagName === 'INPUT' || activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'SELECT')) return;
            if (e.code === 'Space') {
                e.preventDefault();
                this.flipFlashcard();
            } else if (e.code === 'ArrowRight') {
                e.preventDefault();
                this.gradeFlashcard(true);
            } else if (e.code === 'ArrowLeft') {
                e.preventDefault();
                this.gradeFlashcard(false);
            }
        });

        // Games launch & controls
        const btnLaunchMatch = document.getElementById('btnStartMatchGame');
        if (btnLaunchMatch) btnLaunchMatch.addEventListener('click', () => this.startMatchGame());
        const btnLaunchMeteor = document.getElementById('btnStartMeteorGame');
        if (btnLaunchMeteor) btnLaunchMeteor.addEventListener('click', () => this.startMeteorGame('tap'));
        const btnLaunchMeteorType = document.getElementById('btnStartMeteorTypeGame');
        if (btnLaunchMeteorType) btnLaunchMeteorType.addEventListener('click', () => this.startMeteorGame('type'));

        const btnMatchReplay = document.getElementById('btnMatchReplay');
        if (btnMatchReplay) btnMatchReplay.addEventListener('click', () => this.startMatchGame());
        const btnMatchExit = document.getElementById('btnMatchExit');
        if (btnMatchExit) btnMatchExit.addEventListener('click', () => this.showGameLobby());

        const btnMeteorExit = document.getElementById('btnMeteorExit');
        if (btnMeteorExit) btnMeteorExit.addEventListener('click', () => this.showGameLobby());
        const btnMeteorReplay = document.getElementById('btnMeteorReplay');
        if (btnMeteorReplay) btnMeteorReplay.addEventListener('click', () => this.startMeteorGame(this.meteorMode));

        const meteorInput = document.getElementById('meteorTypeInput');
        if (meteorInput) {
            meteorInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.submitMeteorTypedAnswer();
                }
            });
        }
        const btnMeteorShoot = document.getElementById('btnMeteorShoot');
        if (btnMeteorShoot) btnMeteorShoot.addEventListener('click', () => this.submitMeteorTypedAnswer());
    },

    // ==================== FLASHCARDS ====================
    async startFlashcards(listId = null) {
        this.stopAllGames();
        const sel = document.getElementById('fcListSelect');
        const targetId = listId || (sel ? sel.value : null);
        if (!targetId) return;
        try {
            await this.loadWordsForList(targetId);
            this.buildFlashcardDeck(false);
        } catch (e) {
            showToast('载入闪卡失败: ' + e.message, 'error');
        }
    },

    buildFlashcardDeck(shuffleNow = false) {
        let pool = this.currentWords.slice();
        if (this.fcOnlyUnmastered) {
            const unm = pool.filter(w => !w.mastered);
            if (unm.length) pool = unm;
        }
        this.fcDeck = shuffleNow ? this.shuffle(pool) : pool;
        this.fcIndex = 0;
        this.fcFlipped = false;
        this.fcKnowSet = new Set();
        this.fcLearnList = [];
        this.renderFlashcard();
    },

    flipFlashcard() {
        if (!this.fcDeck.length || this.fcIndex >= this.fcDeck.length) return;
        this.fcFlipped = !this.fcFlipped;
        const inner = document.getElementById('fcCardInner');
        if (inner) inner.classList.toggle('is-flipped', this.fcFlipped);
    },

    renderFlashcard() {
        const stage = document.getElementById('fcStageWrap');
        const doneBox = document.getElementById('fcDoneWrap');
        const counter = document.getElementById('fcCounterText');
        const fill = document.getElementById('fcProgressFill');
        const knowCnt = document.getElementById('fcKnowCount');
        const learnCnt = document.getElementById('fcLearnCount');

        if (knowCnt) knowCnt.textContent = this.fcKnowSet.size;
        if (learnCnt) learnCnt.textContent = this.fcLearnList.length;

        if (!this.fcDeck.length) {
            if (stage) stage.style.display = 'none';
            if (doneBox) {
                doneBox.style.display = 'block';
                document.getElementById('fcDoneTitle').textContent = '当前单元暂无词汇';
                document.getElementById('fcDoneSub').textContent = '请切换到其他单元或在「词汇库」中录入单词。';
                const retryBtn = document.getElementById('btnFcRetryWeak');
                if (retryBtn) retryBtn.style.display = 'none';
            }
            return;
        }

        if (this.fcIndex >= this.fcDeck.length) {
            if (stage) stage.style.display = 'none';
            if (doneBox) doneBox.style.display = 'block';
            if (fill) fill.style.width = '100%';
            if (counter) counter.textContent = `${this.fcDeck.length} / ${this.fcDeck.length}`;
            const weakN = this.fcLearnList.length;
            document.getElementById('fcDoneTitle').textContent = weakN === 0
                ? '本组闪卡全部掌握！'
                : `闪卡一轮完成 · 已掌握 ${this.fcKnowSet.size} 词 / 需再练 ${weakN} 词`;
            document.getElementById('fcDoneSub').textContent = weakN === 0
                ? '太棒了！你可以切换到「趣味词游」来一场极速配对或词雨防线！'
                : '建议立刻只重练标记为「需再练」的卡片，巩固薄弱词。';
            const retryBtn = document.getElementById('btnFcRetryWeak');
            if (retryBtn) {
                retryBtn.style.display = weakN > 0 ? 'inline-flex' : 'none';
                retryBtn.textContent = `仅重练「需再练」(${weakN} 词)`;
            }
            return;
        }

        if (stage) stage.style.display = 'block';
        if (doneBox) doneBox.style.display = 'none';

        const card = this.fcDeck[this.fcIndex];
        const pct = Math.round((this.fcIndex / this.fcDeck.length) * 100);
        if (fill) fill.style.width = `${pct}%`;
        if (counter) counter.textContent = `${this.fcIndex + 1} / ${this.fcDeck.length}`;

        const inner = document.getElementById('fcCardInner');
        if (inner) inner.classList.remove('is-flipped');
        this.fcFlipped = false;

        document.getElementById('fcFrontWord').textContent = card.word;
        document.getElementById('fcFrontPhonetic').textContent = card.phonetic || '';
        document.getElementById('fcBackMeaning').textContent = card.meaning || '';
        document.getElementById('fcBackExampleEn').textContent = card.example_en || '';
        document.getElementById('fcBackExampleCn').textContent = card.example_cn || '';

        const synAntBox = document.getElementById('fcBackSynAnt');
        if (synAntBox) {
            const pills = [];
            if (card.synonyms) {
                String(card.synonyms).split(/[,，;；]+/).map(s => s.trim()).filter(Boolean).forEach(s => {
                    pills.push(`<span class="syn-ant-pill is-syn"><b>Syn</b> ${this.esc(s)}</span>`);
                });
            }
            if (card.antonyms) {
                String(card.antonyms).split(/[,，;；]+/).map(s => s.trim()).filter(Boolean).forEach(s => {
                    pills.push(`<span class="syn-ant-pill is-ant"><b>Ant</b> ${this.esc(s)}</span>`);
                });
            }
            synAntBox.innerHTML = pills.join('');
            synAntBox.style.display = pills.length ? 'flex' : 'none';
        }
    },

    gradeFlashcard(knowIt) {
        if (!this.fcDeck.length || this.fcIndex >= this.fcDeck.length) return;
        const now = Date.now();
        if (this._lastFcGradeMs && (now - this._lastFcGradeMs) < 250) return;
        this._lastFcGradeMs = now;

        const card = this.fcDeck[this.fcIndex];
        // Flashcards are strictly for self-paced memory & weak-word tracking —
        // never inflate leaderboard vocab_reviewed / mastered counters via rapid self-grading.
        if (knowIt) {
            this.fcKnowSet.add(card.word);
            if (window.sounds) sounds.playCorrect();
        } else {
            this.fcLearnList.push(card);
            if (window.sounds) sounds.playWrong();
        }
        if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
            API.tracking.recordQuestion({
                type: 'vocab_game',
                word: card.word,
                meaning: card.meaning || '',
                prompt: `闪卡记忆 · ${card.word}`,
                chosen: knowIt ? '标记为「已掌握」' : '标记为「需再练」',
                correct: `${card.word} — ${card.meaning || ''}`,
                is_correct: Boolean(knowIt),
                mode: '闪卡记忆'
            });
        }
        this.fcIndex++;
        this.renderFlashcard();
    },

    // ==================== GAMES LOBBY ====================
    showGameLobby() {
        this.stopAllGames();
        const lobby = document.getElementById('vocabGamesLobby');
        const matchArena = document.getElementById('matchGameArena');
        const meteorArena = document.getElementById('meteorGameArena');
        if (lobby) lobby.style.display = 'block';
        if (matchArena) matchArena.style.display = 'none';
        if (meteorArena) meteorArena.style.display = 'none';
        this.updateBestTimeLabel();
    },

    updateBestTimeLabel() {
        const el = document.getElementById('matchBestTimeBadge');
        if (!el) return;
        const best = localStorage.getItem('ec_match_best_ms');
        el.textContent = best ? `个人最佳：${(Number(best) / 1000).toFixed(1)}s` : '个人最佳：—';
    },

    // ==================== GAME 1: QUIZLET MATCH ====================
    async startMatchGame() {
        this.stopAllGames();
        const sel = document.getElementById('gameListSelect');
        const listId = sel ? sel.value : null;
        if (!listId) {
            showToast('请先选择词库单元', 'warning');
            return;
        }
        let words = [];
        try {
            words = await this.loadWordsForList(listId);
        } catch (e) {
            showToast('载入词库失败: ' + e.message, 'error');
            return;
        }
        if (words.length < 4) {
            showToast('当前单元词汇少于 4 个，请选择词汇更多的单元（如 Packet 4）', 'warning');
            return;
        }

        const pairCount = Math.min(6, words.length);
        const picked = this.shuffle(words).slice(0, pairCount);
        const tiles = [];
        picked.forEach(w => {
            tiles.push({ pairId: w.word.toLowerCase(), kind: 'en', text: w.word, wordObj: w });
            tiles.push({ pairId: w.word.toLowerCase(), kind: 'cn', text: w.meaning, wordObj: w });
        });

        this.matchTiles = this.shuffle(tiles);
        this.matchSelectedIdx = null;
        this.matchMatchedIds = new Set();
        this.matchStartTime = Date.now();
        this.matchPenaltyMs = 0;
        this.matchCombo = 0;
        this.matchMistakes = 0;
        this.matchLock = false;
        this.activeGame = 'match';

        const lobby = document.getElementById('vocabGamesLobby');
        const matchArena = document.getElementById('matchGameArena');
        const meteorArena = document.getElementById('meteorGameArena');
        const matchResult = document.getElementById('matchResultBanner');
        if (lobby) lobby.style.display = 'none';
        if (meteorArena) meteorArena.style.display = 'none';
        if (matchArena) matchArena.style.display = 'block';
        if (matchResult) matchResult.style.display = 'none';

        this.renderMatchBoard();
        this.updateMatchHud();
        this.matchTimerInterval = setInterval(() => this.updateMatchHud(), 100);
    },

    updateMatchHud() {
        const elapsed = ((Date.now() - this.matchStartTime) + this.matchPenaltyMs) / 1000;
        const tEl = document.getElementById('matchTimerText');
        const cEl = document.getElementById('matchComboText');
        const mEl = document.getElementById('matchPairsLeft');
        if (tEl) tEl.textContent = `${elapsed.toFixed(1)}s`;
        if (cEl) cEl.textContent = `${this.matchCombo}x`;
        if (mEl) mEl.textContent = `${this.matchMatchedIds.size} / ${this.matchTiles.length / 2}`;
    },

    renderMatchBoard() {
        const grid = document.getElementById('matchBoardGrid');
        if (!grid) return;
        grid.innerHTML = this.matchTiles.map((tile, idx) => {
            const matched = this.matchMatchedIds.has(tile.pairId);
            const selected = this.matchSelectedIdx === idx;
            return `
                <button type="button"
                    class="vg-match-tile ${tile.kind === 'en' ? 'is-en' : 'is-cn'} ${selected ? 'is-selected' : ''} ${matched ? 'is-matched' : ''}"
                    data-tile-idx="${idx}" ${matched ? 'disabled' : ''}>
                    <span class="vg-tile-badge">${tile.kind === 'en' ? 'EN' : '释义'}</span>
                    <span class="vg-tile-text">${this.esc(tile.text)}</span>
                </button>
            `;
        }).join('');

        grid.querySelectorAll('.vg-match-tile').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.getAttribute('data-tile-idx'));
                this.handleMatchTileClick(idx);
            });
        });
    },

    handleMatchTileClick(idx) {
        if (this.matchLock || this.activeGame !== 'match') return;
        const tile = this.matchTiles[idx];
        if (!tile || this.matchMatchedIds.has(tile.pairId)) return;

        if (this.matchSelectedIdx === idx) {
            this.matchSelectedIdx = null;
            this.renderMatchBoard();
            return;
        }
        if (this.matchSelectedIdx === null) {
            this.matchSelectedIdx = idx;
            if (tile.kind === 'en') this.speakWord(tile.text);
            this.renderMatchBoard();
            return;
        }

        const prevIdx = this.matchSelectedIdx;
        const prevTile = this.matchTiles[prevIdx];
        if (prevTile.kind === tile.kind) {
            // Clicked two English or two Chinese tiles: switch selection smoothly
            this.matchSelectedIdx = idx;
            if (tile.kind === 'en') this.speakWord(tile.text);
            this.renderMatchBoard();
            return;
        }

        if (prevTile.pairId === tile.pairId) {
            // Correct match!
            this.matchMatchedIds.add(tile.pairId);
            this.matchSelectedIdx = null;
            this.matchCombo++;
            if (window.sounds) sounds.playCorrect();
            if (tile.wordObj && tile.wordObj.id) {
                API.quiz.submitAnswer(tile.wordObj.id, true).catch(() => {});
            }
            if (tile.wordObj && window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
                API.tracking.recordQuestion({
                    type: 'vocab_game',
                    word: tile.wordObj.word,
                    meaning: tile.wordObj.meaning || '',
                    prompt: `极速配对 · 为「${tile.wordObj.word}」匹配释义`,
                    chosen: tile.wordObj.meaning || '',
                    correct: tile.wordObj.meaning || '',
                    is_correct: true,
                    mode: '极速配对'
                });
            }
            this.renderMatchBoard();
            this.updateMatchHud();

            if (this.matchMatchedIds.size >= this.matchTiles.length / 2) {
                this.finishMatchGame();
            }
        } else {
            // Wrong match -> flash red, +1.5s penalty, record wrong question!
            this.matchLock = true;
            this.matchCombo = 0;
            this.matchMistakes++;
            this.matchPenaltyMs += 1500;
            if (window.sounds) sounds.playWrong();

            const enTile = prevTile.kind === 'en' ? prevTile : tile;
            const cnTile = prevTile.kind === 'cn' ? prevTile : tile;
            if (enTile.wordObj && enTile.wordObj.id) {
                API.quiz.submitAnswer(enTile.wordObj.id, false).catch(() => {});
            }
            if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
                API.tracking.recordQuestion({
                    type: 'vocab_game',
                    word: enTile.wordObj.word,
                    meaning: enTile.wordObj.meaning || '',
                    prompt: `极速配对 · 为「${enTile.wordObj.word}」匹配释义`,
                    chosen: cnTile.text,
                    correct: enTile.wordObj.meaning || '',
                    is_correct: false,
                    mode: '极速配对'
                });
            }

            const b1 = document.querySelector(`.vg-match-tile[data-tile-idx="${prevIdx}"]`);
            const b2 = document.querySelector(`.vg-match-tile[data-tile-idx="${idx}"]`);
            if (b1) b1.classList.add('is-wrong');
            if (b2) b2.classList.add('is-wrong');
            this.updateMatchHud();

            setTimeout(() => {
                this.matchSelectedIdx = null;
                this.matchLock = false;
                this.renderMatchBoard();
            }, 420);
        }
    },

    finishMatchGame() {
        this.activeGame = 'none';
        if (this.matchTimerInterval) {
            clearInterval(this.matchTimerInterval);
            this.matchTimerInterval = null;
        }
        const totalMs = (Date.now() - this.matchStartTime) + this.matchPenaltyMs;
        const prevBest = Number(localStorage.getItem('ec_match_best_ms') || 0);
        const isRecord = !prevBest || totalMs < prevBest;
        if (isRecord) localStorage.setItem('ec_match_best_ms', String(Math.round(totalMs)));

        const banner = document.getElementById('matchResultBanner');
        const title = document.getElementById('matchResultTitle');
        const sub = document.getElementById('matchResultSub');
        if (title) {
            title.textContent = isRecord
                ? `新纪录！${(totalMs / 1000).toFixed(1)} 秒完成全部配对！`
                : `通关用时 ${(totalMs / 1000).toFixed(1)} 秒`;
        }
        if (sub) {
            sub.textContent = this.matchMistakes === 0
                ? '零失误完美连击！再开一局刷新你的速度吧！'
                : `失误 ${this.matchMistakes} 次（含罚时 +${(this.matchPenaltyMs / 1000).toFixed(1)}s），错词已自动记入错题档案。`;
        }
        if (banner) banner.style.display = 'flex';
        this.updateBestTimeLabel();
    },

    // ==================== GAME 2: METEOR RAIN / GRAVITY DEFENSE ====================
    async startMeteorGame(mode = 'tap') {
        this.stopAllGames();
        const sel = document.getElementById('gameListSelect');
        const listId = sel ? sel.value : null;
        if (!listId) {
            showToast('请先选择词库单元', 'warning');
            return;
        }
        let words = [];
        try {
            words = await this.loadWordsForList(listId);
        } catch (e) {
            showToast('载入词库失败: ' + e.message, 'error');
            return;
        }
        if (words.length < 4) {
            showToast('当前单元词汇少于 4 个，请选择词汇更多的单元', 'warning');
            return;
        }

        this.activeGame = 'meteor';
        this.meteorMode = mode === 'type' ? 'type' : 'tap';
        this.meteorRunning = true;
        this.meteorItems = [];
        this.meteorNextId = 1;
        this.meteorLockedId = null;
        this.meteorManualLockId = null;
        this.meteorScore = 0;
        this.meteorCombo = 0;
        this.meteorLives = 3;
        this.meteorWave = 1;
        this.meteorDefeated = 0;
        this.meteorShuffledPool = this.shuffle(words.filter(w => w && w.word && w.meaning));
        this.meteorPoolIdx = 0;
        this.meteorSpawnAccum = 0;
        this.meteorLastFrame = performance.now();

        const lobby = document.getElementById('vocabGamesLobby');
        const matchArena = document.getElementById('matchGameArena');
        const meteorArena = document.getElementById('meteorGameArena');
        const overBox = document.getElementById('meteorGameOver');
        const targetBanner = document.getElementById('meteorTargetBanner');
        const tapBar = document.getElementById('meteorTapChoices');
        const typeBar = document.getElementById('meteorTypeControls');
        const modePill = document.getElementById('meteorModeBadge');

        if (lobby) lobby.style.display = 'none';
        if (matchArena) matchArena.style.display = 'none';
        if (meteorArena) meteorArena.style.display = 'block';
        if (overBox) overBox.style.display = 'none';
        if (targetBanner) targetBanner.style.display = this.meteorMode === 'tap' ? 'flex' : 'none';
        if (tapBar) tapBar.style.display = this.meteorMode === 'tap' ? 'grid' : 'none';
        if (typeBar) typeBar.style.display = this.meteorMode === 'type' ? 'flex' : 'none';
        if (modePill) modePill.textContent = this.meteorMode === 'type' ? '拼写拦截模式 (Gravity)' : '极速点选模式';

        const sky = document.getElementById('meteorSky');
        if (sky) sky.innerHTML = '';
        if (this.meteorMode === 'type') {
            const inp = document.getElementById('meteorTypeInput');
            if (inp) { inp.value = ''; inp.focus(); }
        }

        this.updateMeteorHud();
        this.spawnMeteor(true);
        this.refreshMeteorTapButtons(true);
        this.meteorLastFrame = performance.now();
        this.meteorRafId = requestAnimationFrame((ts) => this.meteorTick(ts));
    },

    nextMeteorWord() {
        const activeSet = new Set(
            this.meteorItems.map(m => String(m.wordObj?.word || '').trim().toLowerCase())
        );
        const validWords = this.currentWords.filter(w => w && w.word && w.meaning);
        if (!validWords.length) return null;

        for (let attempt = 0; attempt < Math.max(validWords.length, 8); attempt++) {
            if (this.meteorPoolIdx >= this.meteorShuffledPool.length) {
                this.meteorShuffledPool = this.shuffle(validWords);
                this.meteorPoolIdx = 0;
            }
            const candidate = this.meteorShuffledPool[this.meteorPoolIdx++];
            if (!candidate || !candidate.word || !candidate.meaning) continue;
            const key = String(candidate.word).trim().toLowerCase();
            if (!activeSet.has(key) || activeSet.size >= validWords.length) {
                return candidate;
            }
        }
        return validWords[0];
    },

    spawnMeteor(force = false) {
        const sky = document.getElementById('meteorSky');
        if (!sky || !this.meteorRunning) return false;
        const maxActive = this.meteorMode === 'tap' ? 2 : 3;
        if (this.meteorItems.length >= maxActive) return false;

        // Enforce strict vertical stagger so two meteors NEVER spawn side-by-side at the same y
        if (!force && this.meteorItems.some(m => m.y < 104)) {
            return false;
        }

        const w = this.nextMeteorWord();
        if (!w) return false;

        const speed = (this.meteorMode === 'type' ? 24 : 29) + Math.min(32, (this.meteorWave - 1) * 5.5);
        const id = this.meteorNextId++;

        const el = document.createElement('div');
        el.className = 'vg-meteor-rock';
        el.setAttribute('data-meteor-id', String(id));
        el.setAttribute('data-meteor-word', String(w.word || '').trim().toLowerCase());
        el.style.visibility = 'hidden';
        el.style.left = '0px';
        el.style.top = '-999px';
        el.innerHTML = this.meteorMode === 'type'
            ? `<span class="vg-meteor-label">${this.esc(w.meaning)}</span>`
            : `<span class="vg-meteor-lock-pill">🎯 锁定目标</span><span class="vg-meteor-word">${this.esc(w.word)}</span>${w.phonetic ? `<span class="vg-meteor-ph">${this.esc(w.phonetic)}</span>` : ''}`;
        sky.appendChild(el);

        // Measure actual rendered size so horizontal anti-overlap math is exact
        const pillW = Math.max(150, Math.min(260, el.offsetWidth || 190));
        const pillH = Math.max(52, el.offsetHeight || 62);
        const skyW = Math.max(300, sky.clientWidth || 720);
        const padX = 16;
        const maxLeft = Math.max(padX, skyW - pillW - padX);

        // Build candidate horizontal slots across the sky and pick one with zero horizontal overlap
        const numSlots = 11;
        const candidates = [];
        for (let i = 0; i < numSlots; i++) {
            const cx = Math.round(padX + ((maxLeft - padX) * i) / (numSlots - 1));
            let minGap = Infinity;
            for (const m of this.meteorItems) {
                const mw = m.w || 190;
                const gap = Math.max(m.x - (cx + pillW), cx - (m.x + mw));
                if (gap < minGap) minGap = gap;
            }
            candidates.push({ cx, minGap });
        }

        let x;
        if (this.meteorItems.length === 0) {
            // Pick a clean balanced lane for the first meteor
            const safePool = candidates.slice(1, candidates.length - 1);
            x = (safePool[Math.floor(Math.random() * safePool.length)] || candidates[0]).cx;
        } else {
            const separated = candidates.filter(c => c.minGap >= 36);
            if (separated.length > 0) {
                x = separated[Math.floor(Math.random() * separated.length)].cx;
            } else {
                // Narrow screen fallback: pick the farthest horizontal lane (vertical stagger >= 104px already prevents 2D overlap)
                candidates.sort((a, b) => b.minGap - a.minGap);
                x = candidates[0].cx;
            }
        }

        const startY = -Math.round(pillH * 0.25);
        el.style.left = `${x}px`;
        el.style.top = `${startY}px`;
        el.style.visibility = '';

        if (this.meteorMode === 'tap') {
            el.title = '点击可手动切换锁定此词';
            el.addEventListener('click', () => {
                if (!this.meteorRunning) return;
                if (!this.meteorItems.some(m => m.id === id)) return;
                this.meteorManualLockId = id;
                this.refreshMeteorTapButtons(true);
            });
        }

        this.meteorItems.push({ id, wordObj: w, x, y: startY, w: pillW, h: pillH, speed, el });
        if (this.meteorMode === 'tap') this.refreshMeteorTapButtons(false);
        return true;
    },

    getLockedMeteor() {
        if (!this.meteorItems.length) return null;
        if (this.meteorManualLockId != null) {
            const manual = this.meteorItems.find(m => m.id === this.meteorManualLockId);
            if (manual) return manual;
            this.meteorManualLockId = null;
        }
        return this.meteorItems.reduce((a, b) => (b.y > a.y ? b : a), this.meteorItems[0]);
    },

    refreshMeteorTapButtons(forceRebuild = false) {
        const bar = document.getElementById('meteorTapChoices');
        const banner = document.getElementById('meteorTargetBanner');
        if (!bar || this.meteorMode !== 'tap') return;

        const target = this.getLockedMeteor();
        if (!target) {
            this.meteorLockedId = null;
            bar.innerHTML = '';
            if (banner) banner.innerHTML = '';
            return;
        }

        this.meteorItems.forEach(m => {
            const isTarget = m.id === target.id;
            m.el.classList.toggle('is-locked-target', isTarget);
            m.el.classList.toggle('is-secondary-meteor', !isTarget);
        });

        const targetWord = target.wordObj;
        if (banner) {
            banner.innerHTML = `
                <span class="vg-target-chip"><i class="fa-solid fa-crosshairs"></i> 当前锁定</span>
                <strong class="vg-target-word">${this.esc(targetWord.word)}</strong>
                ${targetWord.phonetic ? `<span class="vg-target-ph">${this.esc(targetWord.phonetic)}</span>` : ''}
                <span class="vg-target-hint">选择下方对应中文释义发射拦截</span>
            `;
        }

        // Keep existing 4 buttons stable if the locked target did NOT change (prevents mid-click reshuffling!)
        if (!forceRebuild && this.meteorLockedId === target.id && bar.querySelectorAll('.vg-tap-btn').length === 4) {
            return;
        }
        this.meteorLockedId = target.id;

        const targetKey = String(targetWord.word || '').trim().toLowerCase();
        const targetMeaningKey = String(targetWord.meaning || '').trim().toLowerCase();
        const usedMeanings = new Set([targetMeaningKey]);
        const distractors = [];
        const pool = this.shuffle(this.currentWords);
        for (const w of pool) {
            if (!w || !w.word || !w.meaning) continue;
            const wKey = String(w.word).trim().toLowerCase();
            const mKey = String(w.meaning).trim().toLowerCase();
            if (wKey === targetKey || !mKey || usedMeanings.has(mKey)) continue;
            usedMeanings.add(mKey);
            distractors.push(w);
            if (distractors.length >= 3) break;
        }
        const choices = this.shuffle([targetWord, ...distractors]);

        bar.innerHTML = choices.map(c => `
            <button type="button" class="vg-tap-btn" data-tap-word="${this.esc(String(c.word || '').trim().toLowerCase())}" data-target-id="${target.id}">
                ${this.esc(c.meaning)}
            </button>
        `).join('');

        bar.querySelectorAll('.vg-tap-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                const pickedWord = btn.getAttribute('data-tap-word');
                this.handleMeteorTapChoice(target.id, pickedWord, btn.textContent.trim(), btn);
            });
        });
    },

    handleMeteorTapChoice(targetMeteorId, pickedWordLower, chosenMeaningText, btnEl = null) {
        if (!this.meteorRunning) return;
        const meteor = this.meteorItems.find(m => m.id === targetMeteorId);
        if (!meteor) return; // Guard against stale clicks right after meteor disappeared
        const correctLower = String(meteor.wordObj.word || '').trim().toLowerCase();
        if (pickedWordLower === correctLower) {
            this.destroyMeteor(meteor, true);
        } else {
            this.meteorCombo = 0;
            this.meteorLives = Math.max(0, this.meteorLives - 1);
            if (btnEl) {
                btnEl.classList.add('is-wrong-choice');
                setTimeout(() => btnEl && btnEl.classList.remove('is-wrong-choice'), 380);
            }
            if (window.sounds) sounds.playWrong();
            if (meteor.wordObj.id) API.quiz.submitAnswer(meteor.wordObj.id, false).catch(() => {});
            if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
                API.tracking.recordQuestion({
                    type: 'vocab_game',
                    word: meteor.wordObj.word,
                    meaning: meteor.wordObj.meaning || '',
                    prompt: `词雨防线 · 拦截「${meteor.wordObj.word}」`,
                    chosen: chosenMeaningText,
                    correct: meteor.wordObj.meaning || '',
                    is_correct: false,
                    mode: '词雨防线'
                });
            }
            showToast(`点错了！${meteor.wordObj.word} = ${meteor.wordObj.meaning}`, 'error');
            this.updateMeteorHud();
            if (this.meteorLives <= 0) this.endMeteorGame();
        }
    },

    submitMeteorTypedAnswer() {
        if (!this.meteorRunning) return;
        const inp = document.getElementById('meteorTypeInput');
        const val = (inp?.value || '').trim().toLowerCase();
        if (!val) return;
        const match = this.meteorItems.find(m => m.wordObj.word.trim().toLowerCase() === val);
        if (match) {
            if (inp) inp.value = '';
            this.destroyMeteor(match, true);
        } else {
            if (window.sounds) sounds.playWrong();
            if (inp) {
                inp.classList.add('is-shake');
                setTimeout(() => inp.classList.remove('is-shake'), 300);
                inp.select();
            }
        }
    },

    destroyMeteor(meteor, scored = true) {
        this.meteorItems = this.meteorItems.filter(m => m.id !== meteor.id);
        if (this.meteorLockedId === meteor.id) this.meteorLockedId = null;
        if (this.meteorManualLockId === meteor.id) this.meteorManualLockId = null;
        if (meteor.el) {
            meteor.el.classList.add('is-blasted');
            setTimeout(() => meteor.el && meteor.el.remove(), 220);
        }
        if (scored) {
            this.meteorCombo++;
            this.meteorDefeated++;
            this.meteorScore += 10 + Math.min(20, this.meteorCombo * 2);
            this.meteorWave = 1 + Math.floor(this.meteorDefeated / 6);
            if (window.sounds) sounds.playCorrect();
            this.speakWord(meteor.wordObj.word);
            if (meteor.wordObj.id) API.quiz.submitAnswer(meteor.wordObj.id, true).catch(() => {});
            if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
                API.tracking.recordQuestion({
                    type: 'vocab_game',
                    word: meteor.wordObj.word,
                    meaning: meteor.wordObj.meaning || '',
                    prompt: `词雨防线 · 拦截「${meteor.wordObj.word}」`,
                    chosen: this.meteorMode === 'type' ? meteor.wordObj.word : (meteor.wordObj.meaning || ''),
                    correct: `${meteor.wordObj.word} — ${meteor.wordObj.meaning || ''}`,
                    is_correct: true,
                    mode: this.meteorMode === 'type' ? '词雨防线 · 拼写' : '词雨防线 · 点选'
                });
            }
        }
        this.updateMeteorHud();
        if (this.meteorItems.length === 0 && this.meteorRunning) {
            this.meteorSpawnAccum = 0;
            this.spawnMeteor(true);
            if (this.meteorMode === 'tap') this.refreshMeteorTapButtons(true);
        } else if (this.meteorMode === 'tap') {
            this.refreshMeteorTapButtons(true);
        }
    },

    meteorTick(ts) {
        if (!this.meteorRunning) return;
        const dt = Math.min(0.1, Math.max(0, (ts - this.meteorLastFrame) / 1000));
        this.meteorLastFrame = ts;

        const sky = document.getElementById('meteorSky');
        const skyH = sky ? Math.max(240, sky.clientHeight || 300) : 300;
        const maxActive = this.meteorMode === 'tap' ? 2 : 3;
        const spawnInterval = Math.max(2200, 3800 - (this.meteorWave - 1) * 240);

        if (this.meteorItems.length >= maxActive) {
            // Keep accumulator gently primed so the replacement spawns smoothly ~1.2s after a clear
            this.meteorSpawnAccum = Math.min(this.meteorSpawnAccum, spawnInterval * 0.65);
        } else {
            this.meteorSpawnAccum += dt * 1000;
            if (this.meteorSpawnAccum >= spawnInterval) {
                const spawned = this.spawnMeteor(false);
                if (spawned) {
                    this.meteorSpawnAccum = 0;
                } else {
                    // Deferred waiting for vertical clearance; retry cleanly on subsequent frames
                    this.meteorSpawnAccum = spawnInterval;
                }
            }
        }

        const missed = [];
        for (const m of this.meteorItems) {
            m.y += m.speed * dt;
            if (m.el) m.el.style.top = `${Math.round(m.y)}px`;
            const floorY = Math.max(190, skyH - (m.h || 56) + 6);
            if (m.y >= floorY) missed.push(m);
        }

        for (const m of missed) {
            this.meteorItems = this.meteorItems.filter(x => x.id !== m.id);
            if (this.meteorLockedId === m.id) this.meteorLockedId = null;
            if (this.meteorManualLockId === m.id) this.meteorManualLockId = null;
            if (m.el) m.el.remove();
            this.meteorCombo = 0;
            this.meteorLives = Math.max(0, this.meteorLives - 1);
            if (window.sounds) sounds.playWrong();
            if (m.wordObj.id) API.quiz.submitAnswer(m.wordObj.id, false).catch(() => {});
            if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
                API.tracking.recordQuestion({
                    type: 'vocab_game',
                    word: m.wordObj.word,
                    meaning: m.wordObj.meaning || '',
                    prompt: `词雨防线 · 陨石坠落未拦截`,
                    chosen: '未及时答出',
                    correct: `${m.wordObj.word} — ${m.wordObj.meaning || ''}`,
                    is_correct: false,
                    mode: '词雨防线'
                });
            }
            showToast(`防线被击中！${m.wordObj.word} = ${m.wordObj.meaning}`, 'error');
        }

        if (missed.length) {
            this.updateMeteorHud();
            if (this.meteorLives <= 0) {
                this.endMeteorGame();
                return;
            }
            if (this.meteorItems.length === 0) {
                this.meteorSpawnAccum = 0;
                this.spawnMeteor(true);
            }
            if (this.meteorMode === 'tap') this.refreshMeteorTapButtons(true);
        }

        this.meteorRafId = requestAnimationFrame((nextTs) => this.meteorTick(nextTs));
    },

    updateMeteorHud() {
        const sEl = document.getElementById('meteorScoreText');
        const cEl = document.getElementById('meteorComboText');
        const wEl = document.getElementById('meteorWaveText');
        const lEl = document.getElementById('meteorLivesText');
        if (sEl) sEl.textContent = this.meteorScore;
        if (cEl) cEl.textContent = `${this.meteorCombo}x`;
        if (wEl) wEl.textContent = `Wave ${this.meteorWave}`;
        if (lEl) lEl.textContent = '❤️'.repeat(this.meteorLives) + '🖤'.repeat(Math.max(0, 3 - this.meteorLives));
    },

    endMeteorGame() {
        this.meteorRunning = false;
        if (this.meteorRafId) {
            cancelAnimationFrame(this.meteorRafId);
            this.meteorRafId = null;
        }
        const over = document.getElementById('meteorGameOver');
        const title = document.getElementById('meteorOverTitle');
        const sub = document.getElementById('meteorOverSub');
        if (title) title.textContent = `防线结束 · 最终得分 ${this.meteorScore} 分`;
        if (sub) sub.textContent = `成功拦截 ${this.meteorDefeated} 颗词汇陨石（第 ${this.meteorWave} 波）。所有遗漏的生词已自动记入错题档案！`;
        if (over) over.style.display = 'flex';
    }
};

window.VocabGamesModule = VocabGamesModule;
