import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { default: User, USER_ROLES } = await import("../src/models/User.js");
const { default: Match } = await import("../src/models/Match.js");
const { default: Ball } = await import("../src/models/Ball.js");
const { signToken } = await import("../src/utils/jwt.js");
const { stopSimulation, isSimulationRunning } = await import(
  "../src/services/simulator.service.js"
);

const usersById = new Map();
const matchesById = new Map();
let ballsList = [];
let matchCounter = 1;
let ballCounter = 1;

const origUserFindById = User.findById.bind(User);
const origMatchCreate = Match.create.bind(Match);
const origMatchFind = Match.find.bind(Match);
const origMatchFindById = Match.findById.bind(Match);
const origMatchFindOne = Match.findOne.bind(Match);
const origBallCreate = Ball.create.bind(Ball);
const origBallFind = Ball.find.bind(Ball);
const origBallFindOne = Ball.findOne.bind(Ball);

let server;
let baseUrl;
let adminToken;
let fanToken;

function wrapMatchDoc(doc) {
  doc.save = async () => {
    matchesById.set(String(doc._id), doc);
    return doc;
  };
  return doc;
}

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

describe("Match Management & Simulator API", () => {
  before(async () => {
    usersById.set("u-admin", {
      _id: "u-admin",
      name: "Admin User",
      email: "admin@krikbuzz.live",
      role: USER_ROLES.ADMIN,
    });
    usersById.set("u-fan", {
      _id: "u-fan",
      name: "Fan User",
      email: "fan@krikbuzz.live",
      role: USER_ROLES.FAN,
    });

    adminToken = signToken({ sub: "u-admin", role: USER_ROLES.ADMIN });
    fanToken = signToken({ sub: "u-fan", role: USER_ROLES.FAN });

    User.findById = async (id) => usersById.get(String(id)) || null;

    Match.create = async (doc) => {
      const created = wrapMatchDoc({
        _id: `match-${matchCounter++}`,
        createdAt: new Date(),
        ...doc,
      });
      matchesById.set(created._id, created);
      return created;
    };

    Match.find = (filter = {}) => ({
      sort: async () => {
        const all = Array.from(matchesById.values());
        return filter.status
          ? all.filter((m) => m.status === filter.status)
          : all;
      },
    });

    Match.findById = async (id) => matchesById.get(String(id)) || null;
    Match.findOne = async (query = {}) => {
      for (const m of matchesById.values()) {
        if (m.slug === query.slug || String(m._id) === String(query.slug)) {
          return m;
        }
      }
      return null;
    };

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
        let filtered = ballsList.filter(
          (b) => String(b.matchId) === String(query.matchId)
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

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  beforeEach(async () => {
    for (const id of matchesById.keys()) {
      if (isSimulationRunning(id)) {
        await stopSimulation(id);
      }
    }
    matchesById.clear();
    ballsList = [];
    matchCounter = 1;
    ballCounter = 1;
  });

  after(async () => {
    for (const id of matchesById.keys()) {
      if (isSimulationRunning(id)) {
        await stopSimulation(id);
      }
    }
    User.findById = origUserFindById;
    Match.create = origMatchCreate;
    Match.find = origMatchFind;
    Match.findById = origMatchFindById;
    Match.findOne = origMatchFindOne;
    Ball.create = origBallCreate;
    Ball.find = origBallFind;
    Ball.findOne = origBallFindOne;
    await new Promise((resolve) => server.close(resolve));
  });

  it("restricts match creation and simulation to Admin users only", async () => {
    const unauthCreate = await request("/api/matches", { method: "POST" });
    assert.equal(unauthCreate.status, 401);

    const fanCreate = await request("/api/matches", {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ oversPerInnings: 2 }),
    });
    assert.equal(fanCreate.status, 403);

    const adminCreate = await request("/api/matches", {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ oversPerInnings: 2 }),
    });
    assert.equal(adminCreate.status, 201);
    const matchId = adminCreate.data.match._id;

    const fanSim = await request(`/api/matches/${matchId}/simulate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ action: "step" }),
    });
    assert.equal(fanSim.status, 403);
  });

  it("generates deliveries with unique increasing seq and prevents duplicate timers", async () => {
    const createRes = await request("/api/matches", {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ oversPerInnings: 2 }),
    });
    const matchId = createRes.data.match._id;

    // Step 3 deliveries
    for (let expectedSeq = 1; expectedSeq <= 3; expectedSeq++) {
      const stepRes = await request(`/api/matches/${matchId}/simulate`, {
        method: "POST",
        headers: { Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ action: "step" }),
      });
      assert.equal(stepRes.status, 200);
      assert.equal(stepRes.data.ball.seq, expectedSeq);
      assert.equal(stepRes.data.match.status, "live");
    }

    // Start simulation twice -> second call is idempotent
    const start1 = await request(`/api/matches/${matchId}/simulate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: "start" }),
    });
    assert.equal(start1.status, 200);
    assert.equal(start1.data.alreadyRunning, false);

    const start2 = await request(`/api/matches/${matchId}/simulate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: "start" }),
    });
    assert.equal(start2.status, 200);
    assert.equal(start2.data.alreadyRunning, true);

    // Stop simulation cleanly
    const stopRes = await request(`/api/matches/${matchId}/simulate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({ action: "stop" }),
    });
    assert.equal(stopRes.status, 200);
    assert.equal(isSimulationRunning(matchId), false);
  });
});
