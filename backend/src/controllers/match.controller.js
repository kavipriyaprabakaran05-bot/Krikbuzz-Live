import Ball, { EXTRA_TYPES } from "../models/Ball.js";
import ChatMessage from "../models/ChatMessage.js";
import Match, { MATCH_STATUS } from "../models/Match.js";
import Prediction from "../models/Prediction.js";
import {
  recordMatchDelivery,
  undoLastDelivery,
} from "../services/delivery.service.js";
import { formatBallPayload } from "../services/socket.service.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";
import {
  createInitialInnings,
  DEFAULT_TEAMS,
} from "../services/scoring.service.js";
import {
  startSimulation,
  stepSimulation,
  stopSimulation,
} from "../services/simulator.service.js";

/**
 * GET /api/matches
 */
export async function listMatches(req, res, next) {
  try {
    const filter = {};
    if (
      req.query.status &&
      Object.values(MATCH_STATUS).includes(req.query.status)
    ) {
      filter.status = req.query.status;
    }

    const matches = await Match.find(filter).sort({ createdAt: -1 });
    return res.status(200).json({ matches });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/matches/:id
 */
export async function getMatchById(req, res, next) {
  try {
    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const key = getMatchKey(match);
    const balls = await Ball.find({ matchId: key }).sort({ seq: 1 });
    return res.status(200).json({ match, balls: balls.map(formatBallPayload) });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/matches/:id/balls
 */
export async function getMatchBalls(req, res, next) {
  try {
    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const rawSince = req.query.since ?? req.query.afterSeq ?? 0;
    const since = Number(rawSince);
    if (!Number.isFinite(since) || since < 0) {
      return res.status(400).json({ error: "since must be a non-negative number" });
    }

    const key = getMatchKey(match);
    const query =
      since > 0
        ? { matchId: key, seq: { $gt: since } }
        : { matchId: key };

    const balls = await Ball.find(query).sort({ seq: 1 });
    return res.status(200).json({ balls: balls.map(formatBallPayload) });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/matches (Admin only)
 */
export async function createMatch(req, res, next) {
  try {
    const {
      title,
      format = "T20",
      venue = "",
      matchDate,
      oversPerInnings = 5,
      teamA = DEFAULT_TEAMS.teamA,
      teamB = DEFAULT_TEAMS.teamB,
      toss = { winner: null, decision: null },
    } = req.body ?? {};

    if (!teamA?.name || !teamA?.shortName || !teamB?.name || !teamB?.shortName) {
      return res.status(400).json({
        error: "Both teams must include name and shortName",
      });
    }

    const allowedFormats = ["T20", "ODI", "Test", "Custom"];
    if (!allowedFormats.includes(format)) {
      return res.status(400).json({
        error: `format must be one of: ${allowedFormats.join(", ")}`,
      });
    }

    const overs = Number(oversPerInnings);
    if (!Number.isInteger(overs) || overs < 1 || overs > 450) {
      return res.status(400).json({
        error: "oversPerInnings must be an integer between 1 and 450",
      });
    }

    if (toss?.decision && !["bat", "bowl"].includes(toss.decision)) {
      return res.status(400).json({
        error: "toss.decision must be 'bat' or 'bowl'",
      });
    }

    const parsedDate = matchDate ? new Date(matchDate) : new Date();
    if (Number.isNaN(parsedDate.getTime())) {
      return res.status(400).json({ error: "Invalid matchDate" });
    }

    const normalizedTeamA = {
      name: String(teamA.name).trim(),
      shortName: String(teamA.shortName).trim().toUpperCase(),
      logoUrl: typeof teamA.logoUrl === "string" ? teamA.logoUrl.trim() : "",
      players: Array.isArray(teamA.players)
        ? teamA.players.map((p) => String(p).trim()).filter(Boolean)
        : [],
    };

    const normalizedTeamB = {
      name: String(teamB.name).trim(),
      shortName: String(teamB.shortName).trim().toUpperCase(),
      logoUrl: typeof teamB.logoUrl === "string" ? teamB.logoUrl.trim() : "",
      players: Array.isArray(teamB.players)
        ? teamB.players.map((p) => String(p).trim()).filter(Boolean)
        : [],
    };

    const normalizedToss = {
      winner: toss?.winner ? String(toss.winner).trim() : null,
      decision: toss?.decision || null,
    };

    const matchTitle =
      typeof title === "string" && title.trim().length > 0
        ? title.trim()
        : `${normalizedTeamA.shortName} vs ${normalizedTeamB.shortName} (${format})`;

    const match = await Match.create({
      title: matchTitle,
      format,
      venue: typeof venue === "string" ? venue.trim() : "",
      matchDate: parsedDate,
      oversPerInnings: overs,
      teams: { teamA: normalizedTeamA, teamB: normalizedTeamB },
      toss: normalizedToss,
      status: MATCH_STATUS.UPCOMING,
      isSimulated: true,
      simulationActive: false,
      currentInnings: 1,
      innings: createInitialInnings(
        normalizedTeamA,
        normalizedTeamB,
        normalizedToss
      ),
      lastSeq: 0,
      createdBy: req.user?.id || null,
    });

    return res.status(201).json({
      message: "Match created successfully",
      match,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PUT /api/matches/:id (Admin only)
 */
export async function updateMatch(req, res, next) {
  try {
    const match = await Match.findById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const { title, format, venue, matchDate, oversPerInnings, toss } =
      req.body ?? {};

    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return res.status(400).json({ error: "title cannot be empty" });
      }
      match.title = title.trim();
    }

    if (format !== undefined) {
      const allowedFormats = ["T20", "ODI", "Test", "Custom"];
      if (!allowedFormats.includes(format)) {
        return res.status(400).json({
          error: `format must be one of: ${allowedFormats.join(", ")}`,
        });
      }
      match.format = format;
    }

    if (venue !== undefined) {
      match.venue = String(venue).trim();
    }

    if (matchDate !== undefined) {
      const parsed = new Date(matchDate);
      if (Number.isNaN(parsed.getTime())) {
        return res.status(400).json({ error: "Invalid matchDate" });
      }
      match.matchDate = parsed;
    }

    if (oversPerInnings !== undefined) {
      const overs = Number(oversPerInnings);
      if (!Number.isInteger(overs) || overs < 1 || overs > 450) {
        return res.status(400).json({
          error: "oversPerInnings must be an integer between 1 and 450",
        });
      }
      match.oversPerInnings = overs;
    }

    if (toss !== undefined) {
      if (toss?.decision && !["bat", "bowl"].includes(toss.decision)) {
        return res.status(400).json({
          error: "toss.decision must be 'bat' or 'bowl'",
        });
      }
      match.toss = {
        winner: toss?.winner ? String(toss.winner).trim() : null,
        decision: toss?.decision || null,
      };
    }

    await match.save();
    return res.status(200).json({
      message: "Match updated successfully",
      match,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * DELETE /api/matches/:id (Admin only)
 */
export async function deleteMatch(req, res, next) {
  try {
    const match = await Match.findById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    if (match.simulationActive) {
      await stopSimulation(req.params.id);
    }

    await Promise.all([
      Ball.deleteMany({ matchId: match._id }),
      Prediction.deleteMany({ matchId: match._id }),
      ChatMessage.deleteMany({ matchId: match._id }),
      Match.findByIdAndDelete(match._id),
    ]);

    return res.status(200).json({
      message: "Match deleted successfully",
      deletedId: String(match._id),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * PATCH /api/matches/:id/status (Admin only)
 */
export async function updateMatchStatus(req, res, next) {
  try {
    const { status } = req.body ?? {};
    if (!Object.values(MATCH_STATUS).includes(status)) {
      return res.status(400).json({
        error: "status must be one of: upcoming, live, completed",
      });
    }

    if (status === MATCH_STATUS.COMPLETED) {
      await stopSimulation(req.params.id);
    }

    const match = await Match.findById(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    match.status = status;
    if (status !== MATCH_STATUS.LIVE) {
      match.simulationActive = false;
    }
    await match.save();

    return res.status(200).json({
      message: "Match status updated",
      match,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/matches/:id/simulate (Admin only)
 * Controls the 3-second ball simulator: { action: "start" | "stop" | "step" }
 */
export async function simulateMatch(req, res, next) {
  try {
    const action = req.body?.action || "start";
    const matchId = req.params.id;

    if (action === "start") {
      const { match, alreadyRunning } = await startSimulation(matchId);
      return res.status(200).json({
        message: alreadyRunning
          ? "Simulation is already running"
          : "Simulation started (1 delivery every 3 seconds)",
        alreadyRunning,
        match,
      });
    }

    if (action === "stop") {
      const { match } = await stopSimulation(matchId);
      return res.status(200).json({
        message: "Simulation stopped",
        match,
      });
    }

    if (action === "step") {
      const match = await findMatchByIdOrSlug(matchId);
      if (!match) {
        return res.status(404).json({ error: "Match not found" });
      }
      if (match.status === MATCH_STATUS.COMPLETED) {
        return res.status(400).json({ error: "Match is already completed" });
      }
      if (match.status === MATCH_STATUS.UPCOMING) {
        match.status = MATCH_STATUS.LIVE;
        await match.save();
      }

      const result = await stepSimulation(match._id);
      return res.status(200).json({
        message: "Generated simulated delivery",
        match: result?.match || match,
        ball: result?.ball || null,
      });
    }

    return res.status(400).json({
      error: "Invalid action. Expected 'start', 'stop', or 'step'",
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/matches/:id/deliveries (Admin only)
 * Record a live ball-by-ball delivery.
 */
export async function recordDelivery(req, res, next) {
  try {
    const {
      runsOffBat = 0,
      extraType = EXTRA_TYPES.NONE,
      extraRuns = 0,
      isWicket = false,
      wicketKind = null,
      batsman,
      nonStriker,
      bowler,
      commentary,
    } = req.body ?? {};

    const runsNum = Number(runsOffBat);
    if (!Number.isInteger(runsNum) || runsNum < 0 || runsNum > 6) {
      return res.status(400).json({
        error: "runsOffBat must be an integer between 0 and 6",
      });
    }

    if (!Object.values(EXTRA_TYPES).includes(extraType)) {
      return res.status(400).json({
        error: `extraType must be one of: ${Object.values(EXTRA_TYPES).join(", ")}`,
      });
    }

    const extraRunsNum = Number(extraRuns);
    if (!Number.isInteger(extraRunsNum) || extraRunsNum < 0 || extraRunsNum > 6) {
      return res.status(400).json({
        error: "extraRuns must be an integer between 0 and 6",
      });
    }

    const result = await recordMatchDelivery(req.params.id, {
      runsOffBat: runsNum,
      extraType,
      extraRuns: extraRunsNum,
      isWicket: Boolean(isWicket),
      wicketKind,
      batsman,
      nonStriker,
      bowler,
      commentary,
    });

    return res.status(201).json({
      message: "Delivery recorded",
      match: result.match,
      ball: result.ball,
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/matches/:id/undo (Admin only)
 * Undo the most recent delivery and restore prior match state.
 */
export async function undoDelivery(req, res, next) {
  try {
    const result = await undoLastDelivery(req.params.id);
    return res.status(200).json({
      message: `Undid delivery #${result.undoneSeq}`,
      undoneSeq: result.undoneSeq,
      match: result.match,
    });
  } catch (error) {
    return next(error);
  }
}
