import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket from "ws";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { default: Match, MATCH_STATUS } = await import("../src/models/Match.js");
const { default: Ball } = await import("../src/models/Ball.js");
const { default: Prediction } = await import("../src/models/Prediction.js");
const {
  applyDeliveryToMatch,
  createInitialInnings,
  DEFAULT_TEAMS,
} = await import("../src/services/scoring.service.js");
const { createSocketServer } = await import("../src/services/socket.service.js");
const { stepSimulation } = await import("../src/services/simulator.service.js");
const {
  answerMatchQuestion,
  buildFallbackCommentary,
  generateBallAiCommentary,
  generateInningsSummary,
  setAiGeneratorForTests,
} = await import("../src/services/ai.service.js");

const matchesById = new Map();
let ballsList = [];
let ballCounter = 1;

const origMatchFindById = Match.findById.bind(Match);
const origMatchFindOne = Match.findOne.bind(Match);
const origBallCreate = Ball.create.bind(Ball);
const origBallFind = Ball.find.bind(Ball);
const origBallFindOne = Ball.findOne.bind(Ball);
const origBallFindByIdAndUpdate = Ball.findByIdAndUpdate.bind(Ball);
const origPredFind = Prediction.find.bind(Prediction);

let httpServer;
let wssServer;
let baseUrl;
let wsBaseUrl;

async function request(path, options = {}) {
  const { headers = {}, ...rest } = options;
  const response = await fetch(`${baseUrl}${path}`, {
    ...rest,
    headers: {
      "Content-Type": "application/json",
      ...headers,
    },
  });
  const data = await response.json();
  return { status: response.status, data };
}

function seedMatch(id = "ai-m1") {
  const doc = {
    _id: id,
    slug: id,
    title: "IND vs AUS (AI Test)",
    format: "T20",
    oversPerInnings: 5,
    teams: DEFAULT_TEAMS,
    status: MATCH_STATUS.LIVE,
    isSimulated: true,
    simulationActive: false,
    currentInnings: 1,
    innings: createInitialInnings(DEFAULT_TEAMS.teamA, DEFAULT_TEAMS.teamB),
    result: null,
    lastSeq: 0,
    save: async () => {
      matchesById.set(String(doc.slug), doc);
      return doc;
    },
  };
  matchesById.set(id, doc);
  return doc;
}

function connectWs(matchId) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=${matchId}&since=0`);
    let resolved = false;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "sync" && !resolved) {
        resolved = true;
        resolve(ws);
      }
    });
    ws.on("error", (err) => {
      if (!resolved) reject(err);
    });
  });
}

describe("M6: AI Ball Commentary, Innings Summary & Ask the Match", () => {
  before(async () => {
    Match.findById = async (id) => matchesById.get(String(id)) || null;
    Match.findOne = async (query = {}) =>
      matchesById.get(String(query.slug || "")) || null;

    Ball.create = async (doc) => {
      const ball = { _id: `ai-ball-${ballCounter++}`, ...doc };
      ballsList.push(ball);
      return ball;
    };

    Ball.find = (query = {}) => ({
      sort: async () =>
        ballsList
          .filter((b) => String(b.matchId) === String(query.matchId))
          .sort((a, b) => a.seq - b.seq),
    });

    Ball.findOne = (query = {}) => ({
      sort: async () => {
        const filtered = ballsList
          .filter((b) => String(b.matchId) === String(query.matchId))
          .sort((a, b) => b.seq - a.seq);
        return filtered[0] || null;
      },
    });

    Ball.findByIdAndUpdate = async (id, update) => {
      const target = ballsList.find((b) => String(b._id) === String(id));
      if (!target) return null;
      Object.assign(target, update.$set);
      return target;
    };

    Prediction.find = async () => [];

    httpServer = http.createServer(app);
    wssServer = createSocketServer(httpServer);

    await new Promise((resolve) => {
      httpServer.listen(0, "127.0.0.1", () => {
        const address = httpServer.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        wsBaseUrl = `ws://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    matchesById.clear();
    ballsList = [];
    ballCounter = 1;
    setAiGeneratorForTests(null);
  });

  after(async () => {
    setAiGeneratorForTests(null);
    Match.findById = origMatchFindById;
    Match.findOne = origMatchFindOne;
    Ball.create = origBallCreate;
    Ball.find = origBallFind;
    Ball.findOne = origBallFindOne;
    Ball.findByIdAndUpdate = origBallFindByIdAndUpdate;
    Prediction.find = origPredFind;
    await new Promise((resolve) => {
      wssServer.close(() => httpServer.close(resolve));
    });
  });

  it("generates safe fallback commentary from actual ball data when Gemini is unavailable", async () => {
    setAiGeneratorForTests(async () => {
      throw new Error("Gemini network error");
    });

    const sampleBall = {
      displayOver: "0.4",
      innings: 1,
      batsman: "V. Kohli",
      bowler: "M. Starc",
      runsOffBat: 4,
      totalRuns: 5,
      extras: { type: "noball", runs: 1 },
      isWicket: false,
      wicket: { kind: null },
      scoreAfterBall: { runs: 12, wickets: 0, overs: "0.3", runRate: 24 },
    };

    const result = await generateBallAiCommentary(sampleBall);
    assert.equal(result.status, "fallback");
    assert.equal(result.text, buildFallbackCommentary(sampleBall));
  });

  it("broadcasts async AI commentary without blocking live ball delivery", async () => {
    const match = seedMatch("ai-async");

    setAiGeneratorForTests(async () => {
      await new Promise((r) => setTimeout(r, 40));
      return "Kohli drives Cummins cleanly for a single!";
    });

    const ws = await connectWs(match.slug);

    const ballPromise = new Promise((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") resolve(msg);
      });
    });
    const aiPromise = new Promise((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "commentary") resolve(msg);
      });
    });

    await stepSimulation(match.slug);

    const ballEvent = await ballPromise;
    assert.equal(ballEvent.type, "ball");
    assert.equal(ballEvent.seq, 1);

    const aiEvent = await aiPromise;
    assert.equal(aiEvent.type, "commentary");
    assert.equal(aiEvent.seq, 1);
    assert.equal(aiEvent.commentary, "Kohli drives Cummins cleanly for a single!");

    ws.close();
  });

  it("answers Ask the Match using grounded MongoDB stats and handles missing info", async () => {
    const match = seedMatch("ai-ask");
    const { ballRecord: b1 } = applyDeliveryToMatch(match, {
      batsman: "R. Sharma",
      bowler: "M. Starc",
      runsOffBat: 4,
    });
    ballsList.push({ _id: "b1", ...b1 });

    let capturedPrompt = "";
    setAiGeneratorForTests(async (prompt) => {
      capturedPrompt = prompt;
      if (prompt.includes("stadium weather")) {
        return "That information is not available in the current match data.";
      }
      return "R. Sharma has scored 4 runs off 1 ball (1 four).";
    });

    const groundedRes = await request(`/api/matches/${match.slug}/ask`, {
      method: "POST",
      body: JSON.stringify({ question: "How many runs has R. Sharma scored?" }),
    });

    assert.equal(groundedRes.status, 200);
    assert.match(capturedPrompt, /"player":"R\. Sharma","runs":4,"ballsFaced":1/);
    assert.match(groundedRes.data.answer, /4 runs/);

    const missingRes = await request(`/api/matches/${match.slug}/ask`, {
      method: "POST",
      body: JSON.stringify({ question: "What is the stadium weather?" }),
    });
    assert.equal(missingRes.status, 200);
    assert.match(missingRes.data.answer, /not available/i);
  });

  it("handles invalid questions, AI API errors, and timeouts on POST /api/matches/:id/ask", async () => {
    const match = seedMatch("ai-errors");

    const emptyRes = await request(`/api/matches/${match.slug}/ask`, {
      method: "POST",
      body: JSON.stringify({ question: "   " }),
    });
    assert.equal(emptyRes.status, 400);

    setAiGeneratorForTests(async () => {
      const err = new Error("Upstream Gemini error");
      err.isAiError = true;
      throw err;
    });
    const apiErrRes = await request(`/api/matches/${match.slug}/ask`, {
      method: "POST",
      body: JSON.stringify({ question: "Who is batting?" }),
    });
    assert.equal(apiErrRes.status, 502);

    setAiGeneratorForTests(
      () => new Promise((resolve) => setTimeout(() => resolve("late"), 200))
    );
    await assert.rejects(
      () => answerMatchQuestion(match, [], "Who won?", { timeoutMs: 20 }),
      { code: "AI_TIMEOUT" }
    );
  });

  it("generates grounded AI innings summary on innings completion and falls back safely", async () => {
    const match = seedMatch("ai-innings-summary");
    match.oversPerInnings = 1;

    const ws = await connectWs(match.slug);
    setAiGeneratorForTests(async () => "IND finished strongly in innings 1.");

    const summaryPromise = new Promise((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "innings_summary") resolve(msg);
      });
    });

    while (!match.innings[0].completed) {
      await stepSimulation(match.slug);
    }

    const summaryEvent = await summaryPromise;
    assert.equal(summaryEvent.type, "innings_summary");
    assert.equal(summaryEvent.inningsNumber, 1);
    assert.equal(summaryEvent.aiSummaryStatus, "ready");
    assert.equal(summaryEvent.aiSummary, "IND finished strongly in innings 1.");

    setAiGeneratorForTests(async () => {
      throw new Error("Gemini down");
    });
    const fallback = await generateInningsSummary(match, 1, ballsList);
    assert.equal(fallback.status, "fallback");
    assert.match(fallback.text, /Innings 1: IND finished on/);

    ws.close();
  });
});
