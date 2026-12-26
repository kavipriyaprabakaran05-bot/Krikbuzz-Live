import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";

const BLOCKED_TERMS = [
  "idiot",
  "stupid",
  "moron",
  "loser",
  "hate you",
  "kill",
  "trash",
  "bastard",
  "shut up",
  "scum",
  "abuse",
];

let customModerator = null;
let geminiClient = null;

function getGeminiClient() {
  if (!env.geminiApiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }
  return geminiClient;
}

export function setModeratorForTests(fn) {
  customModerator = fn;
}

function fallbackModerate(text) {
  const lower = text.toLowerCase();
  const matched = BLOCKED_TERMS.find((term) => lower.includes(term));

  if (matched) {
    return {
      approved: false,
      reason: "Message contains abusive or disrespectful language",
      provider: "fallback",
    };
  }

  return {
    approved: true,
    reason: null,
    provider: "fallback",
  };
}

/**
 * Moderate a fan chat message using Google Gemini when GEMINI_API_KEY is configured,
 * falling back to deterministic keyword filtering if unavailable.
 * Completely isolated from live ball broadcasting.
 * @param {string} text
 * @returns {Promise<{ approved: boolean, reason: string | null, provider: string }>}
 */
export async function moderateChatMessage(text) {
  if (customModerator) {
    return customModerator(text);
  }

  const client = getGeminiClient();
  if (!client) {
    return fallbackModerate(text);
  }

  try {
    const response = await client.models.generateContent({
      model: "gemini-3.5-flash-lite",
      contents: `You are a sports chat moderator for a live cricket match.
Classify whether the following fan message is safe to publish or contains abuse, hate speech, harassment, threats, or profanity.
Respond ONLY with valid JSON: {"approved": true} or {"approved": false, "reason": "short reason"}.

Message: ${JSON.stringify(text)}`,
    });

    const rawText = (response?.text || "").trim();
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      return {
        approved: Boolean(parsed.approved),
        reason: parsed.approved ? null : parsed.reason || "Flagged by AI moderation",
        provider: "gemini",
      };
    }
  } catch (error) {
    console.warn(`Gemini moderation fallback triggered: ${error.message}`);
  }

  return fallbackModerate(text);
}
