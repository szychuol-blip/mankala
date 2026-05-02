import { applyMove, legalMoves, scoreForPlayer } from "./game.js";

function randomMove(moves) {
  return moves[Math.floor(Math.random() * moves.length)] ?? null;
}

function heuristic(state, aiPlayer) {
  const me = scoreForPlayer(state, aiPlayer);
  const opp = scoreForPlayer(state, aiPlayer === "p1" ? "p2" : "p1");
  return me - opp;
}

function chooseMedium(state, aiPlayer) {
  const moves = legalMoves(state, aiPlayer);
  let best = null;
  let bestScore = -Infinity;

  for (const move of moves) {
    const result = applyMove(state, move, aiPlayer);
    if (result.error) continue;
    const score = heuristic(result.nextState, aiPlayer);
    if (score > bestScore) {
      bestScore = score;
      best = move;
    }
  }

  return best ?? randomMove(moves);
}

function minimax(state, depth, maximizing, aiPlayer, alpha, beta) {
  if (depth === 0 || state.finished) return heuristic(state, aiPlayer);

  const turnPlayer = maximizing ? aiPlayer : aiPlayer === "p1" ? "p2" : "p1";
  const moves = legalMoves(state, turnPlayer);

  if (moves.length === 0) return heuristic(state, aiPlayer);

  if (maximizing) {
    let value = -Infinity;
    for (const move of moves) {
      const { nextState, error } = applyMove(state, move, turnPlayer);
      if (error) continue;
      const isSameTurn = nextState.turn === turnPlayer && !nextState.finished;
      const nextValue = minimax(
        nextState,
        depth - 1,
        isSameTurn ? true : false,
        aiPlayer,
        alpha,
        beta
      );
      value = Math.max(value, nextValue);
      alpha = Math.max(alpha, value);
      if (beta <= alpha) break;
    }
    return value;
  }

  let value = Infinity;
  for (const move of moves) {
    const { nextState, error } = applyMove(state, move, turnPlayer);
    if (error) continue;
    const isSameTurn = nextState.turn === turnPlayer && !nextState.finished;
    const nextValue = minimax(
      nextState,
      depth - 1,
      isSameTurn ? false : true,
      aiPlayer,
      alpha,
      beta
    );
    value = Math.min(value, nextValue);
    beta = Math.min(beta, value);
    if (beta <= alpha) break;
  }
  return value;
}

function chooseHard(state, aiPlayer) {
  const moves = legalMoves(state, aiPlayer);
  let bestMove = null;
  let bestScore = -Infinity;
  const depth = 6;

  for (const move of moves) {
    const { nextState, error } = applyMove(state, move, aiPlayer);
    if (error) continue;
    const isSameTurn = nextState.turn === aiPlayer && !nextState.finished;
    const score = minimax(
      nextState,
      depth - 1,
      isSameTurn ? true : false,
      aiPlayer,
      -Infinity,
      Infinity
    );
    if (score > bestScore) {
      bestScore = score;
      bestMove = move;
    }
  }

  return bestMove ?? randomMove(moves);
}

export function chooseAiMove(state, difficulty, aiPlayer = "p2") {
  const moves = legalMoves(state, aiPlayer);
  if (moves.length === 0) return null;

  switch (difficulty) {
    case "easy":
      if (Math.random() < 0.75) return randomMove(moves);
      return chooseMedium(state, aiPlayer);
    case "medium":
      return chooseMedium(state, aiPlayer);
    case "hard":
      return chooseHard(state, aiPlayer);
    default:
      return randomMove(moves);
  }
}
