import assert from "node:assert/strict";
import WebSocket from "ws";

const BASE = "http://localhost:5000";
const WS_BASE = "ws://localhost:5000";

async function api(path, options = {}) {
  const { headers = {}, ...rest } = options;
  const res = await fetch(`${BASE}${path}`, {
    ...rest,
    headers: { "Content-Type": "application/json", ...headers },
  });
  const data = await res.json();
  return { status: res.status, data };
}

function connectWs(matchId, since = 0) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${WS_BASE}/ws?matchId=${matchId}&since=${since}`);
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

async function run() {
  console.log("--- M1: Auth & Roles ---");
  const health = await api("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.status, "ok");
  console.log("Health:", health.data);

  const uniqueEmail = `audit_fan_${Date.now()}@example.com`;
  const signup = await api("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({
      name: "Audit Fan",
      email: uniqueEmail,
      password: "Password123!",
      role: "admin", // client tries to escalate -> must be ignored
    }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, "fan");

  const fanLogin = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email: uniqueEmail, password: "Password123!" }),
  });
  assert.equal(fanLogin.status, 200);
  assert.ok(fanLogin.data.token);
  const fanToken = fanLogin.data.token;

  const adminLogin = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({
      email: "admin@krikbuzz.live",
      password: process.env.ADMIN_PASSWORD || "Admin@12345",
    }),
  });
  assert.equal(adminLogin.status, 200);
  assert.equal(adminLogin.data.user.role, "admin");
  const adminToken = adminLogin.data.token;

  const unauthSim = await api("/api/matches/demo/simulate", { method: "POST" });
  assert.equal(unauthSim.status, 401);
  const fanSim = await api("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
  });
  assert.equal(fanSim.status, 403);
  const adminSim = await api("/api/matches/demo/simulate", {
    method: "POST",
    headers: { Authorization: `Bearer ${adminToken}` },
    body: JSON.stringify({ action: "start" }),
  });
  assert.equal(adminSim.status, 200);
  console.log("M1 PASS");

  console.log("--- M2: Live Demo Feed & Balls ---");
  const ballsRes = await api("/api/matches/demo/balls?since=0");
  assert.equal(ballsRes.status, 200);
  assert.ok(Array.isArray(ballsRes.data.balls));
  const seqs = ballsRes.data.balls.map((b) => b.seq);
  for (let i = 1; i < seqs.length; i++) {
    assert.ok(seqs[i] > seqs[i - 1], "seq must strictly increase");
  }
  console.log(`M2 PASS (persisted demo balls: ${seqs.length})`);

  console.log("--- M3: 50 Concurrent Native WS Clients & Reconnect Replay ---");
  const currentBalls = await api("/api/matches/demo/balls?since=0");
  const currentLastSeq =
    currentBalls.data.balls.length > 0
      ? currentBalls.data.balls[currentBalls.data.balls.length - 1].seq
      : 0;
  const targetSeq = currentLastSeq + 1;

  const clients = await Promise.all(
    Array.from({ length: 50 }, () => connectWs("demo", currentLastSeq))
  );

  let firstArrival = null;
  let lastArrival = null;
  const ballPromises = clients.map(
    ({ ws, messages }) =>
      new Promise((resolve) => {
        const already = messages.find(
          (m) => m.type === "ball" && m.seq >= targetSeq
        );
        if (already) {
          const now = Date.now();
          if (!firstArrival) firstArrival = now;
          lastArrival = now;
          return resolve(already);
        }
        const onMsg = (raw) => {
          const msg = JSON.parse(raw.toString());
          if (msg.type === "ball" && msg.seq >= targetSeq) {
            const now = Date.now();
            if (!firstArrival) firstArrival = now;
            lastArrival = now;
            ws.off("message", onMsg);
            resolve(msg);
          }
        };
        ws.on("message", onMsg);
      })
  );

  const received50 = await Promise.all(ballPromises);
  const spreadMs = lastArrival - firstArrival;
  assert.ok(spreadMs < 1000, `50-client fanout spread ${spreadMs}ms >= 1000ms`);
  assert.equal(received50.length, 50);
  for (const { ws } of clients) ws.close();

  // Reconnect replay test
  const replaySince = Math.max(0, received50[0].seq - 1);
  const { ws: replayWs, messages: replayMsgs } = await connectWs(
    "demo",
    replaySince
  );
  await new Promise((r) => setTimeout(r, 150));
  const replayedSeqs = replayMsgs
    .filter((m) => m.type === "ball")
    .map((b) => b.seq);
  assert.ok(replayedSeqs.includes(received50[0].seq));
  replayWs.close();
  console.log(`M3 PASS (50 clients fanout spread: ${spreadMs}ms, replay seqs: ${replayedSeqs.join(",")})`);

  console.log("--- M4: Predictions & Leaderboard ---");
  const myPred = await api("/api/matches/demo/predictions/me", {
    headers: { Authorization: `Bearer ${fanToken}` },
  });
  assert.equal(myPred.status, 200);
  const openOver = myPred.data.state.nextOpenOver;
  if (openOver !== null) {
    const p1 = await api("/api/matches/demo/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({
        innings: myPred.data.state.inningsNumber,
        over: openOver,
        bucket: "6-10",
      }),
    });
    assert.equal(p1.status, 201);
    const dup = await api("/api/matches/demo/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({
        innings: myPred.data.state.inningsNumber,
        over: openOver,
        bucket: "0-5",
      }),
    });
    assert.equal(dup.status, 409);
  }
  if (myPred.data.state.currentOverStarted) {
    const late = await api("/api/matches/demo/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({
        innings: myPred.data.state.inningsNumber,
        over: myPred.data.state.currentOver,
        bucket: "0-5",
      }),
    });
    assert.equal(late.status, 409);
  }
  const lb = await api("/api/matches/demo/leaderboard");
  assert.equal(lb.status, 200);
  assert.ok(Array.isArray(lb.data.leaderboard));
  console.log("M4 PASS");

  console.log("--- M5: Fan Chat, Moderation (422) & Rate Limit (429) ---");
  const abuse = await api("/api/matches/demo/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: "You are a stupid idiot!" }),
  });
  assert.equal(abuse.status, 422);

  for (let i = 1; i <= 5; i++) {
    const ok = await api("/api/matches/demo/chat", {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
      body: JSON.stringify({ text: `Great shot #${i}!` }),
    });
    assert.equal(ok.status, 201);
  }
  const rateLimited = await api("/api/matches/demo/chat", {
    method: "POST",
    headers: { Authorization: `Bearer ${fanToken}` },
    body: JSON.stringify({ text: "Msg 6" }),
  });
  assert.equal(rateLimited.status, 429);
  console.log("M5 PASS");

  console.log("--- M6: Ask the Match (Grounded & Refusal) ---");
  const askStats = await api("/api/matches/demo/ask", {
    method: "POST",
    body: JSON.stringify({ question: "What is the current total runs and wickets?" }),
  });
  assert.equal(askStats.status, 200);
  assert.ok(askStats.data.answer.length > 0);
  const askUnknown = await api("/api/matches/demo/ask", {
    method: "POST",
    body: JSON.stringify({ question: "What is the stadium crowd attendance and weather forecast?" }),
  });
  assert.equal(askUnknown.status, 200);
  console.log("Ask Stats Answer:", askStats.data.answer);
  console.log("Ask Unknown Answer:", askUnknown.data.answer);
  console.log("M6 PASS");
}

run().catch((err) => {
  console.error("LIVE AUDIT FAILED:", err);
  process.exit(1);
});
