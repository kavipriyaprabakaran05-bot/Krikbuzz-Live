import Ball from "../models/Ball.js";
import { answerMatchQuestion } from "../services/ai.service.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";

const MAX_QUESTION_LENGTH = 500;

/**
 * POST /api/matches/:id/ask
 * Answer a natural-language question grounded in persisted Match and Ball data.
 */
export async function askMatch(req, res, next) {
  try {
    const rawQuestion = req.body?.question;
    const question = typeof rawQuestion === "string" ? rawQuestion.trim() : "";

    if (!question) {
      return res.status(400).json({ error: "A non-empty question is required" });
    }

    if (question.length > MAX_QUESTION_LENGTH) {
      return res.status(400).json({
        error: `Question must be at most ${MAX_QUESTION_LENGTH} characters`,
      });
    }

    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const matchKey = getMatchKey(match);
    const balls = await Ball.find({ matchId: matchKey }).sort({ seq: 1 });
    const result = await answerMatchQuestion(match, balls, question);

    return res.status(200).json({
      matchId: matchKey,
      question,
      answer: result.answer,
      contextSummary: result.contextSummary,
    });
  } catch (error) {
    if (error?.code === "AI_TIMEOUT") {
      return res.status(504).json({
        error: "AI service timed out. Please try again.",
      });
    }
    if (error?.code === "AI_UNCONFIGURED") {
      return res.status(503).json({
        error: "AI service is not configured on the server",
      });
    }
    if (error?.status >= 400 || error?.name === "ApiError" || error?.isAiError) {
      return res.status(502).json({
        error: "AI service failed to process the request. Please try again.",
      });
    }
    return next(error);
  }
}
