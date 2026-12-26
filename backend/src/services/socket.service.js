import { WebSocket, WebSocketServer } from "ws";
import Ball from "../models/Ball.js";
import { findMatchByIdOrSlug, getMatchKey } from "../utils/matchLookup.js";

/**
 * In-memory room registry: matchKey -> Set<WebSocket>
 */
const rooms = new Map();
const clientStates = new WeakMap();

export function formatBallPayload(ballDoc) {
  const plain =
    typeof ballDoc.toObject === "function" ? ballDoc.toObject() : ballDoc;
  return {
    type: "ball",
    ...plain,
    matchId: String(plain.matchId),
    seq: Number(plain.seq),
    ballInOver: Number(plain.ballInOver ?? plain.ball),
    runs: Number(plain.runs ?? plain.runsOffBat ?? 0),
    extraType: plain.extraType || plain.extras?.type || "none",
    timestamp: plain.timestamp || plain.createdAt || new Date().toISOString(),
  };
}

function safeSend(ws, payload) {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

/**
 * Broadcast a JSON payload to all clients subscribed to a match room.
 * If a reconnecting client is still replaying from MongoDB (buffering = true)
 * and the event is a live ball, buffer it so it flushes in order after replay.
 */
export function broadcastToMatch(matchId, payload) {
  const key = String(matchId);
  const room = rooms.get(key);
  if (!room || room.size === 0) return;

  for (const ws of room) {
    const state = clientStates.get(ws);
    if (state?.buffering && payload?.type === "ball") {
      state.buffer.push(payload);
      continue;
    }
    safeSend(ws, payload);
  }
}

function removeFromRoom(ws) {
  const state = clientStates.get(ws);
  if (!state?.matchKey) return;
  const room = rooms.get(state.matchKey);
  if (room) {
    room.delete(ws);
    if (room.size === 0) {
      rooms.delete(state.matchKey);
    }
  }
}

/**
 * Attach a native `ws` WebSocketServer at /ws?matchId=<id>&since=<seq>.
 * Implements 4-step race-free replay on connect/reconnect:
 *   1. Buffer any new live balls arriving for this socket.
 *   2. Query MongoDB for all balls with seq > since sorted ascending and send them.
 *   3. Flush buffered live balls whose seq > lastReplayedSeq (deduplicated).
 *   4. Switch the socket to direct live broadcast.
 */
export function createSocketServer(httpServer) {
  const wss = new WebSocketServer({
    server: httpServer,
    path: "/ws",
  });

  wss.on("connection", async (ws, req) => {
    try {
      const url = new URL(req.url || "/ws", "http://localhost");
      const rawMatchId = (url.searchParams.get("matchId") || "").trim();
      const rawSince = url.searchParams.get("since");
      const since = Number.isFinite(Number(rawSince)) ? Number(rawSince) : 0;

      if (!rawMatchId) {
        safeSend(ws, { type: "error", error: "matchId query param is required" });
        ws.close(1008, "matchId required");
        return;
      }

      const match = await findMatchByIdOrSlug(rawMatchId);
      if (!match) {
        safeSend(ws, {
          type: "error",
          matchId: rawMatchId,
          error: "Match not found",
        });
        ws.close(1008, "Match not found");
        return;
      }

      const matchKey = getMatchKey(match);

      // Step 1: Join room and enable temporary live-ball buffering
      if (!rooms.has(matchKey)) {
        rooms.set(matchKey, new Set());
      }
      rooms.get(matchKey).add(ws);

      const state = {
        matchKey,
        buffering: true,
        buffer: [],
      };
      clientStates.set(ws, state);

      ws.on("close", () => removeFromRoom(ws));
      ws.on("error", (err) => {
        console.error(`WebSocket error (${matchKey}):`, err.message);
        removeFromRoom(ws);
      });

      // Step 2: Query MongoDB for all missed balls with seq > since in ascending order
      const matchIdCandidates = Array.from(
        new Set([matchKey, String(match._id)])
      );
      const missedBalls = await Ball.find({
        matchId: { $in: matchIdCandidates },
        seq: { $gt: since },
      }).sort({ seq: 1 });

      // Send initial match state snapshot
      safeSend(ws, {
        type: "sync",
        matchId: matchKey,
        since,
        count: missedBalls.length,
        match,
      });

      let lastReplayedSeq = since;
      for (const ballDoc of missedBalls) {
        const formatted = formatBallPayload(ballDoc);
        safeSend(ws, formatted);
        if (formatted.seq > lastReplayedSeq) {
          lastReplayedSeq = formatted.seq;
        }
      }

      // Step 3: Flush any live balls buffered during the DB query (seq > lastReplayedSeq, deduplicated)
      const seenSeq = new Set();
      state.buffer.sort((a, b) => a.seq - b.seq);
      for (const bufferedBall of state.buffer) {
        if (bufferedBall.seq > lastReplayedSeq && !seenSeq.has(bufferedBall.seq)) {
          seenSeq.add(bufferedBall.seq);
          safeSend(ws, bufferedBall);
          lastReplayedSeq = bufferedBall.seq;
        }
      }
      state.buffer = [];

      // Step 4: Switch socket to direct live broadcast
      state.buffering = false;
    } catch (error) {
      safeSend(ws, {
        type: "error",
        error: error.message || "WebSocket initialization failed",
      });
    }
  });

  return wss;
}
