# Krikbuzz Live – 20-Minute Technical Walkthrough Cheat Sheet

Use this guide to walk an evaluator through the actual files, functions, and architecture in your codebase.

---

## 1. How a Reconnecting Fan Gets Missed Balls (Zero Gaps, Zero Duplicates)

**Files & Functions**:
- Client: `createMatchSocket()` in `frontend/src/services/socket.js`, `mergeBalls()` in `frontend/src/services/ballBuffer.js`, `MatchDetailPage.jsx` (`lastSeqRef`)
- Server: `createSocketServer()` & `broadcastToMatch()` in `backend/src/services/socket.service.js`, `Ball` model in `backend/src/models/Ball.js`

**Exact 4-Step Flow**:
1. **Track `lastSeq` on the client**: Every incoming `type: "ball"` frame is merged via `mergeBalls(prev, [ball])` (which deduplicates by `seq` and sorts ascending) and updates `lastSeqRef.current`. On drop, `createMatchSocket()` reconnects to `/ws?matchId=demo&since=<lastSeq>`.
2. **Step 1 — Buffer live balls during reconnect**: In `createSocketServer()`, as soon as a socket connects, it joins `rooms.get(matchKey)` with `clientStates.set(ws, { matchKey, buffering: true, buffer: [] })`. Any live ball emitted by `broadcastToMatch()` while `state.buffering === true` is pushed into `state.buffer` instead of being sent out of order or lost.
3. **Step 2 — Replay missed balls from MongoDB**: The server queries `Ball.find({ matchId: { $in: matchIdCandidates }, seq: { $gt: since } }).sort({ seq: 1 })` and sends `{ type: "sync", match }` followed by each missed ball (`type: "ball"`), tracking `lastReplayedSeq`.
4. **Steps 3 & 4 — Flush & switch to live**: The server sorts `state.buffer` by `seq`, sends only frames where `bufferedBall.seq > lastReplayedSeq` (deduplicated with `seenSeq`), clears `state.buffer`, and sets `state.buffering = false` for direct live broadcasts.

---

## 2. How We Stop the AI from Inventing Stats

**Files & Functions**:
- `buildPlayerStatsFromBalls()`, `buildMatchContext()`, `answerMatchQuestion()`, `generateBallAiCommentary()`, and `generateInningsSummary()` in `backend/src/services/ai.service.js`
- `askMatch()` in `backend/src/controllers/ai.controller.js`

**Grounding & Anti-Hallucination Design**:
1. **Deterministic Aggregation First**: `askMatch()` loads the `Match` and all persisted `Ball` documents from MongoDB (`Ball.find({ matchId }).sort({ seq: 1 })`). `buildPlayerStatsFromBalls()` computes exact `battingStats` (`runs`, `ballsFaced`, `fours`, `sixes`, `dismissed`) and `bowlingStats` (`legalBalls`, `runsConceded`, `wickets`, `wides`, `noBalls`) in Node.js.
2. **Context-Only JSON Snapshot**: `buildMatchContext()` packages `totalRuns`, `wickets`, `overs`, `runRate`, `extras`, `topScorer`, `leadingWicketTaker`, `lastOverRuns`, and `recentDeliveries`, and passes **only** that JSON to `gemini-3.5-flash-lite`.
3. **Explicit Refusal Rule**: The prompt instructs Gemini to never invent numbers or external facts and to reply `"That information is not available in the current match data."` when the context does not contain the answer.
4. **Non-Blocking Commentary**: `scheduleAsyncAiCommentary(savedBall)` runs fire-and-forget *after* `Ball.create()` and `broadcastToMatch()` emit `{ type: "ball" }`, then broadcasts `{ type: "commentary", matchId, seq, commentary }` when ready (with `buildFallbackCommentary()` if Gemini fails or times out at `8000ms`).

---

## 3. What Breaks First at 100,000 Fans (and How to Scale It)

1. **Single-Process WebSocket Fan-Out**:
   - *Bottleneck*: `rooms` in `socket.service.js` is an in-memory `Map` on one Node process. At 100,000 concurrent sockets, a single Node event loop saturates CPU/memory on `JSON.stringify` + `ws.send`.
   - *Fix*: Run multiple stateless WS edge nodes behind a load balancer and fan out `ball` / `chat` / `leaderboard` events through **Redis Pub/Sub** (or NATS/Kafka) so each node only pushes to its local subset of sockets.
2. **MongoDB Atlas Reconnect Stampede**:
   - *Bottleneck*: If 100,000 fans reconnect simultaneously after a brief blip, `Ball.find({ seq: { $gt: since } })` hits MongoDB Atlas 100,000 times.
   - *Fix*: Cache the match's ball list / recent deliveries in **Redis** (e.g., Redis Sorted Set keyed by `seq`) so reconnect replays serve from memory instead of hitting MongoDB, and add a short-TTL cache for `GET /api/matches/:id/leaderboard`.
3. **LLM Rate Limits & Latency**:
   - *Bottleneck*: Calling Gemini on every ball, every chat message, and every `/ask` request under 100k users will hit Gemini API RPM/TPM quotas (`429`).
   - *Fix*: Queue commentary & moderation through a background worker/rate-budgeted queue (e.g., BullMQ), cache identical `/ask` questions per `(matchId, lastSeq, normalizedQuestion)` in Redis, and keep deterministic fallback commentary/moderation ready.

---

## 4. Exact Cricket Math Rule (Legal Deliveries vs. Extras)

**Files & Functions**:
- `applyDeliveryToMatch()`, `formatOvers()`, `calculateRunRate()`, and `calculateRequiredRunRate()` in `backend/src/services/scoring.service.js`

**Core Rule**:
- **6 legal deliveries = 1 over**: `over = Math.floor(legalDeliveries / 6)`, `ballInOver = (legalDeliveries % 6) + 1`, and `formatOvers(legalDeliveries)` returns `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`.
- **Wides & No-Balls (`isLegal = false`)**: When `extraType` is `"wide"` or `"noball"`, `totalRuns = runsOffBat + extraRuns` is added to `innings.runs` and `innings.extras`, **but `innings.legalDeliveries` is NOT incremented**. Therefore, the over and `ballInOver` do not advance until a legal ball is bowled.
- **Strike Rotation**: Odd `runsOffBat` (`1, 3, 5`) swaps `striker` and `nonStriker`; the 6th legal delivery of an over also swaps `striker` and `nonStriker` at over completion.
