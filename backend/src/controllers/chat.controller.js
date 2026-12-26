import ChatMessage from "../models/ChatMessage.js";
import { moderateChatMessage } from "../services/moderation.service.js";
import { broadcastToMatch } from "../services/socket.service.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";

const MAX_MESSAGE_LENGTH = 500;

function formatChatMessage(doc) {
  const plain = typeof doc.toObject === "function" ? doc.toObject() : doc;
  return {
    type: "chat",
    ...plain,
    _id: String(plain._id),
    matchId: String(plain.matchId),
    userId: String(plain.userId),
    timestamp: plain.timestamp || plain.createdAt || new Date().toISOString(),
  };
}

/**
 * GET /api/matches/:id/chat
 * Return approved chat history for a match in chronological order.
 */
export async function getMatchChatHistory(req, res, next) {
  try {
    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const matchKey = getMatchKey(match);
    const messages = await ChatMessage.find({
      matchId: matchKey,
      moderationStatus: "approved",
    }).sort({ createdAt: 1 });

    return res.status(200).json({
      matchId: matchKey,
      messages: messages.map(formatChatMessage),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/matches/:id/chat
 * Authenticated fan chat endpoint with rate limiting and AI moderation.
 */
export async function postChatMessage(req, res, next) {
  try {
    const rawText = req.body?.text;
    const text = typeof rawText === "string" ? rawText.trim() : "";

    if (!text) {
      return res.status(400).json({ error: "Message text is required" });
    }

    if (text.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Message must be at most ${MAX_MESSAGE_LENGTH} characters`,
      });
    }

    const match = await findMatchByIdOrSlug(req.params.id);
    if (!match) {
      return res.status(404).json({ error: "Match not found" });
    }

    const moderation = await moderateChatMessage(text);
    if (!moderation.approved) {
      return res.status(422).json({
        error: moderation.reason || "Message rejected due to abusive content",
      });
    }

    const matchKey = getMatchKey(match);
    const saved = await ChatMessage.create({
      matchId: matchKey,
      userId: req.user.id,
      userName: req.user.name,
      userRole: req.user.role,
      text,
      moderationStatus: "approved",
      moderationProvider: moderation.provider || "fallback",
      timestamp: new Date(),
    });

    const payload = formatChatMessage(saved);
    broadcastToMatch(matchKey, payload);

    return res.status(201).json({
      message: "Message sent",
      chatMessage: payload,
    });
  } catch (error) {
    return next(error);
  }
}
