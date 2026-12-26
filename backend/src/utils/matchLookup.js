import mongoose from "mongoose";
import Match from "../models/Match.js";

/**
 * Look up a Match by ObjectId OR by slug (e.g. "demo").
 * Returns null instead of throwing CastError on non-ObjectId slugs.
 */
export async function findMatchByIdOrSlug(idOrSlug) {
  const key = String(idOrSlug || "").trim();
  if (!key) return null;

  if (mongoose.Types.ObjectId.isValid(key)) {
    const byId = await Match.findById(key);
    if (byId) return byId;
  }

  return Match.findOne({ slug: key });
}

/**
 * Canonical matchKey used for Ball/Prediction/ChatMessage matchId and WS rooms.
 * Uses `match.slug` when present (e.g. "demo"), otherwise `String(match._id)`.
 */
export function getMatchKey(match) {
  return match?.slug ? String(match.slug) : String(match._id);
}
