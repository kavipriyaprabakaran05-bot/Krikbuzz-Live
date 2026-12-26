import { useCallback, useEffect, useState } from "react";
import { isFanRole } from "../services/authService.js";
import {
  getLeaderboard,
  getMyPredictions,
  submitPrediction,
} from "../services/predictionService.js";

const BUCKETS = [
  { id: "0-5", label: "0–5", sub: "Tight over" },
  { id: "6-10", label: "6–10", sub: "Balanced" },
  { id: "11+", label: "11+", sub: "Big over" },
];

function getRankBadge(rank) {
  if (rank === 1) {
    return "bg-amber-400/20 text-amber-300 ring-1 ring-amber-400/40";
  }
  if (rank === 2) {
    return "bg-slate-300/20 text-slate-200 ring-1 ring-slate-300/40";
  }
  if (rank === 3) {
    return "bg-orange-400/20 text-orange-300 ring-1 ring-orange-400/40";
  }
  return "bg-slate-800 text-slate-400";
}

function PredictionPanel({
  matchId,
  match,
  user,
  liveLeaderboard,
  ballCount,
  focus = "predictions",
}) {
  const [overState, setOverState] = useState(null);
  const [myPredictions, setMyPredictions] = useState([]);
  const [leaderboard, setLeaderboard] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState({ type: null, text: "" });

  const isFan = isFanRole(user?.role);

  const loadData = useCallback(async () => {
    if (!matchId) return;
    try {
      const lbRes = await getLeaderboard(matchId);
      setLeaderboard(lbRes.leaderboard || []);

      if (user) {
        const myRes = await getMyPredictions(matchId);
        setOverState(myRes.state || null);
        setMyPredictions(myRes.predictions || []);
      } else {
        setOverState(null);
        setMyPredictions([]);
      }
    } catch {
      // Ignore transient load errors
    }
  }, [matchId, user]);

  useEffect(() => {
    loadData();
  }, [loadData, ballCount]);

  useEffect(() => {
    if (Array.isArray(liveLeaderboard)) {
      setLeaderboard(liveLeaderboard);
    }
  }, [liveLeaderboard]);

  async function handlePredict(bucket) {
    if (!matchId || !overState || overState.nextOpenOver === null) return;
    setSubmitting(true);
    setFeedback({ type: null, text: "" });

    try {
      const res = await submitPrediction(matchId, {
        bucket,
        over: overState.nextOpenOver,
      });
      setFeedback({
        type: "success",
        text: `${res.message}: ${bucket} for Over ${overState.nextOpenOver + 1}`,
      });
      await loadData();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.error || err.message || "Prediction failed",
      });
    } finally {
      setSubmitting(false);
    }
  }

  if (!matchId || !match) {
    return null;
  }

  const nextOver = overState?.nextOpenOver;
  const alreadyPredictedNext = myPredictions.some(
    (p) =>
      p.innings === overState?.inningsNumber &&
      nextOver !== null &&
      p.over === nextOver
  );

  const predictionSection = (
    <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-bold text-white">Over Run Predictions</h3>
          <p className="text-[11px] text-slate-400">
            Exact bucket: +10 pts · Adjacent: +3 pts
          </p>
        </div>
        {nextOver !== null && nextOver !== undefined ? (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-3 py-1 text-[11px] font-bold text-emerald-400 ring-1 ring-emerald-500/30">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Open: Over {nextOver + 1}
          </span>
        ) : (
          <span className="rounded-full bg-slate-800 px-3 py-1 text-[11px] font-semibold text-slate-400">
            Locked / Closed
          </span>
        )}
      </div>

      {!user && (
        <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-xs text-slate-400">
          Sign in as a Fan to predict runs for the next over.
        </p>
      )}

      {user && !isFan && (
        <p className="mt-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3 py-2.5 text-xs text-slate-400">
          Only Fan accounts can submit over predictions.
        </p>
      )}

      {isFan && (
        <div className="mt-3">
          <div className="grid grid-cols-3 gap-2.5">
            {BUCKETS.map((b) => {
              const isSelected = myPredictions.some(
                (p) =>
                  p.innings === overState?.inningsNumber &&
                  nextOver !== null &&
                  p.over === nextOver &&
                  p.bucket === b.id
              );
              const isDisabled =
                submitting ||
                nextOver === null ||
                nextOver === undefined ||
                alreadyPredictedNext;

              return (
                <button
                  key={b.id}
                  type="button"
                  disabled={isDisabled}
                  onClick={() => handlePredict(b.id)}
                  className={`flex flex-col items-center rounded-xl border px-3 py-3 text-center transition ${
                    isSelected
                      ? "border-emerald-400 bg-emerald-600/25 text-white ring-2 ring-emerald-400/40"
                      : "border-slate-700/90 bg-slate-900/90 text-slate-100 hover:border-emerald-500/70 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-45"
                  }`}
                >
                  <span className="tabular-nums text-sm font-extrabold">
                    {b.label} runs
                  </span>
                  <span className="mt-0.5 text-[10px] text-slate-400">
                    {isSelected
                      ? "Selected"
                      : nextOver === null || nextOver === undefined
                        ? "Locked"
                        : b.sub}
                  </span>
                </button>
              );
            })}
          </div>
          {feedback.text && (
            <p
              role="status"
              className={`mt-2.5 rounded-lg px-3 py-2 text-xs ${
                feedback.type === "error"
                  ? "border border-rose-500/30 bg-rose-950/30 text-rose-300"
                  : "border border-emerald-500/30 bg-emerald-950/30 text-emerald-300"
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>
      )}

      {myPredictions.length > 0 && (
        <div className="mt-4 space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Your Predictions
          </p>
          {myPredictions.map((pred) => (
            <div
              key={pred._id}
              className="flex items-center justify-between rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2 text-xs"
            >
              <span className="tabular-nums text-slate-300">
                Inn {pred.innings} · Over {pred.over + 1}:{" "}
                <strong className="text-white">{pred.bucket}</strong>
              </span>
              {pred.status === "scored" ? (
                <span className="tabular-nums font-bold text-emerald-400">
                  {pred.actualRuns} runs (+{pred.pointsAwarded} pts)
                </span>
              ) : (
                <span className="font-semibold text-amber-300">Pending</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );

  const leaderboardSection = (
    <div className="rounded-xl border border-slate-800/90 bg-slate-950/60 p-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-bold text-white">Live Leaderboard</h3>
          <p className="text-[11px] text-slate-400">
            Top predictors for this match
          </p>
        </div>
        <button
          type="button"
          onClick={loadData}
          className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1 text-xs font-semibold text-slate-300 transition hover:border-slate-700 hover:text-white"
        >
          Refresh
        </button>
      </div>

      {leaderboard.length === 0 ? (
        <p className="mt-3 rounded-lg border border-slate-800/70 bg-slate-900/40 py-6 text-center text-xs text-slate-500">
          No predictions scored or submitted yet.
        </p>
      ) : (
        <div className="mt-3 overflow-hidden rounded-xl border border-slate-800">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-900/90 text-[11px] uppercase tracking-wider text-slate-400">
              <tr>
                <th className="px-3 py-2.5">Rank</th>
                <th className="px-3 py-2.5">Fan</th>
                <th className="px-3 py-2.5 text-right">Exact</th>
                <th className="px-3 py-2.5 text-right">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 bg-slate-950/50">
              {leaderboard.map((row) => (
                <tr key={row.userId} className="hover:bg-slate-900/50">
                  <td className="tabular-nums px-3 py-2.5">
                    <span
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full font-mono text-[11px] font-bold ${getRankBadge(
                        row.rank
                      )}`}
                    >
                      {row.rank}
                    </span>
                  </td>
                  <td className="px-3 py-2.5 font-semibold text-slate-100">
                    {row.name}
                  </td>
                  <td className="tabular-nums px-3 py-2.5 text-right text-slate-300">
                    {row.exactHits}
                  </td>
                  <td className="tabular-nums px-3 py-2.5 text-right font-extrabold text-emerald-400">
                    {row.totalPoints}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  return (
    <div className="mt-4 space-y-4">
      {focus === "leaderboard" ? (
        <>
          {leaderboardSection}
          {predictionSection}
        </>
      ) : (
        <>
          {predictionSection}
          {leaderboardSection}
        </>
      )}
    </div>
  );
}

export default PredictionPanel;
