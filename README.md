# Krikbuzz Live – Live Cricket Match Centre with AI

A full-stack real-time cricket match centre built with React + Vite + Tailwind CSS, Node.js + Express, MongoDB Atlas (Mongoose), native WebSockets (`ws`), JWT + bcrypt, and Google Gemini AI (`gemini-3.5-flash-lite`).

## Live Deployment URLs
- **Frontend (Vercel)**: `https://<your-vercel-app>.vercel.app`
- **Backend (Render)**: `https://<your-render-service>.onrender.com`
- **Demo Match**: `https://<your-vercel-app>.vercel.app/matches/demo`

---

## Architecture Flow

```text
React + Vite (Vercel)
  ├── REST (Axios + Bearer JWT) ──► Express API (Render) ──► MongoDB Atlas
  │                                        ├── Scoring Engine & Looping "demo" Simulator (2.8s)
  │                                        ├── Predictions & Auto-Scoring Leaderboard
  │                                        ├── Rate-Limited Chat (5/10s) + Gemini Moderation
  │                                        └── Async Gemini Commentary & Grounded "Ask the Match"
  └── Native WebSocket (wss://) ──► ws Hub (/ws?matchId=<id>&since=<seq>)
                                           └── 4-step race-free buffer + DB replay + live fanout
```

---

## Exact API & WebSocket Contract

### REST Endpoints
- `GET /api/health` -> `{"status":"ok","database":"connected"}`
- `POST /api/auth/signup` `{ email, password, name }` -> `201` `{ token, user }` (server forces `role: "fan"`)
- `POST /api/auth/login` `{ email, password }` -> `200` `{ token, user }`
- `POST /api/admin/login` `{ email, password }` -> `200` `{ token, user }` (`403` for non-admin)
- `GET /api/admin/stats` (Admin) -> `{ stats }`
- `GET /api/matches` -> `{ matches }`
- `GET /api/matches/:id` -> `{ match, balls }`
- `GET /api/matches/:id/balls?since=<seq>` -> `{ balls: [...] }` (`seq > since`, ascending)
- `POST /api/matches` / `PUT /api/matches/:id` / `DELETE /api/matches/:id` (Admin)
- `PATCH /api/matches/:id/status` (Admin)
- `POST /api/matches/:id/simulate` (Admin; `401`/`403` for unauth/fan)
- `POST /api/matches/:id/deliveries` & `POST /api/matches/:id/undo` (Admin)
- `POST /api/matches/:id/predictions` `{ innings, over, bucket }` (`"0-5" | "6-10" | "11+"`; `409` on duplicate or locked over)
- `GET /api/matches/:id/leaderboard` -> `{ matchId, leaderboard }`
- `GET /api/matches/:id/chat` & `POST /api/matches/:id/chat` `{ text }` (`429` >5/10s, `422` on abuse)
- `POST /api/matches/:id/ask` `{ question }` -> `{ answer }`

### Native WebSocket (`ws`)
- **URL**: `/ws?matchId=<id>&since=<seq>` (`ws://` locally, `wss://` over HTTPS)
- **Server JSON Messages**:
  - `type: "sync"` — Initial match state snapshot
  - `type: "ball"` — Persisted delivery with `matchId` and increasing `seq`
  - `type: "commentary"` — Async AI ball commentary (`matchId`, `seq`, `commentary`)
  - `type: "chat"` — Approved fan chat message
  - `type: "leaderboard"` — Updated over leaderboard
  - `type: "innings_summary"` — Async AI summary when an innings ends

---

## Local Setup & Testing

```bash
# Backend
cd backend
cp .env.example .env
npm install
npm test          # 34/34 backend tests
npm run dev       # http://localhost:5000 (auto-starts looping "demo" simulator)

# Frontend (new terminal)
cd frontend
cp .env.example .env
npm install
npm test          # 7/7 frontend tests
npm run build     # Production bundle
npm run dev       # http://localhost:5173
```

### Live URL Verification Script
Run against local or deployed Render backend:
```bash
node scripts/verify-live.js http://localhost:5000
# Or against Render:
node scripts/verify-live.js https://<your-render-service>.onrender.com
```

---

## Deployment Settings

### Render (Backend)
- **Root Directory**: `backend`
- **Build Command**: `npm install`
- **Start Command**: `npm start`
- **Health Check Path**: `/api/health`
- **Environment Variables**: `NODE_ENV=production`, `CLIENT_URL`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN=7d`, `GEMINI_API_KEY`

### Vercel (Frontend)
- **Root Directory**: `frontend`
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**: `VITE_API_BASE_URL=https://<your-render-service>.onrender.com/api`, `VITE_SOCKET_URL=https://<your-render-service>.onrender.com`
