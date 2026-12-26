import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { default: User, USER_ROLES } = await import("../src/models/User.js");
const { default: Match, MATCH_STATUS } = await import("../src/models/Match.js");
const { default: Ball } = await import("../src/models/Ball.js");
const { default: Prediction, PREDICTION_STATUS } = await import(
  "../src/models/Prediction.js"
);
const { signToken } = await import("../src/utils/jwt.js");
const {
  applyDeliveryToMatch,
  createInitialInnings,
  DEFAULT_TEAMS,
} = await import("../src/services/scoring.service.js");
const {
  calculatePredictionPoints,
  getBucketForRuns,
  scorePredictionsForOver,
} = await import("../src/services/prediction.service.js");

const usersById = new Map();
const matchesById = new Map();
let ballsList = [];
let predictionsList = [];
let predCounter = 1;
let ballCounter = 1;

const origUserFindById = User.findById.bind(User);
const origMatchFindById = Match.findById.bind(Match);
const origMatchFindOne = Match.findOne.bind(Match);
const origBallFind = Ball.find.bind(Ball);
const origPredFindOne = Prediction.findOne.bind(Prediction);
const origPredCreate = Prediction.create.bind(Prediction);
const origPredFind = Prediction.find.bind(Prediction);
const origPredFindOneAndUpdate = Prediction.findOneAndUpdate.bind(Prediction);

let server;
let baseUrl;
let fan1Token;
let fan2Token;
let fan3Token;
let adminToken;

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

function seedMatch(id = "m-pred-1", oversPerInnings = 5) {
  const doc = {
    _id: id,
    title: "IND vs AUS (Prediction Test)",
    format: "T20",
    oversPerInnings,
    teams: DEFAULT_TEAMS,
    status: MATCH_STATUS.LIVE,
    isSimulated: true,
    simulationActive: false,
    currentInnings: 1,
    innings: createInitialInnings(DEFAULT_TEAMS.teamA, DEFAULT_TEAMS.teamB),
    result: null,
    lastSeq: 0,
    save: async () => {
      matchesById.set(String(doc._id), doc);
      return doc;
    },
  };
  matchesById.set(id, doc);
  return doc;
}

function bowlBall(match, runsOffBat) {
  const { ballRecord } = applyDeliveryToMatch(match, {
    batsman: "V. Kohli",
    bowler: "M. Starc",
    runsOffBat,
  });
  const saved = { _id: `b-${ballCounter++}`, ...ballRecord };
  ballsList.push(saved);
  return saved;
}

describe("Fan Predictions & Live Leaderboard", () => {
  before(async () => {
    usersById.set("fan-1", { _id: "fan-1", name: "Alice", role: USER_ROLES.FAN });
    usersById.set("fan-2", { _id: "fan-2", name: "Bob", role: USER_ROLES.FAN });
    usersById.set("fan-3", { _id: "fan-3", name: "Charlie", role: USER_ROLES.FAN });
    usersById.set("admin-1", { _id: "admin-1", name: "Admin", role: USER_ROLES.ADMIN });

    fan1Token = signToken({ sub: "fan-1", role: USER_ROLES.FAN });
    fan2Token = signToken({ sub: "fan-2", role: USER_ROLES.FAN });
    fan3Token = signToken({ sub: "fan-3", role: USER_ROLES.FAN });
    adminToken = signToken({ sub: "admin-1", role: USER_ROLES.ADMIN });

    User.findById = async (id) => usersById.get(String(id)) || null;
    Match.findById = async (id) => matchesById.get(String(id)) || null;
    Match.findOne = async (query = {}) => {
      for (const m of matchesById.values()) {
        if (m.slug === query.slug || String(m._id) === String(query.slug)) {
          return m;
        }
      }
      return null;
    };

    Ball.find = (query = {}) => ({
      sort: async () =>
        ballsList
          .filter(
            (b) =>
              String(b.matchId) === String(query.matchId) &&
              (query.innings === undefined || b.innings === query.innings) &&
              (query.over === undefined || b.over === query.over)
          )
          .sort((a, b) => a.seq - b.seq),
    });

    Prediction.findOne = async (query = {}) => {
      return (
        predictionsList.find(
          (p) =>
            String(p.matchId) === String(query.matchId) &&
            String(p.userId) === String(query.userId) &&
            p.innings === query.innings &&
            p.over === query.over
        ) || null
      );
    };

    Prediction.create = async (doc) => {
      const duplicate = predictionsList.find(
        (p) =>
          String(p.matchId) === String(doc.matchId) &&
          String(p.userId) === String(doc.userId) &&
          p.innings === doc.innings &&
          p.over === doc.over
      );
      if (duplicate) {
        const err = new Error("Duplicate prediction");
        err.code = 11000;
        throw err;
      }
      const created = {
        _id: `pred-${predCounter++}`,
        status: PREDICTION_STATUS.PENDING,
        actualRuns: null,
        pointsAwarded: 0,
        scoredAt: null,
        ...doc,
      };
      predictionsList.push(created);
      return created;
    };

    Prediction.find = async (query = {}) => {
      return predictionsList.filter((p) => {
        if (query.matchId !== undefined && String(p.matchId) !== String(query.matchId))
          return false;
        if (query.userId !== undefined && String(p.userId) !== String(query.userId))
          return false;
        if (query.innings !== undefined && p.innings !== query.innings)
          return false;
        if (query.over !== undefined && p.over !== query.over) return false;
        if (query.status !== undefined && p.status !== query.status) return false;
        return true;
      });
    };

    Prediction.findOneAndUpdate = async (filter, update) => {
      const target = predictionsList.find(
        (p) => String(p._id) === String(filter._id) && p.status === filter.status
      );
      if (!target) return null;
      Object.assign(target, update.$set);
      return target;
    };

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    matchesById.clear();
    ballsList = [];
    predictionsList = [];
    predCounter = 1;
    ballCounter = 1;
  });

  after(async () => {
    User.findById = origUserFindById;
    Match.findById = origMatchFindById;
    Match.findOne = origMatchFindOne;
    Ball.find = origBallFind;
    Prediction.findOne = origPredFindOne;
    Prediction.create = origPredCreate;
    Prediction.find = origPredFind;
    Prediction.findOneAndUpdate = origPredFindOneAndUpdate;
    await new Promise((resolve) => server.close(resolve));
  });

  it("calculates exact (10), adjacent (3), and other (0) prediction points", () => {
    assert.equal(getBucketForRuns(4), "0-5");
    assert.equal(getBucketForRuns(8), "6-10");
    assert.equal(getBucketForRuns(14), "11+");

    assert.equal(calculatePredictionPoints("0-5", 4), 10);
    assert.equal(calculatePredictionPoints("6-10", 8), 10);
    assert.equal(calculatePredictionPoints("11+", 14), 10);

    assert.equal(calculatePredictionPoints("0-5", 7), 3);
    assert.equal(calculatePredictionPoints("6-10", 2), 3);
    assert.equal(calculatePredictionPoints("6-10", 12), 3);
    assert.equal(calculatePredictionPoints("11+", 9), 3);

    assert.equal(calculatePredictionPoints("0-5", 12), 0);
    assert.equal(calculatePredictionPoints("11+", 3), 0);
  });

  it("locks predictions once an over starts and rejects duplicate submissions", async () => {
    const match = seedMatch("m-lock", 5);

    // Before over 0 starts: Fan 1 predicts over 0 -> 201
    const first = await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ bucket: "6-10", over: 0 }),
    });
    assert.equal(first.status, 201);

    // Duplicate prediction for same fan & over -> 409
    const duplicate = await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ bucket: "0-5", over: 0 }),
    });
    assert.equal(duplicate.status, 409);

    // Admin cannot submit fan prediction -> 403
    const adminAttempt = await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ bucket: "0-5", over: 0 }),
    });
    assert.equal(adminAttempt.status, 403);

    // Bowl 1 ball in over 0 -> over 0 is now locked!
    bowlBall(match, 1);

    const lateAttempt = await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ bucket: "6-10", over: 0 }),
    });
    assert.equal(lateAttempt.status, 409);
    assert.match(lateAttempt.data.error, /locked/i);

    // Predicting next open over (over 1) succeeds -> 201
    const nextOverAttempt = await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ bucket: "11+", over: 1 }),
    });
    assert.equal(nextOverAttempt.status, 201);
  });

  it("scores predictions once after over completion, prevents duplicate scoring, and ranks leaderboard", async () => {
    const match = seedMatch("m-score", 5);

    // Fan 1 (Alice): 6-10, Fan 2 (Bob): 11+, Fan 3 (Charlie): 0-5
    await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ bucket: "6-10", over: 0 }),
    });
    await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ bucket: "11+", over: 0 }),
    });
    await request(`/api/matches/${match._id}/predictions`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fan3Token}` },
      body: JSON.stringify({ bucket: "0-5", over: 0 }),
    });

    // Bowl 6 balls totaling 12 runs (bucket "11+")
    for (let i = 0; i < 6; i++) {
      bowlBall(match, 2);
    }

    // Score over 0 -> Bob: 10, Alice: 3, Charlie: 0
    const score1 = await scorePredictionsForOver({
      matchId: match._id,
      innings: 1,
      over: 0,
    });
    assert.equal(score1.actualRuns, 12);
    assert.equal(score1.scoredCount, 3);

    // Duplicate scoring call -> scoredCount: 0
    const score2 = await scorePredictionsForOver({
      matchId: match._id,
      innings: 1,
      over: 0,
    });
    assert.equal(score2.scoredCount, 0);

    // Verify ranked leaderboard
    const lbRes = await request(`/api/matches/${match._id}/leaderboard`);
    assert.equal(lbRes.status, 200);
    assert.deepEqual(
      lbRes.data.leaderboard.map((entry) => ({
        rank: entry.rank,
        name: entry.name,
        totalPoints: entry.totalPoints,
      })),
      [
        { rank: 1, name: "Bob", totalPoints: 10 },
        { rank: 2, name: "Alice", totalPoints: 3 },
        { rank: 3, name: "Charlie", totalPoints: 0 },
      ]
    );
  });
});
