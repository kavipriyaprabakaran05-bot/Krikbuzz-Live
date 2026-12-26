import Ball from "../models/Ball.js";
import Prediction, {
  PREDICTION_BUCKETS,
  PREDICTION_STATUS,
} from "../models/Prediction.js";
import User from "../models/User.js";

const BUCKET_INDEX = Object.freeze({
  "0-5": 0,
  "6-10": 1,
  "11+": 2,
});

/**
 * Map actual runs scored in an over to its prediction bucket.
 * @param {number} runs
 * @returns {"0-5" | "6-10" | "11+"}
 */
export function getBucketForRuns(runs) {
  if (runs <= 5) return "0-5";
  if (runs <= 10) return "6-10";
  return "11+";
}

/**
 * Calculate prediction points:
 * - Exact bucket: 10 points
 * - Adjacent bucket: 3 points
 * - Other bucket: 0 points
 */
export function calculatePredictionPoints(predictedBucket, actualRuns) {
  const predictedIdx = BUCKET_INDEX[predictedBucket];
  if (predictedIdx === undefined) {
    throw new Error(`Invalid prediction bucket: ${predictedBucket}`);
  }

  const actualBucket = getBucketForRuns(actualRuns);
  const actualIdx = BUCKET_INDEX[actualBucket];
  const distance = Math.abs(predictedIdx - actualIdx);

  if (distance === 0) return 10;
  if (distance === 1) return 3;
  return 0;
}

/**
 * Determine whether the current over has already started and which over is next open.
 * An over is locked as soon as at least 1 delivery (legal or extra) has been bowled in it.
 */
export async function getOverPredictionState(match) {
  const inningsIdx = match.currentInnings === 2 ? 1 : 0;
  const innings = match.innings[inningsIdx];
  const currentOver = Math.floor((innings?.legalDeliveries || 0) / 6);
  const matchKey = match.slug ? String(match.slug) : String(match._id);

  const ballsInCurrentOver = await Ball.find({
    matchId: matchKey,
    innings: match.currentInnings,
    over: currentOver,
  }).sort({ seq: 1 });

  const currentOverStarted =
    (innings?.ballsInCurrentOver || 0) > 0 || ballsInCurrentOver.length > 0;

  const nextOpenOver = currentOverStarted ? currentOver + 1 : currentOver;
  const hasOpenOver =
    match.status !== "completed" &&
    !innings?.completed &&
    nextOpenOver < match.oversPerInnings;

  return {
    inningsNumber: match.currentInnings,
    currentOver,
    currentOverStarted,
    nextOpenOver: hasOpenOver ? nextOpenOver : null,
  };
}

/**
 * Score all pending predictions for a completed over.
 * Uses an atomic status transition ("pending" -> "scored") to prevent duplicate scoring.
 */
export async function scorePredictionsForOver({ matchId, innings, over }) {
  const overBalls = await Ball.find({
    matchId,
    innings,
    over,
  }).sort({ seq: 1 });

  const actualRuns = overBalls.reduce(
    (sum, b) => sum + Number(b.totalRuns || 0),
    0
  );

  const pendingPredictions = await Prediction.find({
    matchId,
    innings,
    over,
    status: PREDICTION_STATUS.PENDING,
  });

  const scored = [];
  for (const pred of pendingPredictions) {
    const pointsAwarded = calculatePredictionPoints(pred.bucket, actualRuns);

    const updated = await Prediction.findOneAndUpdate(
      { _id: pred._id, status: PREDICTION_STATUS.PENDING },
      {
        $set: {
          status: PREDICTION_STATUS.SCORED,
          actualRuns,
          pointsAwarded,
          points: pointsAwarded,
          scored: true,
          scoredAt: new Date(),
        },
      },
      { new: true }
    );

    if (updated) {
      scored.push(updated);
    }
  }

  return { actualRuns, scoredCount: scored.length, predictions: scored };
}

/**
 * Build the ranked leaderboard for a match sorted by total prediction points.
 */
export async function buildLeaderboard(matchId) {
  const predictions = await Prediction.find({ matchId });

  const totalsByUser = new Map();
  for (const pred of predictions) {
    const uid = String(pred.userId);
    const entry = totalsByUser.get(uid) || {
      userId: uid,
      totalPoints: 0,
      totalPredictions: 0,
      scoredPredictions: 0,
      exactHits: 0,
    };

    entry.totalPredictions += 1;
    if (pred.status === PREDICTION_STATUS.SCORED) {
      entry.scoredPredictions += 1;
      entry.totalPoints += Number(pred.pointsAwarded || 0);
      if (pred.pointsAwarded === 10) {
        entry.exactHits += 1;
      }
    }

    totalsByUser.set(uid, entry);
  }

  const entries = Array.from(totalsByUser.values());
  const enriched = await Promise.all(
    entries.map(async (entry) => {
      const user = await User.findById(entry.userId);
      return {
        ...entry,
        name: user?.name || "Fan",
      };
    })
  );

  enriched.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (b.exactHits !== a.exactHits) return b.exactHits - a.exactHits;
    return a.name.localeCompare(b.name);
  });

  return enriched.map((item, idx) => ({
    rank: idx + 1,
    ...item,
  }));
}

export { PREDICTION_BUCKETS };
