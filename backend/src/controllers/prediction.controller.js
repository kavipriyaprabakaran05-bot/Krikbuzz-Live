import { MATCH_STATUS } from "../models/Match.js";
import Prediction, { PREDICTION_BUCKETS } from "../models/Prediction.js";
import {
  buildLeaderboard,
  getOverPredictionState,
} from "../services/prediction.service.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";

/**
 * POST /api/matches/:id/predictions
 * Fan-only endpoint to submit a run-bucket prediction for the next open over.
 */
export async function createPrediction(req, res, next) {
  try {
    const { bucket, over, innings } = req.body ?? {};

    if (!PREDICTION_BUCKETS.includes(bucket)) {
      return res.status(400).json({
        error: `bucket must be one of: ${PREDICTION_BUCKETS.join(", ")}`,
      });
    }

    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    if (match.status === MATCH_STATUS.COMPLETED) {
      return res.status(400).json({
        error: "Predictions are closed because the match is completed",
      });
    }

    const state = await getOverPredictionState(match);
    const targetInnings =
      innings !== undefined && innings !== null
        ? Number(innings)
        : state.inningsNumber;

    if (targetInnings !== state.inningsNumber) {
      return res.status(409).json({
        error: `Predictions are locked/closed for innings ${targetInnings}`,
      });
    }

    const targetOver =
      over !== undefined && over !== null ? Number(over) : state.nextOpenOver;

    if (!Number.isInteger(targetOver) || targetOver < 0) {
      return res
        .status(400)
        .json({ error: "over must be a non-negative integer" });
    }

    if (
      targetOver < state.currentOver ||
      (targetOver === state.currentOver && state.currentOverStarted)
    ) {
      return res.status(409).json({
        error: `Predictions are locked because over ${targetOver + 1} has already started`,
      });
    }

    if (state.nextOpenOver === null || targetOver !== state.nextOpenOver) {
      return res.status(400).json({
        error:
          state.nextOpenOver === null
            ? "No open overs remaining for predictions"
            : `Predictions are only open for the next over (over ${state.nextOpenOver + 1})`,
      });
    }

    const matchKey = getMatchKey(match);
    const existing = await Prediction.findOne({
      matchId: matchKey,
      userId: req.user.id,
      innings: state.inningsNumber,
      over: targetOver,
    });

    if (existing) {
      return res.status(409).json({
        error: "You have already submitted a prediction for this over",
      });
    }

    const prediction = await Prediction.create({
      matchId: matchKey,
      userId: req.user.id,
      innings: state.inningsNumber,
      over: targetOver,
      bucket,
      points: 0,
      scored: false,
    });

    return res.status(201).json({
      message: "Prediction submitted",
      prediction,
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        error: "You have already submitted a prediction for this over",
      });
    }
    return next(error);
  }
}

/**
 * GET /api/matches/:id/predictions/me
 * Return the authenticated user's predictions and current over lock state.
 */
export async function getMyPredictions(req, res, next) {
  try {
    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const matchKey = getMatchKey(match);
    const state = await getOverPredictionState(match);
    const predictions = await Prediction.find({
      matchId: matchKey,
      userId: req.user.id,
    });

    return res.status(200).json({
      state,
      predictions,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/matches/:id/leaderboard
 * Return fans ranked by total prediction points for the match.
 */
export async function getMatchLeaderboard(req, res, next) {
  try {
    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const matchKey = getMatchKey(match);
    const leaderboard = await buildLeaderboard(matchKey);
    return res.status(200).json({
      matchId: matchKey,
      leaderboard,
    });
  } catch (error) {
    return next(error);
  }
}
