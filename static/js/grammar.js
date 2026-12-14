// Packet 4 Grammar Studio: Animated Video Player, Multi-Select & Sentence-Combine Grader, Mind Map & Mistake Loop

const PRE_RENDERED_VIDEO_IDS = new Set([
    'kp1_placement', 'kp2_subjects', 'kp3_objects', 'kp4_whose', 'kp5_where_when', 'kp6_commas',
    'kp1_q1', 'kp1_q2', 'kp1_q3', 'kp1_q4', 'kp1_q5',
    'kp2_q1', 'kp2_q2', 'kp2_q3', 'kp2_q4', 'kp2_q5', 'kp2_q6',
    'kp3_q1', 'kp3_q2', 'kp3_q3', 'kp3_q4', 'kp3_q5', 'kp3_q6',
    'kp4_q1', 'kp4_q2', 'kp4_q3', 'kp4_q4', 'kp4_q5',
    'kp5_q1', 'kp5_q2', 'kp5_q3', 'kp5_q4', 'kp5_q5', 'kp5_q6',
    'kp6_q1', 'kp6_q2', 'kp6_q3', 'kp6_q4', 'kp6_q5', 'kp6_q6'
]);

const GrammarVideoPlayer = {
    scenes: [],
    currentIndex: 0,
    isPlaying: false,
    timerId: null,
    progressRaf: null,
    sceneStartTime: 0,
    speakEnabled: false,
    onComplete: null,
    loadSeq: 0,
    realControlsBound: false,
    speeds: [1.0, 1.25, 0.75],
    speedIndex: 0,

    fmtSec(sec) {
        const s = Number.isFinite(sec) && sec > 0 ? Math.floor(sec) : 0;
        const m = Math.floor(s / 60);
        const rem = s % 60;
        return `${m}:${rem < 10 ? '0' : ''}${rem}`;
    },

    bindRealVideoControls() {
        if (this.realControlsBound) return;
        const realVideo = document.getElementById('gRealVideoEl');
        const playBtn = document.getElementById('gRealPlayBtn');
        const replayBtn = document.getElementById('gRealReplayBtn');
        const seekBar = document.getElementById('gRealSeekBar');
        const timeText = document.getElementById('gRealTimeText');
        const speedBtn = document.getElementById('gRealSpeedBtn');
        const muteBtn = document.getElementById('gRealMuteBtn');
        const loadingOverlay = document.getElementById('gVideoLoadingOverlay');
        if (!realVideo) return;
        this.realControlsBound = true;

        const syncPlayIcon = () => {
            if (!playBtn) return;
            playBtn.innerHTML = realVideo.paused
                ? '<i class="fa-solid fa-play"></i>'
                : '<i class="fa-solid fa-pause"></i>';
        };
        const syncMuteIcon = () => {
            if (!muteBtn) return;
            muteBtn.innerHTML = realVideo.muted || realVideo.volume === 0
                ? '<i class="fa-solid fa-volume-xmark"></i>'
                : '<i class="fa-solid fa-volume-high"></i>';
        };
        const syncTime = () => {
            const dur = Number.isFinite(realVideo.duration) ? realVideo.duration : 0;
            const cur = Number.isFinite(realVideo.currentTime) ? realVideo.currentTime : 0;
            if (timeText) timeText.textContent = `${this.fmtSec(cur)} / ${this.fmtSec(dur)}`;
            if (seekBar && dur > 0) {
                seekBar.value = String(Math.round((cur / dur) * 1000));
            }
        };

        realVideo.addEventListener('play', syncPlayIcon);
        realVideo.addEventListener('pause', syncPlayIcon);
        realVideo.addEventListener('ended', () => {
            syncPlayIcon();
            if (typeof this.onComplete === 'function') {
                const cb = this.onComplete;
                this.onComplete = null;
                cb();
            }
        });
        realVideo.addEventListener('volumechange', syncMuteIcon);
        realVideo.addEventListener('timeupdate', syncTime);
        realVideo.addEventListener('loadedmetadata', syncTime);
        realVideo.addEventListener('loadeddata', () => {
            if (loadingOverlay) loadingOverlay.style.display = 'none';
            syncTime();
        });
        realVideo.addEventListener('canplay', () => {
            if (loadingOverlay) loadingOverlay.style.display = 'none';
        });
        realVideo.addEventListener('waiting', () => {
            if (realVideo.getAttribute('src') && loadingOverlay) {
                loadingOverlay.style.display = 'flex';
            }
        });
        realVideo.addEventListener('playing', () => {
            if (loadingOverlay) loadingOverlay.style.display = 'none';
            syncPlayIcon();
        });
        realVideo.addEventListener('click', () => {
            if (realVideo.paused) realVideo.play().catch(() => {});
            else realVideo.pause();
        });

        if (playBtn) {
            playBtn.onclick = () => {
                if (realVideo.paused) realVideo.play().catch(() => {});
                else realVideo.pause();
            };
        }
        if (replayBtn) {
            replayBtn.onclick = () => {
                realVideo.currentTime = 0;
                realVideo.play().catch(() => {});
            };
        }
        if (seekBar) {
            seekBar.addEventListener('input', () => {
                const dur = Number.isFinite(realVideo.duration) ? realVideo.duration : 0;
                if (dur > 0) {
                    realVideo.currentTime = (Number(seekBar.value) / 1000) * dur;
                }
            });
        }
        if (speedBtn) {
            speedBtn.onclick = () => {
                this.speedIndex = (this.speedIndex + 1) % this.speeds.length;
                const rate = this.speeds[this.speedIndex];
                realVideo.playbackRate = rate;
                speedBtn.textContent = `${rate.toFixed(rate === 1 ? 1 : 2).replace(/0$/, '')}x`;
            };
        }
        if (muteBtn) {
            muteBtn.onclick = () => {
                realVideo.muted = !realVideo.muted;
                syncMuteIcon();
            };
        }
    },

    bindControls() {
        const btnPlay = document.getElementById('gVideoPlayBtn');
        const btnRestart = document.getElementById('gVideoRestartBtn');
        const btnPrev = document.getElementById('gVideoPrevBtn');
        const btnNext = document.getElementById('gVideoNextBtn');
        const btnVoice = document.getElementById('gVideoVoiceBtn');

        if (btnPlay) {
            btnPlay.onclick = () => {
                if (this.isPlaying) this.pause();
                else this.play();
            };
        }
        if (btnRestart) {
            btnRestart.onclick = () => {
                this.loadScene(0, true);
            };
        }
        if (btnPrev) {
            btnPrev.onclick = () => {
                if (this.currentIndex > 0) this.loadScene(this.currentIndex - 1, this.isPlaying);
            };
        }
        if (btnNext) {
            btnNext.onclick = () => {
                if (this.currentIndex < this.scenes.length - 1) {
                    this.loadScene(this.currentIndex + 1, this.isPlaying);
                } else {
                    this.pause();
                }
            };
        }
        if (btnVoice) {
            btnVoice.onclick = () => {
                this.speakEnabled = !this.speakEnabled;
                btnVoice.classList.toggle('active', this.speakEnabled);
                btnVoice.innerHTML = this.speakEnabled
                    ? '<i class="fa-solid fa-volume-high"></i> 语音讲解: 开'
                    : '<i class="fa-solid fa-volume-xmark"></i> 语音讲解: 关';
                if (!this.speakEnabled && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                } else if (this.speakEnabled) {
                    this.speakCurrentScene();
                }
            };
        }
    },

    getVideoBasePath() {
        return window.EC_SEED_DATA ? './videos' : '/static/videos';
    },

    showFallbackSlides() {
        const realWrap = document.getElementById('gRealVideoWrap');
        const realVideo = document.getElementById('gRealVideoEl');
        const loadingOverlay = document.getElementById('gVideoLoadingOverlay');
        const fallbackWrap = document.getElementById('gVideoFallbackWrap');
        const dotsWrap = document.getElementById('gVideoDots');

        if (loadingOverlay) loadingOverlay.style.display = 'none';
        if (realVideo) {
            realVideo.pause();
            realVideo.removeAttribute('src');
            realVideo.load();
        }
        if (realWrap) realWrap.style.display = 'none';
        if (fallbackWrap) fallbackWrap.style.display = 'block';
        if (dotsWrap) dotsWrap.style.display = 'flex';

        this.bindControls();
        this.renderTimelineDots();
        if (this.scenes.length > 0) {
            this.loadScene(0, true);
        }
    },

    async load(scenes, title, onComplete = null, videoId = null) {
        const mySeq = ++this.loadSeq;
        this.stop();
        this.bindRealVideoControls();
        this.scenes = scenes || [];
        this.onComplete = onComplete;
        const headerTitle = document.getElementById('gVideoTitle');
        if (headerTitle) headerTitle.textContent = title || 'Quick Reminder Video';

        const realWrap = document.getElementById('gRealVideoWrap');
        const realVideo = document.getElementById('gRealVideoEl');
        const loadingOverlay = document.getElementById('gVideoLoadingOverlay');
        const fallbackWrap = document.getElementById('gVideoFallbackWrap');
        const dotsWrap = document.getElementById('gVideoDots');
        const stepCounter = document.getElementById('gVideoStepText');
        const seekBar = document.getElementById('gRealSeekBar');
        const timeText = document.getElementById('gRealTimeText');

        // Immediately clear any previous video frame so stale frames NEVER flash
        if (realVideo) {
            realVideo.pause();
            realVideo.removeAttribute('src');
            realVideo.load();
            realVideo.playbackRate = this.speeds[this.speedIndex] || 1.0;
        }
        if (seekBar) seekBar.value = '0';
        if (timeText) timeText.textContent = '0:00 / 0:00';

        // Try loading pre-rendered kinetic 24fps MP4 video first (only if pre-rendered, avoiding 404 noise)
        if (videoId && PRE_RENDERED_VIDEO_IDS.has(videoId) && realVideo && realWrap) {
            const mp4Url = `${this.getVideoBasePath()}/${encodeURIComponent(videoId)}.mp4?v=6`;
            if (fallbackWrap) fallbackWrap.style.display = 'none';
            if (dotsWrap) dotsWrap.style.display = 'none';
            if (stepCounter) stepCounter.textContent = '24fps MP4 · AI 语音';
            realWrap.style.display = 'block';
            if (loadingOverlay) loadingOverlay.style.display = 'flex';

            const loadedOk = await new Promise((resolve) => {
                let settled = false;
                const finish = (ok) => {
                    if (settled) return;
                    settled = true;
                    realVideo.removeEventListener('loadeddata', onReady);
                    realVideo.removeEventListener('canplay', onReady);
                    realVideo.removeEventListener('error', onErr);
                    clearTimeout(timeoutId);
                    resolve(ok);
                };
                const onReady = () => finish(true);
                const onErr = () => finish(false);
                const timeoutId = setTimeout(() => finish(realVideo.readyState >= 2), 6000);

                realVideo.addEventListener('loadeddata', onReady, { once: true });
                realVideo.addEventListener('canplay', onReady, { once: true });
                realVideo.addEventListener('error', onErr, { once: true });
                realVideo.src = mp4Url;
                realVideo.load();
            });

            if (mySeq !== this.loadSeq) return; // superseded by newer load()

            if (loadedOk) {
                if (loadingOverlay) loadingOverlay.style.display = 'none';
                realVideo.currentTime = 0;
                realVideo.play().catch(() => {
                    // Autoplay blocked by browser policy: video first frame is ready & visible, user can click Play
                });
                return;
            }
        }

        if (mySeq !== this.loadSeq) return;
        this.showFallbackSlides();
    },

    pauseMedia() {
        this.pause();
        const realVideo = document.getElementById('gRealVideoEl');
        if (realVideo && !realVideo.paused) {
            realVideo.pause();
        }
    },

    renderTimelineDots() {
        const dotsWrap = document.getElementById('gVideoDots');
        if (!dotsWrap) return;
        dotsWrap.innerHTML = '';
        this.scenes.forEach((sc, idx) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'g-video-dot';
            dot.textContent = `0${idx + 1}`;
            dot.title = sc.badge || `Scene ${idx + 1}`;
            dot.onclick = () => this.loadScene(idx, true);
            dotsWrap.appendChild(dot);
        });
    },

    loadScene(idx, autoPlay = true) {
        this.clearTimers();
        this.currentIndex = Math.max(0, Math.min(idx, this.scenes.length - 1));
        const sc = this.scenes[this.currentIndex];
        if (!sc) return;

        const badgeEl = document.getElementById('gVideoSceneBadge');
        const titleEl = document.getElementById('gVideoSceneTitle');
        const leftEl = document.getElementById('gVideoLeftLine');
        const rightEl = document.getElementById('gVideoRightLine');
        const resultEl = document.getElementById('gVideoResultLine');
        const tipEl = document.getElementById('gVideoCnTip');
        const pillEl = document.getElementById('gVideoRulePill');
        const stepCounter = document.getElementById('gVideoStepText');

        if (badgeEl) badgeEl.textContent = sc.badge || '';
        if (titleEl) titleEl.textContent = sc.title || '';
        if (leftEl) leftEl.textContent = sc.leftSentence || '';
        if (rightEl) rightEl.textContent = sc.rightSentence || '';
        if (resultEl) resultEl.textContent = sc.resultSentence || '';
        if (tipEl) tipEl.textContent = sc.cnTip || '';
        if (pillEl) pillEl.textContent = sc.rulePill || '';
        if (stepCounter) stepCounter.textContent = `${this.currentIndex + 1} / ${this.scenes.length}`;

        // Restart CSS keyframe animation on stage card
        const stageBody = document.getElementById('gVideoStageBody');
        if (stageBody) {
            stageBody.classList.remove('animate-in');
            void stageBody.offsetWidth;
            stageBody.classList.add('animate-in');
        }

        document.querySelectorAll('#gVideoDots .g-video-dot').forEach((d, i) => {
            d.classList.toggle('active', i === this.currentIndex);
            d.classList.toggle('done', i < this.currentIndex);
        });

        if (autoPlay) {
            this.play();
        } else {
            this.updatePlayBtn(false);
        }
    },

    play() {
        if (!this.scenes.length) return;
        this.clearTimers();
        this.isPlaying = true;
        this.updatePlayBtn(true);

        const sc = this.scenes[this.currentIndex];
        const duration = sc.duration || 4500;
        this.sceneStartTime = performance.now();

        if (this.speakEnabled) {
            this.speakCurrentScene();
        }

        const fill = document.getElementById('gVideoProgressFill');
        const tick = (now) => {
            if (!this.isPlaying) return;
            const elapsed = now - this.sceneStartTime;
            const pct = Math.min(100, (elapsed / duration) * 100);
            if (fill) fill.style.width = `${pct}%`;
            if (elapsed < duration) {
                this.progressRaf = requestAnimationFrame(tick);
            }
        };
        this.progressRaf = requestAnimationFrame(tick);

        this.timerId = setTimeout(() => {
            if (this.currentIndex < this.scenes.length - 1) {
                this.loadScene(this.currentIndex + 1, true);
            } else {
                this.isPlaying = false;
                this.updatePlayBtn(false);
                if (fill) fill.style.width = '100%';
                if (typeof this.onComplete === 'function') this.onComplete();
            }
        }, duration);
    },

    pause() {
        this.isPlaying = false;
        this.clearTimers();
        this.updatePlayBtn(false);
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    },

    stop() {
        this.pause();
        const fill = document.getElementById('gVideoProgressFill');
        if (fill) fill.style.width = '0%';
        const loadingOverlay = document.getElementById('gVideoLoadingOverlay');
        if (loadingOverlay) loadingOverlay.style.display = 'none';
        const realVideo = document.getElementById('gRealVideoEl');
        if (realVideo) {
            realVideo.pause();
            if (realVideo.getAttribute('src')) {
                realVideo.removeAttribute('src');
                realVideo.load();
            }
        }
    },

    clearTimers() {
        if (this.timerId) {
            clearTimeout(this.timerId);
            this.timerId = null;
        }
        if (this.progressRaf) {
            cancelAnimationFrame(this.progressRaf);
            this.progressRaf = null;
        }
    },

    updatePlayBtn(playing) {
        const btn = document.getElementById('gVideoPlayBtn');
        if (!btn) return;
        btn.innerHTML = playing
            ? '<i class="fa-solid fa-pause"></i> 暂停'
            : '<i class="fa-solid fa-play"></i> 播放';
    },

    speakCurrentScene() {
        if (!('speechSynthesis' in window)) return;
        const sc = this.scenes[this.currentIndex];
        if (!sc) return;
        window.speechSynthesis.cancel();
        const text = `${sc.title}. ${sc.cnTip || ''}`;
        const u = new SpeechSynthesisUtterance(text);
        u.rate = 0.98;
        window.speechSynthesis.speak(u);
    }
};

function buildMistakeVideoScenes(mistake) {
    const q = mistake.question;
    const mm = q.mindMap || {};
    const origText = q.type === 'multi' ? q.sentence : (q.sentences || []).join('  +  ');
    const correctDisplay = q.type === 'multi'
        ? (q.correctAnswers || []).join(' / ')
        : q.sampleAnswer;

    return [
        {
            duration: 4500,
            badge: 'Step 1 · 锁定先行词与从句位置',
            title: `先看原题结构 (${q.sourceTag || 'Packet 4'})`,
            leftSentence: origText,
            rightSentence: `先行词：${mm.antecedent || '被修饰名词'}`,
            resultSentence: `位置/类型：${mm.placement || '定语从句紧跟先行词'}`,
            cnTip: `解题第一步：先找到被修饰的名词（${mm.antecedent || ''}），确定它在从句里充当什么成分。`,
            rulePill: mm.role || '分析关系词在从句中的成分'
        },
        {
            duration: 5000,
            badge: 'Step 2 · 诊断你的作答误区',
            title: '为什么刚才的答案不对？',
            leftSentence: `你的作答：${mistake.userAnswerText || '（未选）'}`,
            rightSentence: `触发诊断：${mistake.diagnosis || mm.trap || '关系词或结构不符合语法规则'}`,
            resultSentence: `关键规律：${mm.role || ''}`,
            cnTip: `避坑要点：${mm.trap || q.hint || ''}`,
            rulePill: '先判先行词(人/物/地/时) → 再判成分(主/宾/定/状) → 再看逗号'
        },
        {
            duration: 4500,
            badge: 'Step 3 · 满分正确表达',
            title: '套用规则后的完整正确答案',
            leftSentence: origText,
            rightSentence: `✅ 正确答案：${correctDisplay}`,
            resultSentence: q.hint || '牢记该规律，下一轮错题重做一定一次通过！',
            cnTip: '点击下方“重做错题”或继续查看其他错题的思维导图。',
            rulePill: `记住正解：${correctDisplay}`
        }
    ];
}

function gEscapeHtml(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function normalizeSentence(str) {
    return String(str || '')
        .replace(/[’‘`]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/，/g, ',')
        .replace(/。/g, '.')
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;?!])/g, '$1')
        .replace(/([,])([^\s])/g, '$1 $2')
        .replace(/[.?!]+$/, '')
        .trim()
        .toLowerCase();
}

function levenshteinDist(a, b) {
    const s = String(a || '');
    const t = String(b || '');
    const m = s.length;
    const n = t.length;
    if (m === 0) return n;
    if (n === 0) return m;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = 0; i <= m; i++) dp[i][0] = i;
    for (let j = 0; j <= n; j++) dp[0][j] = j;
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            const cost = s[i - 1] === t[j - 1] ? 0 : 1;
            dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
        }
    }
    return dp[m][n];
}

function tokenizeSentence(normStr) {
    // Separate commas as independent tokens so comma diffs are diagnosed with 100% precision
    const spaced = String(normStr || '').replace(/,/g, ' , ').replace(/\s+/g, ' ').trim();
    return spaced ? spaced.split(' ') : [];
}

function tokenizeDisplaySentence(rawStr) {
    const clean = String(rawStr || '')
        .replace(/[’‘`]/g, "'")
        .replace(/[“”]/g, '"')
        .replace(/，/g, ',')
        .replace(/。/g, '.')
        .replace(/\s+/g, ' ')
        .replace(/\s+([,.;?!])/g, '$1')
        .replace(/[.?!]+$/, '')
        .trim();
    const spaced = clean.replace(/,/g, ' , ').replace(/\s+/g, ' ').trim();
    return spaced ? spaced.split(' ') : [];
}

function alignTokensLcs(userToks, refToks) {
    const uLow = userToks.map(t => t.toLowerCase());
    const rLow = refToks.map(t => t.toLowerCase());
    const m = uLow.length;
    const n = rLow.length;
    const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
        for (let j = n - 1; j >= 0; j--) {
            dp[i][j] = uLow[i] === rLow[j]
                ? 1 + dp[i + 1][j + 1]
                : Math.max(dp[i + 1][j], dp[i][j + 1]);
        }
    }
    const ops = [];
    let i = 0;
    let j = 0;
    while (i < m && j < n) {
        if (uLow[i] === rLow[j]) {
            ops.push({ type: 'eq', u: userToks[i], r: refToks[j] });
            i++; j++;
        } else if (dp[i + 1][j] >= dp[i][j + 1]) {
            ops.push({ type: 'del', u: userToks[i] });
            i++;
        } else {
            ops.push({ type: 'ins', r: refToks[j] });
            j++;
        }
    }
    while (i < m) ops.push({ type: 'del', u: userToks[i++] });
    while (j < n) ops.push({ type: 'ins', r: refToks[j++] });

    // Merge adjacent del + ins into sub (replacement) pairs for crisp typo / word-choice detection
    const merged = [];
    for (let k = 0; k < ops.length; k++) {
        if (ops[k].type === 'del' && k + 1 < ops.length && ops[k + 1].type === 'ins') {
            merged.push({ type: 'sub', u: ops[k].u, r: ops[k + 1].r });
            k++;
        } else if (ops[k].type === 'ins' && k + 1 < ops.length && ops[k + 1].type === 'del') {
            merged.push({ type: 'sub', u: ops[k + 1].u, r: ops[k].r });
            k++;
        } else {
            merged.push(ops[k]);
        }
    }
    return merged;
}

function buildSentenceDiffHtml(ops) {
    if (!ops || !ops.length) return '';
    const parts = [];
    for (const op of ops) {
        if (op.type === 'eq') {
            const sep = op.r === ',' ? '' : ' ';
            parts.push(`${parts.length ? sep : ''}<span>${gEscapeHtml(op.r)}</span>`);
        } else if (op.type === 'sub') {
            const sep = op.r === ',' ? '' : ' ';
            parts.push(
                `${parts.length ? sep : ''}<span class="g-diff-sub"><del>${gEscapeHtml(op.u)}</del><i class="fa-solid fa-arrow-right"></i><ins>${gEscapeHtml(op.r)}</ins></span>`
            );
        } else if (op.type === 'del') {
            parts.push(`${parts.length ? ' ' : ''}<del class="g-diff-del" title="多余词">${gEscapeHtml(op.u)}</del>`);
        } else if (op.type === 'ins') {
            const sep = op.r === ',' ? '' : ' ';
            parts.push(`${parts.length ? sep : ''}<ins class="g-diff-ins" title="漏掉的词/标点">${gEscapeHtml(op.r)}</ins>`);
        }
    }
    return `<div class="g-diff-line"><span class="g-diff-label">逐词对比：</span>${parts.join('')}</div>`;
}

const REL_PRONOUNS = new Set(['who', 'whom', 'whose', 'which', 'that', 'where', 'when', 'what']);

function gradeCombinedSentence(userRaw, question) {
    const userNorm = normalizeSentence(userRaw);
    if (!userNorm) {
        return { isCorrect: false, diagnosis: '尚未输入合并后的句子。', diffHtml: '', bestRef: question.sampleAnswer || '' };
    }

    const acceptedRaw = (question.accepted && question.accepted.length)
        ? question.accepted
        : (question.sampleAnswer ? [question.sampleAnswer] : []);
    const acceptedNorms = acceptedRaw.map(normalizeSentence);
    if (acceptedNorms.includes(userNorm)) {
        return { isCorrect: true, diagnosis: '', diffHtml: '', bestRef: userRaw };
    }

    // Pick closest accepted answer so diagnostics compare against the student's actual intended relative pronoun/clause order
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < acceptedNorms.length; i++) {
        const d = levenshteinDist(userNorm, acceptedNorms[i]);
        if (d < bestScore) {
            bestScore = d;
            bestIdx = i;
        }
    }
    const bestRaw = acceptedRaw[bestIdx] || question.sampleAnswer || '';
    const bestNorm = acceptedNorms[bestIdx] || normalizeSentence(bestRaw);

    const userDispToks = tokenizeDisplaySentence(userRaw);
    const refDispToks = tokenizeDisplaySentence(bestRaw);
    const ops = alignTokensLcs(userDispToks, refDispToks);
    const diffHtml = buildSentenceDiffHtml(ops);

    const subs = ops.filter(o => o.type === 'sub');
    const dels = ops.filter(o => o.type === 'del');
    const ins = ops.filter(o => o.type === 'ins');

    // 1. Pure Spelling / Typo Check (e.g., lyiing -> lying!) — grammar structure is 100% right!
    if (dels.length === 0 && ins.length === 0 && subs.length > 0 && subs.length <= 2) {
        const allTypos = subs.every(s => {
            const u = s.u.toLowerCase();
            const r = s.r.toLowerCase();
            if (REL_PRONOUNS.has(u) || REL_PRONOUNS.has(r) || u === ',' || r === ',') return false;
            const dist = levenshteinDist(u, r);
            return dist <= 2 || (Math.max(u.length, r.length) >= 6 && dist <= 3);
        });
        if (allTypos) {
            const typoDesc = subs.map(s => `把「${s.r}」拼写成了「${s.u}」`).join('，');
            return {
                isCorrect: false,
                diagnosis: `你的定语从句语法结构完全正确，但检测到拼写笔误：${typoDesc}。修正拼写后即可拿满分！`,
                diffHtml,
                bestRef: bestRaw
            };
        }
    }

    // 2. Comma-Only Error (Restrictive vs Nonrestrictive / KP6)
    const userNoComma = userNorm.replace(/,/g, '').replace(/\s+/g, ' ').trim();
    const refNoComma = bestNorm.replace(/,/g, '').replace(/\s+/g, ' ').trim();
    if (userNoComma === refNoComma) {
        const userCommas = (userNorm.match(/,/g) || []).length;
        const refCommas = (bestNorm.match(/,/g) || []).length;
        if (userCommas < refCommas) {
            return {
                isCorrect: false,
                diagnosis: '你的选词、拼写和语序都完全正确，但缺少【非限定性定语从句】所需的逗号！专有名词或特定唯一先行词后的定语从句，前后必须用逗号隔开。',
                diffHtml,
                bestRef: bestRaw
            };
        }
        return {
            isCorrect: false,
            diagnosis: '你的选词和语序都正确，但多加了不必要的逗号（限定性定语从句不需要逗号隔开）！',
            diffHtml,
            bestRef: bestRaw
        };
    }

    // 3. Explicit Grammar Traps: ", that", Double Subject, Redundant Object/Adverb
    if (/,\s*that\b/.test(userNorm)) {
        return {
            isCorrect: false,
            diagnosis: '触发核心禁区：非限定性定语从句（逗号后面）绝对不能用 that！请改为 which（指物/整句）或 who/whom（指人）。',
            diffHtml,
            bestRef: bestRaw
        };
    }
    const dblSubj = userNorm.match(/\b(who|which|that)\s+(he|she|it|they)\b/);
    if (dblSubj) {
        return {
            isCorrect: false,
            diagnosis: `犯了“双主语”错误：关系代词「${dblSubj[1]}」已经替代了主语，不能再保留后面的「${dblSubj[2]}」！删除「${dblSubj[2]}」即可。`,
            diffHtml,
            bestRef: bestRaw
        };
    }
    const redPron = userNorm.match(/\b(whom|which|that|who|where|when)\b.*\b(him|her|it|them|there|then)(?=\s*[,.;]|\s*$)/);
    if (redPron) {
        return {
            isCorrect: false,
            diagnosis: `从句中保留了多余的重复代词/副词「${redPron[2]}」！用关系词「${redPron[1]}」连接后，原句的「${redPron[2]}」必须彻底删除。`,
            diffHtml,
            bestRef: bestRaw
        };
    }

    // 4. Wrong Relative Pronoun Diagnosis (only the relative pronoun differs!)
    const relSubs = subs.filter(s => REL_PRONOUNS.has(s.u.toLowerCase()) || REL_PRONOUNS.has(s.r.toLowerCase()));
    if (relSubs.length > 0 && dels.length === 0 && ins.length === 0 && subs.length === relSubs.length) {
        const s = relSubs[0];
        let why = question.mindMap?.trap || question.hint || '';
        const ul = s.u.toLowerCase();
        const rl = s.r.toLowerCase();
        if (ul === 'who' && (rl === 'which' || rl === 'that')) why = 'who 只能指代人，此处先行词指物，应改用 which 或 that。';
        else if (ul === 'which' && (rl === 'who' || rl === 'whom')) why = 'which 只能指代物，此处先行词指人，应改用 who / whom。';
        else if (ul === 'where' && (rl === 'which' || rl === 'that')) why = 'where 只能作地点状语（可还原为 there），绝不能在动词前作主语！';
        else if (ul === 'that' && (rl === 'which' || rl === 'who' || rl === 'whom')) why = '有逗号的非限定性从句中禁用 that！';
        else if (rl === 'whose') why = '此处表示“某人/某物的”所有格关系，必须用 whose + 名词。';
        return {
            isCorrect: false,
            diagnosis: `关系词选择有误：你写了「${s.u}」，此处应改为「${s.r}」。${why}`,
            diffHtml,
            bestRef: bestRaw
        };
    }

    // 5. Missing Relative Pronoun
    const allowsOmission = acceptedNorms.some(a => !/\b(who|whom|whose|which|that|where|when)\b/.test(a));
    if (!/\b(who|whom|whose|which|that|where|when)\b/.test(userNorm) && !allowsOmission) {
        return {
            isCorrect: false,
            diagnosis: '句中缺少引导定语从句的关系词（如 who / which / that / whose / where / when），此处不可省略！',
            diffHtml,
            bestRef: bestRaw
        };
    }

    // 6. Clause Placement / Word Order Error (same words, wrong order!)
    const uWordsSorted = tokenizeSentence(userNoComma).slice().sort().join('|');
    const rWordsSorted = tokenizeSentence(refNoComma).slice().sort().join('|');
    if (uWordsSorted === rWordsSorted) {
        return {
            isCorrect: false,
            diagnosis: '你的选词和拼写全部正确，但【定语从句位置或语序有误】！记住 KP 01 位置铁律：定语从句必须紧跟在被修饰的名词（先行词）后面。',
            diffHtml,
            bestRef: bestRaw
        };
    }

    // 7. Specific Pinpointed Diff Summary (never vague generic boilerplate!)
    const specificNotes = [];
    if (subs.length) {
        const typoPairs = subs.filter(s => levenshteinDist(s.u.toLowerCase(), s.r.toLowerCase()) <= 2 && !REL_PRONOUNS.has(s.r.toLowerCase()));
        const wordPairs = subs.filter(s => !typoPairs.includes(s));
        if (typoPairs.length) {
            specificNotes.push(`拼写笔误：${typoPairs.map(s => `「${s.u}」→「${s.r}」`).join('、')}`);
        }
        if (wordPairs.length) {
            specificNotes.push(`用词需修改：${wordPairs.map(s => `「${s.u}」→「${s.r}」`).join('、')}`);
        }
    }
    const missingCommas = ins.filter(x => x.r === ',').length;
    const missingWords = ins.filter(x => x.r !== ',').map(x => x.r);
    const extraCommas = dels.filter(x => x.u === ',').length;
    const extraWords = dels.filter(x => x.u !== ',').map(x => x.u);

    if (missingCommas > 0) specificNotes.push(`缺少 ${missingCommas} 个逗号`);
    if (extraCommas > 0) specificNotes.push(`多写了 ${extraCommas} 个逗号`);
    if (missingWords.length) specificNotes.push(`漏写了「${missingWords.slice(0, 4).join(' ')}」`);
    if (extraWords.length) specificNotes.push(`多写了「${extraWords.slice(0, 4).join(' ')}」`);

    const summaryText = specificNotes.length
        ? `检测到具体偏差：${specificNotes.join('；')}。请对照下方逐词对比检查。`
        : '句式结构与标准合并写法存在差异，请对照下方逐词对比检查从句位置与关系词。';

    return {
        isCorrect: false,
        diagnosis: summaryText,
        diffHtml,
        bestRef: bestRaw
    };
}

const GrammarModule = {
    activeTopic: null,
    currentQuestions: [],
    currentIndex: 0,
    mistakes: [],
    firstTryCorrectCount: 0,
    isRetryMode: false,
    currentModeLabel: '标准练习模式',
    selectedMulti: new Set(),
    hasSubmittedCurrent: false,

    init() {
        this.bindEvents();
        this.renderHub();
    },

    isQuizActive() {
        const quizView = document.getElementById('grammarQuizView');
        return Boolean(
            quizView &&
            quizView.style.display === 'block' &&
            Array.isArray(this.currentQuestions) &&
            this.currentQuestions.length > 0 &&
            this.currentIndex < this.currentQuestions.length
        );
    },

    saveActiveGrammarState(nextIndexOverride = null) {
        try {
            const idx = nextIndexOverride !== null ? Number(nextIndexOverride) : Number(this.currentIndex);
            if (!Array.isArray(this.currentQuestions) || !this.currentQuestions.length || idx >= this.currentQuestions.length) {
                this.clearActiveGrammarState();
                return;
            }
            const user = window.EC_CURRENT_USER;
            const payload = {
                username: user ? String(user.username || '').toLowerCase() : '',
                topicId: this.activeTopic ? String(this.activeTopic.id || '') : '',
                topicTitle: this.activeTopic ? String(this.activeTopic.title || 'Packet 4 Grammar') : 'Packet 4 Grammar',
                modeLabel: this.currentModeLabel || '标准练习模式',
                isRetryMode: Boolean(this.isRetryMode),
                questionIds: this.currentQuestions.map(q => q.id),
                currentIndex: Math.max(0, idx),
                firstTryCorrectCount: Number(this.firstTryCorrectCount) || 0,
                mistakes: (this.mistakes || []).map(m => ({
                    questionId: m.question ? m.question.id : '',
                    userAnswerText: m.userAnswerText || '',
                    diagnosis: m.diagnosis || '',
                    diffHtml: m.diffHtml || ''
                })),
                savedAt: Date.now()
            };
            sessionStorage.setItem('ec_active_grammar_quiz_v1', JSON.stringify(payload));
        } catch (e) {}
    },

    clearActiveGrammarState() {
        try {
            sessionStorage.removeItem('ec_active_grammar_quiz_v1');
        } catch (e) {}
    },

    tryRestoreActiveQuiz(user) {
        try {
            const raw = sessionStorage.getItem('ec_active_grammar_quiz_v1');
            if (!raw || !window.GRAMMAR_TOPICS) return false;
            const st = JSON.parse(raw);
            if (!st || !Array.isArray(st.questionIds) || !st.questionIds.length) return false;
            const uname = user ? String(user.username || '').toLowerCase() : '';
            if (st.username && uname && st.username !== uname) return false;
            if (st.savedAt && Date.now() - Number(st.savedAt) > 6 * 60 * 60 * 1000) {
                this.clearActiveGrammarState();
                return false;
            }

            // Reconstruct exact full question objects from GRAMMAR_TOPICS
            const qMap = new Map();
            for (const t of window.GRAMMAR_TOPICS) {
                for (const q of (t.questions || [])) {
                    qMap.set(q.id, q);
                }
            }
            const restoredQs = st.questionIds.map(id => qMap.get(id)).filter(Boolean);
            const idx = Number(st.currentIndex) || 0;
            if (!restoredQs.length || idx < 0 || idx >= restoredQs.length) {
                this.clearActiveGrammarState();
                return false;
            }

            const matchedTopic = window.GRAMMAR_TOPICS.find(t => String(t.id) === String(st.topicId));
            this.activeTopic = matchedTopic || {
                id: st.topicId || 'mixed_packet4',
                title: st.topicTitle || 'Packet 4 Grammar',
                questions: restoredQs
            };
            this.currentQuestions = restoredQs;
            this.currentIndex = idx;
            this.isRetryMode = Boolean(st.isRetryMode);
            this.currentModeLabel = st.modeLabel || (this.isRetryMode ? '错题重做模式' : '标准练习模式');
            this.firstTryCorrectCount = Number(st.firstTryCorrectCount) || 0;
            this.mistakes = (Array.isArray(st.mistakes) ? st.mistakes : [])
                .map(m => {
                    const qObj = qMap.get(m.questionId);
                    if (!qObj) return null;
                    return {
                        question: qObj,
                        userAnswerText: m.userAnswerText || '',
                        diagnosis: m.diagnosis || '',
                        diffHtml: m.diffHtml || ''
                    };
                })
                .filter(Boolean);

            this.showSubView('quiz');
            const badge = document.getElementById('gQuizTopicBadge');
            const modeTag = document.getElementById('gQuizModeTag');
            if (badge) badge.textContent = this.activeTopic.title || 'Packet 4 Grammar';
            if (modeTag) modeTag.textContent = this.isRetryMode ? '错题重做模式' : this.currentModeLabel;

            this.renderQuestion();
            if (typeof showToast === 'function') {
                showToast(`已自动恢复刷新前的语法进度（第 ${idx + 1} / ${restoredQs.length} 题）`, 'info');
            }
            return true;
        } catch (e) {
            this.clearActiveGrammarState();
            return false;
        }
    },

    resetToHub() {
        GrammarVideoPlayer.stop();
        this.clearActiveGrammarState();
        this.showSubView('hub');
    },

    showSubView(viewName) {
        const hub = document.getElementById('grammarHub');
        const videoView = document.getElementById('grammarVideoView');
        const quizView = document.getElementById('grammarQuizView');
        const resultView = document.getElementById('grammarResultView');

        if (hub) hub.style.display = viewName === 'hub' ? 'block' : 'none';
        if (videoView) videoView.style.display = viewName === 'video' ? 'block' : 'none';
        if (quizView) quizView.style.display = viewName === 'quiz' ? 'block' : 'none';
        if (resultView) resultView.style.display = viewName === 'result' ? 'block' : 'none';
    },

    bindEvents() {
        const btnBackFromVideo = document.getElementById('btnGrammarBackFromVideo');
        if (btnBackFromVideo) {
            btnBackFromVideo.onclick = () => this.resetToHub();
        }

        const btnStartAfterVideo = document.getElementById('btnGrammarStartPractice');
        if (btnStartAfterVideo) {
            btnStartAfterVideo.onclick = () => {
                if (!this.activeTopic) return;
                GrammarVideoPlayer.stop();
                this.startQuiz(this.activeTopic.questions, false, '全题型综合练习');
            };
        }

        const btnStartMultiAfterVideo = document.getElementById('btnGrammarStartMulti');
        if (btnStartMultiAfterVideo) {
            btnStartMultiAfterVideo.onclick = () => {
                if (!this.activeTopic) return;
                GrammarVideoPlayer.stop();
                const qs = (this.activeTopic.questions || []).filter(q => q.type === 'multi');
                this.startQuiz(qs, false, '题型一 · 多项对比选择专练');
            };
        }

        const btnStartCombineAfterVideo = document.getElementById('btnGrammarStartCombine');
        if (btnStartCombineAfterVideo) {
            btnStartCombineAfterVideo.onclick = () => {
                if (!this.activeTopic) return;
                GrammarVideoPlayer.stop();
                const qs = (this.activeTopic.questions || []).filter(q => q.type === 'combine');
                this.startQuiz(qs, false, '题型二 · 合并写句专练');
            };
        }

        const btnBackFromQuiz = document.getElementById('btnGrammarExitQuiz');
        if (btnBackFromQuiz) {
            btnBackFromQuiz.onclick = () => this.resetToHub();
        }

        const btnSubmitQ = document.getElementById('btnGrammarSubmit');
        if (btnSubmitQ) {
            btnSubmitQ.onclick = () => this.handleSubmitQuestion();
        }

        const btnNextQ = document.getElementById('btnGrammarNext');
        if (btnNextQ) {
            btnNextQ.onclick = () => {
                this.currentIndex++;
                if (this.currentIndex >= this.currentQuestions.length) {
                    this.showResults();
                } else {
                    this.renderQuestion();
                }
            };
        }

        const btnToggleHint = document.getElementById('btnGrammarHint');
        if (btnToggleHint) {
            btnToggleHint.onclick = () => {
                const box = document.getElementById('gHintBox');
                if (box) box.style.display = box.style.display === 'none' ? 'block' : 'none';
            };
        }

        const btnRedoMistakes = document.getElementById('btnGrammarRedoMistakes');
        if (btnRedoMistakes) {
            btnRedoMistakes.onclick = () => {
                const retryQs = this.mistakes.map(m => m.question);
                if (!retryQs.length) return;
                this.startQuiz(retryQs, true);
            };
        }

        const btnBackHubResult = document.getElementById('btnGrammarBackHub');
        if (btnBackHubResult) {
            btnBackHubResult.onclick = () => this.resetToHub();
        }

        const btnCloseMistakeVideo = document.getElementById('btnCloseMistakeVideo');
        if (btnCloseMistakeVideo) {
            btnCloseMistakeVideo.onclick = () => this.closeMistakeModal();
        }

        const mistakeModal = document.getElementById('mistakeVideoModal');
        if (mistakeModal) {
            mistakeModal.addEventListener('click', (e) => {
                if (e.target === mistakeModal) this.closeMistakeModal();
            });
        }

        const btnTabVideo = document.getElementById('btnMistakeTabVideo');
        if (btnTabVideo) {
            btnTabVideo.onclick = () => this.switchMistakeModalTab('video');
        }
        const btnTabKp = document.getElementById('btnMistakeTabKp');
        if (btnTabKp) {
            btnTabKp.onclick = () => this.switchMistakeModalTab('kp');
        }

        const combineInput = document.getElementById('gCombineInput');
        if (combineInput) {
            combineInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    if (!this.hasSubmittedCurrent) {
                        this.handleSubmitQuestion();
                    } else {
                        document.getElementById('btnGrammarNext')?.click();
                    }
                }
            });
        }
    },

    renderHub() {
        const grid = document.getElementById('grammarTopicsGrid');
        if (!grid || !window.GRAMMAR_TOPICS) return;
        grid.innerHTML = '';

        window.GRAMMAR_TOPICS.forEach(topic => {
            const card = document.createElement('div');
            card.className = 'content-card grammar-topic-card';
            const multiQs = topic.questions.filter(q => q.type === 'multi');
            const combineQs = topic.questions.filter(q => q.type === 'combine');
            card.innerHTML = `
                <div class="topic-card-top">
                    <span class="round-tag">KP ${topic.number}</span>
                    <span class="domain-tag">${topic.badge}</span>
                </div>
                <h3 class="topic-title">${topic.title}</h3>
                <p class="topic-sub">${topic.subtitle}</p>
                <div class="topic-meta">
                    <span><i class="fa-solid fa-film"></i> ${topic.videoScenes.length} 段微课</span>
                    <span><i class="fa-solid fa-layer-group"></i> 共 ${topic.questions.length} 题</span>
                </div>

                <!-- Explicit 2-Type Question Track Split Under Each Knowledge Point -->
                <div class="g-type-split">
                    <button type="button" class="g-type-track is-multi btn-kp-multi">
                        <div class="g-type-track-top">
                            <span class="g-type-pill">题型一</span>
                            <span class="g-type-count">${multiQs.length} 题</span>
                        </div>
                        <div class="g-type-track-name">多项对比选择</div>
                        <div class="g-type-track-hint">B8 / Review A 选词填空 &rarr;</div>
                    </button>
                    <button type="button" class="g-type-track is-combine btn-kp-combine">
                        <div class="g-type-track-top">
                            <span class="g-type-pill">题型二</span>
                            <span class="g-type-count">${combineQs.length} 题</span>
                        </div>
                        <div class="g-type-track-name">合并写句</div>
                        <div class="g-type-track-hint">Page 10 / B6 整句拼合 &rarr;</div>
                    </button>
                </div>

                <div class="topic-actions">
                    <button type="button" class="btn btn-primary btn-sm btn-open-kp">
                        <i class="fa-solid fa-play"></i> 微课视频 + 刷题
                    </button>
                    <button type="button" class="btn btn-secondary btn-sm btn-skip-kp">
                        全部 ${topic.questions.length} 题混刷
                    </button>
                </div>
            `;

            card.querySelector('.btn-kp-multi').onclick = () => {
                this.activeTopic = topic;
                this.startQuiz(multiQs, false, '题型一 · 多项对比选择专练');
            };
            card.querySelector('.btn-kp-combine').onclick = () => {
                this.activeTopic = topic;
                this.startQuiz(combineQs, false, '题型二 · 合并写句专练');
            };
            card.querySelector('.btn-open-kp').onclick = () => this.openTopicVideo(topic);
            card.querySelector('.btn-skip-kp').onclick = () => {
                this.activeTopic = topic;
                this.startQuiz(topic.questions, false, '全题型综合练习');
            };
            grid.appendChild(card);
        });

        // Add Mixed Packet 4 Challenge Card (Also Split by Question Type!)
        const allMulti = window.GRAMMAR_TOPICS.flatMap(t => t.questions.filter(q => q.type === 'multi'));
        const allCombine = window.GRAMMAR_TOPICS.flatMap(t => t.questions.filter(q => q.type === 'combine'));
        const allQsTotal = allMulti.length + allCombine.length;

        const mixedCard = document.createElement('div');
        mixedCard.className = 'content-card grammar-topic-card grammar-mixed-card';
        mixedCard.innerHTML = `
            <div class="topic-card-top">
                <span class="round-tag">综合挑战</span>
                <span class="domain-tag">Packet 4 全考点 · ${allQsTotal} 题库</span>
            </div>
            <h3 class="topic-title">Unit 14 全考点随机模拟演练</h3>
            <p class="topic-sub">跨 KP 01 – KP 06 随机组卷：支持单独专攻「题型一多选」或「题型二合并写句」，也可直接挑战双题型综合卷。</p>
            <div class="g-type-split">
                <button type="button" class="g-type-track is-multi" id="btnStartMixedMulti">
                    <div class="g-type-track-top">
                        <span class="g-type-pill">题型一 · 全考点</span>
                        <span class="g-type-count">随机 10 题</span>
                    </div>
                    <div class="g-type-track-name">全考点多选专练</div>
                    <div class="g-type-track-hint">从 ${allMulti.length} 道多选题随机抽测 &rarr;</div>
                </button>
                <button type="button" class="g-type-track is-combine" id="btnStartMixedCombine">
                    <div class="g-type-track-top">
                        <span class="g-type-pill">题型二 · 全考点</span>
                        <span class="g-type-count">随机 8 题</span>
                    </div>
                    <div class="g-type-track-name">全考点合句专练</div>
                    <div class="g-type-track-hint">从 ${allCombine.length} 道合句题随机抽测 &rarr;</div>
                </button>
            </div>
            <div class="topic-actions">
                <button type="button" class="btn btn-primary btn-sm" id="btnStartMixedGrammar">
                    <i class="fa-solid fa-rocket"></i> 双题型综合挑战 (10 题)
                </button>
            </div>
        `;
        mixedCard.querySelector('#btnStartMixedMulti').onclick = () => {
            const picked = allMulti.slice().sort(() => Math.random() - 0.5).slice(0, 10);
            this.activeTopic = { id: 'mixed_packet4_multi', title: 'Packet 4 · 全考点多项选择专练', questions: picked };
            this.startQuiz(picked, false, '题型一 · 全考点多选专练');
        };
        mixedCard.querySelector('#btnStartMixedCombine').onclick = () => {
            const picked = allCombine.slice().sort(() => Math.random() - 0.5).slice(0, 8);
            this.activeTopic = { id: 'mixed_packet4_combine', title: 'Packet 4 · 全考点合并写句专练', questions: picked };
            this.startQuiz(picked, false, '题型二 · 全考点合句专练');
        };
        mixedCard.querySelector('#btnStartMixedGrammar').onclick = () => {
            const pickM = allMulti.slice().sort(() => Math.random() - 0.5).slice(0, 5);
            const pickC = allCombine.slice().sort(() => Math.random() - 0.5).slice(0, 5);
            const shuffled = [...pickM, ...pickC].sort(() => Math.random() - 0.5);
            this.activeTopic = {
                id: 'mixed_packet4',
                title: 'Packet 4 · Unit 14 双题型综合演练',
                questions: shuffled
            };
            this.startQuiz(shuffled, false, '双题型综合模拟卷');
        };
        grid.appendChild(mixedCard);
    },

    openTopicVideo(topic) {
        this.activeTopic = topic;
        this.showSubView('video');
        const mount = document.getElementById('gQuickVideoMount');
        const stage = document.getElementById('gVideoPlayerShell');
        if (mount && stage) mount.appendChild(stage);

        const multiCount = (topic.questions || []).filter(q => q.type === 'multi').length;
        const combineCount = (topic.questions || []).filter(q => q.type === 'combine').length;
        const btnMulti = document.getElementById('btnGrammarStartMulti');
        const btnCombine = document.getElementById('btnGrammarStartCombine');
        const btnAll = document.getElementById('btnGrammarStartPractice');
        if (btnMulti) btnMulti.innerHTML = `<i class="fa-solid fa-list-check"></i> 专练题型一 · 多选 (${multiCount} 题)`;
        if (btnCombine) btnCombine.innerHTML = `<i class="fa-solid fa-pen-nib"></i> 专练题型二 · 合句 (${combineCount} 题)`;
        if (btnAll) btnAll.innerHTML = `<i class="fa-solid fa-layer-group"></i> 刷全部 (${topic.questions.length} 题)`;

        // Build seamless pre-practice video playlist: KP Overview (with worked combine example) + All Combine-Sentence Demo Videos for this KP!
        const combineDemoQs = (topic.questions || []).filter(
            q => q.type === 'combine' && PRE_RENDERED_VIDEO_IDS.has(q.id)
        );
        const playlist = [
            {
                id: topic.id,
                badge: '01 · 考点 + 丝滑合句示范',
                title: `KP ${topic.number} 核心精讲与合句示范 · ${topic.title}`,
                scenes: topic.videoScenes || []
            },
            ...combineDemoQs.map((q, idx) => ({
                id: q.id,
                badge: `0${idx + 2} · 合句动画 (${q.sourceTag || `例题 ${idx + 1}`})`,
                title: `合并写句示范 · ${q.sourceTag || ''} (${(q.sentences || []).join(' + ')})`,
                scenes: buildMistakeVideoScenes({ question: q, userAnswerText: '课前合句示范', diagnosis: q.hint || '' })
            }))
        ];
        this.preVideoPlaylist = playlist;
        this.activePreVideoIdx = 0;

        const playItem = (idx) => {
            const item = playlist[idx];
            if (!item) return;
            this.activePreVideoIdx = idx;
            document.querySelectorAll('#gPreVideoPlaylist .g-vpl-btn').forEach((b, i) => {
                b.classList.toggle('active', i === idx);
            });
            const hasNext = idx + 1 < playlist.length;
            const autoNext = document.getElementById('gPreVideoAutoNext');
            const onDone = hasNext
                ? () => {
                    if (!autoNext || autoNext.checked) {
                        playItem(idx + 1);
                    }
                }
                : null;
            GrammarVideoPlayer.load(item.scenes, item.title, onDone, item.id);
        };

        const playlistWrap = document.getElementById('gPreVideoPlaylist');
        if (playlistWrap) {
            playlistWrap.innerHTML = `
                <div class="g-vpl-head">
                    <span class="g-vpl-label"><i class="fa-solid fa-film"></i> 本考点微课与合并写句动画（课前可直接观看全部合句示范）</span>
                    ${playlist.length > 1 ? `
                        <label class="g-vpl-auto">
                            <input type="checkbox" id="gPreVideoAutoNext" checked>
                            <span>播完自动续播下一个合句示范</span>
                        </label>
                    ` : ''}
                </div>
                <div class="g-vpl-tabs">
                    ${playlist.map((it, i) => `
                        <button type="button" class="g-vpl-btn ${i === 0 ? 'active' : ''}" data-vpl-idx="${i}">
                            <i class="fa-solid ${i === 0 ? 'fa-graduation-cap' : 'fa-wand-magic-sparkles'}"></i>
                            <span>${gEscapeHtml(it.badge)}</span>
                        </button>
                    `).join('')}
                </div>
            `;
            playlistWrap.querySelectorAll('.g-vpl-btn').forEach(btn => {
                btn.onclick = () => playItem(Number(btn.getAttribute('data-vpl-idx') || 0));
            });
        }

        playItem(0);
    },

    startQuiz(questions, isRetry = false, modeLabel = '') {
        this.currentQuestions = questions.slice();
        this.currentIndex = 0;
        this.mistakes = [];
        this.firstTryCorrectCount = 0;
        this.isRetryMode = isRetry;
        this.currentModeLabel = isRetry ? '错题重做模式' : (modeLabel || '标准练习模式');
        this.showSubView('quiz');

        const badge = document.getElementById('gQuizTopicBadge');
        const modeTag = document.getElementById('gQuizModeTag');
        if (badge) badge.textContent = this.activeTopic ? this.activeTopic.title : 'Packet 4 Grammar';
        if (modeTag) modeTag.textContent = this.currentModeLabel;

        this.renderQuestion();
    },

    renderQuestion() {
        const q = this.currentQuestions[this.currentIndex];
        if (!q) return;

        this.hasSubmittedCurrent = false;
        this.selectedMulti = new Set();
        this.saveActiveGrammarState(this.currentIndex);

        document.getElementById('gQCurrent').textContent = this.currentIndex + 1;
        document.getElementById('gQTotal').textContent = this.currentQuestions.length;
        document.getElementById('gQMistakeCount').textContent = this.mistakes.length;
        const pct = Math.round((this.currentIndex / this.currentQuestions.length) * 100);
        document.getElementById('gQProgressFill').style.width = `${pct}%`;

        const isMultiChoice = q.type === 'multi' && Array.isArray(q.correctAnswers) && q.correctAnswers.length > 1;
        document.getElementById('gQSourceTag').textContent = q.sourceTag || 'Packet 4';
        document.getElementById('gQTypeTag').textContent = q.type === 'multi'
            ? (isMultiChoice ? '题型一 · 多项选择（需全选所有正确项）' : '题型一 · 单项选择（唯一正确项）')
            : '题型二 · 定语从句合并写句';
        document.getElementById('gQPrompt').textContent = q.prompt;

        const hintBox = document.getElementById('gHintBox');
        if (hintBox) {
            hintBox.style.display = 'none';
            hintBox.textContent = q.hint || '';
        }

        const multiBox = document.getElementById('gMultiContainer');
        const combineBox = document.getElementById('gCombineContainer');
        const feedback = document.getElementById('gFeedbackBanner');
        const btnSubmit = document.getElementById('btnGrammarSubmit');
        const btnNext = document.getElementById('btnGrammarNext');

        if (feedback) feedback.style.display = 'none';
        if (btnSubmit) btnSubmit.style.display = 'inline-flex';
        if (btnNext) btnNext.style.display = 'none';

        if (q.type === 'multi') {
            multiBox.style.display = 'block';
            combineBox.style.display = 'none';

            const sentEl = document.getElementById('gMultiSentence');
            sentEl.innerHTML = '';
            const parts = q.sentence.split('______');
            parts.forEach((part, idx) => {
                sentEl.appendChild(document.createTextNode(part));
                if (idx < parts.length - 1) {
                    const blank = document.createElement('span');
                    blank.className = 'g-blank-pill';
                    blank.textContent = ' ______ ';
                    sentEl.appendChild(blank);
                }
            });

            // Prominent Single vs Multi-Select rule pill so students NEVER accidentally submit only 1 option on multi-select questions!
            let modeNotice = document.getElementById('gMultiModeNotice');
            if (!modeNotice) {
                modeNotice = document.createElement('div');
                modeNotice.id = 'gMultiModeNotice';
                const optGridRef = document.getElementById('gMultiOptions');
                if (optGridRef && optGridRef.parentNode) {
                    optGridRef.parentNode.insertBefore(modeNotice, optGridRef);
                }
            }
            if (isMultiChoice) {
                modeNotice.className = 'g-multi-mode-notice is-multi';
                modeNotice.innerHTML = '<i class="fa-solid fa-check-double"></i> <strong>多选题提示：</strong>本题有<strong>不止 1 个</strong>正确关系词，请勾选<strong>全部</strong>可以填入的正确选项后再提交！';
            } else {
                modeNotice.className = 'g-multi-mode-notice is-single';
                modeNotice.innerHTML = '<i class="fa-regular fa-circle-dot"></i> <strong>单选题提示：</strong>本题仅有 1 个唯一正确选项。';
            }

            const optGrid = document.getElementById('gMultiOptions');
            optGrid.innerHTML = '';
            q.options.forEach(opt => {
                const pill = document.createElement('button');
                pill.type = 'button';
                pill.className = 'g-multi-pill';
                pill.setAttribute('data-opt-val', opt);
                pill.innerHTML = `<span class="g-check-box"></span><span class="g-opt-label">${gEscapeHtml(opt)}</span>`;
                pill.onclick = () => {
                    if (this.hasSubmittedCurrent) return;
                    if (this.selectedMulti.has(opt)) {
                        this.selectedMulti.delete(opt);
                        pill.classList.remove('selected');
                    } else {
                        this.selectedMulti.add(opt);
                        pill.classList.add('selected');
                    }
                };
                optGrid.appendChild(pill);
            });
        } else {
            multiBox.style.display = 'none';
            combineBox.style.display = 'block';

            const srcList = document.getElementById('gCombineSources');
            srcList.innerHTML = '';
            (q.sentences || []).forEach((s, i) => {
                const line = document.createElement('div');
                line.className = 'g-source-line';
                line.innerHTML = `<span class="g-src-num">${i + 1}</span><span>${s}</span>`;
                srcList.appendChild(line);
            });

            const input = document.getElementById('gCombineInput');
            if (input) {
                input.value = '';
                input.disabled = false;
                input.focus();
            }
        }
    },

    handleSubmitQuestion() {
        if (this.hasSubmittedCurrent) return;
        const q = this.currentQuestions[this.currentIndex];
        if (!q) return;

        let isCorrect = false;
        let userAnswerText = '';
        let diagnosis = '';
        let diffHtml = '';
        let bestRef = '';

        if (q.type === 'multi') {
            if (this.selectedMulti.size === 0) {
                showToast('请至少选择一个选项', 'warning');
                return;
            }
            this.hasSubmittedCurrent = true;
            const correctSet = new Set(q.correctAnswers);
            isCorrect = this.selectedMulti.size === correctSet.size &&
                [...this.selectedMulti].every(x => correctSet.has(x));
            userAnswerText = [...this.selectedMulti].join(' / ');

            // Highlight pills with explicit status tags (✓ 选对 / ! 漏选 / ✗ 误选) so students never misread colors!
            document.querySelectorAll('#gMultiOptions .g-multi-pill').forEach(pill => {
                const label = pill.getAttribute('data-opt-val') || pill.querySelector('.g-opt-label')?.textContent || '';
                const shouldSelect = correctSet.has(label);
                const didSelect = this.selectedMulti.has(label);
                pill.disabled = true;
                let tagHtml = '';
                if (shouldSelect && didSelect) {
                    pill.classList.add('pill-correct');
                    tagHtml = '<span class="g-opt-tag tag-ok">✓ 选对</span>';
                } else if (shouldSelect && !didSelect) {
                    pill.classList.add('pill-missed');
                    tagHtml = '<span class="g-opt-tag tag-miss">! 漏选</span>';
                } else if (!shouldSelect && didSelect) {
                    pill.classList.add('pill-wrong');
                    tagHtml = '<span class="g-opt-tag tag-wrong">✗ 误选</span>';
                }
                if (tagHtml) pill.insertAdjacentHTML('beforeend', tagHtml);
            });

            if (!isCorrect) {
                const pickedRight = [...this.selectedMulti].filter(x => correctSet.has(x));
                const missing = [...correctSet].filter(x => !this.selectedMulti.has(x));
                const extra = [...this.selectedMulti].filter(x => !correctSet.has(x));
                if (extra.length === 0 && missing.length > 0 && pickedRight.length > 0) {
                    diagnosis = `你选的「${pickedRight.join('、')}」本身是正确的！但本题为【多选题】，还漏选了同样可以填入的「${missing.join('、')}」（需将全部可用关系词选全才算通过）。${q.hint || ''}`;
                } else {
                    const parts = [];
                    if (extra.length) parts.push(`误选了错误项「${extra.join('、')}」`);
                    if (missing.length) parts.push(`漏选了正确项「${missing.join('、')}」`);
                    diagnosis = `${parts.join('；')}。${q.mindMap?.trap || q.hint || ''}`;
                }
            }
        } else {
            const input = document.getElementById('gCombineInput');
            const rawVal = (input?.value || '').trim();
            if (!rawVal) {
                showToast('请输入合并后的句子', 'warning');
                return;
            }
            this.hasSubmittedCurrent = true;
            if (input) input.disabled = true;

            const result = gradeCombinedSentence(rawVal, q);
            isCorrect = result.isCorrect;
            userAnswerText = rawVal;
            diagnosis = result.diagnosis;
            diffHtml = result.diffHtml || '';
            bestRef = result.bestRef || q.sampleAnswer || '';
        }

        const banner = document.getElementById('gFeedbackBanner');
        const fbContent = document.getElementById('gFeedbackContent');
        const btnSubmit = document.getElementById('btnGrammarSubmit');
        const btnNext = document.getElementById('btnGrammarNext');

        if (btnSubmit) btnSubmit.style.display = 'none';
        if (btnNext) btnNext.style.display = 'inline-flex';

        // Persist grammar question completion to server/cloud ranking stats
        if (window.API && API.grammar && typeof API.grammar.record === 'function') {
            API.grammar.record(q.id, this.activeTopic ? this.activeTopic.id : '', isCorrect)
                .then(res => {
                    if (res && res.summary && window.LeaderboardModule) {
                        LeaderboardModule.renderPortalLedger(res.summary);
                    }
                })
                .catch(() => {});
        }

        const correctDispAll = q.type === 'multi' ? (q.correctAnswers || []).join(' + ') : (bestRef || q.sampleAnswer || '');
        if (window.API && API.tracking && typeof API.tracking.recordQuestion === 'function') {
            const origPrompt = q.type === 'multi'
                ? (q.sentence || q.prompt || '')
                : ((q.sentences || []).join(' + ') || q.prompt || '');
            API.tracking.recordQuestion({
                type: 'grammar',
                word: q.sourceTag || q.id || 'Packet 4',
                meaning: this.activeTopic ? this.activeTopic.title : 'Packet 4 Grammar',
                prompt: origPrompt,
                chosen: userAnswerText,
                correct: correctDispAll,
                is_correct: Boolean(isCorrect),
                diagnosis: isCorrect ? '' : (diagnosis || ''),
                mode: this.currentModeLabel || '语法 Packet 4'
            });
        }

        if (isCorrect) {
            this.firstTryCorrectCount++;
            sounds.playCorrect();
            banner.className = 'feedback-card correct';
            banner.style.display = 'flex';
            fbContent.innerHTML = `<strong>回答正确！</strong> ${q.hint ? `<span class="text-muted">${gEscapeHtml(q.hint)}</span>` : ''}`;
        } else {
            sounds.playWrong();
            const correctDisp = correctDispAll;
            this.mistakes.push({
                question: q,
                userAnswerText,
                diagnosis,
                diffHtml
            });
            document.getElementById('gQMistakeCount').textContent = this.mistakes.length;
            banner.className = 'feedback-card wrong';
            banner.style.display = 'flex';
            fbContent.innerHTML = `
                <div><strong>精准诊断：</strong>${gEscapeHtml(diagnosis)}</div>
                ${diffHtml}
                <div style="margin-top:6px;"><strong>完整参考答案：</strong><code>${gEscapeHtml(correctDisp)}</code></div>
            `;
        }

        // Advance persisted index immediately so refreshing on feedback screen resumes cleanly at the next question
        this.saveActiveGrammarState(this.currentIndex + 1);
    },

    showResults() {
        this.clearActiveGrammarState();
        this.showSubView('result');
        const total = this.currentQuestions.length;
        const mistakeCount = this.mistakes.length;
        const correctCount = total - mistakeCount;
        const accuracy = total ? Math.round((correctCount / total) * 100) : 0;

        document.getElementById('gResTotal').textContent = total;
        document.getElementById('gResCorrect').textContent = correctCount;
        document.getElementById('gResMistakes').textContent = mistakeCount;
        document.getElementById('gResAccuracy').textContent = `${accuracy}%`;

        const titleEl = document.getElementById('gResultTitle');
        const subEl = document.getElementById('gResultSub');
        const mistakeWrap = document.getElementById('gMistakeAnalysisSection');
        const victoryWrap = document.getElementById('gVictorySection');
        const mistakeList = document.getElementById('gMistakeCards');

        if (mistakeCount === 0) {
            if (titleEl) titleEl.textContent = this.isRetryMode ? '错题全部攻克通关！' : '100% 满分通过！';
            if (subEl) subEl.textContent = '本轮所有语法题目全部答对，逻辑与用法完全掌握。';
            if (mistakeWrap) mistakeWrap.style.display = 'none';
            if (victoryWrap) victoryWrap.style.display = 'block';
            return;
        }

        if (victoryWrap) victoryWrap.style.display = 'none';
        if (mistakeWrap) mistakeWrap.style.display = 'block';
        if (titleEl) titleEl.textContent = `训练完成 · 正确率 ${accuracy}%`;
        if (subEl) subEl.textContent = `共完成 ${total} 题，答错 ${mistakeCount} 题。已为每道错题生成专属思维导图与视频讲解：`;

        mistakeList.innerHTML = '';
        this.mistakes.forEach((m, idx) => {
            const q = m.question;
            const mm = q.mindMap || {};
            const topic = this.findTopicForQuestion(q);
            const origText = q.type === 'multi' ? q.sentence : (q.sentences || []).join(' + ');
            const correctDisplay = q.type === 'multi' ? q.correctAnswers.join(' / ') : q.sampleAnswer;

            const card = document.createElement('div');
            card.className = 'content-card g-mistake-card';
            card.innerHTML = `
                <div class="g-mistake-head">
                    <div class="g-mistake-tags">
                        <span class="round-tag">错题 #${idx + 1}</span>
                        <span class="domain-tag">${gEscapeHtml(q.sourceTag || 'Packet 4')}</span>
                        ${topic ? `<span class="g-kp-mini-tag">KP ${gEscapeHtml(topic.number)} · ${gEscapeHtml(topic.badge)}</span>` : ''}
                    </div>
                    <div class="g-mistake-actions">
                        <button type="button" class="btn btn-secondary btn-sm btn-view-mistake-kp">
                            <i class="fa-solid fa-book-open"></i> 语法知识点
                        </button>
                        <button type="button" class="btn btn-primary btn-sm btn-watch-mistake-video">
                            <i class="fa-solid fa-clapperboard"></i> 观看本题视频讲解
                        </button>
                    </div>
                </div>

                <div class="g-mistake-orig">${gEscapeHtml(origText)}</div>

                <div class="g-answer-compare">
                    <div class="g-ans-box wrong">
                        <span class="g-ans-label">你的作答</span>
                        <div class="g-ans-val">${gEscapeHtml(m.userAnswerText)}</div>
                    </div>
                    <div class="g-ans-box right">
                        <span class="g-ans-label">正确答案</span>
                        <div class="g-ans-val">${gEscapeHtml(correctDisplay)}</div>
                    </div>
                </div>
                ${m.diagnosis ? `<div class="g-mistake-diag-box"><strong><i class="fa-solid fa-stethoscope"></i> 针对本次作答的精准诊断：</strong>${gEscapeHtml(m.diagnosis)}${m.diffHtml || ''}</div>` : ''}

                <!-- Mind Map Tree Diagram -->
                <div class="mindmap-box">
                    <div class="mindmap-title"><i class="fa-solid fa-diagram-project"></i> 错题拆解思维导图</div>
                    <div class="mindmap-tree">
                        <div class="mm-node mm-root">定位先行词<br><b>${gEscapeHtml(mm.antecedent || '名词/代词')}</b></div>
                        <div class="mm-arrow">&rarr;</div>
                        <div class="mm-branch">
                            <div class="mm-node"><b>从句成分</b><br>${gEscapeHtml(mm.role || '-')}</div>
                            <div class="mm-node"><b>结构 / 限定</b><br>${gEscapeHtml(mm.placement || '-')}</div>
                            <div class="mm-node mm-trap"><b>易错避坑</b><br>${gEscapeHtml(mm.trap || m.diagnosis)}</div>
                        </div>
                    </div>
                </div>
            `;

            card.querySelector('.btn-watch-mistake-video').onclick = () => {
                this.openMistakeVideo(m, idx + 1, 'video');
            };
            card.querySelector('.btn-view-mistake-kp').onclick = () => {
                this.openMistakeVideo(m, idx + 1, 'kp');
            };
            mistakeList.appendChild(card);
        });
    },

    findTopicForQuestion(q) {
        if (!q || !window.GRAMMAR_TOPICS) return null;
        for (const t of window.GRAMMAR_TOPICS) {
            if ((t.questions || []).some(item => item.id === q.id)) {
                return t;
            }
        }
        const prefix = String(q.id || '').split('_')[0];
        if (prefix) {
            return window.GRAMMAR_TOPICS.find(t => t.id.startsWith(prefix)) || null;
        }
        return null;
    },

    closeMistakeModal() {
        GrammarVideoPlayer.stop();
        const modal = document.getElementById('mistakeVideoModal');
        if (modal) modal.style.display = 'none';
        this.currentMistakeState = null;
    },

    openMistakeVideo(mistake, num, initialTab = 'video') {
        const modal = document.getElementById('mistakeVideoModal');
        const mount = document.getElementById('gMistakeVideoMount');
        const stage = document.getElementById('gVideoPlayerShell');
        const titleEl = document.getElementById('gMistakeModalTitle');
        if (!modal || !mount || !stage) return;

        const topic = this.findTopicForQuestion(mistake.question);
        this.currentMistakeState = {
            mistake,
            num,
            topic,
            videoLoaded: false,
            playingTopicVideo: false
        };

        mount.appendChild(stage);
        if (titleEl) {
            const srcTag = mistake.question?.sourceTag || 'Packet 4';
            titleEl.textContent = `错题 #${num} · ${srcTag}`;
        }

        this.renderMistakeKnowledgePoint(mistake, num, topic);
        modal.style.display = 'flex';
        this.switchMistakeModalTab(initialTab);
    },

    switchMistakeModalTab(tabName) {
        const state = this.currentMistakeState;
        if (!state) return;

        const videoMount = document.getElementById('gMistakeVideoMount');
        const kpPanel = document.getElementById('gMistakeKpPanel');
        const btnVideo = document.getElementById('btnMistakeTabVideo');
        const btnKp = document.getElementById('btnMistakeTabKp');

        const isKp = tabName === 'kp';
        if (btnVideo) btnVideo.classList.toggle('active', !isKp);
        if (btnKp) btnKp.classList.toggle('active', isKp);

        if (isKp) {
            GrammarVideoPlayer.pauseMedia();
            if (videoMount) videoMount.style.display = 'none';
            if (kpPanel) kpPanel.style.display = 'block';
        } else {
            if (kpPanel) kpPanel.style.display = 'none';
            if (videoMount) videoMount.style.display = 'block';
            if (!state.videoLoaded || state.playingTopicVideo) {
                state.videoLoaded = true;
                state.playingTopicVideo = false;
                const scenes = buildMistakeVideoScenes(state.mistake);
                const srcTag = state.mistake.question?.sourceTag || '';
                const label = srcTag ? `错题 #${state.num} 视频精讲 · ${srcTag}` : `错题 #${state.num} 视频精讲`;
                GrammarVideoPlayer.load(scenes, label, null, state.mistake.question?.id || null);
            }
        }
    },

    playTopicQuickReminderInModal(topic) {
        const state = this.currentMistakeState;
        if (!state || !topic) return;
        const videoMount = document.getElementById('gMistakeVideoMount');
        const kpPanel = document.getElementById('gMistakeKpPanel');
        const btnVideo = document.getElementById('btnMistakeTabVideo');
        const btnKp = document.getElementById('btnMistakeTabKp');

        state.playingTopicVideo = true;
        state.videoLoaded = true;
        if (btnVideo) btnVideo.classList.add('active');
        if (btnKp) btnKp.classList.remove('active');
        if (kpPanel) kpPanel.style.display = 'none';
        if (videoMount) videoMount.style.display = 'block';

        GrammarVideoPlayer.load(
            topic.videoScenes || [],
            `KP ${topic.number} 完整微课 · ${topic.title}`,
            null,
            topic.id
        );
    },

    renderMistakeKnowledgePoint(mistake, num, topic) {
        const kpPanel = document.getElementById('gMistakeKpPanel');
        if (!kpPanel) return;

        const q = mistake.question || {};
        const mm = q.mindMap || {};
        const origText = q.type === 'multi'
            ? (q.sentence || '')
            : (q.sentences || []).join('  +  ');
        const correctDisplay = q.type === 'multi'
            ? (q.correctAnswers || []).join(' / ')
            : (q.sampleAnswer || '');
        const ruleText = mm.trap || q.hint || (topic ? topic.subtitle : '牢记先行词与从句成分的对应规则');

        const kpHeaderLabel = topic
            ? `KP ${topic.number} · ${topic.title}`
            : 'Packet 4 · 定语从句核心知识点';

        const sceneTakeaways = (topic && Array.isArray(topic.videoScenes))
            ? topic.videoScenes.map((sc, i) => `
                <div class="g-kp-rule-item">
                    <div class="g-kp-rule-head">
                        <span class="g-kp-step-num">0${i + 1}</span>
                        <strong>${gEscapeHtml(sc.title || sc.badge || '')}</strong>
                    </div>
                    <p class="g-kp-rule-tip">${gEscapeHtml(sc.cnTip || '')}</p>
                    ${sc.resultSentence ? `<div class="g-kp-rule-example">${gEscapeHtml(sc.resultSentence)}</div>` : ''}
                    ${sc.rulePill ? `<span class="g-kp-rule-badge">${gEscapeHtml(sc.rulePill)}</span>` : ''}
                </div>
            `).join('')
            : '';

        kpPanel.innerHTML = `
            <div class="g-kp-board">
                <div class="g-kp-board-top">
                    <div class="g-kp-board-brand">
                        <span class="g-kp-brand-pill">EC Grammar · Packet 4</span>
                        <span class="g-kp-source-label">语法知识点 · ${gEscapeHtml(q.sourceTag || `错题 #${num}`)}</span>
                    </div>
                    <div class="g-kp-dots" aria-hidden="true">
                        <span class="active"></span><span class="active"></span><span class="active"></span><span></span><span></span>
                    </div>
                </div>
                <div class="g-kp-cyan-bar"></div>

                <div class="g-kp-board-body">
                    <h4 class="g-kp-board-heading">${gEscapeHtml(kpHeaderLabel)}</h4>
                    <div class="g-kp-board-sub">Structure Breakdown (本题结构公式与先行词定位)</div>

                    <div class="g-kp-chip-row">
                        <div class="g-kp-chip-col">
                            <span class="g-kp-chip-cap">原题语境 (Source)</span>
                            <div class="g-kp-chip g-kp-chip-neutral">${gEscapeHtml(origText)}</div>
                        </div>
                        <div class="g-kp-chip-col">
                            <span class="g-kp-chip-cap is-blue">Antecedent (先行词)</span>
                            <div class="g-kp-chip g-kp-chip-blue">${gEscapeHtml(mm.antecedent || '被修饰名词 / 代词')}</div>
                        </div>
                        <div class="g-kp-chip-col">
                            <span class="g-kp-chip-cap is-green">Clause Role (从句成分与关系词)</span>
                            <div class="g-kp-chip g-kp-chip-green">${gEscapeHtml(mm.role || '判断主/宾/定/状')}</div>
                        </div>
                    </div>

                    <div class="g-kp-answer-card">
                        <div class="g-kp-answer-text">
                            <span class="g-kp-answer-label">合并完成 · 满分句式 / 正确选项</span>
                            <div class="g-kp-answer-sentence">${gEscapeHtml(correctDisplay)}</div>
                            ${mm.placement ? `<div class="g-kp-answer-placement">${gEscapeHtml(mm.placement)}</div>` : ''}
                        </div>
                        <div class="g-kp-check-icon" aria-hidden="true"><i class="fa-solid fa-check"></i></div>
                    </div>

                    <div class="g-kp-amber-rule">
                        <strong>RULE:</strong> ${gEscapeHtml(ruleText)}
                    </div>
                </div>
            </div>

            <div class="g-kp-notes-panel">
                <div class="g-kp-notes-head">
                    <div>
                        <h5><i class="fa-solid fa-graduation-cap"></i> 本考点完整语法规则清单</h5>
                        ${topic && topic.summary ? `<p class="g-kp-en-summary">${gEscapeHtml(topic.summary)}</p>` : ''}
                    </div>
                </div>
                ${sceneTakeaways ? `<div class="g-kp-rules-grid">${sceneTakeaways}</div>` : ''}
                <div class="g-kp-footer-actions">
                    <button type="button" class="btn btn-secondary btn-sm" id="btnKpBackToMistakeVideo">
                        <i class="fa-solid fa-clapperboard"></i> 返回本题精讲视频
                    </button>
                    ${topic ? `
                        <button type="button" class="btn btn-primary btn-sm" id="btnKpWatchQuickReminder">
                            <i class="fa-solid fa-play"></i> 观看 KP ${gEscapeHtml(topic.number)} 完整微课视频
                        </button>
                    ` : ''}
                </div>
            </div>
        `;

        const btnBack = kpPanel.querySelector('#btnKpBackToMistakeVideo');
        if (btnBack) {
            btnBack.onclick = () => this.switchMistakeModalTab('video');
        }
        const btnWatchKp = kpPanel.querySelector('#btnKpWatchQuickReminder');
        if (btnWatchKp && topic) {
            btnWatchKp.onclick = () => this.playTopicQuickReminderInModal(topic);
        }
    }
};

window.GrammarModule = GrammarModule;
window.GrammarVideoPlayer = GrammarVideoPlayer;
