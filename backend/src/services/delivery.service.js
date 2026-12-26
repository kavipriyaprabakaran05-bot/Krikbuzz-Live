import Ball from "../models/Ball.js";
import { MATCH_STATUS } from "../models/Match.js";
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
  restoreMatchStateFromBall,
} from "./scoring.service.js";
import { broadcastToMatch, formatBallPayload } from "./socket.service.js";

/**
 * Record an Admin-submitted delivery, persist to MongoDB, and broadcast via native ws.
 */
export async function recordMatchDelivery(matchId, deliveryInput) {
  const match = await findMatchByIdOrSlug(matchId);

  if (!match) {
    const err = new Error("Match not found");
    err.status = 404;
    throw err;
  }

  if (match.status === MATCH_STATUS.COMPLETED) {
    const err = new Error("Cannot record delivery for a completed match");
    err.status = 400;
    throw err;
  }

  if (match.status === MATCH_STATUS.UPCOMING) {
    match.status = MATCH_STATUS.LIVE;
  }

  const key = getMatchKey(match);
  const latestBall = await Ball.findOne({ matchId: key }).sort({ seq: -1 });
  const latestSeq = latestBall?.seq ?? 0;
  if ((match.lastSeq || 0) < latestSeq) {
    match.lastSeq = latestSeq;
  }

  const { ballRecord } = applyDeliveryToMatch(match, {
    ...deliveryInput,
    isSimulated: false,
  });

  const savedBall = await Ball.create(ballRecord);
  await match.save();

  const activeInnings = match.innings[savedBall.innings === 2 ? 1 : 0];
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

  broadcastToMatch(key, formatBallPayload(savedBall));
  broadcastToMatch(key, {
    type: "match_update",
    matchId: key,
    match,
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

  scheduleAsyncAiCommentary(savedBall);
  if (activeInnings?.completed) {
    scheduleAsyncInningsSummary(key, savedBall.innings);
  }

  return { match, ball: savedBall };
}

/**
 * Undo the most recent delivery for a match and broadcast the restored state.
 */
export async function undoLastDelivery(matchId) {
  const match = await findMatchByIdOrSlug(matchId);

  if (!match) {
    const err = new Error("Match not found");
    err.status = 404;
    throw err;
  }

  const key = getMatchKey(match);
  const lastBall = await Ball.findOne({ matchId: key }).sort({ seq: -1 });
  if (!lastBall) {
    const err = new Error("No deliveries to undo");
    err.status = 400;
    throw err;
  }

  restoreMatchStateFromBall(match, lastBall);
  await Ball.deleteOne({ _id: lastBall._id });
  await match.save();

  broadcastToMatch(key, {
    type: "undo",
    matchId: key,
    undoneSeq: lastBall.seq,
    match,
  });
  broadcastToMatch(key, {
    type: "match_update",
    matchId: key,
    match,
  });

  return { match, undoneSeq: lastBall.seq };
}
