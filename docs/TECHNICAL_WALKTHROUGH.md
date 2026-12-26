# Krikbuzz Live – 20-Minute Technical Walkthrough Guide

This guide walks through the architecture, core modules, and key engineering decisions behind **Krikbuzz Live** in a structured 20-minute presentation format.

---

## 0:00 – 3:00 | System Architecture & Monorepo Layout

- **Separation of Concerns**: `frontend/` (React + Vite + Tailwind CSS) and `backend/` (Express + Mongoose + Socket.IO) are cleanly separated for independent deployment on **Vercel** and **Render**.
- **Security Boundary**: All secrets (`JWT_SECRET`, `MONGODB_URI`, `GEMINI_API_KEY`) live exclusively in `backend/.env`. The frontend only receives `VITE_API_BASE_URL` and `VITE_SOCKET_URL`.
- **Health Check**: `GET /api/health` returns `{"status":"ok"}` for Render health probes and frontend connectivity checks.

---

## 3:00 – 6:00 | Authentication & Role-Based Access Control (Module 1)

- **User Model** (`backend/src/models/User.js`): Stores `name`, `email` (unique, lowercased), `passwordHash` (bcrypt via `bcryptjs`), and `role` (`"Fan"` or `"Admin"`).
- **Public Signup Safety** (`backend/src/controllers/auth.controller.js`): `POST /api/auth/signup` validates inputs, rejects duplicate emails with `409 Conflict`, and **always forces `role: "Fan"`** regardless of client payload.
- **JWT Middleware** (`backend/src/middleware/auth.middleware.js`): `authenticate` verifies `Authorization: Bearer <token>` and attaches `req.user`; `authorizeRoles(...roles)` returns `403 Forbidden` when a `Fan` attempts an `Admin`-only action.

---

## 6:00 – 10:00 | Cricket Scoring Engine & 3-Second Simulator (Module 2)

- **Models**: `Match` (`upcoming`, `live`, `completed`, 2 innings state, `lastSeq`) and `Ball` (unique compound index `{ matchId: 1, seq: 1 }`).
- **Standard Cricket Rules** (`backend/src/services/scoring.service.js`):
  - `6` legal deliveries = `1` over (`formatOvers(legalDeliveries)` -> `"1.0"`).
  - **Wides & No-Balls** (`isLegal: false`): Add extra runs + any bat runs to `innings.runs` and `innings.extras`, without incrementing `legalDeliveries`.
  - **Wickets & Boundaries**: Tracked independently from extras; innings transitions at 10 wickets, max overs, or target chase.
- **Idempotent Simulator** (`backend/src/services/simulator.service.js`):
  - `POST /api/matches/:id/simulate` (Admin-only) uses an in-memory timer registry (`activeTimers`) and single-flight lock (`inFlightMatches`), syncing `lastSeq` against MongoDB `Ball.findOne().sort({ seq: -1 })` so restarts or repeated calls never duplicate deliveries.

---

## 10:00 – 14:00 | Real-Time WebSocket `/ws` & Reconnect Replay (Module 3)

- **Contract** (`backend/src/services/socket.service.js`): Socket.IO is mounted at `path: "/ws"` and accepts `/ws?matchId=:id&since=:seq`.
- **Persist-Before-Broadcast**: Every delivery is saved to MongoDB (`Ball.create` + `match.save`) **before** `match:ball` is emitted to room `match:${matchId}`.
- **Zero-Duplicate Reconnect**:
  - The frontend (`frontend/src/services/socket.js`) tracks `lastSeqRef.current` and sends `since` on every `reconnect_attempt`.
  - The server replays `{ matchId, seq: { $gt: since } }` in ascending order via `match:sync` (and `GET /api/matches/:id/balls?since=:seq` for REST).
  - `mergeBalls()` (`frontend/src/services/ballBuffer.js`) deduplicates by `seq` so overlapping replay and live events never corrupt the scoreboard.

---

## 14:00 – 17:00 | Fan Predictions, Leaderboard & AI-Moderated Chat (Modules 4 & 5)

- **Predictions** (`backend/src/services/prediction.service.js`):
  - Buckets: `0-5`, `6-10`, `11+`. Exact = `10` pts, adjacent = `3` pts, other = `0` pts.
  - Compound unique index `{ matchId, userId, innings, over }` enforces one prediction per fan per over.
  - `getOverPredictionState` locks an over as soon as its first ball is bowled (`409 Conflict`).
  - `scorePredictionsForOver` atomically transitions `status: "pending"` -> `"scored"` via `findOneAndUpdate` to prevent duplicate scoring.
- **AI-Moderated Chat** (`backend/src/controllers/chat.controller.js`, `rateLimit.middleware.js`, `moderation.service.js`):
  - Sliding-window rate limit: **5 messages / 10 seconds per user** (`429`).
  - Gemini (`gemini-2.5-flash`) + fallback filter rejects abusive messages with `422` before persistence or broadcast, completely isolated from the ball simulator.

---

## 17:00 – 20:00 | Grounded Gemini AI & Production Deployment (Modules 6 & 7)

- **Async AI Commentary**: `scheduleAsyncAiCommentary(savedBall)` runs fire-and-forget after `match:ball` is broadcast, storing `aiCommentary` and emitting `match:ai-commentary` (with deterministic fallback if Gemini is unavailable).
- **Grounded Ask the Match**: `POST /api/matches/:id/ask` computes factual `battingStats` and `bowlingStats` from MongoDB `Ball` records and instructs Gemini to answer **only** from that JSON context (returning `"That information is not available in the current match data."` when absent, with `504` timeout and `502`/`503` error handling).
- **Deployment**: `frontend/vercel.json` handles SPA rewrites on Vercel; `render.yaml` configures the Node service and `/api/health` check on Render.
