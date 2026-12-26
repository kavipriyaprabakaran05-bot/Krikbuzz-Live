import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { default: User, USER_ROLES } = await import("../src/models/User.js");
const { default: Match } = await import("../src/models/Match.js");
const { default: Ball } = await import("../src/models/Ball.js");
const { default: Prediction } = await import("../src/models/Prediction.js");
const { default: ChatMessage } = await import("../src/models/ChatMessage.js");
const { hashPassword } = await import("../src/utils/password.js");

const usersById = new Map();
const matchesById = new Map();
let matchCounter = 1;

const origUserFindOne = User.findOne.bind(User);
const origUserFindById = User.findById.bind(User);
const origUserCount = User.countDocuments.bind(User);
const origMatchCreate = Match.create.bind(Match);
const origMatchFind = Match.find.bind(Match);
const origMatchFindById = Match.findById.bind(Match);
const origMatchFindOne = Match.findOne.bind(Match);
const origMatchFindByIdAndDelete = Match.findByIdAndDelete.bind(Match);
const origMatchCount = Match.countDocuments.bind(Match);
const origBallFind = Ball.find.bind(Ball);
const origBallDeleteMany = Ball.deleteMany.bind(Ball);
const origPredDeleteMany = Prediction.deleteMany.bind(Prediction);
const origChatDeleteMany = ChatMessage.deleteMany.bind(ChatMessage);

let server;
let baseUrl;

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

describe("Phase 1: Admin Auth, Dashboard Stats & Match CRUD", () => {
  before(async () => {
    const adminHash = await hashPassword("adminPass123");
    const fanHash = await hashPassword("fanPass123");

    usersById.set("u-admin", {
      _id: "u-admin",
      name: "Admin Chief",
      email: "admin@krikbuzz.live",
      passwordHash: adminHash,
      role: USER_ROLES.ADMIN,
    });
    usersById.set("u-fan", {
      _id: "u-fan",
      name: "Regular Fan",
      email: "fan@krikbuzz.live",
      passwordHash: fanHash,
      role: USER_ROLES.FAN,
    });

    User.findOne = async ({ email }) => {
      for (const u of usersById.values()) {
        if (u.email === email) return u;
      }
      return null;
    };
    User.findById = async (id) => usersById.get(String(id)) || null;
    User.countDocuments = async () => usersById.size;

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
    Match.findByIdAndDelete = async (id) => {
      const existing = matchesById.get(String(id)) || null;
      matchesById.delete(String(id));
      return existing;
    };
    Match.countDocuments = async (filter = {}) => {
      const all = Array.from(matchesById.values());
      return filter.status
        ? all.filter((m) => m.status === filter.status).length
        : all.length;
    };

    Ball.find = () => ({ sort: async () => [] });
    Ball.deleteMany = async () => ({ deletedCount: 0 });
    Prediction.deleteMany = async () => ({ deletedCount: 0 });
    ChatMessage.deleteMany = async () => ({ deletedCount: 0 });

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
    matchCounter = 1;
  });

  after(async () => {
    User.findOne = origUserFindOne;
    User.findById = origUserFindById;
    User.countDocuments = origUserCount;
    Match.create = origMatchCreate;
    Match.find = origMatchFind;
    Match.findById = origMatchFindById;
    Match.findOne = origMatchFindOne;
    Match.findByIdAndDelete = origMatchFindByIdAndDelete;
    Match.countDocuments = origMatchCount;
    Ball.find = origBallFind;
    Ball.deleteMany = origBallDeleteMany;
    Prediction.deleteMany = origPredDeleteMany;
    ChatMessage.deleteMany = origChatDeleteMany;
    await new Promise((resolve) => server.close(resolve));
  });

  it("enforces server-side Admin role on POST /api/admin/login and /api/admin/stats", async () => {
    const fanAttempt = await request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        email: "fan@krikbuzz.live",
        password: "fanPass123",
      }),
    });
    assert.equal(fanAttempt.status, 403);

    const badPass = await request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        email: "admin@krikbuzz.live",
        password: "wrong",
      }),
    });
    assert.equal(badPass.status, 401);

    const adminLogin = await request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        email: "admin@krikbuzz.live",
        password: "adminPass123",
      }),
    });
    assert.equal(adminLogin.status, 200);
    assert.ok(adminLogin.data.token);
    assert.equal(adminLogin.data.user.role, USER_ROLES.ADMIN);

    const unauthStats = await request("/api/admin/stats");
    assert.equal(unauthStats.status, 401);

    const statsRes = await request("/api/admin/stats", {
      headers: { Authorization: `Bearer ${adminLogin.data.token}` },
    });
    assert.equal(statsRes.status, 200);
    assert.equal(statsRes.data.stats.totalUsers, 2);
  });

  it("creates, lists, reads, updates, changes status, and deletes a match", async () => {
    const loginRes = await request("/api/admin/login", {
      method: "POST",
      body: JSON.stringify({
        email: "admin@krikbuzz.live",
        password: "adminPass123",
      }),
    });
    const token = loginRes.data.token;

    const createRes = await request("/api/matches", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        title: "India vs England - 1st Test",
        format: "Test",
        venue: "Lord's, London",
        matchDate: "2026-07-10T10:00:00.000Z",
        oversPerInnings: 90,
        teamA: {
          name: "India",
          shortName: "IND",
          players: ["R. Sharma", "Y. Jaiswal", "V. Kohli"],
        },
        teamB: {
          name: "England",
          shortName: "ENG",
          players: ["B. Stokes", "J. Root", "H. Brook"],
        },
        toss: {
          winner: "IND",
          decision: "bowl",
        },
      }),
    });

    assert.equal(createRes.status, 201);
    const matchId = createRes.data.match._id;
    assert.equal(createRes.data.match.venue, "Lord's, London");
    assert.equal(createRes.data.match.format, "Test");
    // IND won toss and chose bowl -> ENG bats 1st
    assert.equal(createRes.data.match.innings[0].battingTeam, "ENG");

    const listRes = await request("/api/matches");
    assert.equal(listRes.status, 200);
    assert.equal(listRes.data.matches.length, 1);

    const getRes = await request(`/api/matches/${matchId}`);
    assert.equal(getRes.status, 200);
    assert.equal(getRes.data.match.title, "India vs England - 1st Test");

    const updateRes = await request(`/api/matches/${matchId}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ venue: "The Oval, London" }),
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.match.venue, "The Oval, London");

    const statusRes = await request(`/api/matches/${matchId}/status`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify({ status: "live" }),
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.match.status, "live");

    const deleteRes = await request(`/api/matches/${matchId}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    assert.equal(deleteRes.status, 200);

    const afterDelete = await request(`/api/matches/${matchId}`);
    assert.equal(afterDelete.status, 404);
  });
});
