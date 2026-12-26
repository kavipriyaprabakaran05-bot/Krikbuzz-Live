import { GoogleGenAI } from "@google/genai";
import { env } from "../config/env.js";
import Ball from "../models/Ball.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";
import { broadcastToMatch } from "./socket.service.js";

const AI_TIMEOUT_MS = 8000;

let geminiClient = null;
let customAiGenerator = null;

function getGeminiClient() {
  if (!env.geminiApiKey) return null;
  if (!geminiClient) {
    geminiClient = new GoogleGenAI({ apiKey: env.geminiApiKey });
  }
  return geminiClient;
}

export function setAiGeneratorForTests(fn) {
  customAiGenerator = fn;
}

async function callGeminiWithTimeout(prompt, timeoutMs = AI_TIMEOUT_MS) {
  if (customAiGenerator) {
    return Promise.race([
      customAiGenerator(prompt),
      new Promise((_, reject) =>
        setTimeout(() => {
          const err = new Error("AI service timed out");
          err.code = "AI_TIMEOUT";
          reject(err);
        }, timeoutMs)
      ),
    ]);
  }

  const client = getGeminiClient();
  if (!client) {
    const err = new Error("Gemini API key is not configured");
    err.code = "AI_UNCONFIGURED";
    throw err;
  }

  return Promise.race([
    client.models
      .generateContent({
        model: "gemini-3.5-flash-lite",
        contents: prompt,
      })
      .then((res) => (res?.text || "").trim()),
    new Promise((_, reject) =>
      setTimeout(() => {
        const err = new Error("AI service timed out");
        err.code = "AI_TIMEOUT";
        reject(err);
      }, timeoutMs)
    ),
  ]);
}

/**
 * Deterministic fallback commentary using only actual stored ball fields.
 */
export function buildFallbackCommentary(ball) {
  const overLabel = ball.displayOver || `${ball.over}.${ball.ball}`;
  const extrasLabel =
    ball.extras?.type && ball.extras.type !== "none"
      ? ` (${ball.extras.type} +${ball.extras.runs})`
      : "";

  if (ball.isWicket) {
    const kind = ball.wicket?.kind || "out";
    return `Over ${overLabel}: WICKET! ${ball.batsman} is ${kind} by ${ball.bowler}${extrasLabel}.`;
  }

  if (ball.runsOffBat === 6) {
    return `Over ${overLabel}: SIX! ${ball.batsman} hits ${ball.bowler} for 6 runs${extrasLabel}.`;
  }

  if (ball.runsOffBat === 4) {
    return `Over ${overLabel}: FOUR! ${ball.batsman} strikes ${ball.bowler} for 4 runs${extrasLabel}.`;
  }

  return `Over ${overLabel}: ${ball.bowler} to ${ball.batsman}, ${ball.totalRuns} run${
    ball.totalRuns === 1 ? "" : "s"
  }${extrasLabel}.`;
}

/**
 * Generate one line of AI commentary strictly grounded in the stored ball data.
 */
export async function generateBallAiCommentary(ball) {
  const ballFact = {
    over: ball.displayOver,
    innings: ball.innings,
    batsman: ball.batsman,
    bowler: ball.bowler,
    runsOffBat: ball.runsOffBat,
    totalRuns: ball.totalRuns,
    extras: ball.extras,
    isWicket: ball.isWicket,
    wicketKind: ball.wicket?.kind || null,
    scoreAfterBall: ball.scoreAfterBall,
  };

  try {
    const text = await callGeminiWithTimeout(
      `You are a cricket commentator. Write exactly ONE concise sentence of commentary using ONLY the facts below. Do not invent any player stats, past events, or details not in the JSON.\n\nDelivery facts:\n${JSON.stringify(
        ballFact
      )}`
    );
    if (text) {
      return { text: text.split("\n")[0].trim(), status: "ready" };
    }
  } catch {
    // Fall back safely when Gemini is unconfigured, times out, or errors.
  }

  return { text: buildFallbackCommentary(ball), status: "fallback" };
}

/**
 * Fire-and-forget asynchronous commentary generator.
 * Never blocks ball persistence or live scoreboard broadcasting.
 */
export function scheduleAsyncAiCommentary(savedBall) {
  const ballId = savedBall._id;
  const matchId = String(savedBall.matchId);

  Promise.resolve()
    .then(async () => {
      const { text, status } = await generateBallAiCommentary(savedBall);
      await Ball.findByIdAndUpdate(ballId, {
        $set: {
          aiCommentary: text,
          aiCommentaryStatus: status,
        },
      });

      broadcastToMatch(matchId, {
        type: "commentary",
        matchId,
        ballId: String(ballId),
        seq: savedBall.seq,
        displayOver: savedBall.displayOver,
        commentary: text,
        aiCommentary: text,
        aiCommentaryStatus: status,
      });
    })
    .catch((err) => {
      console.warn(`Async AI commentary error for ball ${ballId}:`, err.message);
    });
}

/**
 * Compute factual batting and bowling statistics solely from persisted Ball records.
 */
export function buildPlayerStatsFromBalls(balls) {
  const batting = new Map();
  const bowling = new Map();

  for (const ball of balls) {
    if (ball.batsman) {
      const b = batting.get(ball.batsman) || {
        player: ball.batsman,
        runs: 0,
        ballsFaced: 0,
        fours: 0,
        sixes: 0,
        dismissed: false,
      };
      if (ball.extras?.type !== "wide") {
        b.ballsFaced += 1;
      }
      b.runs += Number(ball.runsOffBat || 0);
      if (ball.runsOffBat === 4) b.fours += 1;
      if (ball.runsOffBat === 6) b.sixes += 1;
      if (ball.isWicket) b.dismissed = true;
      batting.set(ball.batsman, b);
    }

    if (ball.bowler) {
      const bw = bowling.get(ball.bowler) || {
        player: ball.bowler,
        legalBalls: 0,
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      };
      if (ball.isLegal) bw.legalBalls += 1;
      bw.runsConceded += Number(ball.totalRuns || 0);
      if (ball.isWicket) bw.wickets += 1;
      if (ball.extras?.type === "wide") bw.wides += 1;
      if (ball.extras?.type === "noball") bw.noBalls += 1;
      bowling.set(ball.bowler, bw);
    }
  }

  return {
    battingStats: Array.from(batting.values()),
    bowlingStats: Array.from(bowling.values()),
  };
}

export function buildMatchContext(match, balls) {
  const { battingStats, bowlingStats } = buildPlayerStatsFromBalls(balls);
  const activeInn = match.innings?.[match.currentInnings === 2 ? 1 : 0];
  const topScorer = [...battingStats].sort((a, b) => b.runs - a.runs)[0] || null;
  const leadingWicketTaker =
    [...bowlingStats].sort(
      (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
    )[0] || null;

  const latestBall = balls[balls.length - 1];
  const lastOverNumber = latestBall?.over;
  const lastOverRuns =
    lastOverNumber !== undefined
      ? balls
          .filter(
            (b) => b.innings === latestBall.innings && b.over === lastOverNumber
          )
          .reduce((sum, b) => sum + Number(b.totalRuns || 0), 0)
      : 0;

  const legalBalls = activeInn?.legalDeliveries || 0;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

  return {
    title: match.title,
    format: match.format,
    oversPerInnings: match.oversPerInnings,
    status: match.status,
    currentInnings: match.currentInnings,
    result: match.result,
    teams: {
      teamA: match.teams?.teamA?.name,
      teamB: match.teams?.teamB?.name,
    },
    totalRuns: activeInn?.runs ?? 0,
    wickets: activeInn?.wickets ?? 0,
    overs,
    runRate: activeInn?.runRate ?? 0,
    extras: activeInn?.extras ?? { total: 0 },
    topScorer,
    leadingWicketTaker,
    lastOverRuns,
    innings: match.innings,
    battingStats,
    bowlingStats,
    totalDeliveriesRecorded: balls.length,
    recentDeliveries: balls.slice(-10).map((b) => ({
      seq: b.seq,
      over: b.displayOver,
      batsman: b.batsman,
      bowler: b.bowler,
      totalRuns: b.totalRuns,
      isWicket: b.isWicket,
      extras: b.extras,
    })),
  };
}

/**
 * Answer a natural-language question strictly grounded in retrieved MongoDB match & ball data.
 */
export async function answerMatchQuestion(match, balls, question, options = {}) {
  const context = buildMatchContext(match, balls);
  const timeoutMs = options.timeoutMs || AI_TIMEOUT_MS;

  const prompt = `You are a factual cricket match assistant for Krikbuzz Live.
Answer the user's question using ONLY the JSON match context provided below.
Rules:
1. Never invent runs, wickets, player records, venue details, weather, or match statistics not explicitly present in the context.
2. If the requested information is not available in the context, state clearly: "That information is not available in the current match data."
3. Keep the answer concise and accurate.

Match Context:
${JSON.stringify(context)}

User Question: ${JSON.stringify(question)}`;

  const answer = await callGeminiWithTimeout(prompt, timeoutMs);
  return {
    answer,
    contextSummary: {
      status: context.status,
      totalDeliveriesRecorded: context.totalDeliveriesRecorded,
    },
  };
}

/**
 * Deterministic fallback innings summary using only actual persisted match & ball data.
 */
export function buildFallbackInningsSummary(innings, stats) {
  const overs = `${Math.floor((innings.legalDeliveries || 0) / 6)}.${
    (innings.legalDeliveries || 0) % 6
  }`;
  const topBatter = [...(stats.battingStats || [])].sort(
    (a, b) => b.runs - a.runs
  )[0];
  const topBowler = [...(stats.bowlingStats || [])].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  )[0];

  const batterPart = topBatter
    ? ` Top scorer: ${topBatter.player} (${topBatter.runs} off ${topBatter.ballsFaced}).`
    : "";
  const bowlerPart = topBowler
    ? ` Best bowler: ${topBowler.player} (${topBowler.wickets}/${topBowler.runsConceded}).`
    : "";

  return `Innings ${innings.inningsNumber}: ${innings.battingTeam} finished on ${innings.runs}/${innings.wickets} in ${overs} overs (RR ${Number(
    innings.runRate || 0
  ).toFixed(2)}).${batterPart}${bowlerPart}`;
}

/**
 * Generate a concise, grounded AI innings summary using only actual Match and Ball data.
 */
export async function generateInningsSummary(match, inningsNumber, inningsBalls) {
  const innings = match.innings?.[inningsNumber === 2 ? 1 : 0];
  if (!innings) {
    throw new Error(`Innings ${inningsNumber} not found`);
  }

  const stats = buildPlayerStatsFromBalls(inningsBalls);
  const overs = `${Math.floor((innings.legalDeliveries || 0) / 6)}.${
    (innings.legalDeliveries || 0) % 6
  }`;

  const summaryContext = {
    matchTitle: match.title,
    inningsNumber,
    battingTeam: innings.battingTeam,
    bowlingTeam: innings.bowlingTeam,
    runs: innings.runs,
    wickets: innings.wickets,
    overs,
    runRate: innings.runRate,
    extras: innings.extras,
    target: innings.target,
    battingStats: stats.battingStats,
    bowlingStats: stats.bowlingStats,
  };

  try {
    const text = await callGeminiWithTimeout(
      `You are a cricket analyst. Write a concise 2-sentence innings summary using ONLY the JSON statistics below. Never invent runs, wickets, overs, or player stats.\n\nInnings Data:\n${JSON.stringify(
        summaryContext
      )}`
    );
    if (text) {
      return { text, status: "ready" };
    }
  } catch {
    // Fall back safely when Gemini is unavailable or errors.
  }

  return {
    text: buildFallbackInningsSummary(innings, stats),
    status: "fallback",
  };
}

/**
 * Fire-and-forget asynchronous innings summary generator triggered when an innings completes.
 */
export function scheduleAsyncInningsSummary(matchId, inningsNumber) {
  const key = String(matchId);

  Promise.resolve()
    .then(async () => {
      const match = await findMatchByIdOrSlug(key);
      if (!match) return;

      const matchKey = getMatchKey(match);
      const allBalls = await Ball.find({ matchId: matchKey }).sort({ seq: 1 });
      const inningsBalls = allBalls.filter(
        (b) => Number(b.innings) === Number(inningsNumber)
      );

      const { text, status } = await generateInningsSummary(
        match,
        inningsNumber,
        inningsBalls
      );

      const idx = inningsNumber === 2 ? 1 : 0;
      if (match.innings?.[idx]) {
        match.innings[idx].aiSummary = text;
        match.innings[idx].aiSummaryStatus = status;
        await match.save();
      }

      broadcastToMatch(matchKey, {
        type: "innings_summary",
        matchId: matchKey,
        inningsNumber,
        aiSummary: text,
        aiSummaryStatus: status,
      });
    })
    .catch((err) => {
      console.warn(
        `Async AI innings summary error for match ${key}:`,
        err.message
      );
    });
}
