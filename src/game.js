const PIT_COUNT = 14;
const P1_STORE = 6;
const P2_STORE = 13;

export function initialBoard(stonesPerPit = 4) {
  const pits = Array(PIT_COUNT).fill(stonesPerPit);
  pits[P1_STORE] = 0;
  pits[P2_STORE] = 0;
  return pits;
}

export function createInitialState() {
  return {
    pits: initialBoard(),
    turn: "p1",
    winner: null,
    finished: false,
    lastMove: null,
    updatedAt: Date.now()
  };
}

export function sideIndices(player) {
  return player === "p1" ? [0, 1, 2, 3, 4, 5] : [7, 8, 9, 10, 11, 12];
}

export function isPlayersPit(index, player) {
  return player === "p1" ? index >= 0 && index <= 5 : index >= 7 && index <= 12;
}

export function storeIndexFor(player) {
  return player === "p1" ? P1_STORE : P2_STORE;
}

function oppositePit(index) {
  return 12 - index;
}

function collectRemainder(pits) {
  const p1Side = sideIndices("p1");
  const p2Side = sideIndices("p2");
  let p1Left = 0;
  let p2Left = 0;

  for (const i of p1Side) {
    p1Left += pits[i];
    pits[i] = 0;
  }
  for (const i of p2Side) {
    p2Left += pits[i];
    pits[i] = 0;
  }

  pits[P1_STORE] += p1Left;
  pits[P2_STORE] += p2Left;
}

export function legalMoves(state, player = state.turn) {
  return sideIndices(player).filter((i) => state.pits[i] > 0);
}

export function evaluateWinner(pits) {
  if (pits[P1_STORE] > pits[P2_STORE]) return "p1";
  if (pits[P2_STORE] > pits[P1_STORE]) return "p2";
  return "draw";
}

export function applyMove(state, pitIndex, actingPlayer = state.turn) {
  if (state.finished) return { nextState: state, error: "Game is already finished." };
  if (!isPlayersPit(pitIndex, actingPlayer)) {
    return { nextState: state, error: "Illegal pit for this player." };
  }
  if (state.pits[pitIndex] <= 0) {
    return { nextState: state, error: "Selected pit is empty." };
  }

  const pits = [...state.pits];
  let stones = pits[pitIndex];
  pits[pitIndex] = 0;

  let idx = pitIndex;
  const skipStore = actingPlayer === "p1" ? P2_STORE : P1_STORE;
  const dropSequence = [];

  while (stones > 0) {
    idx = (idx + 1) % PIT_COUNT;
    if (idx === skipStore) continue;
    pits[idx] += 1;
    stones -= 1;
    dropSequence.push(idx);
  }

  const ownStore = storeIndexFor(actingPlayer);
  if (isPlayersPit(idx, actingPlayer) && pits[idx] === 1) {
    const opposite = oppositePit(idx);
    if (pits[opposite] > 0) {
      pits[ownStore] += pits[opposite] + 1;
      pits[opposite] = 0;
      pits[idx] = 0;
    }
  }

  const p1Empty = sideIndices("p1").every((i) => pits[i] === 0);
  const p2Empty = sideIndices("p2").every((i) => pits[i] === 0);

  let finished = false;
  let winner = null;
  let nextTurn;

  if (p1Empty || p2Empty) {
    collectRemainder(pits);
    finished = true;
    winner = evaluateWinner(pits);
    nextTurn = state.turn;
  } else {
    nextTurn = idx === ownStore ? actingPlayer : actingPlayer === "p1" ? "p2" : "p1";
  }

  const nextState = {
    ...state,
    pits,
    turn: nextTurn,
    finished,
    winner,
    lastMove: {
      player: actingPlayer,
      pitIndex,
      landedIndex: idx,
      dropSequence,
      at: Date.now()
    },
    updatedAt: Date.now()
  };

  return { nextState, error: null };
}

export function scoreForPlayer(state, player) {
  return state.pits[storeIndexFor(player)];
}
