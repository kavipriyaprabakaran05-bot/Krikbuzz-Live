import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { askMatchQuestion } from "../services/aiService.js";
import { getAdminStats, isAdminRole } from "../services/authService.js";
import {
  deleteMatch,
  listMatches,
  updateMatch,
  updateMatchStatus,
} from "../services/matchService.js";

function formatOvers(legalDeliveries = 0) {
  return `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`;
}

function TeamBadge({ team, accent = "emerald" }) {
  const ringClass =
    accent === "sky"
      ? "bg-sky-500/15 text-sky-300 ring-sky-500/30"
      : "bg-emerald-500/15 text-emerald-300 ring-emerald-500/30";

  if (team?.logoUrl) {
    return (
      <img
        src={team.logoUrl}
        alt={team.name || team.shortName}
        className="h-9 w-9 rounded-full object-cover ring-1 ring-slate-700"
      />
    );
  }

  return (
    <span
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ring-1 ${ringClass}`}
    >
      {team?.shortName || "TM"}
    </span>
  );
}

function StatIcon({ type }) {
  const common = "h-4 w-4";
  if (type === "live") {
    return (
      <svg className={`${common} text-emerald-400`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <circle cx="12" cy="12" r="3" />
        <path d="M16.24 7.76a6 6 0 0 1 0 8.49m-8.48-.01a6 6 0 0 1 0-8.49m11.31-2.82a10 10 0 0 1 0 14.14m-14.14 0a10 10 0 0 1 0-14.14" />
      </svg>
    );
  }
  if (type === "upcoming") {
    return (
      <svg className={`${common} text-amber-300`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <rect x="3" y="4" width="18" height="18" rx="2" />
        <path d="M16 2v4M8 2v4M3 10h18" />
      </svg>
    );
  }
  if (type === "completed") {
    return (
      <svg className={`${common} text-slate-300`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
        <path d="m9 11 3 3L22 4" />
      </svg>
    );
  }
  if (type === "users") {
    return (
      <svg className={`${common} text-sky-400`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
        <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
        <circle cx="9" cy="7" r="4" />
        <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
      </svg>
    );
  }
  return (
    <svg className={`${common} text-emerald-300`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6M18 9h1.5a2.5 2.5 0 0 0 0-5H18M4 22h16M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function AdminDashboardPage({ user }) {
  const [stats, setStats] = useState(null);
  const [matches, setMatches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [actionMsg, setActionMsg] = useState({ type: null, text: "" });

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [busyId, setBusyId] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState("");

  const [editingMatch, setEditingMatch] = useState(null);
  const [editForm, setEditForm] = useState({
    title: "",
    venue: "",
    format: "T20",
    oversPerInnings: 20,
  });

  const [aiMatchId, setAiMatchId] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiInsight, setAiInsight] = useState("");
  const [aiError, setAiError] = useState("");

  const analyticsRef = useRef(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [statsRes, matchesRes] = await Promise.all([
        getAdminStats(),
        listMatches(),
      ]);
      const fetchedMatches = matchesRes.matches || [];
      setStats(statsRes.stats);
      setMatches(fetchedMatches);
      if (fetchedMatches.length > 0 && !aiMatchId) {
        const preferred =
          fetchedMatches.find((m) => m.status === "live") || fetchedMatches[0];
        setAiMatchId(preferred._id);
      }
    } catch (err) {
      setError(
        err.response?.data?.error ||
          err.message ||
          "Unable to load admin dashboard"
      );
    } finally {
      setLoading(false);
    }
  }, [aiMatchId]);

  useEffect(() => {
    if (isAdminRole(user?.role)) {
      loadDashboard();
    } else {
      setLoading(false);
    }
  }, [user, loadDashboard]);

  const liveMatches = useMemo(
    () => matches.filter((m) => m.status === "live"),
    [matches]
  );

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return matches.filter((m) => {
      if (statusFilter !== "all" && m.status !== statusFilter) return false;
      if (!q) return true;
      return (
        m.title?.toLowerCase().includes(q) ||
        m.venue?.toLowerCase().includes(q) ||
        m.teams?.teamA?.name?.toLowerCase().includes(q) ||
        m.teams?.teamB?.name?.toLowerCase().includes(q) ||
        m.teams?.teamA?.shortName?.toLowerCase().includes(q) ||
        m.teams?.teamB?.shortName?.toLowerCase().includes(q)
      );
    });
  }, [matches, searchQuery, statusFilter]);

  if (!isAdminRole(user?.role)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12">
        <section className="rounded-2xl border border-rose-500/30 bg-slate-900/80 p-8 text-center shadow-xl">
          <h1 className="text-xl font-bold text-white">
            Admin Access Required
          </h1>
          <p className="mt-2 text-xs text-slate-400">
            Administrator authentication is verified on the server. Sign in with
            an Admin account to access this dashboard.
          </p>
          <div className="mt-5 flex justify-center gap-3">
            <Link
              to="/admin/login"
              className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
            >
              Admin Login
            </Link>
            <Link
              to="/matches"
              className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Browse Matches
            </Link>
          </div>
        </section>
      </main>
    );
  }

  function startEdit(match) {
    setEditingMatch(match);
    setEditForm({
      title: match.title || "",
      venue: match.venue || "",
      format: match.format || "T20",
      oversPerInnings: match.oversPerInnings || 20,
    });
  }

  async function handleSaveEdit(event) {
    event.preventDefault();
    if (!editingMatch) return;
    setBusyId(editingMatch._id);
    setActionMsg({ type: null, text: "" });
    try {
      await updateMatch(editingMatch._id, {
        title: editForm.title,
        venue: editForm.venue,
        format: editForm.format,
        oversPerInnings: Number(editForm.oversPerInnings),
      });
      setActionMsg({ type: "success", text: "Match updated successfully." });
      setEditingMatch(null);
      await loadDashboard();
    } catch (err) {
      setActionMsg({
        type: "error",
        text: err.response?.data?.error || err.message || "Update failed",
      });
    } finally {
      setBusyId("");
    }
  }

  async function handleStatusChange(matchId, status) {
    setBusyId(matchId);
    setActionMsg({ type: null, text: "" });
    try {
      await updateMatchStatus(matchId, status);
      setActionMsg({
        type: "success",
        text: `Match status changed to ${status}.`,
      });
      await loadDashboard();
    } catch (err) {
      setActionMsg({
        type: "error",
        text: err.response?.data?.error || err.message || "Status update failed",
      });
    } finally {
      setBusyId("");
    }
  }

  async function handleConfirmDelete(matchId) {
    setBusyId(matchId);
    setActionMsg({ type: null, text: "" });
    try {
      await deleteMatch(matchId);
      setConfirmDeleteId("");
      setActionMsg({ type: "success", text: "Match deleted from MongoDB." });
      await loadDashboard();
    } catch (err) {
      setActionMsg({
        type: "error",
        text: err.response?.data?.error || err.message || "Delete failed",
      });
    } finally {
      setBusyId("");
    }
  }

  async function handleGenerateInsight() {
    if (!aiMatchId) return;
    setAiLoading(true);
    setAiError("");
    setAiInsight("");
    try {
      const res = await askMatchQuestion(
        aiMatchId,
        "Summarize the current match situation, team score, run rate, and key batting or bowling performers based only on recorded data."
      );
      setAiInsight(res.answer || "No insight returned.");
    } catch (err) {
      setAiError(
        err.response?.data?.error ||
          err.message ||
          "Unable to generate AI insight"
      );
    } finally {
      setAiLoading(false);
    }
  }

  const statCards = [
    {
      label: "Total Matches",
      value: stats?.totalMatches ?? 0,
      tone: "text-white",
      icon: "total",
    },
    {
      label: "Live Matches",
      value: stats?.liveMatches ?? 0,
      tone: "text-emerald-400",
      icon: "live",
      pulse: (stats?.liveMatches ?? 0) > 0,
    },
    {
      label: "Upcoming",
      value: stats?.upcomingMatches ?? 0,
      tone: "text-amber-300",
      icon: "upcoming",
    },
    {
      label: "Completed",
      value: stats?.completedMatches ?? 0,
      tone: "text-slate-300",
      icon: "completed",
    },
    {
      label: "Registered Users",
      value: stats?.totalUsers ?? 0,
      tone: "text-sky-400",
      icon: "users",
    },
  ];

  const firstLiveMatch = liveMatches[0] || null;
  const selectedAiMatch = matches.find((m) => m._id === aiMatchId) || null;
  const completedSummaries =
    selectedAiMatch?.innings?.filter((inn) => inn.completed && inn.aiSummary) ||
    [];

  return (
    <main className="mx-auto max-w-7xl space-y-8 px-4 py-8">
      {/* Header */}
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-800/90 bg-gradient-to-r from-[#0b1324] via-slate-900 to-[#0d1c1e] p-6 shadow-xl">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            <span className="text-[11px] font-bold uppercase tracking-widest text-emerald-400">
              Krikbuzz Live · Match Operations Centre
            </span>
          </div>
          <h1 className="mt-1.5 text-2xl font-extrabold tracking-tight text-white sm:text-3xl">
            Admin Dashboard
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Signed in as <span className="font-semibold text-slate-200">{user.name}</span> · Real-time MongoDB Atlas &amp; Socket.IO control
          </p>
        </div>

        <button
          type="button"
          onClick={loadDashboard}
          disabled={loading}
          className="rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2 text-xs font-semibold text-slate-200 transition hover:border-emerald-500/50 hover:text-white disabled:opacity-50"
        >
          {loading ? "Refreshing..." : "Refresh Data"}
        </button>
      </section>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-xs text-rose-300"
        >
          {error}
        </div>
      )}

      {/* Overview KPI Cards */}
      <section aria-label="Dashboard overview">
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
          {statCards.map((card) => (
            <div
              key={card.label}
              className="rounded-2xl border border-slate-800/90 bg-[#0d1424] p-5 transition hover:border-slate-700"
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                  {card.label}
                </p>
                <div className="flex items-center gap-1.5">
                  {card.pulse && (
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                    </span>
                  )}
                  <StatIcon type={card.icon} />
                </div>
              </div>
              <p className={`mt-3 text-3xl font-extrabold ${card.tone}`}>
                {loading ? "—" : card.value}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Quick Actions */}
      <section aria-label="Quick actions" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link
          to="/admin/matches/new"
          className="flex items-center justify-between rounded-xl border border-emerald-500/30 bg-emerald-600/15 px-4 py-3.5 text-left transition hover:bg-emerald-600/25"
        >
          <div>
            <p className="text-xs font-bold text-emerald-300">Create Match</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Schedule teams, squads &amp; toss
            </p>
          </div>
          <span className="text-lg font-bold text-emerald-400">+</span>
        </Link>

        <Link
          to="/admin/matches"
          className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0d1424] px-4 py-3.5 text-left transition hover:border-slate-700 hover:bg-slate-900"
        >
          <div>
            <p className="text-xs font-bold text-white">Manage Matches</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Edit, status &amp; full simulator
            </p>
          </div>
          <span className="text-sm text-slate-400">→</span>
        </Link>

        <Link
          to={firstLiveMatch ? `/matches/${firstLiveMatch._id}` : "/admin/matches"}
          className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0d1424] px-4 py-3.5 text-left transition hover:border-emerald-500/40 hover:bg-slate-900"
        >
          <div>
            <p className="text-xs font-bold text-white">Live Scoring</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              {firstLiveMatch
                ? `Score ${firstLiveMatch.teams?.teamA?.shortName} vs ${firstLiveMatch.teams?.teamB?.shortName}`
                : "Open a match to score"}
            </p>
          </div>
          <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        </Link>

        <button
          type="button"
          onClick={() =>
            analyticsRef.current?.scrollIntoView({ behavior: "smooth" })
          }
          className="flex items-center justify-between rounded-xl border border-slate-800 bg-[#0d1424] px-4 py-3.5 text-left transition hover:border-sky-500/40 hover:bg-slate-900"
        >
          <div>
            <p className="text-xs font-bold text-white">Analytics &amp; AI</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Grounded match insights
            </p>
          </div>
          <span className="text-xs font-bold text-sky-400">AI</span>
        </button>
      </section>

      {/* Live Match Monitor */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            <h2 className="text-lg font-bold text-white">Live Match Monitor</h2>
          </div>
          <span className="text-xs text-slate-400">
            {liveMatches.length} active
          </span>
        </div>

        {loading ? (
          <p className="text-xs text-slate-400">Loading live matches...</p>
        ) : liveMatches.length === 0 ? (
          <div className="rounded-2xl border border-slate-800 bg-[#0d1424] p-8 text-center text-xs text-slate-400">
            No matches are currently live. Start or schedule a match from{" "}
            <Link
              to="/admin/matches/new"
              className="font-semibold text-emerald-400 hover:underline"
            >
              Create Match
            </Link>{" "}
            or change an upcoming match status to <strong className="text-slate-200">live</strong> below.
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {liveMatches.map((m) => {
              const inn = m.innings?.[m.currentInnings === 2 ? 1 : 0];
              return (
                <article
                  key={m._id}
                  className="rounded-2xl border border-emerald-500/30 bg-[#0d1424] p-5 shadow-lg transition hover:border-emerald-500/60"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                      {m.format} {m.venue ? `· ${m.venue}` : ""}
                    </span>
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold uppercase text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                      {m.status}
                    </span>
                  </div>

                  <div className="mt-4 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3">
                      <TeamBadge team={m.teams?.teamA} accent="emerald" />
                      <div>
                        <p className="text-sm font-bold text-white">
                          {m.teams?.teamA?.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {m.teams?.teamA?.shortName}
                        </p>
                      </div>
                    </div>

                    <span className="text-xs font-semibold text-slate-500">
                      VS
                    </span>

                    <div className="flex items-center gap-3 text-right">
                      <div>
                        <p className="text-sm font-bold text-white">
                          {m.teams?.teamB?.name}
                        </p>
                        <p className="text-[11px] text-slate-400">
                          {m.teams?.teamB?.shortName}
                        </p>
                      </div>
                      <TeamBadge team={m.teams?.teamB} accent="sky" />
                    </div>
                  </div>

                  {inn && (
                    <div className="mt-4 grid grid-cols-3 gap-2 rounded-xl bg-slate-950/80 p-3 text-center">
                      <div>
                        <p className="text-[10px] uppercase text-slate-400">
                          Score ({inn.battingTeam})
                        </p>
                        <p className="mt-0.5 font-mono text-base font-extrabold text-white">
                          {inn.runs}/{inn.wickets}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400">
                          Overs
                        </p>
                        <p className="mt-0.5 font-mono text-base font-extrabold text-white">
                          {formatOvers(inn.legalDeliveries)} / {m.oversPerInnings}
                        </p>
                      </div>
                      <div>
                        <p className="text-[10px] uppercase text-slate-400">
                          CRR
                        </p>
                        <p className="mt-0.5 font-mono text-base font-extrabold text-emerald-400">
                          {Number(inn.runRate || 0).toFixed(2)}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="mt-4 flex gap-2">
                    <Link
                      to={`/matches/${m._id}`}
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-900 py-2 text-center text-xs font-semibold text-slate-200 transition hover:bg-slate-800"
                    >
                      View Match
                    </Link>
                    <Link
                      to={`/matches/${m._id}`}
                      className="flex-1 rounded-lg bg-emerald-600 py-2 text-center text-xs font-semibold text-white transition hover:bg-emerald-500"
                    >
                      Live Scoring
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>

      {/* Match Management + AI Insights Grid */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Match Management */}
        <section className="rounded-2xl border border-slate-800/90 bg-[#0d1424] p-6 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-white">
              Match Management
            </h2>
            <Link
              to="/admin/matches"
              className="text-xs font-semibold text-emerald-400 hover:underline"
            >
              Full Simulator Manager →
            </Link>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <input
              type="search"
              aria-label="Search matches"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by title, team, or venue..."
              className="flex-1 min-w-[200px] rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <div className="flex flex-wrap gap-1.5">
              {["all", "live", "upcoming", "completed"].map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize transition ${
                    statusFilter === st
                      ? "bg-emerald-600 text-white"
                      : "border border-slate-800 bg-slate-950 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>

          {actionMsg.text && (
            <p
              className={`mt-3 text-xs ${
                actionMsg.type === "error"
                  ? "text-rose-400"
                  : "text-emerald-400"
              }`}
            >
              {actionMsg.text}
            </p>
          )}

          {editingMatch && (
            <form
              onSubmit={handleSaveEdit}
              className="mt-4 space-y-3 rounded-xl border border-emerald-500/30 bg-slate-950 p-4"
            >
              <p className="text-xs font-semibold text-white">
                Editing: {editingMatch.title}
              </p>
              <div className="grid gap-2 sm:grid-cols-4">
                <input
                  type="text"
                  required
                  value={editForm.title}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, title: e.target.value }))
                  }
                  placeholder="Title"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white sm:col-span-2"
                />
                <input
                  type="text"
                  value={editForm.venue}
                  onChange={(e) =>
                    setEditForm((prev) => ({ ...prev, venue: e.target.value }))
                  }
                  placeholder="Venue"
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                />
                <input
                  type="number"
                  min={1}
                  max={450}
                  required
                  value={editForm.oversPerInnings}
                  onChange={(e) =>
                    setEditForm((prev) => ({
                      ...prev,
                      oversPerInnings: e.target.value,
                    }))
                  }
                  className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                />
              </div>
              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={busyId === editingMatch._id}
                  className="rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => setEditingMatch(null)}
                  className="rounded-lg border border-slate-700 px-3.5 py-1.5 text-xs text-slate-300"
                >
                  Cancel
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <p className="mt-6 text-center text-xs text-slate-400">
              Loading matches...
            </p>
          ) : filteredMatches.length === 0 ? (
            <div className="mt-6 rounded-xl border border-slate-800 bg-slate-950/60 p-6 text-center text-xs text-slate-400">
              No matches match your search or filter.
            </div>
          ) : (
            <div className="mt-4 space-y-2.5">
              {filteredMatches.map((m) => (
                <div
                  key={m._id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3 text-xs transition hover:border-slate-700"
                >
                  <div className="min-w-[180px]">
                    <p className="font-semibold text-white">{m.title}</p>
                    <p className="mt-0.5 text-slate-400">
                      {m.format} · {m.oversPerInnings} ov
                      {m.venue ? ` · ${m.venue}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label={`Status for ${m.title}`}
                      value={m.status}
                      disabled={busyId === m._id}
                      onChange={(e) =>
                        handleStatusChange(m._id, e.target.value)
                      }
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-xs text-slate-200"
                    >
                      <option value="upcoming">upcoming</option>
                      <option value="live">live</option>
                      <option value="completed">completed</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => startEdit(m)}
                      className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 font-semibold text-slate-200 hover:bg-slate-800"
                    >
                      Edit
                    </button>

                    <Link
                      to={`/matches/${m._id}`}
                      className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-1.5 font-semibold text-emerald-400 hover:bg-emerald-500/20"
                    >
                      View
                    </Link>

                    {confirmDeleteId === m._id ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={busyId === m._id}
                          onClick={() => handleConfirmDelete(m._id)}
                          className="rounded-lg bg-rose-600 px-2.5 py-1.5 font-semibold text-white hover:bg-rose-500"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId("")}
                          className="rounded-lg border border-slate-700 px-2 py-1.5 text-slate-300"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(m._id)}
                        className="rounded-lg bg-rose-600/85 px-2.5 py-1.5 font-semibold text-white hover:bg-rose-500"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* AI Insights Panel */}
        <aside
          ref={analyticsRef}
          className="rounded-2xl border border-slate-800/90 bg-[#0d1424] p-6"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">AI Insights</h2>
            <span className="rounded-full bg-sky-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase text-sky-400">
              Gemini Grounded
            </span>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Generates real insights from persisted MongoDB match and delivery
            records via <code className="text-slate-300">/api/matches/:id/ask</code>.
          </p>

          {matches.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs text-slate-400">
              Create a match to generate AI match insights.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              <select
                aria-label="Select match for AI insights"
                value={aiMatchId}
                onChange={(e) => {
                  setAiMatchId(e.target.value);
                  setAiInsight("");
                  setAiError("");
                }}
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
              >
                {matches.map((m) => (
                  <option key={`ai-${m._id}`} value={m._id}>
                    {m.title} ({m.status})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={aiLoading || !aiMatchId}
                onClick={handleGenerateInsight}
                className="w-full rounded-lg bg-sky-600 py-2 text-xs font-semibold text-white transition hover:bg-sky-500 disabled:opacity-50"
              >
                {aiLoading ? "Analyzing Match Data..." : "Generate Match Insight"}
              </button>

              {aiError && <p className="text-xs text-rose-400">{aiError}</p>}

              {aiInsight && (
                <div className="rounded-xl border border-sky-500/30 bg-sky-950/20 p-3.5 text-xs text-slate-200">
                  {aiInsight}
                </div>
              )}

              {completedSummaries.length > 0 && (
                <div className="space-y-2 border-t border-slate-800 pt-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                    Stored Innings Summaries
                  </p>
                  {completedSummaries.map((inn) => (
                    <div
                      key={`adm-sum-${inn.inningsNumber}`}
                      className="rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-3 text-xs text-slate-200"
                    >
                      <p className="font-semibold text-emerald-400">
                        Innings {inn.inningsNumber} ({inn.runs}/{inn.wickets})
                      </p>
                      <p className="mt-1">{inn.aiSummary}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}

export default AdminDashboardPage;
