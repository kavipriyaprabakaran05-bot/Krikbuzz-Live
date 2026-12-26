import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(new URL("../backend/package.json", import.meta.url));
const WebSocket = require("ws");

const rawTarget = (process.argv[2] || "http://localhost:5000").replace(/\/+$/, "");
const wsBase = rawTarget
  .replace(/^http:\/\//i, "ws://")
  .replace(/^https:\/\//i, "wss://");

async function api(path, options = {}) {
  const { headers = {}, ...rest } = options;
  const res = await fetch(`${rawTarget}${path}`, {
    ...rest,
    headers: { "Content-Type": "application/json", ...headers },
  });
  const data = await res.json();
  return { status: res.status, data };
}

function connectWs(matchId, since = 0) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${wsBase}/ws?matchId=${matchId}&since=${since}`);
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
  console.log(`Verifying Krikbuzz Live at: ${rawTarget}`);

  // 1. Health check
  const health = await api("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.data.status, "ok");
  console.log("[PASS] GET /api/health ->", health.data);

  // 2. Signup & Login contract
  const email = `live_verify_${Date.now()}@example.com`;
  const signup = await api("/api/auth/signup", {
    method: "POST",
    body: JSON.stringify({
      name: "Live Verifier",
      email,
      password: "Password123!",
      role: "admin",
    }),
  });
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, "fan");

  const login = await api("/api/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password: "Password123!" }),
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.token);
  assert.equal(login.data.user.role, "fan");
  console.log("[PASS] POST /api/auth/signup & /login -> { token, user } (role: fan)");

  // 3. 50 concurrent WebSocket clients receiving live ball in < 1s
  const ballsRes = await api("/api/matches/demo/balls?since=0");
  assert.equal(ballsRes.status, 200);
  const existing = ballsRes.data.balls || [];
  const currentLastSeq =
    existing.length > 0 ? existing[existing.length - 1].seq : 0;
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

  const received = await Promise.all(ballPromises);
  const spreadMs = lastArrival - firstArrival;
  assert.equal(received.length, 50);
  assert.ok(spreadMs < 1000, `50-client spread ${spreadMs}ms >= 1000ms`);
  for (const { ws } of clients) ws.close();
  console.log(`[PASS] 50 concurrent WS clients received seq #${received[0].seq} (spread: ${spreadMs}ms < 1000ms)`);

  // 4. Reconnect replay without duplicates
  const replaySince = Math.max(0, received[0].seq - 1);
  const { ws: replayWs, messages: replayMsgs } = await connectWs("demo", replaySince);
  await new Promise((r) => setTimeout(r, 150));
  const replayedSeqs = replayMsgs
    .filter((m) => m.type === "ball")
    .map((b) => b.seq);
  const uniqueSeqs = new Set(replayedSeqs);
  assert.equal(replayedSeqs.length, uniqueSeqs.size, "Duplicate seq in replay");
  assert.ok(replayedSeqs.includes(received[0].seq), "Missed ball not replayed");
  for (let i = 1; i < replayedSeqs.length; i++) {
    assert.ok(replayedSeqs[i] > replayedSeqs[i - 1], "Replay not ascending");
  }
  replayWs.close();
  console.log(`[PASS] Reconnect replay (since=${replaySince}) -> seqs [${replayedSeqs.join(", ")}]`);
}

run().catch((err) => {
  console.error("[FAIL]", err);
  process.exit(1);
});
