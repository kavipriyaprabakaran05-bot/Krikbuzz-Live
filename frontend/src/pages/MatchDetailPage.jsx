import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import AdminScoringPanel from "../components/AdminScoringPanel.jsx";
import AiMatchPanel from "../components/AiMatchPanel.jsx";
import FanChat from "../components/FanChat.jsx";
import PredictionPanel from "../components/PredictionPanel.jsx";
import ReactionBar from "../components/ReactionBar.jsx";
import { isAdminRole } from "../services/authService.js";
import { getCurrentOverBalls, mergeBalls } from "../services/ballBuffer.js";
import { getMatchById, simulateMatch } from "../services/matchService.js";
import { createMatchSocket } from "../services/socket.js";

const STATUS_BADGES = {
  connected: "bg-emerald-500/15 text-emerald-400 ring-emerald-500/35",
  connecting: "bg-amber-500/15 text-amber-300 ring-amber-500/35",
  reconnecting: "bg-amber-500/15 text-amber-300 ring-amber-500/35",
  disconnected: "bg-slate-700/40 text-slate-300 ring-slate-600/40",
  error: "bg-rose-500/15 text-rose-400 ring-rose-500/35",
};

const VALID_TABS = new Set(["feed", "scorecard", "predictions", "leaderboard"]);

function formatOvers(legalDeliveries = 0) {
  return `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`;
}

function getBallBadge(ball) {
  const extraType = ball.extraType || ball.extras?.type;
  const isExtra = extraType && extraType !== "none";
  const label = ball.isWicket
    ? "W"
    : extraType === "wide"
      ? "Wd"
      : extraType === "noball"
        ? "Nb"
        : String(ball.totalRuns);

  const style = ball.isWicket
    ? "bg-rose-600 text-white shadow-sm shadow-rose-600/30"
    : ball.runsOffBat === 6
      ? "bg-purple-500 text-white shadow-sm shadow-purple-500/35 ring-1 ring-amber-300/60"
      : ball.runsOffBat === 4
        ? "bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/30"
        : isExtra
          ? "bg-slate-700 text-slate-200 ring-1 ring-slate-500/50"
          : "bg-slate-800 text-slate-200";

  return { label, style };
}

function MatchDetailPage({ user, onWsStatusChange, onLiveMatchChange }) {
  const { id: matchId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const [match, setMatch] = useState(null);
  const [balls, setBalls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [connectionStatus, setConnectionStatus] = useState("disconnected");
  const [liveLeaderboard, setLiveLeaderboard] = useState(null);
  const [latestChatMessage, setLatestChatMessage] = useState(null);
  const [rightTab, setRightTab] = useState("chat");
  const [newestSeq, setNewestSeq] = useState(null);
  const [simLoading, setSimLoading] = useState(false);

  const tabParam = searchParams.get("tab");
  const leftTab = VALID_TABS.has(tabParam) ? tabParam : "feed";

  function setLeftTab(nextTab) {
    setSearchParams({ tab: nextTab }, { replace: true });
  }

  const lastSeqRef = useRef(0);
  const sidebarRef = useRef(null);
  const workspaceRef = useRef(null);
  const isAdmin = isAdminRole(user?.role);

  useEffect(() => {
    onWsStatusChange?.(connectionStatus);
  }, [connectionStatus, onWsStatusChange]);

  useEffect(() => {
    if (!match) return;
    const latest = balls.length > 0 ? balls[balls.length - 1] : null;
    onLiveMatchChange?.({ matchId, match, latestBall: latest });
  }, [matchId, match, balls, onLiveMatchChange]);

  useEffect(() => {
    return () => {
      onWsStatusChange?.("disconnected");
      onLiveMatchChange?.(null);
    };
  }, [onWsStatusChange, onLiveMatchChange]);

  useEffect(() => {
    if (!matchId) return undefined;

    let cancelled = false;
    setLoading(true);
    setError("");
    setBalls([]);
    lastSeqRef.current = 0;

    getMatchById(matchId)
      .then((data) => {
        if (cancelled) return;
        setMatch(data.match);
        const merged = mergeBalls([], data.balls || []);
        setBalls(merged.balls);
        lastSeqRef.current = merged.lastSeq;
      })
      .catch((err) => {
        if (cancelled) return;
        setError(
          err.response?.data?.error || err.message || "Failed to load match"
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    const cleanupSocket = createMatchSocket({
      matchId,
      getLastSeq: () => lastSeqRef.current,
      onStatusChange: setConnectionStatus,
      onError: (msg) => setError((prev) => prev || msg),
      onSync: (payload) => {
        if (payload.match) setMatch(payload.match);
        setBalls((prev) => {
          const merged = mergeBalls(prev, payload.balls || []);
          lastSeqRef.current = merged.lastSeq;
          return merged.balls;
        });
      },
      onBall: (ball) => {
        setNewestSeq(ball.seq);
        setBalls((prev) => {
          const merged = mergeBalls(prev, [ball]);
          lastSeqRef.current = merged.lastSeq;
          return merged.balls;
        });
      },
      onMatchUpdate: (updated, eventType) => {
        if (!updated) return;
        setMatch(updated);
        if (eventType === "match_reset") {
          setBalls([]);
          lastSeqRef.current = 0;
        }
      },
      onUndo: (payload) => {
        if (payload.match) setMatch(payload.match);
        setBalls((prev) => {
          const filtered = prev.filter((b) => b.seq !== payload.undoneSeq);
          lastSeqRef.current =
            filtered.length > 0 ? filtered[filtered.length - 1].seq : 0;
          return filtered;
        });
      },
      onLeaderboard: (payload) => {
        setLiveLeaderboard(payload.leaderboard || []);
      },
      onChatMessage: (message) => {
        setLatestChatMessage(message);
      },
      onAiCommentary: (payload) => {
        setBalls((prev) =>
          prev.map((b) =>
            b.seq === payload.seq
              ? {
                  ...b,
                  aiCommentary: payload.aiCommentary || payload.commentary,
                  aiCommentaryStatus: payload.aiCommentaryStatus,
                }
              : b
          )
        );
      },
      onInningsSummary: (payload) => {
        setMatch((prev) => {
          if (!prev?.innings) return prev;
          const idx = payload.inningsNumber === 2 ? 1 : 0;
          const updatedInnings = prev.innings.map((inn, i) =>
            i === idx
              ? {
                  ...inn,
                  aiSummary: payload.aiSummary,
                  aiSummaryStatus: payload.aiSummaryStatus,
                }
              : inn
          );
          return { ...prev, innings: updatedInnings };
        });
      },
    });

    return () => {
      cancelled = true;
      cleanupSocket();
    };
  }, [matchId]);

  useEffect(() => {
    if (newestSeq === null) return undefined;
    const t = setTimeout(() => setNewestSeq(null), 1600);
    return () => clearTimeout(t);
  }, [newestSeq]);

  async function handleAdminSim(action) {
    setSimLoading(true);
    try {
      const data = await simulateMatch(matchId, action);
      if (data.match) setMatch(data.match);
    } catch (err) {
      setError(err.response?.data?.error || err.message);
    } finally {
      setSimLoading(false);
    }
  }

  function jumpToAskMatch() {
    setRightTab("ask");
    sidebarRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function jumpToPredictions() {
    setLeftTab("predictions");
    workspaceRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  if (loading) {
    return (
      <main className="mx-auto max-w-[1200px] space-y-5 px-4 py-6">
        <div className="kb-skeleton h-8 w-52 rounded-lg" />
        <div className="kb-skeleton h-48 w-full rounded-2xl" />
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="kb-skeleton h-80 rounded-2xl lg:col-span-8" />
          <div className="kb-skeleton h-80 rounded-2xl lg:col-span-4" />
        </div>
      </main>
    );
  }

  if (error && !match) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 text-center">
        <p className="text-sm text-rose-400">{error}</p>
        <Link
          to="/matches"
          className="mt-4 inline-block rounded-lg bg-slate-800 px-4 py-2 text-xs font-semibold text-white"
        >
          Back to Matches
        </Link>
      </main>
    );
  }

  const activeInnings = match?.innings?.[match.currentInnings === 2 ? 1 : 0];
  const latestBall = balls.length > 0 ? balls[balls.length - 1] : null;
  const runs = latestBall?.scoreAfterBall?.runs ?? activeInnings?.runs ?? 0;
  const wickets =
    latestBall?.scoreAfterBall?.wickets ?? activeInnings?.wickets ?? 0;
  const legalDeliveries = activeInnings?.legalDeliveries || 0;
  const overs =
    latestBall?.scoreAfterBall?.overs ?? formatOvers(legalDeliveries);
  const runRate =
    latestBall?.scoreAfterBall?.runRate ?? activeInnings?.runRate ?? 0;
  const requiredRunRate =
    latestBall?.scoreAfterBall?.requiredRunRate ??
    activeInnings?.requiredRunRate ??
    null;
  const extrasTotal = activeInnings?.extras?.total ?? 0;
  const currentStriker =
    activeInnings?.striker || latestBall?.scoreAfterBall?.striker || "—";
  const currentNonStriker =
    activeInnings?.nonStriker || latestBall?.scoreAfterBall?.nonStriker || "—";
  const currentBowler =
    activeInnings?.currentBowler ||
    latestBall?.scoreAfterBall?.currentBowler ||
    "—";

  const effectiveLegalForOver =
    match?.status === "completed" && legalDeliveries > 0 && legalDeliveries % 6 === 0
      ? legalDeliveries - 1
      : legalDeliveries;
  const currentOverBalls = getCurrentOverBalls(
    balls,
    match?.currentInnings || 1,
    effectiveLegalForOver
  );
  const recentBalls = [...balls].reverse().slice(0, 24);

  const teamAShort = match?.teams?.teamA?.shortName || "TMA";
  const teamBShort = match?.teams?.teamB?.shortName || "TMB";
  const battingTeamShort = activeInnings?.battingTeam || teamAShort;
  const battingTeamName =
    battingTeamShort === teamBShort
      ? match?.teams?.teamB?.name
      : match?.teams?.teamA?.name;

  const extrasBreakdown = activeInnings?.extras || {};
  const boundariesCount = balls.filter(
    (b) => b.runsOffBat === 4 || b.runsOffBat === 6
  ).length;
  const foursCount = balls.filter((b) => b.runsOffBat === 4).length;
  const sixesCount = balls.filter((b) => b.runsOffBat === 6).length;

  return (
    <main className="mx-auto max-w-[1200px] space-y-5 px-3 py-4 sm:px-4 sm:py-6">
      {/* Full-Width Hero Scoreboard Banner */}
      <section className="relative overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br from-[#0a1429] via-[#0d1c36] to-[#08241d] p-4 shadow-2xl sm:p-6">
        {/* Subtle Stadium / Pitch SVG Texture */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"
          viewBox="0 0 800 240"
          preserveAspectRatio="none"
        >
          <ellipse
            cx="400"
            cy="120"
            rx="340"
            ry="100"
            fill="none"
            stroke="#34d399"
            strokeWidth="1.5"
          />
          <ellipse
            cx="400"
            cy="120"
            rx="210"
            ry="62"
            fill="none"
            stroke="#94a3b8"
            strokeWidth="1"
            strokeDasharray="6 6"
          />
          <rect
            x="345"
            y="102"
            width="110"
            height="36"
            rx="4"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="1.2"
          />
        </svg>

        <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/matches"
              className="text-xs font-semibold text-emerald-400 hover:underline"
            >
              ← Matches
            </Link>
            <span className="text-slate-600">•</span>
            <h1 className="text-sm font-extrabold tracking-tight text-white sm:text-base">
              {match?.title}
            </h1>
            {match?.venue && (
              <span className="hidden text-xs text-slate-400 md:inline">
                · {match.venue}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ${
                STATUS_BADGES[connectionStatus] || STATUS_BADGES.disconnected
              }`}
            >
              {connectionStatus === "connected" && (
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
              )}
              {connectionStatus === "connected" ? "Live" : connectionStatus}
            </span>
            <span className="tabular-nums rounded-md border border-slate-800 bg-slate-950/80 px-2 py-0.5 font-mono text-[11px] text-slate-300">
              seq #{lastSeqRef.current}
            </span>
          </div>
        </div>

        <div className="relative z-10 mt-4 grid gap-5 md:grid-cols-12 md:items-center">
          {/* Left: Team Crests & Big Score */}
          <div className="md:col-span-5">
            <div className="flex items-center gap-3">
              <div className="flex -space-x-2">
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-xs font-black ring-2 ${
                    battingTeamShort === teamAShort
                      ? "bg-emerald-500/20 text-emerald-300 ring-emerald-400/60"
                      : "bg-slate-800 text-slate-300 ring-slate-900"
                  }`}
                >
                  {teamAShort}
                </span>
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-xs font-black ring-2 ${
                    battingTeamShort === teamBShort
                      ? "bg-emerald-500/20 text-emerald-300 ring-emerald-400/60"
                      : "bg-slate-800 text-slate-300 ring-slate-900"
                  }`}
                >
                  {teamBShort}
                </span>
              </div>

              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  {battingTeamName} · Innings {match?.currentInnings}
                </p>
                <div className="flex flex-wrap items-baseline gap-2.5">
                  <span className="tabular-nums text-3xl font-black tracking-tight text-white sm:text-4xl">
                    {runs}/{wickets}
                  </span>
                  <span className="tabular-nums text-sm font-semibold text-slate-300">
                    ({overs})
                  </span>
                  <span className="tabular-nums text-xs font-bold text-emerald-400">
                    CRR {Number(runRate).toFixed(2)}
                  </span>
                </div>
              </div>
            </div>

            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-300">
              <span>
                Striker:{" "}
                <strong className="text-emerald-400">{currentStriker}*</strong>
              </span>
              <span>
                Non-Striker: <strong>{currentNonStriker}</strong>
              </span>
              <span>
                Bowler: <strong className="text-sky-400">{currentBowler}</strong>
              </span>
            </div>
          </div>

          {/* Center: THIS OVER Last 6 Balls Strip */}
          <div className="md:col-span-4">
            <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-400">
              This Over
            </p>
            {currentOverBalls.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500">
                No deliveries bowled in this over yet
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                {currentOverBalls.map((b) => {
                  const { label, style } = getBallBadge(b);
                  return (
                    <span
                      key={`hero-${b.seq}`}
                      title={`Over ${b.displayOver}: ${b.commentary}`}
                      className={`tabular-nums inline-flex h-8 w-8 items-center justify-center rounded-full text-xs font-extrabold ${style}`}
                    >
                      {label}
                    </span>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Match Status Pill + Quick CTAs */}
          <div className="flex flex-wrap items-center justify-between gap-3 md:col-span-3 md:flex-col md:items-end">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                {match?.status}
              </span>
              {requiredRunRate !== null && (
                <span className="tabular-nums rounded-full border border-amber-500/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-bold text-amber-300">
                  RRR {Number(requiredRunRate).toFixed(2)}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={jumpToPredictions}
                className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/30 transition hover:bg-emerald-500"
              >
                Make Prediction
              </button>
              <button
                type="button"
                onClick={jumpToAskMatch}
                className="rounded-xl bg-sky-600 px-3 py-2 text-xs font-bold text-white shadow-sm shadow-sky-600/30 transition hover:bg-sky-500"
              >
                Ask AI
              </button>
            </div>
          </div>
        </div>

        {match?.result && (
          <p className="relative z-10 mt-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300">
            {match.result}
          </p>
        )}
      </section>

      {isAdmin && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#0b1324] p-3">
          <span className="mr-2 text-xs font-semibold text-slate-300">
            Simulator Controls:
          </span>
          <button
            type="button"
            disabled={simLoading || match?.status === "completed"}
            onClick={() => handleAdminSim("start")}
            className="rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
          >
            Start 3s Sim
          </button>
          <button
            type="button"
            disabled={simLoading || match?.status === "completed"}
            onClick={() => handleAdminSim("step")}
            className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 disabled:opacity-50"
          >
            Step 1 Ball
          </button>
          <button
            type="button"
            disabled={simLoading || match?.status === "completed"}
            onClick={() => handleAdminSim("stop")}
            className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
          >
            Stop Sim
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="text-xs text-rose-400">
          {error}
        </p>
      )}

      {/* Main 2-Column Broadcast Workspace (65% Left / 35% Right) */}
      <div ref={workspaceRef} className="grid gap-6 lg:grid-cols-12">
        {/* LEFT COLUMN: Live Feed, Scorecard, Predictions & Leaderboard */}
        <section className="space-y-5 lg:col-span-8">
          {isAdmin && (
            <AdminScoringPanel match={match} onMatchChange={setMatch} />
          )}

          <div className="rounded-2xl border border-slate-800/90 bg-[#0b1324] p-4 shadow-lg sm:p-5">
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-950 p-1 sm:grid-cols-4">
              {[
                { key: "feed", label: "Live Feed" },
                { key: "scorecard", label: "Scorecard" },
                { key: "predictions", label: "Predictions" },
                { key: "leaderboard", label: "Leaderboard" },
              ].map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setLeftTab(tab.key)}
                  className={`rounded-lg py-2 text-xs font-bold transition ${
                    leftTab === tab.key
                      ? "bg-emerald-600 text-white shadow-sm"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {leftTab === "feed" && (
              <div className="mt-4">
                {recentBalls.length === 0 ? (
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-8 text-center text-xs text-slate-400">
                    Waiting for the first delivery...
                  </div>
                ) : (
                  <ul className="max-h-[36rem] space-y-2.5 overflow-y-auto pr-1">
                    {recentBalls.map((ball) => {
                      const { label, style } = getBallBadge(ball);
                      const isNewest = newestSeq === ball.seq;
                      return (
                        <li
                          key={ball.seq}
                          className={`flex items-start gap-3 rounded-xl border px-3.5 py-3 text-xs transition-all duration-300 ${
                            isNewest
                              ? "border-emerald-400/75 bg-emerald-950/30 shadow-md shadow-emerald-950/40"
                              : "border-slate-800/80 bg-slate-950/70 hover:border-slate-700"
                          }`}
                        >
                          <span
                            className={`tabular-nums mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-extrabold ${style}`}
                          >
                            {label}
                          </span>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="tabular-nums font-mono text-[11px] font-bold text-emerald-400">
                                Ov {ball.displayOver}
                              </span>
                              <span className="tabular-nums font-mono text-[10px] text-slate-500">
                                #{ball.seq}
                              </span>
                            </div>
                            <p className="mt-0.5 text-slate-200">
                              {ball.commentary}
                            </p>
                            {ball.aiCommentary && (
                              <p className="mt-1.5 rounded-lg border border-sky-500/20 bg-sky-950/30 px-2.5 py-1.5 text-[11px] text-sky-300">
                                <span className="font-bold text-sky-400">
                                  AI:
                                </span>{" "}
                                {ball.aiCommentary}
                              </p>
                            )}
                            <ReactionBar />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            )}

            {leftTab === "scorecard" && (
              <div className="mt-4 space-y-4">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Total Score
                    </p>
                    <p className="tabular-nums mt-1 text-xl font-black text-white">
                      {runs}/{wickets}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Run Rate
                    </p>
                    <p className="tabular-nums mt-1 text-xl font-black text-emerald-400">
                      {Number(runRate).toFixed(2)}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Legal Balls
                    </p>
                    <p className="tabular-nums mt-1 text-xl font-black text-slate-100">
                      {legalDeliveries}
                    </p>
                  </div>
                  <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                      Extras
                    </p>
                    <p className="tabular-nums mt-1 text-xl font-black text-amber-300">
                      {extrasTotal}
                    </p>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
                    <h3 className="font-bold uppercase tracking-wider text-slate-400">
                      On Crease
                    </h3>
                    <div className="mt-2.5 space-y-2">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Striker</span>
                        <span className="font-bold text-emerald-400">
                          {currentStriker}*
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Non-Striker</span>
                        <span className="font-semibold text-slate-200">
                          {currentNonStriker}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Current Bowler</span>
                        <span className="font-bold text-sky-400">
                          {currentBowler}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4 text-xs">
                    <h3 className="font-bold uppercase tracking-wider text-slate-400">
                      Innings Breakdown
                    </h3>
                    <div className="mt-2.5 space-y-2">
                      <div className="flex justify-between">
                        <span className="text-slate-400">Boundaries</span>
                        <span className="tabular-nums font-bold text-slate-100">
                          {boundariesCount} ({foursCount}×4 · {sixesCount}×6)
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Wides / No-Balls</span>
                        <span className="tabular-nums font-semibold text-slate-200">
                          {extrasBreakdown.wides ?? 0} wd ·{" "}
                          {extrasBreakdown.noBalls ?? 0} nb
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-400">Overs Bowled</span>
                        <span className="tabular-nums font-semibold text-slate-200">
                          {overs} / {match?.oversPerInnings || 20}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {(leftTab === "predictions" || leftTab === "leaderboard") && (
              <PredictionPanel
                matchId={matchId}
                match={match}
                user={user}
                liveLeaderboard={liveLeaderboard}
                ballCount={balls.length}
                focus={leftTab}
              />
            )}
          </div>
        </section>

        {/* RIGHT COLUMN: Sticky Social & AI Sidebar */}
        <aside
          ref={sidebarRef}
          className="rounded-2xl border border-slate-800/90 bg-[#0b1324] p-4 shadow-lg sm:p-5 lg:col-span-4 lg:sticky lg:top-20 lg:self-start"
        >
          <div className="flex gap-1.5 rounded-xl bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setRightTab("chat")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                rightTab === "chat"
                  ? "bg-emerald-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Fan Chat
            </button>
            <button
              type="button"
              onClick={() => setRightTab("ask")}
              className={`flex-1 rounded-lg py-2 text-xs font-bold transition ${
                rightTab === "ask"
                  ? "bg-sky-600 text-white shadow-sm"
                  : "text-slate-400 hover:text-white"
              }`}
            >
              Ask the Match
            </button>
          </div>

          {rightTab === "chat" ? (
            <FanChat
              matchId={matchId}
              user={user}
              incomingMessage={latestChatMessage}
            />
          ) : (
            <AiMatchPanel
              matchId={matchId}
              balls={balls}
              innings={match?.innings || []}
            />
          )}
        </aside>
      </div>
    </main>
  );
}

export default MatchDetailPage;
