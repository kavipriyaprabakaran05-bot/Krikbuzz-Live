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
const { createInitialInnings, DEFAULT_TEAMS } = await import(
  "../src/services/scoring.service.js"
);
const { createSocketServer } = await import("../src/services/socket.service.js");
const { stepSimulation } = await import("../src/services/simulator.service.js");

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

function createLiveMatch(id = "demo") {
  const doc = {
    _id: "65f000000000000000000001",
    slug: id,
    title: "IND vs AUS (Realtime Test)",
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
      matchesById.set(doc.slug, doc);
      return doc;
    },
  };
  matchesById.set(id, doc);
  return doc;
}

function connectWs(matchId, since = 0) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBaseUrl}/ws?matchId=${matchId}&since=${since}`);
    const messages = [];
    let resolved = false;

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push(msg);
      if (msg.type === "sync" && !resolved) {
        resolved = true;
        resolve({ ws, messages });
      }
    });
    ws.on("error", (err) => {
      if (!resolved) reject(err);
    });
  });
}

describe("M3: Native WebSocket Hub, 50 Concurrent Clients & Replay", () => {
  before(async () => {
    Match.findById = async (id) => matchesById.get(String(id)) || null;
    Match.findOne = async (query = {}) =>
      matchesById.get(String(query.slug || "")) || null;

    Ball.create = async (doc) => {
      const duplicate = ballsList.find(
        (b) => String(b.matchId) === String(doc.matchId) && b.seq === doc.seq
      );
      if (duplicate) {
        const err = new Error("Duplicate seq");
        err.code = 11000;
        throw err;
      }
      const ball = { _id: `ball-${ballCounter++}`, ...doc };
      ballsList.push(ball);
      return ball;
    };

    Ball.find = (query = {}) => ({
      sort: async () => {
        const targetIds = query.matchId?.$in
          ? query.matchId.$in.map(String)
          : [String(query.matchId)];
        let filtered = ballsList.filter((b) =>
          targetIds.includes(String(b.matchId))
        );
        if (query.seq?.$gt !== undefined) {
          filtered = filtered.filter((b) => b.seq > query.seq.$gt);
        }
        return filtered.sort((a, b) => a.seq - b.seq);
      },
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
  });

  after(async () => {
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

  it("supports GET /api/matches/:id/balls?since=:seq in ascending seq order", async () => {
    const match = createLiveMatch("demo");
    await stepSimulation(match.slug);
    await stepSimulation(match.slug);
    await stepSimulation(match.slug);
    await stepSimulation(match.slug);

    const res = await fetch(`${baseUrl}/api/matches/demo/balls?since=2`);
    const data = await res.json();

    assert.equal(res.status, 200);
    assert.deepEqual(
      data.balls.map((b) => b.seq),
      [3, 4]
    );
  });

  it("broadcasts persisted balls to 50 simultaneous native ws clients within 1 second", async () => {
    const match = createLiveMatch("demo");
    const CLIENT_COUNT = 50;
    const connections = await Promise.all(
      Array.from({ length: CLIENT_COUNT }, () => connectWs(match.slug, 0))
    );

    try {
      const receivedPromises = connections.map(
        ({ ws }) =>
          new Promise((resolve) => {
            const onMsg = (raw) => {
              const msg = JSON.parse(raw.toString());
              if (msg.type === "ball") {
                ws.off("message", onMsg);
                resolve({ ball: msg, receivedAt: Date.now() });
              }
            };
            ws.on("message", onMsg);
          })
      );

      const startTime = Date.now();
      await stepSimulation(match.slug);
      const deliveries = await Promise.all(receivedPromises);
      const elapsedMs = Date.now() - startTime;

      assert.ok(
        elapsedMs < 1000,
        `Expected delivery under 1000ms, took ${elapsedMs}ms`
      );
      for (const { ball } of deliveries) {
        assert.equal(ball.type, "ball");
        assert.equal(ball.matchId, "demo");
        assert.equal(ball.seq, 1);
      }
    } finally {
      for (const { ws } of connections) {
        ws.close();
      }
    }
  });

  it("replays only missed balls in ascending seq order upon reconnect without duplicates", async () => {
    const match = createLiveMatch("demo");
    const { ws: ws1 } = await connectWs(match.slug, 0);

    const firstTwo = [];
    const gotTwo = new Promise((resolve) => {
      ws1.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") {
          firstTwo.push(msg.seq);
          if (firstTwo.length === 2) resolve();
        }
      });
    });

    await stepSimulation(match.slug); // seq 1
    await stepSimulation(match.slug); // seq 2
    await gotTwo;
    assert.deepEqual(firstTwo, [1, 2]);
    ws1.close();

    // Persist balls 3, 4, 5 while disconnected
    await stepSimulation(match.slug); // seq 3
    await stepSimulation(match.slug); // seq 4
    await stepSimulation(match.slug); // seq 5

    // Reconnect with since=2
    const { ws: ws2, messages } = await connectWs(match.slug, 2);
    await new Promise((r) => setTimeout(r, 80));

    const replayedBalls = messages.filter((m) => m.type === "ball");
    assert.deepEqual(
      replayedBalls.map((b) => b.seq),
      [3, 4, 5]
    );

    ws2.close();
  });
});
