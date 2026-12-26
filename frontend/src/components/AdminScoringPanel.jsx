import { useEffect, useState } from "react";
import { recordDelivery, undoLastDelivery } from "../services/matchService.js";

const RUN_BUTTONS = [0, 1, 2, 3, 4, 6];
const WICKET_KINDS = ["bowled", "caught", "lbw", "run out"];

function AdminScoringPanel({ match, onMatchChange }) {
  const activeInnings = match?.innings?.[match.currentInnings === 2 ? 1 : 0];
  const battingTeamObj =
    activeInnings?.battingTeam === match?.teams?.teamA?.shortName
      ? match?.teams?.teamA
      : match?.teams?.teamB;
  const bowlingTeamObj =
    activeInnings?.bowlingTeam === match?.teams?.teamA?.shortName
      ? match?.teams?.teamA
      : match?.teams?.teamB;

  const batters = battingTeamObj?.players || [];
  const bowlers = bowlingTeamObj?.players || [];

  const [striker, setStriker] = useState("");
  const [nonStriker, setNonStriker] = useState("");
  const [bowler, setBowler] = useState("");
  const [extraMode, setExtraMode] = useState("none");
  const [wicketKind, setWicketKind] = useState("caught");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (activeInnings) {
      setStriker(activeInnings.striker || batters[0] || "");
      setNonStriker(activeInnings.nonStriker || batters[1] || "");
      setBowler(
        activeInnings.currentBowler || bowlers[bowlers.length - 1] || ""
      );
    }
  }, [
    activeInnings?.striker,
    activeInnings?.nonStriker,
    activeInnings?.currentBowler,
  ]);

  if (!match) return null;

  const isCompleted = match.status === "completed";

  async function submitBall({ runsOffBat = 0, isWicket = false }) {
    setBusy(true);
    setError("");
    try {
      const extraType = extraMode;
      const extraRuns = extraType === "wide" || extraType === "noball" ? 1 : 0;

      const data = await recordDelivery(match._id, {
        runsOffBat,
        extraType,
        extraRuns,
        isWicket,
        wicketKind: isWicket ? wicketKind : null,
        batsman: striker || undefined,
        nonStriker: nonStriker || undefined,
        bowler: bowler || undefined,
      });

      if (data.match) {
        onMatchChange?.(data.match);
      }
      setExtraMode("none");
    } catch (err) {
      setError(
        err.response?.data?.error || err.message || "Failed to record delivery"
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleUndo() {
    setBusy(true);
    setError("");
    try {
      const data = await undoLastDelivery(match._id);
      if (data.match) {
        onMatchChange?.(data.match);
      }
    } catch (err) {
      setError(err.response?.data?.error || err.message || "Undo failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-2xl border border-emerald-500/30 bg-slate-900/80 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-white">
            Admin Live Scoring Panel
          </h2>
          <p className="text-[11px] text-slate-400">
            Record ball-by-ball deliveries or undo the last ball.
          </p>
        </div>
        <button
          type="button"
          disabled={busy || (match.lastSeq || 0) === 0}
          onClick={handleUndo}
          className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-300 transition hover:bg-amber-500/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Undo Last Ball
        </button>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div>
          <label
            htmlFor="score-striker"
            className="block text-[11px] font-medium text-slate-400"
          >
            Striker
          </label>
          {batters.length > 0 ? (
            <select
              id="score-striker"
              value={striker}
              onChange={(e) => setStriker(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            >
              {batters.map((p) => (
                <option key={`s-${p}`} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="score-striker"
              type="text"
              value={striker}
              onChange={(e) => setStriker(e.target.value)}
              placeholder="Striker name"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          )}
        </div>

        <div>
          <label
            htmlFor="score-nonstriker"
            className="block text-[11px] font-medium text-slate-400"
          >
            Non-Striker
          </label>
          {batters.length > 0 ? (
            <select
              id="score-nonstriker"
              value={nonStriker}
              onChange={(e) => setNonStriker(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            >
              {batters.map((p) => (
                <option key={`ns-${p}`} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="score-nonstriker"
              type="text"
              value={nonStriker}
              onChange={(e) => setNonStriker(e.target.value)}
              placeholder="Non-striker name"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          )}
        </div>

        <div>
          <label
            htmlFor="score-bowler"
            className="block text-[11px] font-medium text-slate-400"
          >
            Bowler
          </label>
          {bowlers.length > 0 ? (
            <select
              id="score-bowler"
              value={bowler}
              onChange={(e) => setBowler(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            >
              {bowlers.map((p) => (
                <option key={`bw-${p}`} value={p}>
                  {p}
                </option>
              ))}
            </select>
          ) : (
            <input
              id="score-bowler"
              type="text"
              value={bowler}
              onChange={(e) => setBowler(e.target.value)}
              placeholder="Bowler name"
              className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-xs text-white"
            />
          )}
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <span className="text-[11px] font-medium text-slate-400">Extras:</span>
        {[
          { id: "none", label: "Normal" },
          { id: "wide", label: "Wide (+1)" },
          { id: "noball", label: "No-Ball (+1)" },
        ].map((ext) => (
          <button
            key={ext.id}
            type="button"
            disabled={busy || isCompleted}
            onClick={() => setExtraMode(ext.id)}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              extraMode === ext.id
                ? "bg-sky-600 text-white"
                : "border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800"
            }`}
          >
            {ext.label}
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        {RUN_BUTTONS.map((runs) => (
          <button
            key={runs}
            type="button"
            disabled={busy || isCompleted}
            onClick={() => submitBall({ runsOffBat: runs, isWicket: false })}
            className={`min-w-[44px] rounded-lg px-3.5 py-2 text-sm font-bold transition disabled:opacity-40 ${
              runs === 4 || runs === 6
                ? "bg-emerald-600 text-white hover:bg-emerald-500"
                : "border border-slate-700 bg-slate-950 text-white hover:bg-slate-800"
            }`}
          >
            {runs}
          </button>
        ))}

        <div className="ml-auto flex items-center gap-2">
          <select
            aria-label="Wicket dismissal type"
            value={wicketKind}
            disabled={busy || isCompleted}
            onChange={(e) => setWicketKind(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 text-xs text-slate-200"
          >
            {WICKET_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || isCompleted}
            onClick={() => submitBall({ runsOffBat: 0, isWicket: true })}
            className="rounded-lg bg-rose-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-rose-500 disabled:opacity-40"
          >
            Wicket
          </button>
        </div>
      </div>

      {error && <p className="mt-3 text-xs text-rose-400">{error}</p>}
    </section>
  );
}

export default AdminScoringPanel;
