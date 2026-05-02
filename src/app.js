import { chooseAiMove } from "./ai.js";
import { applyMove, createInitialState, isPlayersPit, legalMoves } from "./game.js";
import {
  createAsyncGame,
  hasFirebase,
  initFirebase,
  joinAsyncGame,
  makeGameCode,
  pushState,
  subscribeToGame
} from "./firebase.js";

const boardEl = document.getElementById("board");
const statusTextEl = document.getElementById("statusText");
const modeSelectEl = document.getElementById("modeSelect");
const difficultyFieldEl = document.getElementById("difficultyField");
const difficultySelectEl = document.getElementById("difficultySelect");
const newGameBtnEl = document.getElementById("newGameBtn");
const createGameBtnEl = document.getElementById("createGameBtn");
const joinGameInputEl = document.getElementById("joinGameInput");
const joinGameBtnEl = document.getElementById("joinGameBtn");
const gameCodeLabelEl = document.getElementById("gameCodeLabel");
const themeToggleEl = document.getElementById("themeToggle");
const onlinePanelEl = document.getElementById("onlinePanel");
const newGameModalEl = document.getElementById("newGameModal");
const newGameModalCancelBtn = document.getElementById("newGameModalCancelBtn");
const newGameStartBtn = document.getElementById("newGameStartBtn");
const resultModalEl = document.getElementById("resultModal");
const resultBodyEl = document.getElementById("resultBody");
const resultCloseBtn = document.getElementById("resultCloseBtn");
const resultNewGameBtn = document.getElementById("resultNewGameBtn");

const THEME_STORAGE_KEY = "mankalaTheme";

const pitOrder = [13, 12, 11, 10, 9, 8, 7, 0, 1, 2, 3, 4, 5, 6];

const localPlayerId = getLocalPlayerId();

const appState = {
  mode: "pvai",
  difficulty: "easy",
  localPlayerId,
  localSide: "p1",
  gameCode: null,
  state: createInitialState(),
  syncing: false,
  unsubscribe: null,
  /** No turn outline until drop animation finishes */
  turnHighlightSuppressed: false
};

let pendingPresentationTimer = null;
let pendingAiTimer = null;
/** Avoid opening the score modal repeatedly for the same finished state */
let lastResultModalUpdatedAt = null;

function getLocalPlayerId() {
  const key = "mankalaGuestId";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const generated = `guest_${crypto.randomUUID().slice(0, 8)}`;
  localStorage.setItem(key, generated);
  return generated;
}

function notify(text) {
  statusTextEl.textContent = text;
}

function applyTheme(theme) {
  const next = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, next);
  } catch (_) {}
  syncThemeToggleA11y();
}

function syncThemeToggleA11y() {
  if (!themeToggleEl) return;
  const dark = document.documentElement.dataset.theme !== "light";
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  themeToggleEl.setAttribute("aria-label", label);
  themeToggleEl.setAttribute("title", label);
}

function bindThemeToggle() {
  syncThemeToggleA11y();
  themeToggleEl?.addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "light" ? "dark" : "light");
  });
}

function currentPlayerCanPlay(index) {
  if (!isPlayersPit(index, appState.state.turn)) return false;
  if (appState.mode === "pvai") return appState.state.turn === "p1";
  if (appState.mode === "pvp_local") return true;
  if (!appState.gameCode) return false;
  return appState.state.turn === appState.localSide;
}

/** Visual side & role for colored cells (labels removed; color is the cue). */
function boardCellToneClass(index) {
  if (index >= 0 && index <= 5) return "cell-p1-pit";
  if (index === 6) return "cell-p1-store";
  if (index >= 7 && index <= 12) return "cell-p2-pit";
  return "cell-p2-store";
}

function pitClass(index) {
  const isStore = index === 6 || index === 13;
  const classes = [isStore ? "store" : "pit", boardCellToneClass(index)];
  const turnForOutline = appState.turnHighlightSuppressed ? null : appState.state.turn;

  if (!isStore && turnForOutline === "p1" && index >= 0 && index <= 5) {
    classes.push("turn");
  }
  if (!isStore && turnForOutline === "p2" && index >= 7 && index <= 12) {
    classes.push("turn");
  }
  if (!isStore && !currentPlayerCanPlay(index)) {
    classes.push("disabled");
  }
  return classes.join(" ");
}

const STONE_DROP_GAP_MS = 340;
/** Time after last stone spawns until drop animation fade-out ends (see spawnStoneDrop cleanup) */
const STONE_DROP_TAIL_MS = 650;
const AI_PAUSE_AFTER_PRESENTATION_MS = 280;

function pitsEqual(left, right) {
  return left.length === right.length && left.every((v, i) => v === right[i]);
}

function countAnimatedDrops(previous, next) {
  if (!previous || pitsEqual(previous.pits, next.pits)) return 0;
  const seq = next.lastMove?.dropSequence;
  if (Array.isArray(seq) && seq.length > 0) {
    return seq.length;
  }
  let total = 0;
  next.pits.forEach((value, index) => {
    total += Math.min(Math.max(value - previous.pits[index], 0), 10);
  });
  return total;
}

function computeDropPresentationDelayMs(previous, nextState) {
  const n = countAnimatedDrops(previous, nextState);
  if (n <= 0) return 0;
  return (n - 1) * STONE_DROP_GAP_MS + STONE_DROP_TAIL_MS;
}

function clearPresentationTimers() {
  if (pendingPresentationTimer !== null) {
    window.clearTimeout(pendingPresentationTimer);
    pendingPresentationTimer = null;
  }
  if (pendingAiTimer !== null) {
    window.clearTimeout(pendingAiTimer);
    pendingAiTimer = null;
  }
}

function syncBoardShellClasses() {
  pitOrder.forEach((index) => {
    const cell = boardEl.querySelector(`[data-pit="${index}"]`);
    if (!cell) return;
    cell.className = pitClass(index);
    if (index !== 6 && index !== 13) {
      const btn = cell.querySelector("button");
      if (btn) {
        btn.disabled = !currentPlayerCanPlay(index) || appState.state.pits[index] === 0;
      }
    }
  });
}

/** After animation or capture quirks, flush labels to authoritative state.pits */
function syncCountLabelsFromState() {
  const pits = appState.state.pits;
  pitOrder.forEach((index) => {
    const cell = boardEl.querySelector(`[data-pit="${index}"]`);
    if (!cell) return;
    const el = cell.querySelector(".count");
    if (el) el.textContent = String(pits[index]);
  });
}

function schedulePvAiFollowUp() {
  if (!(appState.mode === "pvai" && !appState.state.finished && appState.state.turn === "p2")) {
    return;
  }
  pendingAiTimer = window.setTimeout(() => {
    pendingAiTimer = null;
    playAiTurn();
  }, AI_PAUSE_AFTER_PRESENTATION_MS);
}

function finalizeBoardPresentation() {
  pendingPresentationTimer = null;
  appState.turnHighlightSuppressed = false;
  refreshStatus();
  syncBoardShellClasses();
  syncCountLabelsFromState();
  schedulePvAiFollowUp();
}

/** Renders pits, optionally runs spread animation, then defers status / turn cues & AI until drops finish */
function scheduleBoardPresentation(previous, nextState) {
  clearPresentationTimers();
  const delay = computeDropPresentationDelayMs(previous, nextState);
  appState.turnHighlightSuppressed = delay > 0;

  renderBoard(previous);

  if (delay <= 0) {
    finalizeBoardPresentation();
  } else {
    pendingPresentationTimer = window.setTimeout(finalizeBoardPresentation, delay);
  }
}

function spawnStoneDrop(index) {
  const pit = boardEl.querySelector(`[data-pit="${index}"]`);
  if (!pit) return;

  const stone = document.createElement("span");
  stone.className = "stone-drop";
  stone.style.left = `${20 + Math.random() * 60}%`;
  stone.style.setProperty("--drop-target", `${26 + Math.random() * 36}px`);
  pit.appendChild(stone);
  setTimeout(() => stone.remove(), 650);
}

function bumpCountLabel(pitIndex) {
  const cell = boardEl.querySelector(`[data-pit="${pitIndex}"]`);
  if (!cell) return;
  const el = cell.querySelector(".count");
  if (!el) return;
  const parsed = Number.parseInt(el.textContent, 10);
  const base = Number.isFinite(parsed) ? parsed : 0;
  el.textContent = String(base + 1);
}

function scheduleStoneAndCounterTick(pitIndex, delayMs) {
  window.setTimeout(() => {
    spawnStoneDrop(pitIndex);
    bumpCountLabel(pitIndex);
  }, delayMs);
}

function applyDropAnimations(previous, next) {
  if (!previous) return;
  if (countAnimatedDrops(previous, next) <= 0) return;

  const sequence = next.lastMove?.dropSequence;
  if (Array.isArray(sequence) && sequence.length > 0) {
    sequence.forEach((pitIndex, i) => {
      scheduleStoneAndCounterTick(pitIndex, i * STONE_DROP_GAP_MS);
    });
    return;
  }

  let step = 0;
  next.pits.forEach((value, index) => {
    const diff = Math.min(Math.max(value - previous.pits[index], 0), 10);
    for (let i = 0; i < diff; i += 1) {
      scheduleStoneAndCounterTick(index, step * STONE_DROP_GAP_MS);
      step += 1;
    }
  });
}

function initialCountsForRender(previous, next) {
  if (!previous || countAnimatedDrops(previous, next) <= 0) {
    return next.pits;
  }
  const baseline = previous.pits.slice();
  const src = typeof next.lastMove?.pitIndex === "number" ? next.lastMove.pitIndex : null;
  if (src !== null) {
    baseline[src] = next.pits[src];
  }
  return baseline;
}

function renderBoard(previous = null) {
  boardEl.innerHTML = "";

  const next = appState.state;
  const countsShown = initialCountsForRender(previous, next);

  pitOrder.forEach((index) => {
    const isStore = index === 6 || index === 13;
    const cell = document.createElement("div");
    cell.className = pitClass(index);
    cell.setAttribute("data-pit", String(index));

    if (isStore) {
      cell.innerHTML = `<div class="count">${countsShown[index]}</div>`;
    } else {
      const btn = document.createElement("button");
      btn.innerHTML = `<div class="count">${countsShown[index]}</div>`;
      btn.disabled = !currentPlayerCanPlay(index) || appState.state.pits[index] === 0;
      btn.addEventListener("click", () => handleMove(index));
      cell.appendChild(btn);
    }
    boardEl.appendChild(cell);
  });

  applyDropAnimations(previous, next);
}

function winnerText() {
  if (appState.state.winner === "draw") return "Draw game.";
  if (appState.state.winner === "p1") return "Player 1 wins.";
  if (appState.mode === "pvai") return "AI wins.";
  return "Player 2 wins.";
}

function populateResultModal() {
  if (!resultBodyEl) return;
  const pits = appState.state.pits;
  const line1 = winnerText();
  const p1score = pits[6];
  const p2score = pits[13];
  const opp = appState.mode === "pvai" ? "AI" : "Player 2";
  resultBodyEl.textContent =
    `${line1}\n\nPlayer 1 (store): ${p1score}\n${opp}: ${p2score}`;
}

function maybeShowResultModal() {
  if (!appState.state.finished) return;
  const at = appState.state.updatedAt;
  if (lastResultModalUpdatedAt === at) return;
  lastResultModalUpdatedAt = at;
  populateResultModal();
  if (typeof resultModalEl?.showModal === "function") {
    resultModalEl.showModal();
  }
}

function openNewGameModal() {
  if (typeof newGameModalEl?.showModal !== "function") return;
  if (typeof resultModalEl?.close === "function" && resultModalEl.open) {
    resultModalEl.close();
  }
  toggleModeUi();
  newGameModalEl.showModal();
}

function applyNewGameFromModal() {
  if (modeSelectEl.value !== "pvp") {
    detachOnlineGame();
  }
  appState.mode = modeSelectEl.value;
  appState.difficulty = difficultySelectEl.value;
  toggleModeUi();
  resetLocalGame();
  newGameModalEl?.close();

  if (appState.mode === "pvp") {
    notify("Create or join an async game to sync turns.");
  }
}

function syncAuxUiFromModeSelect() {
  difficultyFieldEl.classList.toggle("hidden", modeSelectEl.value !== "pvai");
}

function wireDialogBackdropClose(dialog) {
  if (!dialog) return;
  dialog.addEventListener("click", (event) => {
    if (event.target === dialog) dialog.close();
  });
}

function refreshStatus() {
  if (appState.state.finished) {
    notify("Game finished. Use New game for another round.");
    maybeShowResultModal();
    return;
  }

  if (appState.mode === "pvai") {
    notify(appState.state.turn === "p1" ? "Your turn." : "AI is thinking...");
    return;
  }

  if (appState.mode === "pvp_local") {
    notify(appState.state.turn === "p1" ? "Player 1's turn." : "Player 2's turn.");
    return;
  }

  if (!appState.gameCode) {
    notify("Create or join an async game.");
    return;
  }

  notify(appState.state.turn === appState.localSide ? "Your turn." : "Opponent turn.");
}

async function setState(nextState) {
  const previous = appState.state;
  appState.state = nextState;
  scheduleBoardPresentation(previous, nextState);
}

async function handleMove(pitIndex) {
  if (appState.syncing || appState.state.finished) return;
  if (!currentPlayerCanPlay(pitIndex)) return;

  const moveResult = applyMove(appState.state, pitIndex, appState.state.turn);
  if (moveResult.error) {
    notify(moveResult.error);
    return;
  }

  appState.syncing = true;
  await setState(moveResult.nextState);

  if (appState.mode === "pvp" && appState.gameCode) {
    try {
      await pushState(appState.gameCode, moveResult.nextState);
    } catch (error) {
      notify(`Sync failed: ${error.message}`);
    }
  }
  appState.syncing = false;
}

async function playAiTurn() {
  if (appState.mode !== "pvai") return;
  if (appState.state.finished || appState.state.turn !== "p2") return;

  const move = chooseAiMove(appState.state, appState.difficulty, "p2");
  if (move === null) return;

  const moveResult = applyMove(appState.state, move, "p2");
  if (moveResult.error) return;
  await setState(moveResult.nextState);
}

function resetLocalGame() {
  clearPresentationTimers();
  appState.turnHighlightSuppressed = false;
  lastResultModalUpdatedAt = null;
  appState.state = createInitialState();
  renderBoard(null);
  refreshStatus();
}

async function createOnlineGame() {
  if (!hasFirebase()) {
    notify("Firebase is not configured. Add config in README example.");
    return;
  }
  const code = makeGameCode();
  const state = createInitialState();
  appState.gameCode = code;
  appState.localSide = "p1";
  appState.state = state;
  gameCodeLabelEl.textContent = `Game code: ${code}`;
  renderBoard();
  refreshStatus();

  try {
    await createAsyncGame(code, appState);
    attachOnlineSubscription(code);
  } catch (error) {
    notify(`Create game failed: ${error.message}`);
  }
}

async function joinOnlineGame() {
  if (!hasFirebase()) {
    notify("Firebase is not configured. Add config in README example.");
    return;
  }
  const code = joinGameInputEl.value.trim().toUpperCase();
  if (!code) {
    notify("Enter a valid game code.");
    return;
  }

  try {
    await joinAsyncGame(code, appState.localPlayerId);
    appState.gameCode = code;
    gameCodeLabelEl.textContent = `Joined game: ${code}`;
    attachOnlineSubscription(code);
  } catch (error) {
    notify(`Join failed: ${error.message}`);
  }
}

function detachOnlineGame() {
  if (appState.unsubscribe) {
    appState.unsubscribe();
    appState.unsubscribe = null;
  }
  appState.gameCode = null;
  gameCodeLabelEl.textContent = "";
}

function attachOnlineSubscription(code) {
  if (appState.unsubscribe) appState.unsubscribe();
  appState.unsubscribe = subscribeToGame(code, (gameDoc) => {
    if (!gameDoc) {
      notify("Game no longer exists.");
      return;
    }
    if (gameDoc.hostId === appState.localPlayerId) {
      appState.localSide = "p1";
    } else if (gameDoc.guestId === appState.localPlayerId) {
      appState.localSide = "p2";
    }

    if (gameDoc.state) {
      const previous = appState.state;
      appState.state = gameDoc.state;
      scheduleBoardPresentation(previous, gameDoc.state);
    }
  });
}

function toggleModeUi() {
  modeSelectEl.value = appState.mode;
  difficultySelectEl.value = appState.difficulty;
  syncAuxUiFromModeSelect();
  onlinePanelEl?.classList.toggle("hidden", appState.mode !== "pvp");
}

function bindEvents() {
  modeSelectEl.addEventListener("change", () => syncAuxUiFromModeSelect());

  newGameBtnEl.addEventListener("click", () => openNewGameModal());

  newGameModalCancelBtn?.addEventListener("click", () => newGameModalEl?.close());

  newGameStartBtn?.addEventListener("click", () => applyNewGameFromModal());

  resultCloseBtn?.addEventListener("click", () => resultModalEl?.close());

  resultNewGameBtn?.addEventListener("click", () => {
    resultModalEl?.close();
    openNewGameModal();
  });

  wireDialogBackdropClose(newGameModalEl);
  wireDialogBackdropClose(resultModalEl);

  createGameBtnEl.addEventListener("click", createOnlineGame);
  joinGameBtnEl.addEventListener("click", joinOnlineGame);
}

function boot() {
  initFirebase();
  bindThemeToggle();
  bindEvents();
  toggleModeUi();
  renderBoard();
  refreshStatus();

  if (legalMoves(appState.state, "p1").length === 0) {
    notify("Unexpected board state.");
  }
}

boot();
