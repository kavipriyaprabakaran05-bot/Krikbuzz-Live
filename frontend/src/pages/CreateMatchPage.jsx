import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { isAdminRole } from "../services/authService.js";
import { createMatch } from "../services/matchService.js";

function parsePlayersList(rawText) {
  return rawText
    .split(/[\n,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function CreateMatchPage({ user }) {
  const navigate = useNavigate();

  const [title, setTitle] = useState("");
  const [format, setFormat] = useState("T20");
  const [venue, setVenue] = useState("");
  const [matchDate, setMatchDate] = useState(
    new Date().toISOString().slice(0, 16)
  );
  const [oversPerInnings, setOversPerInnings] = useState(20);

  const [teamAName, setTeamAName] = useState("");
  const [teamAShort, setTeamAShort] = useState("");
  const [teamALogo, setTeamALogo] = useState("");
  const [teamAPlayers, setTeamAPlayers] = useState("");

  const [teamBName, setTeamBName] = useState("");
  const [teamBShort, setTeamBShort] = useState("");
  const [teamBLogo, setTeamBLogo] = useState("");
  const [teamBPlayers, setTeamBPlayers] = useState("");

  const [tossWinner, setTossWinner] = useState("teamA");
  const [tossDecision, setTossDecision] = useState("bat");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  if (!isAdminRole(user?.role)) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-center">
        <p className="text-sm text-rose-400">
          Administrator privileges are required to create matches.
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

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    const parsedA = parsePlayersList(teamAPlayers);
    const parsedB = parsePlayersList(teamBPlayers);

    if (!teamAName.trim() || !teamAShort.trim() || !teamBName.trim() || !teamBShort.trim()) {
      setError("Both Team A and Team B require a name and initials.");
      return;
    }

    if (parsedA.length === 0 || parsedB.length === 0) {
      setError("Please enter at least one player for both Team A and Team B.");
      return;
    }

    if (!venue.trim()) {
      setError("Venue is required.");
      return;
    }

    const shortA = teamAShort.trim().toUpperCase();
    const shortB = teamBShort.trim().toUpperCase();

    setSubmitting(true);
    try {
      const payload = {
        title: title.trim() || `${shortA} vs ${shortB} (${format})`,
        format,
        venue: venue.trim(),
        matchDate: new Date(matchDate).toISOString(),
        oversPerInnings: Number(oversPerInnings),
        teamA: {
          name: teamAName.trim(),
          shortName: shortA,
          logoUrl: teamALogo.trim(),
          players: parsedA,
        },
        teamB: {
          name: teamBName.trim(),
          shortName: shortB,
          logoUrl: teamBLogo.trim(),
          players: parsedB,
        },
        toss: {
          winner: tossWinner === "teamA" ? shortA : shortB,
          decision: tossDecision,
        },
      };

      const data = await createMatch(payload);
      navigate(`/matches/${data.match._id}`);
    } catch (err) {
      setError(
        err.response?.data?.error || err.message || "Failed to create match"
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <div className="flex items-center justify-between">
        <div>
          <Link
            to="/admin"
            className="text-xs font-medium text-emerald-400 hover:underline"
          >
            ← Back to Admin Dashboard
          </Link>
          <h1 className="mt-1 text-2xl font-bold text-white">Create Match</h1>
        </div>
      </div>

      <form
        onSubmit={handleSubmit}
        className="space-y-6 rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label
              htmlFor="cm-title"
              className="block text-xs font-medium text-slate-300"
            >
              Match Title (optional — auto-generated if left blank)
            </label>
            <input
              id="cm-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. India vs Australia - 1st T20I"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cm-format"
              className="block text-xs font-medium text-slate-300"
            >
              Match Format *
            </label>
            <select
              id="cm-format"
              value={format}
              onChange={(e) => {
                const next = e.target.value;
                setFormat(next);
                if (next === "T20") setOversPerInnings(20);
                if (next === "ODI") setOversPerInnings(50);
                if (next === "Test") setOversPerInnings(90);
              }}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="T20">T20</option>
              <option value="ODI">ODI</option>
              <option value="Test">Test</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="cm-overs"
              className="block text-xs font-medium text-slate-300"
            >
              Number of Overs *
            </label>
            <input
              id="cm-overs"
              type="number"
              min={1}
              max={450}
              required
              value={oversPerInnings}
              onChange={(e) => setOversPerInnings(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cm-venue"
              className="block text-xs font-medium text-slate-300"
            >
              Venue *
            </label>
            <input
              id="cm-venue"
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="Wankhede Stadium, Mumbai"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="cm-date"
              className="block text-xs font-medium text-slate-300"
            >
              Match Date &amp; Time *
            </label>
            <input
              id="cm-date"
              type="datetime-local"
              required
              value={matchDate}
              onChange={(e) => setMatchDate(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-6 border-t border-slate-800 pt-6 md:grid-cols-2">
          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h2 className="text-sm font-semibold text-emerald-400">Team A</h2>
            <div>
              <label
                htmlFor="cm-teama-name"
                className="block text-xs font-medium text-slate-300"
              >
                Team A Name *
              </label>
              <input
                id="cm-teama-name"
                type="text"
                required
                value={teamAName}
                onChange={(e) => setTeamAName(e.target.value)}
                placeholder="India"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cm-teama-short"
                  className="block text-xs font-medium text-slate-300"
                >
                  Initials *
                </label>
                <input
                  id="cm-teama-short"
                  type="text"
                  required
                  maxLength={6}
                  value={teamAShort}
                  onChange={(e) => setTeamAShort(e.target.value)}
                  placeholder="IND"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm uppercase text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="cm-teama-logo"
                  className="block text-xs font-medium text-slate-300"
                >
                  Logo URL (optional)
                </label>
                <input
                  id="cm-teama-logo"
                  type="url"
                  value={teamALogo}
                  onChange={(e) => setTeamALogo(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="cm-teama-players"
                className="block text-xs font-medium text-slate-300"
              >
                Team A Players (comma or newline separated) *
              </label>
              <textarea
                id="cm-teama-players"
                rows={4}
                required
                value={teamAPlayers}
                onChange={(e) => setTeamAPlayers(e.target.value)}
                placeholder="R. Sharma, S. Gill, V. Kohli, ..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/50 p-4">
            <h2 className="text-sm font-semibold text-sky-400">Team B</h2>
            <div>
              <label
                htmlFor="cm-teamb-name"
                className="block text-xs font-medium text-slate-300"
              >
                Team B Name *
              </label>
              <input
                id="cm-teamb-name"
                type="text"
                required
                value={teamBName}
                onChange={(e) => setTeamBName(e.target.value)}
                placeholder="Australia"
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="cm-teamb-short"
                  className="block text-xs font-medium text-slate-300"
                >
                  Initials *
                </label>
                <input
                  id="cm-teamb-short"
                  type="text"
                  required
                  maxLength={6}
                  value={teamBShort}
                  onChange={(e) => setTeamBShort(e.target.value)}
                  placeholder="AUS"
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm uppercase text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="cm-teamb-logo"
                  className="block text-xs font-medium text-slate-300"
                >
                  Logo URL (optional)
                </label>
                <input
                  id="cm-teamb-logo"
                  type="url"
                  value={teamBLogo}
                  onChange={(e) => setTeamBLogo(e.target.value)}
                  placeholder="https://..."
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label
                htmlFor="cm-teamb-players"
                className="block text-xs font-medium text-slate-300"
              >
                Team B Players (comma or newline separated) *
              </label>
              <textarea
                id="cm-teamb-players"
                rows={4}
                required
                value={teamBPlayers}
                onChange={(e) => setTeamBPlayers(e.target.value)}
                placeholder="T. Head, M. Marsh, S. Smith, ..."
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
              />
            </div>
          </div>
        </div>

        <div className="grid gap-4 border-t border-slate-800 pt-6 sm:grid-cols-2">
          <div>
            <label
              htmlFor="cm-toss-winner"
              className="block text-xs font-medium text-slate-300"
            >
              Toss Winner *
            </label>
            <select
              id="cm-toss-winner"
              value={tossWinner}
              onChange={(e) => setTossWinner(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="teamA">
                {teamAName.trim() || "Team A"} (
                {teamAShort.trim().toUpperCase() || "A"})
              </option>
              <option value="teamB">
                {teamBName.trim() || "Team B"} (
                {teamBShort.trim().toUpperCase() || "B"})
              </option>
            </select>
          </div>

          <div>
            <label
              htmlFor="cm-toss-decision"
              className="block text-xs font-medium text-slate-300"
            >
              Toss Decision *
            </label>
            <select
              id="cm-toss-decision"
              value={tossDecision}
              onChange={(e) => setTossDecision(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
            >
              <option value="bat">Bat First</option>
              <option value="bowl">Bowl First</option>
            </select>
          </div>
        </div>

        {error && (
          <p role="alert" className="text-xs text-rose-400">
            {error}
          </p>
        )}

        <div className="flex flex-wrap justify-end gap-3">
          <Link
            to="/admin"
            className="rounded-lg border border-slate-700 px-4 py-2 text-xs font-semibold text-slate-300 hover:bg-slate-800"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={submitting}
            className="rounded-lg bg-emerald-600 px-5 py-2.5 text-xs font-semibold text-white transition hover:bg-emerald-500 disabled:opacity-50"
          >
            {submitting ? "Creating Match..." : "Create Match"}
          </button>
        </div>
      </form>
    </main>
  );
}

export default CreateMatchPage;
