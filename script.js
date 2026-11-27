(() => {
  "use strict";

  const STORAGE_KEYS = {
    theme: "quizStudio.theme",
    sound: "quizStudio.sound",
    bestScores: "quizStudio.bestScores",
  };

  const ANSWER_LETTERS = ["A", "B", "C", "D"];

  // ==================== DOM ELEMENTS ====================
  const els = {
    soundToggle: document.getElementById("sound-toggle"),
    soundIcon: document.getElementById("sound-icon"),
    themeToggle: document.getElementById("theme-toggle"),
    themeIcon: document.getElementById("theme-icon"),

    startScreen: document.getElementById("start-screen"),
    quizScreen: document.getElementById("quiz-screen"),
    resultsScreen: document.getElementById("results-screen"),

    categoryGrid: document.getElementById("category-grid"),
    bestScoreBadge: document.getElementById("best-score-badge"),
    questionCountGroup: document.getElementById("question-count-group"),
    timerModeGroup: document.getElementById("timer-mode-group"),
    shuffleQuestionsToggle: document.getElementById("shuffle-questions-toggle"),
    shuffleAnswersToggle: document.getElementById("shuffle-answers-toggle"),
    startBtn: document.getElementById("start-btn"),

    hudCategory: document.getElementById("hud-category"),
    hudDifficulty: document.getElementById("hud-difficulty"),
    hudStreak: document.getElementById("hud-streak"),
    hudScore: document.getElementById("hud-score"),
    quitBtn: document.getElementById("quit-btn"),
    progressText: document.getElementById("progress-text"),
    timerText: document.getElementById("timer-text"),
    progressBar: document.getElementById("progress-bar"),
    timerTrack: document.getElementById("timer-track"),
    timerBar: document.getElementById("timer-bar"),
    questionText: document.getElementById("question"),
    answerButtons: document.getElementById("answer-buttons"),
    feedbackBanner: document.getElementById("feedback-banner"),
    feedbackBadge: document.getElementById("feedback-badge"),
    feedbackExplanation: document.getElementById("feedback-explanation"),
    nextBtn: document.getElementById("next-btn"),

    scoreRing: document.getElementById("score-ring"),
    scorePercent: document.getElementById("score-percent"),
    newRecordBadge: document.getElementById("new-record-badge"),
    resultsTitle: document.getElementById("results-title"),
    resultsSubtitle: document.getElementById("results-subtitle"),
    statCorrect: document.getElementById("stat-correct"),
    statStreak: document.getElementById("stat-streak"),
    statTime: document.getElementById("stat-time"),
    statBest: document.getElementById("stat-best"),
    playAgainBtn: document.getElementById("play-again-btn"),
    retryMissedBtn: document.getElementById("retry-missed-btn"),
    backMenuBtn: document.getElementById("back-menu-btn"),
    reviewList: document.getElementById("review-list"),
    reviewFilters: document.querySelectorAll(".filter-chip"),
  };

  // ==================== APP STATE ====================
  const state = {
    selectedCategory: "all",
    questionCount: "5",
    timerSeconds: 15,
    shuffleQuestions: true,
    shuffleAnswers: true,
    soundEnabled: true,
    theme: "light",

    deck: [],
    currentIndex: 0,
    score: 0,
    streak: 0,
    bestStreak: 0,
    answeredCurrent: false,
    quizStartedAt: 0,
    timerInterval: null,
    timeLeft: 0,
    history: [],
    isRetryMode: false,
    reviewFilter: "all",
    bestScores: {},
    audioCtx: null,
  };

  // ==================== STORAGE HELPERS ====================
  function readStorage(key, fallback) {
    try {
      const value = localStorage.getItem(key);
      return value !== null ? value : fallback;
    } catch {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      // Ignore storage quota or private-mode restrictions.
    }
  }

  function loadBestScores() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.bestScores);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  // ==================== AUDIO SYNTHESIZER ====================
  function playTone(type) {
    if (!state.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!state.audioCtx) {
        state.audioCtx = new AudioCtx();
      }
      if (state.audioCtx.state === "suspended") {
        state.audioCtx.resume();
      }

      const ctx = state.audioCtx;
      const now = ctx.currentTime;

      const scheduleNote = (freq, startOffset, duration, wave = "sine", gainVal = 0.08) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + startOffset);
        gain.gain.setValueAtTime(gainVal, now + startOffset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffset);
        osc.stop(now + startOffset + duration);
      };

      if (type === "correct") {
        scheduleNote(523.25, 0, 0.14, "triangle", 0.09);
        scheduleNote(659.25, 0.08, 0.2, "triangle", 0.09);
      } else if (type === "wrong" || type === "timeout") {
        scheduleNote(240, 0, 0.18, "sawtooth", 0.05);
        scheduleNote(185, 0.1, 0.22, "sawtooth", 0.05);
      } else if (type === "finish") {
        scheduleNote(523.25, 0, 0.15, "triangle", 0.08);
        scheduleNote(659.25, 0.1, 0.15, "triangle", 0.08);
        scheduleNote(783.99, 0.2, 0.28, "triangle", 0.09);
      }
    } catch {
      // Audio playback is optional; ignore browser restrictions.
    }
  }

  // ==================== UTILITIES ====================
  function shuffleArray(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  /**
   * Renders plain text with inline `code` segments safely without innerHTML.
   */
  function renderFormattedText(element, text) {
    element.textContent = "";
    const parts = text.split(/(`[^`]+`)/g);
    parts.forEach((part) => {
      if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
        const code = document.createElement("code");
        code.textContent = part.slice(1, -1);
        element.appendChild(code);
      } else if (part) {
        element.appendChild(document.createTextNode(part));
      }
    });
  }

  function getCategoryMeta(categoryId) {
    if (categoryId === "all") {
      return {
        id: "all",
        name: "All Categories",
        description: "A full mix across every topic in the studio.",
        icon: "⚡",
      };
    }
    return (
      QUIZ_CATEGORIES.find((cat) => cat.id === categoryId) || {
        id: categoryId,
        name: categoryId,
        description: "",
        icon: "?",
      }
    );
  }

  function getQuestionsForCategory(categoryId) {
    if (categoryId === "all") return QUESTIONS;
    return QUESTIONS.filter((q) => q.category === categoryId);
  }

  function formatDuration(totalSeconds) {
    if (totalSeconds < 60) return `${totalSeconds}s`;
    const mins = Math.floor(totalSeconds / 60);
    const secs = totalSeconds % 60;
    return `${mins}m ${secs}s`;
  }

  function clearBodyStatus() {
    document.body.classList.remove("state-correct", "state-wrong");
  }

  function showScreen(screenName) {
    els.startScreen.classList.toggle("hide", screenName !== "start");
    els.quizScreen.classList.toggle("hide", screenName !== "quiz");
    els.resultsScreen.classList.toggle("hide", screenName !== "results");
  }

  // ==================== THEME & SOUND ====================
  function applyTheme(theme) {
    state.theme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    const isDark = theme === "dark";
    els.themeToggle.setAttribute("aria-pressed", String(isDark));
    els.themeIcon.textContent = isDark ? "☀️" : "🌙";
    writeStorage(STORAGE_KEYS.theme, theme);
  }

  function applySound(enabled) {
    state.soundEnabled = enabled;
    els.soundToggle.setAttribute("aria-pressed", String(enabled));
    els.soundIcon.textContent = enabled ? "🔊" : "🔇";
    writeStorage(STORAGE_KEYS.sound, String(enabled));
  }

  // ==================== START SCREEN SETUP ====================
  function renderCategories() {
    const allCategories = [getCategoryMeta("all"), ...QUIZ_CATEGORIES];
    els.categoryGrid.innerHTML = "";

    allCategories.forEach((cat) => {
      const count = getQuestionsForCategory(cat.id).length;
      const card = document.createElement("button");
      card.type = "button";
      card.className = "category-card";
      if (cat.id === state.selectedCategory) {
        card.classList.add("is-selected");
      }
      card.setAttribute("role", "radio");
      card.setAttribute("aria-checked", String(cat.id === state.selectedCategory));
      card.dataset.category = cat.id;

      const top = document.createElement("div");
      top.className = "category-card-top";

      const icon = document.createElement("span");
      icon.className = "category-icon";
      icon.textContent = cat.icon;

      const badge = document.createElement("span");
      badge.className = "category-count";
      badge.textContent = `${count} Qs`;

      top.append(icon, badge);

      const title = document.createElement("span");
      title.className = "category-name";
      title.textContent = cat.name;

      const desc = document.createElement("span");
      desc.className = "category-desc";
      desc.textContent = cat.description;

      card.append(top, title, desc);
      card.addEventListener("click", () => selectCategory(cat.id));
      els.categoryGrid.appendChild(card);
    });

    updateStartMeta();
  }

  function selectCategory(categoryId) {
    state.selectedCategory = categoryId;
    Array.from(els.categoryGrid.children).forEach((card) => {
      const isSelected = card.dataset.category === categoryId;
      card.classList.toggle("is-selected", isSelected);
      card.setAttribute("aria-checked", String(isSelected));
    });
    updateStartMeta();
  }

  function updateStartMeta() {
    const available = getQuestionsForCategory(state.selectedCategory).length;
    const countButtons = els.questionCountGroup.querySelectorAll(".seg-btn");

    countButtons.forEach((btn) => {
      const raw = btn.dataset.count;
      const num = raw === "all" ? available : Number(raw);
      const disabled = raw !== "all" && num > available;
      btn.disabled = disabled;
    });

    // If current selection exceeds available questions, fall back to "all".
    if (state.questionCount !== "all" && Number(state.questionCount) > available) {
      setSegmentedValue(els.questionCountGroup, "count", "all");
      state.questionCount = "all";
    }

    const best = state.bestScores[state.selectedCategory];
    els.bestScoreBadge.textContent = typeof best === "number" ? `Best: ${best}%` : "Best: —";
  }

  function setSegmentedValue(groupEl, dataKey, value) {
    groupEl.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset[dataKey] === String(value));
    });
  }

  // ==================== QUIZ ENGINE ====================
  function startQuiz(customDeck = null) {
    stopTimer();
    clearBodyStatus();

    let sourceQuestions = customDeck
      ? customDeck
      : getQuestionsForCategory(state.selectedCategory);

    if (!customDeck && state.shuffleQuestions) {
      sourceQuestions = shuffleArray(sourceQuestions);
    }

    if (!customDeck && state.questionCount !== "all") {
      sourceQuestions = sourceQuestions.slice(0, Number(state.questionCount));
    }

    state.deck = sourceQuestions.map((q) => ({
      ...q,
      answers: state.shuffleAnswers ? shuffleArray(q.answers) : q.answers.slice(),
    }));

    state.currentIndex = 0;
    state.score = 0;
    state.streak = 0;
    state.bestStreak = 0;
    state.history = [];
    state.quizStartedAt = Date.now();
    state.isRetryMode = Boolean(customDeck);
    state.reviewFilter = "all";

    showScreen("quiz");
    renderQuestion();
  }

  function renderQuestion() {
    stopTimer();
    clearBodyStatus();
    state.answeredCurrent = false;

    const currentQ = state.deck[state.currentIndex];
    const total = state.deck.length;
    const catMeta = getCategoryMeta(currentQ.category);

    els.hudCategory.textContent = catMeta.name;
    els.hudDifficulty.textContent = currentQ.difficulty || "standard";
    els.hudScore.innerHTML = `Score: <strong>${state.score}</strong>`;
    updateStreakHud();

    els.progressText.textContent = `Question ${state.currentIndex + 1} of ${total}`;
    els.progressBar.style.width = `${((state.currentIndex + 1) / total) * 100}%`;

    renderFormattedText(els.questionText, currentQ.question);
    els.feedbackBanner.classList.add("hide");
    els.feedbackBanner.classList.remove("is-correct", "is-wrong");
    els.nextBtn.classList.add("hide");
    els.nextBtn.textContent =
      state.currentIndex + 1 < total ? "Next Question →" : "See Results →";

    els.answerButtons.innerHTML = "";
    currentQ.answers.forEach((answer, index) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "answer-btn";
      btn.dataset.index = String(index);
      if (answer.correct) {
        btn.dataset.correct = "true";
      }

      const keyBadge = document.createElement("span");
      keyBadge.className = "answer-key";
      keyBadge.textContent = ANSWER_LETTERS[index] || String(index + 1);

      const label = document.createElement("span");
      label.className = "answer-label";
      label.textContent = answer.text;

      const status = document.createElement("span");
      status.className = "answer-status";
      status.setAttribute("aria-hidden", "true");

      btn.append(keyBadge, label, status);
      btn.addEventListener("click", () => handleAnswerSelection(index));
      els.answerButtons.appendChild(btn);
    });

    startQuestionTimer();
  }

  function updateStreakHud() {
    if (state.streak >= 2) {
      els.hudStreak.textContent = `🔥 ${state.streak} streak`;
      els.hudStreak.classList.remove("hide");
    } else {
      els.hudStreak.classList.add("hide");
    }
  }

  function startQuestionTimer() {
    if (state.timerSeconds <= 0) {
      els.timerTrack.classList.add("hide");
      els.timerText.textContent = "Untimed";
      els.timerText.classList.remove("is-warning", "is-danger");
      return;
    }

    els.timerTrack.classList.remove("hide");
    state.timeLeft = state.timerSeconds;
    updateTimerDisplay();

    state.timerInterval = setInterval(() => {
      state.timeLeft -= 1;
      updateTimerDisplay();
      if (state.timeLeft <= 0) {
        stopTimer();
        handleAnswerSelection(null, true);
      }
    }, 1000);
  }

  function updateTimerDisplay() {
    const pct = Math.max(0, (state.timeLeft / state.timerSeconds) * 100);
    els.timerText.textContent = `${Math.max(0, state.timeLeft)}s`;
    els.timerBar.style.width = `${pct}%`;

    const isDanger = state.timeLeft <= 4;
    const isWarning = !isDanger && state.timeLeft <= Math.ceil(state.timerSeconds * 0.4);

    els.timerText.classList.toggle("is-danger", isDanger);
    els.timerText.classList.toggle("is-warning", isWarning);
    els.timerBar.classList.toggle("is-danger", isDanger);
    els.timerBar.classList.toggle("is-warning", isWarning);
  }

  function stopTimer() {
    if (state.timerInterval !== null) {
      clearInterval(state.timerInterval);
      state.timerInterval = null;
    }
  }

  function handleAnswerSelection(selectedIndex, timedOut = false) {
    if (state.answeredCurrent) return;
    state.answeredCurrent = true;
    stopTimer();

    const currentQ = state.deck[state.currentIndex];
    const selectedAnswer =
      selectedIndex !== null ? currentQ.answers[selectedIndex] : null;
    const isCorrect = Boolean(selectedAnswer && selectedAnswer.correct);

    if (isCorrect) {
      state.score += 1;
      state.streak += 1;
      if (state.streak > state.bestStreak) {
        state.bestStreak = state.streak;
      }
      document.body.classList.add("state-correct");
      playTone("correct");
    } else {
      state.streak = 0;
      document.body.classList.add("state-wrong");
      playTone(timedOut ? "timeout" : "wrong");
    }

    els.hudScore.innerHTML = `Score: <strong>${state.score}</strong>`;
    updateStreakHud();

    // Lock all buttons and reveal correct / chosen states.
    Array.from(els.answerButtons.children).forEach((btn, idx) => {
      btn.disabled = true;
      const ans = currentQ.answers[idx];
      const statusEl = btn.querySelector(".answer-status");

      if (ans.correct) {
        btn.classList.add("correct");
        statusEl.textContent = "✓";
      } else if (idx === selectedIndex) {
        btn.classList.add("wrong");
        statusEl.textContent = "✕";
      } else {
        btn.classList.add("is-dimmed");
      }
    });

    // Record for end-of-quiz review.
    const correctTexts = currentQ.answers.filter((a) => a.correct).map((a) => a.text);
    state.history.push({
      questionObj: currentQ,
      pickedText: timedOut ? "Time expired" : selectedAnswer.text,
      correctTexts,
      isCorrect,
    });

    // Show explanation banner.
    els.feedbackBanner.classList.remove("hide", "is-correct", "is-wrong");
    els.feedbackBanner.classList.add(isCorrect ? "is-correct" : "is-wrong");
    els.feedbackBadge.textContent = isCorrect
      ? "✓ Correct!"
      : timedOut
        ? "⏱ Time's up!"
        : "✕ Not quite";

    renderFormattedText(
      els.feedbackExplanation,
      currentQ.explanation || `Correct answer: ${correctTexts.join(" / ")}`
    );

    els.nextBtn.classList.remove("hide");
    els.nextBtn.focus({ preventScroll: true });
  }

  function advanceQuiz() {
    if (!state.answeredCurrent) return;
    state.currentIndex += 1;
    if (state.currentIndex < state.deck.length) {
      renderQuestion();
    } else {
      finishQuiz();
    }
  }

  // ==================== RESULTS & REVIEW ====================
  function finishQuiz() {
    stopTimer();
    clearBodyStatus();
    playTone("finish");

    const total = state.deck.length;
    const pct = total > 0 ? Math.round((state.score / total) * 100) : 0;
    const elapsedSeconds = Math.max(1, Math.round((Date.now() - state.quizStartedAt) / 1000));

    // Update personal best for the selected category (skip during missed-only practice retries).
    const prevBest = state.bestScores[state.selectedCategory];
    const isNewRecord =
      !state.isRetryMode && (typeof prevBest !== "number" || pct > prevBest);
    if (isNewRecord) {
      state.bestScores[state.selectedCategory] = pct;
      writeStorage(STORAGE_KEYS.bestScores, JSON.stringify(state.bestScores));
    }

    els.scoreRing.style.setProperty("--score-pct", `${pct}%`);
    els.scorePercent.textContent = `${pct}%`;
    els.newRecordBadge.classList.toggle("hide", !isNewRecord);

    els.resultsTitle.textContent = getResultHeadline(pct);
    els.resultsSubtitle.textContent = `You answered ${state.score} out of ${total} questions correctly.`;

    els.statCorrect.textContent = `${state.score}/${total}`;
    els.statStreak.textContent = String(state.bestStreak);
    els.statTime.textContent = formatDuration(elapsedSeconds);
    els.statBest.textContent = `${state.bestScores[state.selectedCategory]}%`;

    const missedCount = state.history.filter((h) => !h.isCorrect).length;
    els.retryMissedBtn.classList.toggle("hide", missedCount === 0);
    els.retryMissedBtn.textContent = `Retry Missed (${missedCount})`;

    setReviewFilter("all");
    showScreen("results");
    updateStartMeta();
  }

  function getResultHeadline(pct) {
    if (pct === 100) return "Flawless victory!";
    if (pct >= 80) return "Outstanding run!";
    if (pct >= 60) return "Solid effort!";
    if (pct >= 40) return "Good warm-up!";
    return "Keep practicing!";
  }

  function setReviewFilter(filter) {
    state.reviewFilter = filter;
    els.reviewFilters.forEach((chip) => {
      chip.classList.toggle("is-active", chip.dataset.filter === filter);
    });
    renderReviewList();
  }

  function renderReviewList() {
    els.reviewList.innerHTML = "";
    const items =
      state.reviewFilter === "wrong"
        ? state.history.filter((entry) => !entry.isCorrect)
        : state.history;

    if (items.length === 0) {
      const empty = document.createElement("p");
      empty.className = "review-exp";
      empty.textContent = "Zero missed questions — nothing to review here!";
      els.reviewList.appendChild(empty);
      return;
    }

    items.forEach((entry) => {
      const card = document.createElement("article");
      card.className = `review-item ${entry.isCorrect ? "is-correct" : "is-wrong"}`;

      const qTitle = document.createElement("div");
      qTitle.className = "review-q";
      renderFormattedText(qTitle, entry.questionObj.question);

      const answersRow = document.createElement("div");
      answersRow.className = "review-answers";

      if (!entry.isCorrect) {
        const picked = document.createElement("span");
        picked.className = "review-picked-wrong";
        picked.textContent = `Your answer: ${entry.pickedText}`;
        answersRow.appendChild(picked);
      }

      const correct = document.createElement("span");
      correct.className = "review-correct-ans";
      correct.textContent = `Correct: ${entry.correctTexts.join(" / ")}`;
      answersRow.appendChild(correct);

      const exp = document.createElement("p");
      exp.className = "review-exp";
      renderFormattedText(exp, entry.questionObj.explanation || "");

      card.append(qTitle, answersRow, exp);
      els.reviewList.appendChild(card);
    });
  }

  function quitToMenu() {
    stopTimer();
    clearBodyStatus();
    updateStartMeta();
    showScreen("start");
  }

  // ==================== EVENT LISTENERS ====================
  function bindEvents() {
    els.themeToggle.addEventListener("click", () => {
      applyTheme(state.theme === "dark" ? "light" : "dark");
    });

    els.soundToggle.addEventListener("click", () => {
      applySound(!state.soundEnabled);
    });

    els.questionCountGroup.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn || btn.disabled) return;
      state.questionCount = btn.dataset.count;
      setSegmentedValue(els.questionCountGroup, "count", state.questionCount);
    });

    els.timerModeGroup.addEventListener("click", (e) => {
      const btn = e.target.closest(".seg-btn");
      if (!btn) return;
      state.timerSeconds = Number(btn.dataset.timer);
      setSegmentedValue(els.timerModeGroup, "timer", state.timerSeconds);
    });

    els.shuffleQuestionsToggle.addEventListener("change", (e) => {
      state.shuffleQuestions = e.target.checked;
    });

    els.shuffleAnswersToggle.addEventListener("change", (e) => {
      state.shuffleAnswers = e.target.checked;
    });

    els.startBtn.addEventListener("click", () => startQuiz());
    els.nextBtn.addEventListener("click", advanceQuiz);
    els.quitBtn.addEventListener("click", quitToMenu);
    els.playAgainBtn.addEventListener("click", () => startQuiz());
    els.backMenuBtn.addEventListener("click", quitToMenu);

    els.retryMissedBtn.addEventListener("click", () => {
      const missed = state.history
        .filter((h) => !h.isCorrect)
        .map((h) => h.questionObj);
      if (missed.length > 0) {
        startQuiz(missed);
      }
    });

    els.reviewFilters.forEach((chip) => {
      chip.addEventListener("click", () => setReviewFilter(chip.dataset.filter));
    });

    document.addEventListener("keydown", (e) => {
      if (els.quizScreen.classList.contains("hide")) return;

      const key = e.key.toLowerCase();
      if (!state.answeredCurrent) {
        const numberIndex = ["1", "2", "3", "4"].indexOf(key);
        const letterIndex = ["a", "b", "c", "d"].indexOf(key);
        const chosenIndex = numberIndex !== -1 ? numberIndex : letterIndex;

        if (chosenIndex !== -1 && chosenIndex < els.answerButtons.children.length) {
          e.preventDefault();
          handleAnswerSelection(chosenIndex);
        }
      } else if (key === "enter" || key === " ") {
        // Avoid double-triggering if focus is already on Next button with Space/Enter.
        if (document.activeElement !== els.nextBtn) {
          e.preventDefault();
          advanceQuiz();
        }
      }
    });
  }

  // ==================== INITIALIZATION ====================
  function init() {
    state.bestScores = loadBestScores();

    const prefersDark =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    const savedTheme = readStorage(STORAGE_KEYS.theme, prefersDark ? "dark" : "light");
    applyTheme(savedTheme);

    const savedSound = readStorage(STORAGE_KEYS.sound, "true") === "true";
    applySound(savedSound);

    renderCategories();
    bindEvents();
    showScreen("start");
  }

  init();
})();
