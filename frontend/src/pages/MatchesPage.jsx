import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listMatches } from "../services/matchService.js";

const FILTERS = [
  { id: "", label: "All" },
  { id: "live", label: "Live" },
  { id: "upcoming", label: "Upcoming" },
  { id: "completed", label: "Completed" },
];

function formatOvers(legalDeliveries = 0) {
  return `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`;
}

function MatchesPage() {
  const [statusFilter, setStatusFilter] = useState("");
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchMatches = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await listMatches(statusFilter || undefined);
      setMatches(data.matches || []);
    } catch (err) {
      setError(
        err.response?.data?.error || err.message || "Failed to load matches"
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    fetchMatches();
  }, [fetchMatches]);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Live Matches</h1>
          <p className="mt-1 text-xs text-slate-400">
            Select any match to open its live scoreboard, predictions, chat, and
            AI insights.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchMatches}
          className="rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          Refresh
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.label}
            type="button"
            onClick={() => setStatusFilter(f.id)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold transition ${
              statusFilter === f.id
                ? "bg-emerald-600 text-white"
                : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">
          Loading matches...
        </p>
      ) : error ? (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/20 p-5 text-center">
          <p className="text-sm text-rose-300">{error}</p>
          <button
            type="button"
            onClick={fetchMatches}
            className="mt-3 rounded-lg bg-rose-600 px-4 py-1.5 text-xs font-semibold text-white"
          >
            Retry
          </button>
        </div>
      ) : matches.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
          No matches found for this filter.
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {matches.map((m) => {
            const inn = m.innings?.[m.currentInnings === 2 ? 1 : 0];
            return (
              <Link
                key={m._id}
                to={`/matches/${m.slug || m._id}`}
                className="flex flex-col justify-between rounded-xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-emerald-500/50 hover:bg-slate-900"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs text-slate-400">
                      {m.format} · {m.oversPerInnings} ov
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${
                        m.status === "live"
                          ? "bg-emerald-500/15 text-emerald-400"
                          : m.status === "completed"
                            ? "bg-slate-700/50 text-slate-300"
                            : "bg-amber-500/15 text-amber-300"
                      }`}
                    >
                      {m.status}
                    </span>
                  </div>
                  <h2 className="mt-2 text-base font-bold text-white">
                    {m.title}
                  </h2>
                  <p className="mt-1 text-xs text-slate-400">
                    {m.teams?.teamA?.name} vs {m.teams?.teamB?.name}
                  </p>
                </div>

                <div className="mt-4 border-t border-slate-800 pt-3">
                  {inn && (
                    <p className="font-mono text-sm font-semibold text-emerald-400">
                      {inn.battingTeam}: {inn.runs}/{inn.wickets} (
                      {formatOvers(inn.legalDeliveries)} ov)
                    </p>
                  )}
                  {m.result && (
                    <p className="mt-1 text-xs text-slate-300">{m.result}</p>
                  )}
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </main>
  );
}

export default MatchesPage;
