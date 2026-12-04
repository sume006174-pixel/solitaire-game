const RANKING_API_URL = "https://script.google.com/macros/s/AKfycbxrY4fY-6yaJSu4OWmyuNGnstbmXRMDVHIuUCTMZ0hPN63CnYLiEGu3dujot22nQa9V4w/exec";

(() => {
  "use strict";

  const SETTINGS_KEY = "solitaire_lounge_settings_v1";
  const NICKNAME_KEY = "solitaire_lounge_nickname_v1";
  const MUTE_KEY = "solitaire_lounge_mute_v1";
  const LOCAL_RANK_KEY = "solitaire_lounge_local_ranking_v1";

  const SUITS = ["spades", "hearts", "clubs", "diamonds"];
  const SUIT_SYMBOL = { spades: "♠", hearts: "♥", clubs: "♣", diamonds: "♦" };
  const SUIT_COLOR = { spades: "black", clubs: "black", hearts: "red", diamonds: "red" };
  const RANKS = ["", "A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

  const DEFAULT_SETTINGS = {
    drawCount: 1,
    timeBonus: true,
    autoMove: true,
    autoComplete: true,
    assist: true
  };

  // State
  let settings = loadSettings();
  let isMuted = localStorage.getItem(MUTE_KEY) === "true";
  let nickname = localStorage.getItem(NICKNAME_KEY) || "";

  let initialDeck = [];
  let stock = [];
  let waste = [];
  let foundations = [[], [], [], []];
  let tableau = [[], [], [], [], [], [], []];
  let undoStack = [];

  let score = 0;
  let moves = 0;
  let elapsedSec = 0;
  let recycleCount = 0;
  let hasStarted = false;
  let isWon = false;
  let isAutoCompleting = false;
  let timerId = null;
  let autoCompleteTimerId = null;
  let victoryAnimId = null;
  let toastTimerId = null;

  // DOM
  const elScore = document.getElementById("score-val");
  const elTime = document.getElementById("time-val");
  const elMoves = document.getElementById("moves-val");
  const elStock = document.getElementById("stock");
  const elWaste = document.getElementById("waste");
  const elFoundations = [0, 1, 2, 3].map((i) => document.getElementById(`foundation-${i}`));
  const elTableauCols = [0, 1, 2, 3, 4, 5, 6].map((i) => document.getElementById(`tableau-${i}`));
  const elDragLayer = document.getElementById("drag-layer");
  const elAnimLayer = document.getElementById("anim-layer");
  const elVictoryCanvas = document.getElementById("victory-canvas");
  const elToast = document.getElementById("toast");

  const btnMute = document.getElementById("btn-mute");
  const iconSoundOn = document.getElementById("icon-sound-on");
  const iconSoundOff = document.getElementById("icon-sound-off");
  const btnUndo = document.getElementById("btn-undo");
  const btnHint = document.getElementById("btn-hint");
  const btnNewGame = document.getElementById("btn-newgame");
  const btnSettings = document.getElementById("btn-settings");
  const btnRanking = document.getElementById("btn-ranking");
  const btnAutoComplete = document.getElementById("btn-autocomplete");

  // Audio Engine (Web Audio API)
  let audioCtx = null;
  function ensureAudio() {
    if (isMuted) return null;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) audioCtx = new Ctx();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  }

  function playFlip() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.055);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  function playPlace() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(210, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.075);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  function playError() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(155, now);
    osc.frequency.linearRampToValueAtTime(115, now + 0.12);
    gain.gain.setValueAtTime(0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.14);
  }

  function playWin() {
    const ctx = ensureAudio();
    if (!ctx) return;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51, 1567.98];
    const now = ctx.currentTime;
    notes.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      const t = now + i * 0.09;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.14, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    });
  }

  // Helpers
  function loadSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  function saveSettings() {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function showToast(msg) {
    elToast.textContent = msg;
    elToast.classList.remove("hidden");
    clearTimeout(toastTimerId);
    toastTimerId = setTimeout(() => {
      elToast.classList.add("hidden");
    }, 2200);
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function todayString() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}/${m}/${day}`;
  }

  function createDeck() {
    const deck = [];
    let id = 0;
    for (const suit of SUITS) {
      for (let rank = 1; rank <= 13; rank++) {
        deck.push({
          id: id++,
          suit,
          rank,
          color: SUIT_COLOR[suit],
          faceUp: false
        });
      }
    }
    return deck;
  }

  function shuffle(arr) {
    const copy = arr.map((c) => ({ ...c, faceUp: false }));
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  // Game Lifecycle
  function startNewGame(reuseDeal = false) {
    stopTimers();
    stopVictoryAnimation();
    closeAllModals();
    elAnimLayer.innerHTML = "";
    elDragLayer.innerHTML = "";

    if (!reuseDeal || initialDeck.length !== 52) {
      initialDeck = shuffle(createDeck());
    }

    const deck = initialDeck.map((c) => ({ ...c, faceUp: false }));
    stock = [];
    waste = [];
    foundations = [[], [], [], []];
    tableau = [[], [], [], [], [], [], []];
    undoStack = [];

    let cursor = 0;
    for (let col = 0; col < 7; col++) {
      for (let row = 0; row <= col; row++) {
        const card = deck[cursor++];
        card.faceUp = row === col;
        tableau[col].push(card);
      }
    }
    stock = deck.slice(cursor);

    score = 0;
    moves = 0;
    elapsedSec = 0;
    recycleCount = 0;
    hasStarted = false;
    isWon = false;
    isAutoCompleting = false;

    renderAll();
  }

  function stopTimers() {
    if (timerId) {
      clearInterval(timerId);
      timerId = null;
    }
    cancelAutoComplete();
  }

  function cancelAutoComplete() {
    if (autoCompleteTimerId) {
      clearInterval(autoCompleteTimerId);
      autoCompleteTimerId = null;
    }
    if (isAutoCompleting) {
      isAutoCompleting = false;
      updateHud();
    }
  }

  function ensureTimerStarted() {
    if (hasStarted || isWon) return;
    hasStarted = true;
    timerId = setInterval(() => {
      if (isWon) return;
      elapsedSec++;
      if (settings.timeBonus && elapsedSec > 0 && elapsedSec % 10 === 0) {
        score = Math.max(0, score - 2);
      }
      updateHud();
    }, 1000);
  }

  function cloneState() {
    return {
      stock: stock.map((c) => ({ ...c })),
      waste: waste.map((c) => ({ ...c })),
      foundations: foundations.map((f) => f.map((c) => ({ ...c }))),
      tableau: tableau.map((col) => col.map((c) => ({ ...c }))),
      score,
      moves,
      recycleCount
    };
  }

  function pushUndo() {
    undoStack.push(cloneState());
    if (undoStack.length > 60) undoStack.shift();
  }

  function undoMove() {
    if (!settings.assist || isWon) return;
    if (isAutoCompleting) {
      cancelAutoComplete();
    }
    if (undoStack.length === 0) {
      showToast("これ以上戻せません");
      return;
    }
    const prev = undoStack.pop();
    stock = prev.stock;
    waste = prev.waste;
    foundations = prev.foundations;
    tableau = prev.tableau;
    score = prev.score;
    moves = prev.moves + 1;
    recycleCount = prev.recycleCount;
    playFlip();
    renderAll();
  }

  // Rules
  function canPlaceOnFoundation(card, fIndex) {
    const pile = foundations[fIndex];
    if (pile.length === 0) return card.rank === 1;
    const top = pile[pile.length - 1];
    return top.suit === card.suit && card.rank === top.rank + 1;
  }

  function canPlaceOnTableau(card, colIndex) {
    const col = tableau[colIndex];
    if (col.length === 0) return card.rank === 13;
    const top = col[col.length - 1];
    return top.faceUp && top.color !== card.color && card.rank === top.rank - 1;
  }

  function addScore(delta) {
    score = Math.max(0, score + delta);
  }

  // Stock Click
  function handleStockTap() {
    if (isWon || isAutoCompleting) return;
    ensureTimerStarted();

    if (stock.length === 0 && waste.length === 0) return;

    pushUndo();
    moves++;

    let checkDeadlockAfter = false;
    if (stock.length > 0) {
      const count = Math.min(settings.drawCount, stock.length);
      for (let i = 0; i < count; i++) {
        const card = stock.pop();
        card.faceUp = true;
        waste.push(card);
      }
      playFlip();
      if (stock.length === 0) checkDeadlockAfter = true;
    } else {
      // Recycle waste back to stock
      recycleCount++;
      if (settings.drawCount === 1 && recycleCount >= 1) {
        addScore(-100);
      } else if (settings.drawCount === 3 && recycleCount >= 3) {
        addScore(-20);
      }
      while (waste.length > 0) {
        const card = waste.pop();
        card.faceUp = false;
        stock.push(card);
      }
      playFlip();
      checkDeadlockAfter = true;
    }
    renderAll();

    if (checkDeadlockAfter && !isWon && !isAutoCompleting && isDeadlocked()) {
      triggerDeadlock();
    }
  }

  // Execute Move
  function executeMove(source, dest, animate = false) {
    ensureTimerStarted();
    const firstCardEl = animate ? document.querySelector(`[data-card-id="${getMovingCards(source)[0].id}"]`) : null;
    const fromRect = firstCardEl ? firstCardEl.getBoundingClientRect() : null;

    pushUndo();
    moves++;

    let moving = [];
    if (source.pile === "waste") {
      moving = [waste.pop()];
    } else if (source.pile === "foundation") {
      moving = [foundations[source.index].pop()];
    } else if (source.pile === "tableau") {
      moving = tableau[source.index].splice(source.cardIndex);
      const srcCol = tableau[source.index];
      if (srcCol.length > 0 && !srcCol[srcCol.length - 1].faceUp) {
        srcCol[srcCol.length - 1].faceUp = true;
        addScore(5);
      }
    }

    if (dest.pile === "foundation") {
      foundations[dest.index].push(moving[0]);
      if (source.pile !== "foundation") addScore(10);
    } else if (dest.pile === "tableau") {
      tableau[dest.index].push(...moving);
      if (source.pile === "waste") addScore(5);
      else if (source.pile === "foundation") addScore(-15);
    }

    playPlace();
    renderAll();

    if (animate && fromRect) {
      const movedId = moving[0].id;
      const toEl = document.querySelector(`[data-card-id="${movedId}"]`);
      if (toEl) {
        animateCardFlight(toEl, fromRect);
      }
    }

    checkAutoCompleteAndWin();

    if (!isWon && !isAutoCompleting && isDeadlocked()) {
      if (animate) {
        setTimeout(() => {
          if (!isWon && !isAutoCompleting && isDeadlocked()) {
            triggerDeadlock();
          }
        }, 230);
      } else {
        triggerDeadlock();
      }
    }
  }

  function getMovingCards(source) {
    if (source.pile === "waste") return waste.length ? [waste[waste.length - 1]] : [];
    if (source.pile === "foundation") {
      const f = foundations[source.index];
      return f.length ? [f[f.length - 1]] : [];
    }
    if (source.pile === "tableau") {
      return tableau[source.index].slice(source.cardIndex);
    }
    return [];
  }

  function animateCardFlight(targetEl, fromRect) {
    const toRect = targetEl.getBoundingClientRect();
    const dx = fromRect.left - toRect.left;
    const dy = fromRect.top - toRect.top;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2) return;

    const clone = targetEl.cloneNode(true);
    clone.classList.add("anim-card");
    clone.style.position = "fixed";
    clone.style.left = "0";
    clone.style.top = "0";
    clone.style.width = `${toRect.width}px`;
    clone.style.height = `${toRect.height}px`;
    clone.style.transform = `translate3d(${toRect.left + dx}px, ${toRect.top + dy}px, 0)`;

    targetEl.style.visibility = "hidden";
    elAnimLayer.appendChild(clone);

    requestAnimationFrame(() => {
      clone.getBoundingClientRect();
      clone.style.transform = `translate3d(${toRect.left}px, ${toRect.top}px, 0)`;
    });

    setTimeout(() => {
      clone.remove();
      targetEl.style.visibility = "";
    }, 215);
  }

  // One-tap Auto Move
  function findBestDestination(source) {
    const moving = getMovingCards(source);
    if (moving.length === 0) return null;
    const lead = moving[0];

    // 1. Try Foundation (only single cards, and not already from foundation)
    if (moving.length === 1 && source.pile !== "foundation") {
      for (let f = 0; f < 4; f++) {
        if (canPlaceOnFoundation(lead, f)) {
          return { pile: "foundation", index: f };
        }
      }
    }

    // 2. Try Tableau non-empty columns first
    for (let c = 0; c < 7; c++) {
      if (source.pile === "tableau" && source.index === c) continue;
      if (tableau[c].length > 0 && canPlaceOnTableau(lead, c)) {
        return { pile: "tableau", index: c };
      }
    }

    // 3. Try empty Tableau column (only for K; avoid pointless K from empty col to empty col)
    for (let c = 0; c < 7; c++) {
      if (source.pile === "tableau" && source.index === c) continue;
      if (source.pile === "tableau" && source.cardIndex === 0 && lead.rank === 13) continue;
      if (tableau[c].length === 0 && canPlaceOnTableau(lead, c)) {
        return { pile: "tableau", index: c };
      }
    }

    return null;
  }

  function handleCardTap(source) {
    if (!settings.autoMove || isWon || isAutoCompleting) return;
    const dest = findBestDestination(source);
    if (dest) {
      executeMove(source, dest, true);
    } else {
      playError();
    }
  }

  // Hint
  function showHint() {
    if (!settings.assist || isWon || isAutoCompleting) return;

    // 1. Foundation move from waste or tableau
    if (waste.length > 0) {
      const top = waste[waste.length - 1];
      for (let f = 0; f < 4; f++) {
        if (canPlaceOnFoundation(top, f)) {
          pulseHint(top.id, elFoundations[f]);
          return;
        }
      }
    }
    for (let c = 0; c < 7; c++) {
      const col = tableau[c];
      if (col.length === 0) continue;
      const top = col[col.length - 1];
      for (let f = 0; f < 4; f++) {
        if (canPlaceOnFoundation(top, f)) {
          pulseHint(top.id, elFoundations[f]);
          return;
        }
      }
    }

    // 2. Tableau stack move that reveals a face-down card or frees a column
    for (let c = 0; c < 7; c++) {
      const col = tableau[c];
      const firstUpIdx = col.findIndex((card) => card.faceUp);
      if (firstUpIdx === -1) continue;
      const lead = col[firstUpIdx];
      for (let destC = 0; destC < 7; destC++) {
        if (destC === c) continue;
        if (firstUpIdx === 0 && lead.rank === 13 && tableau[destC].length === 0) continue;
        if (canPlaceOnTableau(lead, destC)) {
          const targetEl = tableau[destC].length
            ? document.querySelector(`[data-card-id="${tableau[destC][tableau[destC].length - 1].id}"]`)
            : elTableauCols[destC];
          pulseHint(lead.id, targetEl);
          return;
        }
      }
    }

    // 3. Waste to Tableau
    if (waste.length > 0) {
      const top = waste[waste.length - 1];
      for (let destC = 0; destC < 7; destC++) {
        if (canPlaceOnTableau(top, destC)) {
          const targetEl = tableau[destC].length
            ? document.querySelector(`[data-card-id="${tableau[destC][tableau[destC].length - 1].id}"]`)
            : elTableauCols[destC];
          pulseHint(top.id, targetEl);
          return;
        }
      }
    }

    // 4. Stock tap
    if (stock.length > 0 || waste.length > 0) {
      elStock.classList.remove("hint-pulse");
      void elStock.offsetWidth;
      elStock.classList.add("hint-pulse");
      showToast("山札をめくってみましょう");
      return;
    }

    showToast("動かせるカードが見つかりません");
  }

  function pulseHint(cardId, targetEl) {
    const srcEl = document.querySelector(`[data-card-id="${cardId}"]`);
    if (srcEl) {
      srcEl.classList.remove("hint-pulse");
      void srcEl.offsetWidth;
      srcEl.classList.add("hint-pulse");
    }
    if (targetEl) {
      targetEl.classList.remove("hint-pulse");
      void targetEl.offsetWidth;
      targetEl.classList.add("hint-pulse");
    }
    playFlip();
  }

  // Deadlock Detection
  function canPlaceToAnyFoundation(card) {
    for (let f = 0; f < 4; f++) {
      if (canPlaceOnFoundation(card, f)) return true;
    }
    return false;
  }

  function isDeadlocked() {
    // 1. Any tableau top card can move to a foundation
    for (let c = 0; c < 7; c++) {
      const col = tableau[c];
      if (col.length > 0 && canPlaceToAnyFoundation(col[col.length - 1])) {
        return false;
      }
    }

    // 2. Simulate full 1-pass cycle of stock + waste according to drawCount
    const reachableWasteCards = [];
    if (waste.length > 0) {
      reachableWasteCards.push(waste[waste.length - 1]);
    }

    const simStock = stock.slice();
    const simWaste = waste.slice();

    while (simStock.length > 0) {
      const draw = Math.min(settings.drawCount, simStock.length);
      for (let i = 0; i < draw; i++) {
        simWaste.push(simStock.pop());
      }
      reachableWasteCards.push(simWaste[simWaste.length - 1]);
    }

    if (simWaste.length > 0) {
      while (simWaste.length > 0) {
        simStock.push(simWaste.pop());
      }
      while (simStock.length > 0) {
        const draw = Math.min(settings.drawCount, simStock.length);
        for (let i = 0; i < draw; i++) {
          simWaste.push(simStock.pop());
        }
        reachableWasteCards.push(simWaste[simWaste.length - 1]);
      }
    }

    for (const card of reachableWasteCards) {
      if (canPlaceToAnyFoundation(card)) return false;
      for (let c = 0; c < 7; c++) {
        if (canPlaceOnTableau(card, c)) return false;
      }
    }

    // Check if there is a King that could benefit from freeing an empty column
    let hasMovableKing = reachableWasteCards.some((c) => c.rank === 13);
    if (!hasMovableKing) {
      for (let c = 0; c < 7; c++) {
        const col = tableau[c];
        for (let i = 1; i < col.length; i++) {
          if (col[i].faceUp && col[i].rank === 13) {
            hasMovableKing = true;
            break;
          }
        }
        if (hasMovableKing) break;
      }
    }

    // 3. Useful tableau-to-tableau moves (excluding lateral/pointless loops)
    for (let c = 0; c < 7; c++) {
      const col = tableau[c];
      for (let idx = 0; idx < col.length; idx++) {
        if (!col[idx].faceUp) continue;
        const lead = col[idx];
        const revealsFaceDown = idx > 0 && !col[idx - 1].faceUp;
        const exposesFoundationCard = idx > 0 && col[idx - 1].faceUp && canPlaceToAnyFoundation(col[idx - 1]);
        const freesEmptyForKing = idx === 0 && lead.rank !== 13 && hasMovableKing;

        if (!revealsFaceDown && !exposesFoundationCard && !freesEmptyForKing) continue;

        for (let destC = 0; destC < 7; destC++) {
          if (destC === c) continue;
          if (idx === 0 && lead.rank === 13 && tableau[destC].length === 0) continue;
          if (canPlaceOnTableau(lead, destC)) {
            return false;
          }
        }
      }
    }

    return true;
  }

  function triggerDeadlock() {
    if (isWon) return;
    isWon = true;
    isAutoCompleting = false;
    stopTimers();
    btnAutoComplete.classList.add("hidden");
    playError();
    showResultModal(true, score, 0, true);
  }

  // Auto-Complete & Win Detection
  function countFaceDownTableau() {
    let count = 0;
    for (const col of tableau) {
      for (const c of col) {
        if (!c.faceUp) count++;
      }
    }
    return count;
  }

  function checkAutoCompleteAndWin() {
    const totalFoundation = foundations.reduce((acc, f) => acc + f.length, 0);
    if (totalFoundation === 52 && !isWon) {
      triggerVictory();
      return;
    }

    const canAuto =
      !isWon &&
      !isAutoCompleting &&
      settings.autoComplete &&
      countFaceDownTableau() === 0 &&
      stock.length === 0 &&
      waste.length === 0;

    btnAutoComplete.classList.toggle("hidden", !canAuto);
  }

  function startAutoComplete() {
    if (isAutoCompleting || isWon) return;
    isAutoCompleting = true;
    btnAutoComplete.classList.add("hidden");
    updateHud();

    let stepCount = 0;
    const MAX_STEPS = 100;

    autoCompleteTimerId = setInterval(() => {
      let shouldStop = false;
      try {
        if (isWon || !isAutoCompleting || ++stepCount > MAX_STEPS) {
          shouldStop = true;
          return;
        }

        // Find lowest rank card that can move to a foundation
        let bestMove = null;
        let minRank = 99;

        if (waste.length > 0) {
          const wTop = waste[waste.length - 1];
          for (let f = 0; f < 4; f++) {
            if (canPlaceOnFoundation(wTop, f) && wTop.rank < minRank) {
              minRank = wTop.rank;
              bestMove = { source: { pile: "waste" }, dest: { pile: "foundation", index: f } };
            }
          }
        }

        for (let c = 0; c < 7; c++) {
          const col = tableau[c];
          if (col.length === 0) continue;
          const top = col[col.length - 1];
          for (let f = 0; f < 4; f++) {
            if (canPlaceOnFoundation(top, f) && top.rank < minRank) {
              minRank = top.rank;
              bestMove = {
                source: { pile: "tableau", index: c, cardIndex: col.length - 1 },
                dest: { pile: "foundation", index: f }
              };
            }
          }
        }

        if (bestMove) {
          executeMove(bestMove.source, bestMove.dest, true);
        } else {
          shouldStop = true;
        }
      } catch {
        shouldStop = true;
      } finally {
        if (shouldStop) {
          cancelAutoComplete();
          if (!isWon) {
            checkAutoCompleteAndWin();
          }
        }
      }
    }, 95);
  }

  function triggerVictory() {
    isWon = true;
    isAutoCompleting = false;
    stopTimers();
    btnAutoComplete.classList.add("hidden");

    const baseScore = score;
    let timeBonusVal = 0;
    if (settings.timeBonus && elapsedSec >= 30) {
      timeBonusVal = Math.floor(700000 / elapsedSec);
      score += timeBonusVal;
    }
    updateHud();
    playWin();
    startVictoryCascade();

    setTimeout(() => {
      showResultModal(false, baseScore, timeBonusVal);
    }, 1500);
  }

  // Classic Bouncing Cards Cascade on Canvas
  function startVictoryCascade() {
    const canvas = elVictoryCanvas;
    const ctx = canvas.getContext("2d");
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    canvas.classList.remove("hidden");

    const cardW = Math.min(72, Math.max(48, Math.floor((w - 48) / 7)));
    const cardH = Math.round(cardW * 1.4);

    // Build queue of 52 cards from foundations (K down to A)
    const queue = [];
    for (let r = 12; r >= 0; r--) {
      for (let f = 0; f < 4; f++) {
        const card = foundations[f][r];
        if (card) {
          const rect = elFoundations[f].getBoundingClientRect();
          queue.push({
            card,
            x: rect.left,
            y: rect.top
          });
        }
      }
    }

    let active = null;
    function spawnNext() {
      if (queue.length === 0) return false;
      const item = queue.shift();
      const dir = Math.random() < 0.5 ? -1 : 1;
      active = {
        card: item.card,
        x: item.x,
        y: item.y,
        vx: dir * (2.5 + Math.random() * 4.5),
        vy: -(2 + Math.random() * 5)
      };
      return true;
    }

    spawnNext();

    function drawCardCanvas(c, x, y) {
      ctx.save();
      ctx.fillStyle = "#fcfaf2";
      ctx.strokeStyle = "#d9d0b8";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(x, y, cardW, cardH, 6);
      ctx.fill();
      ctx.stroke();

      const color = c.color === "red" ? "#c91d2b" : "#1a1e24";
      ctx.fillStyle = color;
      ctx.font = `bold ${Math.round(cardW * 0.28)}px -apple-system, sans-serif`;
      ctx.fillText(RANKS[c.rank], x + 5, y + Math.round(cardW * 0.3));
      ctx.fillText(SUIT_SYMBOL[c.suit], x + cardW - Math.round(cardW * 0.32), y + Math.round(cardW * 0.3));

      ctx.font = `${Math.round(cardW * 0.54)}px -apple-system, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(SUIT_SYMBOL[c.suit], x + cardW / 2, y + cardH * 0.58);
      ctx.restore();
    }

    function tick() {
      if (!active) {
        if (!spawnNext()) {
          victoryAnimId = null;
          return;
        }
      }

      active.x += active.vx;
      active.vy += 0.52;
      active.y += active.vy;

      if (active.y + cardH >= h) {
        active.y = h - cardH;
        active.vy = -Math.abs(active.vy) * 0.82;
      }

      drawCardCanvas(active.card, active.x, active.y);

      if (active.x < -cardW || active.x > w + cardW) {
        active = null;
      }

      victoryAnimId = requestAnimationFrame(tick);
    }

    victoryAnimId = requestAnimationFrame(tick);
  }

  function stopVictoryAnimation() {
    if (victoryAnimId) {
      cancelAnimationFrame(victoryAnimId);
      victoryAnimId = null;
    }
    elVictoryCanvas.classList.add("hidden");
  }

  // Rendering
  function createCardElement(card, extraClass = "") {
    const el = document.createElement("div");
    el.className = `card ${card.color} ${card.faceUp ? "face-up playable" : "face-down"} ${extraClass}`;
    el.dataset.cardId = String(card.id);

    if (card.faceUp) {
      const rankStr = RANKS[card.rank];
      const suitStr = SUIT_SYMBOL[card.suit];
      const isCourt = card.rank >= 11 || card.rank === 1;
      el.innerHTML = `
        <div class="card-face">
          <div class="card-corner">
            <span class="card-rank">${rankStr}</span>
            <span class="card-suit-sm">${suitStr}</span>
          </div>
          <div class="card-center">
            <span class="card-suit-lg">${suitStr}</span>
          </div>
          ${isCourt ? `<span class="card-court-badge">${rankStr}</span>` : ""}
        </div>
      `;
    } else {
      el.innerHTML = `<div class="card-back"><div class="card-back-inner"></div></div>`;
    }
    return el;
  }

  function updateHud() {
    elScore.textContent = String(score);
    elTime.textContent = formatTime(elapsedSec);
    elMoves.textContent = String(moves);
    btnUndo.disabled = !settings.assist || undoStack.length === 0 || isWon || isAutoCompleting;
    btnHint.disabled = !settings.assist || isWon || isAutoCompleting;
  }

  function renderAll() {
    updateHud();
    renderStock();
    renderWaste();
    renderFoundations();
    renderTableau();
  }

  function renderStock() {
    elStock.innerHTML = `<div class="slot-mark">↻</div>`;
    if (stock.length > 0) {
      const back = createCardElement({ id: "stock-top", color: "black", faceUp: false }, "stock-card");
      back.classList.add("playable");
      elStock.appendChild(back);
    }
  }

  function renderWaste() {
    elWaste.innerHTML = "";
    if (waste.length === 0) return;

    const showCount = settings.drawCount === 3 ? Math.min(3, waste.length) : 1;
    const slice = waste.slice(waste.length - showCount);
    const wWidth = elWaste.clientWidth || 50;
    const fanStep = Math.round(wWidth * 0.24);

    slice.forEach((card, idx) => {
      const isTop = idx === slice.length - 1;
      const cardEl = createCardElement(card);
      if (!isTop) cardEl.classList.remove("playable");
      cardEl.style.transform = `translate3d(${idx * fanStep}px, 0, 0)`;
      cardEl.dataset.pile = "waste";
      if (isTop) {
        attachCardPointer(cardEl, { pile: "waste" });
      }
      elWaste.appendChild(cardEl);
    });
  }

  function renderFoundations() {
    const baseSuits = ["♠", "♥", "♣", "♦"];
    elFoundations.forEach((el, fIdx) => {
      const isRed = fIdx === 1 || fIdx === 3;
      el.innerHTML = `<span class="slot-suit ${isRed ? "red" : ""}">${baseSuits[fIdx]}</span>`;
      const pile = foundations[fIdx];
      if (pile.length > 0) {
        const top = pile[pile.length - 1];
        const cardEl = createCardElement(top);
        cardEl.dataset.pile = "foundation";
        cardEl.dataset.index = String(fIdx);
        attachCardPointer(cardEl, { pile: "foundation", index: fIdx });
        el.appendChild(cardEl);
      }
    });
  }

  function renderTableau() {
    const tableauHeight = document.getElementById("tableau").clientHeight || 420;

    elTableauCols.forEach((colEl, colIdx) => {
      colEl.innerHTML = "";
      const cards = tableau[colIdx];
      if (cards.length === 0) return;

      const colWidth = colEl.clientWidth || 50;
      const cardH = colWidth * 1.4;
      let downStep = Math.max(8, Math.round(cardH * 0.16));
      let upStep = Math.max(18, Math.round(cardH * 0.30));

      // Compress vertical offsets dynamically if column would overflow 100dvh
      let rawSpan = 0;
      for (let i = 0; i < cards.length - 1; i++) {
        rawSpan += cards[i].faceUp ? upStep : downStep;
      }
      const maxSpan = Math.max(40, tableauHeight - cardH - 6);
      if (rawSpan > maxSpan) {
        const ratio = maxSpan / rawSpan;
        downStep = Math.max(4, Math.floor(downStep * ratio));
        upStep = Math.max(12, Math.floor(upStep * ratio));
      }

      let y = 0;
      cards.forEach((card, cardIdx) => {
        const cardEl = createCardElement(card);
        cardEl.style.transform = `translate3d(0, ${y}px, 0)`;
        cardEl.dataset.pile = "tableau";
        cardEl.dataset.index = String(colIdx);
        cardEl.dataset.cardIndex = String(cardIdx);
        if (card.faceUp) {
          attachCardPointer(cardEl, { pile: "tableau", index: colIdx, cardIndex: cardIdx });
        }
        colEl.appendChild(cardEl);
        y += card.faceUp ? upStep : downStep;
      });
    });
  }

  // Pointer Drag & Tap Handling
  let dragState = null;

  function attachCardPointer(cardEl, source) {
    cardEl.addEventListener("pointerdown", (e) => {
      if (isWon || isAutoCompleting) return;
      if (e.button !== 0 && e.pointerType === "mouse") return;
      e.preventDefault();
      e.stopPropagation();

      const moving = getMovingCards(source);
      if (moving.length === 0) return;

      const rect = cardEl.getBoundingClientRect();
      dragState = {
        pointerId: e.pointerId,
        source,
        moving,
        startX: e.clientX,
        startY: e.clientY,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        cardWidth: rect.width,
        cardHeight: rect.height,
        isDragging: false,
        dragContainer: null,
        hiddenEls: [],
        validTargets: computeValidTargets(moving)
      };

      window.addEventListener("pointermove", onPointerMove, { passive: false });
      window.addEventListener("pointerup", onPointerUp);
      window.addEventListener("pointercancel", onPointerCancel);
    });
  }

  function computeValidTargets(moving) {
    const targets = [];
    const lead = moving[0];
    if (moving.length === 1) {
      for (let f = 0; f < 4; f++) {
        if (canPlaceOnFoundation(lead, f)) {
          targets.push({ pile: "foundation", index: f, el: elFoundations[f] });
        }
      }
    }
    for (let c = 0; c < 7; c++) {
      if (canPlaceOnTableau(lead, c)) {
        const col = tableau[c];
        const targetEl = col.length
          ? document.querySelector(`[data-card-id="${col[col.length - 1].id}"]`)
          : elTableauCols[c];
        targets.push({ pile: "tableau", index: c, el: targetEl });
      }
    }
    return targets;
  }

  function onPointerMove(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    e.preventDefault();

    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;

    if (!dragState.isDragging && Math.hypot(dx, dy) >= 8) {
      startVisualDrag(e.clientX, e.clientY);
    }

    if (dragState.isDragging && dragState.dragContainer) {
      dragState.latestX = e.clientX - dragState.offsetX;
      dragState.latestY = e.clientY - dragState.offsetY;
      if (!dragState.rafId) {
        dragState.rafId = requestAnimationFrame(() => {
          if (!dragState || !dragState.dragContainer) return;
          dragState.dragContainer.style.transform = `translate3d(${dragState.latestX}px, ${dragState.latestY}px, 0)`;
          dragState.rafId = 0;
        });
      }
    }
  }

  function startVisualDrag(clientX, clientY) {
    dragState.isDragging = true;
    const container = document.createElement("div");
    container.className = "drag-stack";
    container.style.width = `${dragState.cardWidth}px`;
    container.style.willChange = "transform";
    const initX = clientX - dragState.offsetX;
    const initY = clientY - dragState.offsetY;
    container.style.transform = `translate3d(${initX}px, ${initY}px, 0)`;

    const step = Math.max(16, Math.round(dragState.cardHeight * 0.28));
    dragState.moving.forEach((card, i) => {
      const orig = document.querySelector(`[data-card-id="${card.id}"]`);
      if (orig) {
        orig.style.visibility = "hidden";
        dragState.hiddenEls.push(orig);
      }
      const clone = createCardElement(card);
      clone.style.position = "absolute";
      clone.style.top = "0";
      clone.style.left = "0";
      clone.style.transform = `translate3d(0, ${i * step}px, 0)`;
      clone.style.width = `${dragState.cardWidth}px`;
      container.appendChild(clone);
    });

    elDragLayer.appendChild(container);
    dragState.dragContainer = container;

    dragState.validTargets.forEach((t) => {
      if (t.el) t.el.classList.add("drop-target");
    });
  }

  function onPointerUp(e) {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const state = dragState;
    cleanupDragListeners();

    if (!state.isDragging) {
      dragState = null;
      handleCardTap(state.source);
      return;
    }

    const dragRect = state.dragContainer.getBoundingClientRect();
    let bestTarget = null;
    let bestArea = 0;

    for (const t of state.validTargets) {
      if (state.source.pile === t.pile && state.source.index === t.index) continue;
      if (!t.el) continue;
      const r = t.el.getBoundingClientRect();
      // Generous hit area
      const pad = 12;
      const overlapX = Math.max(0, Math.min(dragRect.right, r.right + pad) - Math.max(dragRect.left, r.left - pad));
      const overlapY = Math.max(0, Math.min(dragRect.bottom, r.bottom + pad) - Math.max(dragRect.top, r.top - pad));
      const area = overlapX * overlapY;
      if (area > bestArea) {
        bestArea = area;
        bestTarget = t;
      }
    }

    cleanupVisualDrag(state);
    dragState = null;

    if (bestTarget) {
      executeMove(state.source, { pile: bestTarget.pile, index: bestTarget.index }, false);
    } else {
      playError();
    }
  }

  function onPointerCancel() {
    if (!dragState) return;
    const state = dragState;
    cleanupDragListeners();
    cleanupVisualDrag(state);
    dragState = null;
  }

  function cleanupVisualDrag(state) {
    if (state.rafId) {
      cancelAnimationFrame(state.rafId);
      state.rafId = 0;
    }
    if (state.dragContainer) {
      state.dragContainer.style.willChange = "auto";
      state.dragContainer.remove();
    }
    state.hiddenEls.forEach((el) => {
      el.style.visibility = "";
    });
    state.validTargets.forEach((t) => {
      if (t.el) t.el.classList.remove("drop-target");
    });
  }

  function cleanupDragListeners() {
    window.removeEventListener("pointermove", onPointerMove);
    window.removeEventListener("pointerup", onPointerUp);
    window.removeEventListener("pointercancel", onPointerCancel);
  }

  // Ranking & API
  function getEffectiveNickname() {
    const trimmed = (nickname || "").trim();
    return trimmed || "ゲスト";
  }

  function getLocalRankings() {
    try {
      const raw = localStorage.getItem(LOCAL_RANK_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function saveLocalRanking(entry) {
    const list = getLocalRankings();
    list.push(entry);
    list.sort((a, b) => b.score - a.score || a.timeSec - b.timeSec);
    const top10 = list.slice(0, 10);
    localStorage.setItem(LOCAL_RANK_KEY, JSON.stringify(top10));
    return top10;
  }

  async function submitScore(isGiveUp = false) {
    const entry = {
      nickname: getEffectiveNickname(),
      score,
      timeSec: elapsedSec,
      time: formatTime(elapsedSec),
      mode: settings.drawCount === 3 ? "3枚" : "1枚",
      date: todayString(),
      status: isGiveUp ? "ギブアップ" : "クリア"
    };

    saveLocalRanking(entry);

    const statusEl = document.getElementById("res-sync-status");
    if (!RANKING_API_URL) {
      statusEl.textContent = "端末内ランキングに保存しました（オフラインモード）";
      return;
    }

    if (!navigator.onLine) {
      statusEl.textContent = "オフラインのため端末内に保存しました";
      return;
    }

    statusEl.textContent = "オンラインランキングへ送信中...";
    try {
      const res = await fetch(RANKING_API_URL, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify(entry)
      });
      if (!res.ok) throw new Error("HTTP error");
      statusEl.textContent = "オンラインランキングに登録しました！";
    } catch {
      statusEl.textContent = "送信に失敗したため端末内に保存しました";
    }
  }

  async function loadAndRenderRanking() {
    const sourceEl = document.getElementById("ranking-source");
    const tbody = document.getElementById("ranking-tbody");
    tbody.innerHTML = "";

    let rows = null;
    if (RANKING_API_URL && navigator.onLine) {
      sourceEl.textContent = "オンラインランキングを取得中...";
      try {
        const res = await fetch(RANKING_API_URL, { cache: "no-store" });
        if (!res.ok) throw new Error("Fetch failed");
        const data = await res.json();
        if (Array.isArray(data)) {
          rows = data.slice(0, 10);
          sourceEl.textContent = "🌐 オンライン共有ランキング（TOP 10）";
        }
      } catch {
        rows = null;
      }
    }

    if (!rows) {
      rows = getLocalRankings();
      sourceEl.textContent = RANKING_API_URL
        ? "📱 端末内ランキング（オフライン／接続不可のためフォールバック）"
        : "📱 端末内ランキング（TOP 10）";
    }

    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px; color:#b9cfc5;">まだ記録がありません</td></tr>`;
      return;
    }

    const medals = ["🥇", "🥈", "🥉"];
    rows.forEach((r, idx) => {
      const tr = document.createElement("tr");
      const rankLabel = idx < 3 ? `${medals[idx]} ${idx + 1}位` : `${idx + 1}位`;
      const name = escapeHtml(r.nickname || "ゲスト");
      const sc = Number(r.score) || 0;
      const tm = escapeHtml(r.time || formatTime(Number(r.timeSec) || 0));
      const md = escapeHtml(r.mode || "1枚");
      const dt = escapeHtml(r.date || "");

      tr.innerHTML = `
        <td class="rank-cell">${rankLabel}</td>
        <td>${name}</td>
        <td><strong>${sc}</strong></td>
        <td>${tm}</td>
        <td><span class="mode-badge">${md}</span></td>
        <td>${dt}</td>
      `;
      tbody.appendChild(tr);
    });
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // Modals
  function openModal(id) {
    document.getElementById(id).classList.remove("hidden");
  }

  function closeModal(id) {
    document.getElementById(id).classList.add("hidden");
  }

  function closeAllModals() {
    document.querySelectorAll(".modal-backdrop").forEach((m) => m.classList.add("hidden"));
  }

  function showResultModal(isGiveUp, baseScore, timeBonusVal, isDeadlock = false) {
    const titleEl = document.getElementById("title-result");
    const subtitleEl = document.getElementById("res-subtitle");
    const retryBtn = document.getElementById("res-retry-deal");

    if (isDeadlock) {
      titleEl.textContent = "🔒 手詰まり（強制ギブアップ）";
      subtitleEl.textContent = "手詰まりになりました（出せるカードがありません）";
      subtitleEl.classList.remove("hidden");
      retryBtn.classList.remove("hidden");
    } else if (isGiveUp) {
      titleEl.textContent = "📊 リザルト（ギブアップ）";
      subtitleEl.classList.add("hidden");
      retryBtn.classList.remove("hidden");
    } else {
      titleEl.textContent = "🎉 クリアおめでとう！";
      subtitleEl.classList.add("hidden");
      retryBtn.classList.add("hidden");
    }

    document.getElementById("res-base-score").textContent = String(baseScore);
    const bonusRow = document.getElementById("res-bonus-row");
    if (settings.timeBonus && !isGiveUp) {
      bonusRow.classList.remove("hidden");
      document.getElementById("res-time-bonus").textContent = `+${timeBonusVal}`;
    } else {
      bonusRow.classList.add("hidden");
    }
    document.getElementById("res-total-score").textContent = String(score);
    document.getElementById("res-time").textContent = formatTime(elapsedSec);
    document.getElementById("res-moves-mode").textContent = `${moves}手 / ${settings.drawCount}枚`;

    openModal("modal-result");
    submitScore(isGiveUp);
  }

  // Settings UI Sync
  function syncSettingsUI() {
    document.getElementById("opt-draw-1").classList.toggle("active", settings.drawCount === 1);
    document.getElementById("opt-draw-3").classList.toggle("active", settings.drawCount === 3);
    document.getElementById("opt-time-bonus").checked = settings.timeBonus;
    document.getElementById("opt-auto-move").checked = settings.autoMove;
    document.getElementById("opt-auto-complete").checked = settings.autoComplete;
    document.getElementById("opt-assist").checked = settings.assist;
  }

  function syncMuteUI() {
    iconSoundOn.classList.toggle("hidden", isMuted);
    iconSoundOff.classList.toggle("hidden", !isMuted);
  }

  // Event Listeners
  elStock.addEventListener("click", handleStockTap);

  btnMute.addEventListener("click", () => {
    isMuted = !isMuted;
    localStorage.setItem(MUTE_KEY, String(isMuted));
    syncMuteUI();
    if (!isMuted) playFlip();
  });

  btnUndo.addEventListener("click", undoMove);
  btnHint.addEventListener("click", showHint);
  btnAutoComplete.addEventListener("click", startAutoComplete);

  btnNewGame.addEventListener("click", () => openModal("modal-newgame"));
  btnSettings.addEventListener("click", () => {
    syncSettingsUI();
    openModal("modal-settings");
  });
  btnRanking.addEventListener("click", () => {
    document.getElementById("input-nickname").value = nickname;
    openModal("modal-ranking");
    loadAndRenderRanking();
  });

  document.getElementById("action-new-deal").addEventListener("click", () => startNewGame(false));
  document.getElementById("action-retry-deal").addEventListener("click", () => startNewGame(true));
  document.getElementById("action-giveup").addEventListener("click", () => {
    stopTimers();
    isWon = true;
    closeModal("modal-newgame");
    showResultModal(true, score, 0);
  });

  document.getElementById("res-retry-deal").addEventListener("click", () => startNewGame(true));
  document.getElementById("res-play-again").addEventListener("click", () => startNewGame(false));
  document.getElementById("res-open-ranking").addEventListener("click", () => {
    closeModal("modal-result");
    document.getElementById("input-nickname").value = nickname;
    openModal("modal-ranking");
    loadAndRenderRanking();
  });

  document.getElementById("input-nickname").addEventListener("input", (e) => {
    nickname = e.target.value;
    localStorage.setItem(NICKNAME_KEY, nickname);
  });

  // 5 Settings Handlers
  document.getElementById("opt-draw-1").addEventListener("click", () => {
    if (settings.drawCount !== 1) {
      settings.drawCount = 1;
      saveSettings();
      syncSettingsUI();
      startNewGame(false);
      showToast("1枚めくりに変更しました");
    }
  });

  document.getElementById("opt-draw-3").addEventListener("click", () => {
    if (settings.drawCount !== 3) {
      settings.drawCount = 3;
      saveSettings();
      syncSettingsUI();
      startNewGame(false);
      showToast("3枚めくりに変更しました");
    }
  });

  document.getElementById("opt-time-bonus").addEventListener("change", (e) => {
    settings.timeBonus = e.target.checked;
    saveSettings();
  });

  document.getElementById("opt-auto-move").addEventListener("change", (e) => {
    settings.autoMove = e.target.checked;
    saveSettings();
  });

  document.getElementById("opt-auto-complete").addEventListener("change", (e) => {
    settings.autoComplete = e.target.checked;
    saveSettings();
    checkAutoCompleteAndWin();

    if (!isWon && !isAutoCompleting && isDeadlocked()) {
      if (animate) {
        setTimeout(() => {
          if (!isWon && !isAutoCompleting && isDeadlocked()) {
            triggerDeadlock();
          }
        }, 230);
      } else {
        triggerDeadlock();
      }
    }
  });

  document.getElementById("opt-assist").addEventListener("change", (e) => {
    settings.assist = e.target.checked;
    saveSettings();
    updateHud();
  });

  // Modal Close Buttons & Backdrop
  document.querySelectorAll("[data-close]").forEach((btn) => {
    btn.addEventListener("click", () => closeModal(btn.dataset.close));
  });
  document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) backdrop.classList.add("hidden");
    });
  });

  // Prevent iOS Safari double-tap zoom & gesture zoom
  document.addEventListener("gesturestart", (e) => e.preventDefault());
  window.addEventListener("resize", () => renderTableau());

  // Register Service Worker for PWA
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch(() => {});
    });
  }

  // Init
  syncMuteUI();
  syncSettingsUI();
  startNewGame(false);
})();
