import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import WebSocket from "ws";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { default: User, USER_ROLES } = await import("../src/models/User.js");
const { default: Match, MATCH_STATUS } = await import("../src/models/Match.js");
const { default: Ball } = await import("../src/models/Ball.js");
const { default: Prediction } = await import("../src/models/Prediction.js");
const { signToken } = await import("../src/utils/jwt.js");
const {
  applyDeliveryToMatch,
  createInitialInnings,
  DEFAULT_TEAMS,
} = await import("../src/services/scoring.service.js");
const { createSocketServer } = await import("../src/services/socket.service.js");

const usersById = new Map();
const matchesById = new Map();
let ballsList = [];
let ballCounter = 1;

const origUserFindById = User.findById.bind(User);
const origMatchFindById = Match.findById.bind(Match);
const origMatchFindOne = Match.findOne.bind(Match);
const origBallCreate = Ball.create.bind(Ball);
const origBallFind = Ball.find.bind(Ball);
const origBallFindOne = Ball.findOne.bind(Ball);
const origBallDeleteOne = Ball.deleteOne.bind(Ball);
const origBallFindByIdAndUpdate = Ball.findByIdAndUpdate.bind(Ball);
const origPredFind = Prediction.find.bind(Prediction);

let httpServer;
let wssServer;
let baseUrl;
let wsBaseUrl;
let adminToken;
let fanToken;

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

function seedMatch(id = "live-score-1", oversPerInnings = 2) {
  const doc = {
    _id: id,
    slug: id,
    title: "IND vs AUS (Live Scoring Test)",
    format: "T20",
    oversPerInnings,
    teams: DEFAULT_TEAMS,
    status: MATCH_STATUS.LIVE,
    isSimulated: false,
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

describe("Live Cricket Scoring Engine, Strike Rotation, Undo & Realtime", () => {
  before(async () => {
    usersById.set("ls-admin", {
      _id: "ls-admin",
      name: "Scorer Admin",
      role: USER_ROLES.ADMIN,
    });
    usersById.set("ls-fan", {
      _id: "ls-fan",
      name: "Fan Viewer",
      role: USER_ROLES.FAN,
    });

    adminToken = signToken({ sub: "ls-admin", role: USER_ROLES.ADMIN });
    fanToken = signToken({ sub: "ls-fan", role: USER_ROLES.FAN });

    User.findById = async (id) => usersById.get(String(id)) || null;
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
      const ball = { _id: `ls-ball-${ballCounter++}`, ...doc };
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

    Ball.deleteOne = async ({ _id }) => {
      ballsList = ballsList.filter((b) => String(b._id) !== String(_id));
      return { deletedCount: 1 };
    };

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
    User.findById = origUserFindById;
    Match.findById = origMatchFindById;
    Match.findOne = origMatchFindOne;
    Ball.create = origBallCreate;
    Ball.find = origBallFind;
    Ball.findOne = origBallFindOne;
    Ball.deleteOne = origBallDeleteOne;
    Ball.findByIdAndUpdate = origBallFindByIdAndUpdate;
    Prediction.find = origPredFind;
    await new Promise((resolve) => {
      wssServer.close(() => httpServer.close(resolve));
    });
  });

  it("rotates strike on odd runs, keeps strike on even runs, replaces batter on wicket, and swaps on over end", () => {
    const match = seedMatch("strike-1", 5);
    const inn = match.innings[0];
    const opener1 = inn.striker;
    const opener2 = inn.nonStriker;

    applyDeliveryToMatch(match, { runsOffBat: 1 });
    assert.equal(inn.striker, opener2);
    assert.equal(inn.nonStriker, opener1);

    applyDeliveryToMatch(match, { runsOffBat: 4 });
    assert.equal(inn.striker, opener2);
    assert.equal(inn.nonStriker, opener1);

    applyDeliveryToMatch(match, {
      runsOffBat: 0,
      isWicket: true,
      wicketKind: "bowled",
    });
    const thirdBatter = DEFAULT_TEAMS.teamA.players[2];
    assert.equal(inn.striker, thirdBatter);
    assert.equal(inn.nonStriker, opener1);

    applyDeliveryToMatch(match, { runsOffBat: 0 });
    applyDeliveryToMatch(match, { runsOffBat: 0 });
    applyDeliveryToMatch(match, { runsOffBat: 0 });
    assert.equal(inn.legalDeliveries, 6);
    assert.equal(inn.striker, opener1);
    assert.equal(inn.nonStriker, thirdBatter);
  });

  it("prevents Fans from recording or undoing deliveries and allows Admin scoring + undo + realtime broadcast", async () => {
    const match = seedMatch("admin-score-1", 2);

    const fanPost = await request(`/api/matches/${match.slug}/deliveries`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ runsOffBat: 4 }),
    });
    assert.equal(fanPost.status, 403);

    const fanUndo = await request(`/api/matches/${match.slug}/undo`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    assert.equal(fanUndo.status, 403);

    const { ws: c1 } = await connectWs(match.slug, 0);
    const { ws: c2 } = await connectWs(match.slug, 0);

    const c1Balls = [];
    const c2Balls = [];
    c1.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === "ball") c1Balls.push(m.seq);
    });
    c2.on("message", (raw) => {
      const m = JSON.parse(raw.toString());
      if (m.type === "ball") c2Balls.push(m.seq);
    });

    const d1 = await request(`/api/matches/${match.slug}/deliveries`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 6 }),
    });
    assert.equal(d1.status, 201);
    assert.equal(d1.data.ball.seq, 1);

    const d2 = await request(`/api/matches/${match.slug}/deliveries`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 0, extraType: "wide", extraRuns: 1 }),
    });
    assert.equal(d2.status, 201);
    assert.equal(d2.data.ball.seq, 2);
    assert.equal(d2.data.match.innings[0].runs, 7);
    assert.equal(d2.data.match.innings[0].legalDeliveries, 1);

    await new Promise((r) => setTimeout(r, 80));
    assert.deepEqual(c1Balls, [1, 2]);
    assert.deepEqual(c2Balls, [1, 2]);

    c2.close();

    const undoPromise = new Promise((r) => {
      c1.on("message", (raw) => {
        const m = JSON.parse(raw.toString());
        if (m.type === "undo") r(m);
      });
    });

    const d3 = await request(`/api/matches/${match.slug}/deliveries`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ runsOffBat: 4 }),
    });
    assert.equal(d3.data.ball.seq, 3);

    const undoRes = await request(`/api/matches/${match.slug}/undo`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    assert.equal(undoRes.status, 200);
    assert.equal(undoRes.data.undoneSeq, 3);
    assert.equal(undoRes.data.match.innings[0].runs, 7);
    assert.equal(undoRes.data.match.lastSeq, 2);

    const undoEvt = await undoPromise;
    assert.equal(undoEvt.undoneSeq, 3);

    const { ws: c2Reconnect, messages } = await connectWs(match.slug, 1);
    await new Promise((r) => setTimeout(r, 80));
    const replayed = messages.filter((m) => m.type === "ball");
    assert.deepEqual(
      replayed.map((b) => b.seq),
      [2]
    );

    c1.close();
    c2Reconnect.close();
  });
});
