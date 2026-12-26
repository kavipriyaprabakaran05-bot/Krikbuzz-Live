import Ball from "../models/Ball.js";
import Match, { MATCH_STATUS } from "../models/Match.js";
import Prediction from "../models/Prediction.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";
import {
  scheduleAsyncAiCommentary,
  scheduleAsyncInningsSummary,
} from "./ai.service.js";
import {
  buildLeaderboard,
  scorePredictionsForOver,
} from "./prediction.service.js";
import {
  applyDeliveryToMatch,
  createInitialInnings,
  DEFAULT_TEAMS,
  generateSimulatedDelivery,
} from "./scoring.service.js";
import { broadcastToMatch, formatBallPayload } from "./socket.service.js";

const SIMULATION_INTERVAL_MS = 2800;

const activeTimers = new Map();
const inFlightMatches = new Set();

export function setSocketServer(_io) {
  // Retained for backward compatibility with existing tests;
  // native ws broadcasts directly via broadcastToMatch().
}

export function getSocketServer() {
  return null;
}

export function isSimulationRunning(matchId) {
  return activeTimers.has(String(matchId));
}

function clearMatchTimer(matchKey) {
  const key = String(matchKey);
  const timer = activeTimers.get(key);
  if (timer) {
    clearInterval(timer);
    activeTimers.delete(key);
  }
}

async function resetDemoMatch(match) {
  const matchKey = getMatchKey(match);
  await Promise.all([
    Ball.deleteMany({ matchId: matchKey }),
    Prediction.deleteMany({ matchId: matchKey }),
  ]);

  match.status = MATCH_STATUS.LIVE;
  match.simulationActive = true;
  match.currentInnings = 1;
  match.result = null;
  match.lastSeq = 0;
  match.innings = createInitialInnings(
    match.teams.teamA,
    match.teams.teamB,
    match.toss
  );
  await match.save();

  broadcastToMatch(matchKey, {
    type: "match_reset",
    matchId: matchKey,
    match,
  });
}

/**
 * Generate and persist exactly one simulated delivery for a live match.
 * Uses an in-flight lock and syncs seq against the latest persisted Ball
 * to prevent duplicate deliveries across restarts or reconnects.
 */
export async function stepSimulation(matchId) {
  const match = await findMatchByIdOrSlug(matchId);
  if (!match) return null;

  const key = getMatchKey(match);
  if (inFlightMatches.has(key)) {
    return null;
  }

  inFlightMatches.add(key);
  try {
    const freshMatch = await findMatchByIdOrSlug(key);
    if (!freshMatch) {
      clearMatchTimer(key);
      return null;
    }

    if (freshMatch.status === MATCH_STATUS.COMPLETED) {
      if (freshMatch.slug === "demo") {
        await resetDemoMatch(freshMatch);
      } else {
        clearMatchTimer(key);
        return null;
      }
    }

    if (freshMatch.status !== MATCH_STATUS.LIVE) {
      clearMatchTimer(key);
      return null;
    }

    const latestBall = await Ball.findOne({ matchId: key }).sort({ seq: -1 });
    const latestSeq = latestBall?.seq ?? 0;
    if ((freshMatch.lastSeq || 0) < latestSeq) {
      freshMatch.lastSeq = latestSeq;
    }

    const delivery = generateSimulatedDelivery(freshMatch);
    const { ballRecord } = applyDeliveryToMatch(freshMatch, delivery);

    const savedBall = await Ball.create(ballRecord);
    await freshMatch.save();

    if (
      freshMatch.status === MATCH_STATUS.COMPLETED &&
      freshMatch.slug !== "demo"
    ) {
      clearMatchTimer(key);
    }

    const activeInnings = freshMatch.innings[savedBall.innings === 2 ? 1 : 0];
    const overFinished =
      (savedBall.isLegal && savedBall.ball === 6) || activeInnings?.completed;

    let leaderboardUpdate = null;
    if (overFinished) {
      const scoringResult = await scorePredictionsForOver({
        matchId: key,
        innings: savedBall.innings,
        over: savedBall.over,
      });
      if (scoringResult.scoredCount > 0) {
        leaderboardUpdate = await buildLeaderboard(key);
      }
    }

    // Persist-before-broadcast: emit native ws JSON events after DB save
    broadcastToMatch(key, formatBallPayload(savedBall));
    broadcastToMatch(key, {
      type: "match_update",
      matchId: key,
      match: freshMatch,
    });
    if (leaderboardUpdate) {
      broadcastToMatch(key, {
        type: "leaderboard",
        matchId: key,
        innings: savedBall.innings,
        over: savedBall.over,
        leaderboard: leaderboardUpdate,
      });
    }

    // Async AI commentary & innings summary never block live ball broadcast
    scheduleAsyncAiCommentary(savedBall);
    if (activeInnings?.completed) {
      scheduleAsyncInningsSummary(key, savedBall.innings);
    }

    return { match: freshMatch, ball: savedBall };
  } finally {
    inFlightMatches.delete(key);
  }
}

/**
 * Start the 2.8-second delivery simulator for a match (idempotent).
 */
export async function startSimulation(
  matchId,
  intervalMs = SIMULATION_INTERVAL_MS
) {
  const match = await findMatchByIdOrSlug(matchId);
  if (!match) {
    const error = new Error("Match not found");
    error.status = 404;
    throw error;
  }

  const key = getMatchKey(match);

  if (match.status === MATCH_STATUS.COMPLETED) {
    if (match.slug === "demo") {
      await resetDemoMatch(match);
    } else {
      const error = new Error("Cannot simulate a completed match");
      error.status = 400;
      throw error;
    }
  }

  if (match.status === MATCH_STATUS.UPCOMING) {
    match.status = MATCH_STATUS.LIVE;
  }
  match.simulationActive = true;
  await match.save();

  if (activeTimers.has(key)) {
    return { match, alreadyRunning: true };
  }

  const timer = setInterval(() => {
    stepSimulation(key).catch((err) => {
      console.error(`Simulator tick error for match ${key}:`, err.message);
    });
  }, intervalMs);

  activeTimers.set(key, timer);

  broadcastToMatch(key, {
    type: "match_update",
    matchId: key,
    match,
  });

  return { match, alreadyRunning: false };
}

/**
 * Stop the delivery simulator for a match without completing it.
 */
export async function stopSimulation(matchId) {
  const match = await findMatchByIdOrSlug(matchId);
  if (!match) {
    const error = new Error("Match not found");
    error.status = 404;
    throw error;
  }

  const key = getMatchKey(match);
  clearMatchTimer(key);

  match.simulationActive = false;
  await match.save();

  broadcastToMatch(key, {
    type: "match_update",
    matchId: key,
    match,
  });

  return { match };
}

/**
 * Ensure the always-live "demo" match exists and start its looping simulator on boot.
 */
export async function startDemoSimulator() {
  try {
    let demoMatch = await Match.findOne({ slug: "demo" });
    if (!demoMatch) {
      demoMatch = await Match.create({
        slug: "demo",
        title: "IND vs AUS (Live Demo)",
        format: "T20",
        venue: "Krikbuzz Virtual Arena",
        oversPerInnings: 5,
        teams: DEFAULT_TEAMS,
        status: MATCH_STATUS.LIVE,
        isSimulated: true,
        simulationActive: true,
        currentInnings: 1,
        innings: createInitialInnings(DEFAULT_TEAMS.teamA, DEFAULT_TEAMS.teamB),
        lastSeq: 0,
      });
    }
    await startSimulation("demo", SIMULATION_INTERVAL_MS);
    console.log("Always-live 'demo' match simulator started (every 2.8s).");
  } catch (error) {
    console.warn(`Could not start demo simulator: ${error.message}`);
  }
}

/**
 * Resume any matches that were actively simulating before a server restart.
 */
export async function resumeActiveSimulations() {
  try {
    const activeMatches = await Match.find({
      status: MATCH_STATUS.LIVE,
      simulationActive: true,
    });

    for (const match of activeMatches) {
      await startSimulation(getMatchKey(match));
    }
  } catch (error) {
    console.warn(`Could not resume active simulations: ${error.message}`);
  }
}
