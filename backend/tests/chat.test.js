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
const { default: ChatMessage } = await import("../src/models/ChatMessage.js");
const { signToken } = await import("../src/utils/jwt.js");
const { createInitialInnings, DEFAULT_TEAMS } = await import(
  "../src/services/scoring.service.js"
);
const { createSocketServer } = await import("../src/services/socket.service.js");
const { resetChatRateLimits } = await import(
  "../src/middleware/rateLimit.middleware.js"
);
const { setModeratorForTests } = await import(
  "../src/services/moderation.service.js"
);

const usersById = new Map();
const matchesById = new Map();
let chatMessagesList = [];
let msgCounter = 1;

const origUserFindById = User.findById.bind(User);
const origMatchFindById = Match.findById.bind(Match);
const origMatchFindOne = Match.findOne.bind(Match);
const origBallFind = Ball.find.bind(Ball);
const origChatCreate = ChatMessage.create.bind(ChatMessage);
const origChatFind = ChatMessage.find.bind(ChatMessage);

let httpServer;
let wssServer;
let baseUrl;
let wsBaseUrl;
let fan1Token;
let fan2Token;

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

function seedMatch(id) {
  const doc = {
    _id: id,
    slug: id,
    title: `Match ${id}`,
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

describe("M5: Real-Time Fan Chat & AI Moderation", () => {
  before(async () => {
    usersById.set("chat-fan-1", {
      _id: "chat-fan-1",
      name: "Priya",
      role: USER_ROLES.FAN,
    });
    usersById.set("chat-fan-2", {
      _id: "chat-fan-2",
      name: "Arjun",
      role: USER_ROLES.FAN,
    });

    fan1Token = signToken({ sub: "chat-fan-1", role: USER_ROLES.FAN });
    fan2Token = signToken({ sub: "chat-fan-2", role: USER_ROLES.FAN });

    User.findById = async (id) => usersById.get(String(id)) || null;
    Match.findById = async (id) => matchesById.get(String(id)) || null;
    Match.findOne = async (query = {}) =>
      matchesById.get(String(query.slug || "")) || null;
    Ball.find = () => ({ sort: async () => [] });

    ChatMessage.create = async (doc) => {
      const created = {
        _id: `msg-${msgCounter++}`,
        createdAt: new Date(),
        ...doc,
      };
      chatMessagesList.push(created);
      return created;
    };

    ChatMessage.find = (query = {}) => ({
      sort: async () =>
        chatMessagesList
          .filter(
            (m) =>
              String(m.matchId) === String(query.matchId) &&
              (!query.moderationStatus ||
                m.moderationStatus === query.moderationStatus)
          )
          .sort((a, b) => a.createdAt - b.createdAt),
    });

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
    chatMessagesList = [];
    msgCounter = 1;
    resetChatRateLimits();
    setModeratorForTests(null);
  });

  after(async () => {
    setModeratorForTests(null);
    User.findById = origUserFindById;
    Match.findById = origMatchFindById;
    Match.findOne = origMatchFindOne;
    Ball.find = origBallFind;
    ChatMessage.create = origChatCreate;
    ChatMessage.find = origChatFind;
    await new Promise((resolve) => {
      wssServer.close(() => httpServer.close(resolve));
    });
  });

  it("allows authenticated users to send valid messages, saves and broadcasts them", async () => {
    seedMatch("chat-m1");

    const unauth = await request("/api/matches/chat-m1/chat", {
      method: "POST",
      body: JSON.stringify({ text: "Hello!" }),
    });
    assert.equal(unauth.status, 401);

    const ws = await connectWs("chat-m1");

    const receivedPromise = new Promise((resolve) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "chat") resolve(msg);
      });
    });

    const postRes = await request("/api/matches/chat-m1/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ text: "What a cover drive!" }),
    });

    assert.equal(postRes.status, 201);
    assert.equal(postRes.data.chatMessage.text, "What a cover drive!");

    const broadcastMsg = await receivedPromise;
    assert.equal(broadcastMsg.type, "chat");
    assert.equal(broadcastMsg.matchId, "chat-m1");
    assert.equal(broadcastMsg.text, "What a cover drive!");

    ws.close();
  });

  it("rejects abusive messages with 422 without saving or broadcasting", async () => {
    seedMatch("chat-m2");

    setModeratorForTests(async (text) => {
      if (text.includes("abusive")) {
        return {
          approved: false,
          reason: "Abusive language detected",
          provider: "custom",
        };
      }
      return { approved: true, reason: null, provider: "custom" };
    });

    const ws = await connectWs("chat-m2");
    let receivedBroadcast = false;
    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "chat") receivedBroadcast = true;
    });

    const res = await request("/api/matches/chat-m2/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ text: "You are an abusive idiot" }),
    });

    assert.equal(res.status, 422);
    assert.equal(chatMessagesList.length, 0);

    await new Promise((resolve) => setTimeout(resolve, 80));
    assert.equal(receivedBroadcast, false);

    ws.close();
  });

  it("enforces rate limit of 5 messages per 10 seconds per user", async () => {
    seedMatch("chat-m3");

    for (let i = 1; i <= 5; i++) {
      const res = await request("/api/matches/chat-m3/chat", {
        method: "POST",
        headers: { Authorization: `Bearer ${fan1Token}` },
        body: JSON.stringify({ text: `Cheer #${i}` }),
      });
      assert.equal(res.status, 201);
    }

    const sixth = await request("/api/matches/chat-m3/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ text: "Cheer #6" }),
    });
    assert.equal(sixth.status, 429);

    const otherUser = await request("/api/matches/chat-m3/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fan2Token}` },
      body: JSON.stringify({ text: "Go team!" }),
    });
    assert.equal(otherUser.status, 201);
  });

  it("isolates chat rooms and history between different matches", async () => {
    seedMatch("match-A");
    seedMatch("match-B");

    const wsA = await connectWs("match-A");
    const wsB = await connectWs("match-B");

    const aMsgs = [];
    const bMsgs = [];
    wsA.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "chat") aMsgs.push(msg);
    });
    wsB.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "chat") bMsgs.push(msg);
    });

    await request("/api/matches/match-A/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fan1Token}` },
      body: JSON.stringify({ text: "Message only for Match A" }),
    });

    await new Promise((resolve) => setTimeout(resolve, 80));

    assert.equal(aMsgs.length, 1);
    assert.equal(bMsgs.length, 0);

    wsA.close();
    wsB.close();
  });
});
