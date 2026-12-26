import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { isAdminRole } from "../services/authService.js";
import {
  deleteMatch,
  listMatches,
  simulateMatch,
  updateMatch,
  updateMatchStatus,
} from "../services/matchService.js";

function ManageMatchesPage({ user }) {
  const [matches, setMatches] = useState([]);
  const [statusFilter, setStatusFilter] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [editingMatch, setEditingMatch] = useState(null);
  const [editForm, setEditForm] = useState({
    title: "",
    venue: "",
    format: "T20",
    oversPerInnings: 20,
  });
  const [feedback, setFeedback] = useState({ type: null, text: "" });

  const isAdmin = isAdminRole(user?.role);

  const loadMatches = useCallback(async () => {
    setLoading(true);
    try {
      const data = await listMatches(statusFilter || undefined);
      setMatches(data.matches || []);
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.error || err.message || "Failed to load matches",
      });
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    if (isAdmin) {
      loadMatches();
    } else {
      setLoading(false);
    }
  }, [isAdmin, loadMatches]);

  if (!isAdmin) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-center">
        <p className="text-sm text-rose-400">
          Administrator privileges are required to manage matches.
        </p>
        <Link
          to="/admin/login"
          className="mt-4 inline-block rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white"
        >
          Admin Login
        </Link>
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
    setFeedback({ type: null, text: "" });
    try {
      await updateMatch(editingMatch._id, {
        title: editForm.title,
        venue: editForm.venue,
        format: editForm.format,
        oversPerInnings: Number(editForm.oversPerInnings),
      });
      setFeedback({ type: "success", text: "Match updated successfully." });
      setEditingMatch(null);
      await loadMatches();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.error || err.message || "Update failed",
      });
    } finally {
      setBusyId("");
    }
  }

  async function handleStatusChange(matchId, status) {
    setBusyId(matchId);
    setFeedback({ type: null, text: "" });
    try {
      await updateMatchStatus(matchId, status);
      setFeedback({ type: "success", text: `Status updated to ${status}.` });
      await loadMatches();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.error || err.message || "Status update failed",
      });
    } finally {
      setBusyId("");
    }
  }

  async function handleSimulate(matchId, action) {
    setBusyId(matchId);
    setFeedback({ type: null, text: "" });
    try {
      const res = await simulateMatch(matchId, action);
      setFeedback({ type: "success", text: res.message });
      await loadMatches();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.error || err.message || "Simulation failed",
      });
    } finally {
      setBusyId("");
    }
  }

  async function handleDelete(matchId) {
    setBusyId(matchId);
    setFeedback({ type: null, text: "" });
    try {
      await deleteMatch(matchId);
      setFeedback({ type: "success", text: "Match deleted from MongoDB." });
      await loadMatches();
    } catch (err) {
      setFeedback({
        type: "error",
        text: err.response?.data?.error || err.message || "Delete failed",
      });
    } finally {
      setBusyId("");
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <Link
            to="/admin"
            className="text-xs font-medium text-emerald-400 hover:underline"
          >
            ← Back to Admin Dashboard
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-white">Manage Matches</h1>
        </div>

        <div className="flex gap-2">
          <Link
            to="/admin/matches/new"
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500"
          >
            + Create Match
          </Link>
          <button
            type="button"
            onClick={loadMatches}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-800"
          >
            Refresh
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {["", "upcoming", "live", "completed"].map((st) => (
          <button
            key={st || "all"}
            type="button"
            onClick={() => setStatusFilter(st)}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
              statusFilter === st
                ? "bg-emerald-600 text-white"
                : "border border-slate-800 bg-slate-900 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {st || "All"}
          </button>
        ))}
      </div>

      {feedback.text && (
        <p
          className={`text-xs ${
            feedback.type === "error" ? "text-rose-400" : "text-emerald-400"
          }`}
        >
          {feedback.text}
        </p>
      )}

      {editingMatch && (
        <form
          onSubmit={handleSaveEdit}
          className="space-y-4 rounded-2xl border border-emerald-500/30 bg-slate-900 p-5"
        >
          <h2 className="text-sm font-semibold text-white">
            Edit Match: {editingMatch.title}
          </h2>
          <div className="grid gap-3 sm:grid-cols-4">
            <input
              type="text"
              required
              value={editForm.title}
              onChange={(e) =>
                setEditForm((prev) => ({ ...prev, title: e.target.value }))
              }
              placeholder="Title"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white sm:col-span-2"
            />
            <input
              type="text"
              value={editForm.venue}
              onChange={(e) =>
                setEditForm((prev) => ({ ...prev, venue: e.target.value }))
              }
              placeholder="Venue"
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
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
              className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={busyId === editingMatch._id}
              className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white"
            >
              Save Changes
            </button>
            <button
              type="button"
              onClick={() => setEditingMatch(null)}
              className="rounded-lg border border-slate-700 px-4 py-1.5 text-xs text-slate-300"
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <p className="py-10 text-center text-sm text-slate-400">
          Loading matches...
        </p>
      ) : matches.length === 0 ? (
        <div className="rounded-xl border border-slate-800 bg-slate-900/50 p-10 text-center text-sm text-slate-400">
          No matches found.
        </div>
      ) : (
        <div className="space-y-3">
          {matches.map((m) => (
            <div
              key={m._id}
              className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-800 bg-slate-900/60 p-4"
            >
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-bold text-white">{m.title}</span>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] font-semibold uppercase text-slate-300">
                    {m.status}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  {m.format} · {m.oversPerInnings} ov
                  {m.venue ? ` · ${m.venue}` : ""}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label={`Change status for ${m.title}`}
                  value={m.status}
                  disabled={busyId === m._id}
                  onChange={(e) => handleStatusChange(m._id, e.target.value)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-slate-200"
                >
                  <option value="upcoming">upcoming</option>
                  <option value="live">live</option>
                  <option value="completed">completed</option>
                </select>

                <button
                  type="button"
                  disabled={busyId === m._id || m.status === "completed"}
                  onClick={() => handleSimulate(m._id, "start")}
                  className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
                >
                  Start Sim
                </button>
                <button
                  type="button"
                  disabled={busyId === m._id || m.status === "completed"}
                  onClick={() => handleSimulate(m._id, "step")}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 disabled:opacity-50"
                >
                  Step
                </button>
                <button
                  type="button"
                  disabled={busyId === m._id}
                  onClick={() => startEdit(m)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busyId === m._id}
                  onClick={() => handleDelete(m._id)}
                  className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  Delete
                </button>
                <Link
                  to={`/matches/${m._id}`}
                  className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-400"
                >
                  Details
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </main>
  );
}

export default ManageMatchesPage;
