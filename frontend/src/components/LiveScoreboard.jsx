import { useCallback, useEffect, useRef, useState } from "react";
import AiMatchPanel from "./AiMatchPanel.jsx";
import FanChat from "./FanChat.jsx";
import PredictionPanel from "./PredictionPanel.jsx";
import { mergeBalls } from "../services/ballBuffer.js";
import {
  createDemoMatch,
  listMatches,
  simulateMatch,
} from "../services/matchService.js";
import { createMatchSocket } from "../services/socket.js";

const STATUS_BADGES = {
  connected: "bg-emerald-500/15 text-emerald-400 ring-emerald-500/30",
  connecting: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  reconnecting: "bg-amber-500/15 text-amber-300 ring-amber-500/30",
  disconnected: "bg-slate-700/40 text-slate-300 ring-slate-600/40",
  error: "bg-rose-500/15 text-rose-400 ring-rose-500/30",
};

function formatOvers(legalDeliveries = 0) {
  return `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`;
}

function LiveScoreboard({ user }) {
  const [matches, setMatches] = useState([]);
  const [selectedMatchId, setSelectedMatchId] = useState("");
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const [streamError, setStreamError] = useState("");
  const [actionLoading, setActionLoading] = useState(false);
  const [liveLeaderboard, setLiveLeaderboard] = useState(null);
  const [latestChatMessage, setLatestChatMessage] = useState(null);

  const lastSeqRef = useRef(0);
  const isAdmin = user?.role === "Admin";

  const refreshMatches = useCallback(async () => {
    try {
      const data = await listMatches();
      const fetched = data.matches || [];
      setMatches(fetched);
      if (fetched.length > 0 && !selectedMatchId) {
        setSelectedMatchId(fetched[0]._id);
      }
    } catch (err) {
      setStreamError(err.response?.data?.error || err.message);
    }
  }, [selectedMatchId]);

  useEffect(() => {
    refreshMatches();
  }, [refreshMatches]);

  useEffect(() => {
    if (!selectedMatchId) {
      setMatch(null);
      setBalls([]);
      lastSeqRef.current = 0;
      setConnectionStatus("disconnected");
      return undefined;
    }

    setBalls([]);
    lastSeqRef.current = 0;
    setStreamError("");

    const cleanup = createMatchSocket({
      matchId: selectedMatchId,
      getLastSeq: () => lastSeqRef.current,
      onStatusChange: setConnectionStatus,
      onError: setStreamError,
      onSync: (payload) => {
        if (payload.match) {
          setMatch(payload.match);
        }
        setBalls((prev) => {
          const merged = mergeBalls(prev, payload.balls || []);
          lastSeqRef.current = merged.lastSeq;
          return merged.balls;
        });
      },
      onBall: (ball) => {
        if (ball.matchId !== selectedMatchId) return;
        setBalls((prev) => {
          const merged = mergeBalls(prev, [ball]);
          lastSeqRef.current = merged.lastSeq;
          return merged.balls;
        });
      },
      onMatchUpdate: (updatedMatch) => {
        if (String(updatedMatch._id) === selectedMatchId) {
          setMatch(updatedMatch);
        }
      },
      onLeaderboard: (payload) => {
        if (String(payload?.matchId) === selectedMatchId) {
          setLiveLeaderboard(payload.leaderboard || []);
        }
      },
      onChatMessage: (message) => {
        if (String(message?.matchId) === selectedMatchId) {
          setLatestChatMessage(message);
        }
      },
      onAiCommentary: (payload) => {
        if (String(payload?.matchId) !== selectedMatchId) return;
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === payload.seq
              ? {
                  ...b,
                  aiCommentary: payload.aiCommentary,
                  aiCommentaryStatus: payload.aiCommentaryStatus,
                }
              : b
          )
        );
      },
    });

    return cleanup;
  }, [selectedMatchId]);

  async function handleCreateMatch() {
    setActionLoading(true);
    setStreamError("");
    try {
      const data = await createDemoMatch(5);
      await refreshMatches();
      if (data.match?._id) {
        setSelectedMatchId(data.match._id);
      }
    } catch (err) {
      setStreamError(err.response?.data?.error || err.message);
    } finally {
      setActionLoading(false);
    }
  }

  async function handleSimAction(action) {
    if (!selectedMatchId) return;
    setActionLoading(true);
    setStreamError("");
    try {
      const data = await simulateMatch(selectedMatchId, action);
      if (data.match) {
        setMatch(data.match);
      }
    } catch (err) {
      setStreamError(err.response?.data?.error || err.message);
    } finally {
      setActionLoading(false);
    }
  }

  const activeInningsIdx = match?.currentInnings === 2 ? 1 : 0;
  const activeInnings = match?.innings?.[activeInningsIdx] || null;
  const latestBall = balls.length > 0 ? balls[balls.length - 1] : null;

  const displayRuns =
    latestBall?.scoreAfterBall?.runs ?? activeInnings?.runs ?? 0;
  const displayWickets =
    latestBall?.scoreAfterBall?.wickets ?? activeInnings?.wickets ?? 0;
  const displayOvers =
    latestBall?.scoreAfterBall?.overs ??
    formatOvers(activeInnings?.legalDeliveries || 0);
  const displayRunRate =
    latestBall?.scoreAfterBall?.runRate ?? activeInnings?.runRate ?? 0;

  const recentBalls = [...balls].reverse().slice(0, 12);

  return (
    <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/70 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
            Live Match Centre
          </p>
          <h2 className="mt-0.5 text-lg font-semibold text-white">
            Real-Time Scoreboard
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${
              STATUS_BADGES[connectionStatus] || STATUS_BADGES.disconnected
            }`}
          >
            WS: {connectionStatus}
          </span>
          <span className="text-xs font-mono text-slate-400">
            seq #{lastSeqRef.current}
          </span>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <select
          value={selectedMatchId}
          onChange={(e) => setSelectedMatchId(e.target.value)}
          className="flex-1 min-w-[200px] rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 focus:border-emerald-500 focus:outline-none"
        >
          <option value="">Select a match...</option>
          {matches.map((m) => (
            <option key={m._id} value={m._id}>
              {m.title} ({m.status})
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={refreshMatches}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          Refresh
        </button>
      </div>

      {isAdmin && (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={actionLoading}
            onClick={handleCreateMatch}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
          >
            + Demo Match
          </button>
          <button
            type="button"
            disabled={actionLoading || !selectedMatchId}
            onClick={() => handleSimAction("start")}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            Start 3s Sim
          </button>
          <button
            type="button"
            disabled={actionLoading || !selectedMatchId}
            onClick={() => handleSimAction("step")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            Step 1 Ball
          </button>
          <button
            type="button"
            disabled={actionLoading || !selectedMatchId}
            onClick={() => handleSimAction("stop")}
            className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            Stop Sim
          </button>
        </div>
      )}

      {streamError && (
        <p className="mt-3 text-xs text-rose-400">{streamError}</p>
      )}

      {match ? (
        <div className="mt-4 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-sm font-semibold text-white">
                {match.teams?.teamA?.name} vs {match.teams?.teamB?.name}
              </div>
              <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs uppercase tracking-wide text-slate-300">
                {match.status}
              </span>
            </div>

            <div className="mt-3 grid grid-cols-4 gap-3 text-center">
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <p className="text-[11px] uppercase text-slate-400">Runs</p>
                <p className="mt-1 text-xl font-bold text-white">
                  {displayRuns}
                </p>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <p className="text-[11px] uppercase text-slate-400">Wickets</p>
                <p className="mt-1 text-xl font-bold text-white">
                  {displayWickets}
                </p>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <p className="text-[11px] uppercase text-slate-400">Overs</p>
                <p className="mt-1 text-xl font-bold text-white">
                  {displayOvers}
                </p>
              </div>
              <div className="rounded-lg bg-slate-950/70 p-2.5">
                <p className="text-[11px] uppercase text-slate-400">Run Rate</p>
                <p className="mt-1 text-xl font-bold text-emerald-400">
                  {Number(displayRunRate).toFixed(2)}
                </p>
              </div>
            </div>

            {activeInnings?.target && (
              <p className="mt-2 text-xs text-amber-300">
                Target: {activeInnings.target} runs
              </p>
            )}
            {match.result && (
              <p className="mt-2 text-xs font-semibold text-emerald-400">
                Result: {match.result}
              </p>
            )}
          </div>

          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-400">
              Recent Ball Feed
            </p>
            {recentBalls.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                Waiting for deliveries...
              </p>
            ) : (
              <ul className="mt-2 max-h-56 space-y-2 overflow-y-auto pr-1">
                {recentBalls.map((ball) => (
                  <li
                    key={ball.seq}
                    className="flex items-start justify-between gap-3 rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-mono text-slate-400">
                        #{ball.seq} ({ball.displayOver})
                      </span>{" "}
                      <span className="text-slate-200">{ball.commentary}</span>
                    </div>
                    <span
                      className={`shrink-0 rounded px-2 py-0.5 font-mono font-semibold ${
                        ball.isWicket
                          ? "bg-rose-500/20 text-rose-300"
                          : ball.isBoundary
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-slate-800 text-slate-200"
                      }`}
                    >
                      {ball.isWicket ? "W" : ball.totalRuns}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <p className="mt-4 text-xs text-slate-400">
          No match selected. An Admin can create a demo match and start the
          simulator.
        </p>
      )}

      <PredictionPanel
        matchId={selectedMatchId}
        match={match}
        user={user}
        liveLeaderboard={liveLeaderboard}
        ballCount={balls.length}
      />

      <FanChat
        matchId={selectedMatchId}
        user={user}
        incomingMessage={latestChatMessage}
      />

      <AiMatchPanel matchId={selectedMatchId} balls={balls} />
    </div>
  );
}

export default LiveScoreboard;
