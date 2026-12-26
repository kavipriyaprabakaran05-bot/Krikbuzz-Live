import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isAdminRole } from "../services/authService.js";
import { checkHealth } from "../services/healthService.js";
import { listMatches } from "../services/matchService.js";

function formatOvers(legalDeliveries = 0) {
  return `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`;
}

function HomePage({ user }) {
  const [healthState, setHealthState] = useState({
    loading: true,
    status: null,
    error: null,
  });
  const [matchesState, setMatchesState] = useState({
    loading: true,
    items: [],
    error: "",
  });

  const runHealthCheck = useCallback(async () => {
    setHealthState({ loading: true, status: null, error: null });
    try {
      const data = await checkHealth();
      setHealthState({
        loading: false,
        status: data?.status || "unknown",
        error: null,
      });
    } catch (err) {
      setHealthState({
        loading: false,
        status: null,
        error: err.message || "Unable to reach backend API",
      });
    }
  }, []);

  const fetchMatches = useCallback(async () => {
    setMatchesState({ loading: true, items: [], error: "" });
    try {
      const data = await listMatches();
      setMatchesState({
        loading: false,
        items: (data.matches || []).slice(0, 4),
        error: "",
      });
    } catch (err) {
      setMatchesState({
        loading: false,
        items: [],
        error: err.response?.data?.error || err.message || "Failed to load matches",
      });
    }
  }, []);

  useEffect(() => {
    runHealthCheck();
    fetchMatches();
  }, [runHealthCheck, fetchMatches]);

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-8">
      <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-emerald-950/40 p-6 shadow-xl sm:p-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <span className="inline-flex items-center rounded-full bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400 ring-1 ring-emerald-500/30">
              Live Cricket Match Centre with AI
            </span>
            <h1 className="mt-3 text-3xl font-extrabold tracking-tight text-white sm:text-4xl">
              Krikbuzz Live
            </h1>
            <p className="mt-2 max-w-xl text-sm text-slate-300">
              Real-time ball-by-ball scoreboards, over run predictions, live
              leaderboards, AI-moderated fan chat, and Gemini-powered match Q&amp;A.
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Link
              to="/matches/demo"
              className="rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-500"
            >
              Watch Demo Match
            </Link>
            <Link
              to="/matches"
              className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800"
            >
              Browse Matches
            </Link>
            {isAdminRole(user?.role) ? (
              <Link
                to="/admin"
                className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800"
              >
                Admin Dashboard
              </Link>
            ) : !user ? (
              <Link
                to="/login"
                className="rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-sm font-semibold text-slate-100 transition hover:bg-slate-800"
              >
                Sign In
              </Link>
            ) : null}
          </div>
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800/80 bg-slate-950/60 px-4 py-3 text-xs">
          <div className="flex items-center gap-3">
            <span className="font-mono text-slate-400">GET /api/health</span>
            {healthState.loading ? (
              <span className="text-slate-400">Checking backend...</span>
            ) : healthState.status ? (
              <span className="font-semibold text-emerald-400">
                API Status: {healthState.status}
              </span>
            ) : (
              <span className="text-rose-400">Error: {healthState.error}</span>
            )}
          </div>
          <button
            type="button"
            onClick={runHealthCheck}
            disabled={healthState.loading}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1 font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            Re-check
          </button>
        </div>
      </section>

      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold text-white">Featured Matches</h2>
          <Link
            to="/matches"
            className="text-xs font-semibold text-emerald-400 hover:underline"
          >
            View all matches →
          </Link>
        </div>

        {matchesState.loading ? (
          <p className="mt-4 text-sm text-slate-400">Loading matches...</p>
        ) : matchesState.error ? (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-950/20 p-4 text-xs text-rose-300">
            {matchesState.error}
          </div>
        ) : matchesState.items.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-900/50 p-6 text-center text-sm text-slate-400">
            No matches created yet. An Admin can create a simulated demo match
            from the Admin Dashboard.
          </div>
        ) : (
          <div className="mt-4 grid gap-4 sm:grid-cols-2">
            {matchesState.items.map((m) => {
              const inn = m.innings?.[m.currentInnings === 2 ? 1 : 0];
              return (
                <Link
                  key={m._id}
                  to={`/matches/${m.slug || m._id}`}
                  className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 transition hover:border-emerald-500/50 hover:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-slate-400">
                      {m.format} · {m.oversPerInnings} overs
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
                  <h3 className="mt-2 text-base font-bold text-white">
                    {m.title}
                  </h3>
                  {inn && (
                    <p className="mt-2 font-mono text-sm text-emerald-400">
                      {inn.battingTeam}: {inn.runs}/{inn.wickets} (
                      {formatOvers(inn.legalDeliveries)} ov)
                    </p>
                  )}
                  {m.result && (
                    <p className="mt-1 text-xs text-slate-300">{m.result}</p>
                  )}
                </Link>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}

export default HomePage;
