import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { listMatches } from "../services/matchService.js";

const UPCOMING_SCHEDULE_CARDS = [
  {
    id: "upcoming-1",
    tag: "UPCOMING",
    format: "T20I",
    title: "ENG vs SA",
    subtitle: "Lord's · Tomorrow 19:30 IST",
    isTeaser: true,
  },
  {
    id: "upcoming-2",
    tag: "UPCOMING",
    format: "ODI",
    title: "NZ vs PAK",
    subtitle: "Eden Park · Fri 14:00 IST",
    isTeaser: true,
  },
];

function formatOvers(legalDeliveries = 0) {
  return `${Math.floor(legalDeliveries / 6)}.${legalDeliveries % 6}`;
}

function MatchTickerStrip({ liveMatchState = null }) {
  const [matches, setMatches] = useState([]);

  useEffect(() => {
    let active = true;
    listMatches()
      .then((data) => {
        if (active && Array.isArray(data?.matches)) {
          setMatches(data.matches);
        }
      })
      .catch(() => {
        // Keep ticker resilient if matches endpoint is temporarily unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  const cards = [];
  const seenIds = new Set();

  for (const m of matches) {
    const routeId = m.slug === "demo" ? "demo" : m._id;
    if (seenIds.has(routeId)) continue;
    seenIds.add(routeId);

    const isSyncedMatch =
      liveMatchState?.match &&
      (liveMatchState.matchId === routeId ||
        liveMatchState.match._id === m._id ||
        (liveMatchState.match.slug && liveMatchState.match.slug === m.slug));

    const effectiveMatch = isSyncedMatch ? liveMatchState.match : m;
    const inn =
      effectiveMatch.innings?.[effectiveMatch.currentInnings === 2 ? 1 : 0];
    const latestBall = isSyncedMatch ? liveMatchState.latestBall : null;
    const displayRuns = latestBall?.scoreAfterBall?.runs ?? inn?.runs ?? 0;
    const displayWickets =
      latestBall?.scoreAfterBall?.wickets ?? inn?.wickets ?? 0;
    const displayOvers =
      latestBall?.scoreAfterBall?.overs ??
      formatOvers(inn?.legalDeliveries || 0);

    const scoreText = inn
      ? `${inn.battingTeam || effectiveMatch.teams?.teamA?.shortName || "BAT"} ${displayRuns}/${displayWickets} (${displayOvers})`
      : effectiveMatch.status === "upcoming"
        ? "Starts soon"
        : "Match Centre";

    cards.push({
      id: routeId,
      to: `/matches/${routeId}`,
      tag:
        effectiveMatch.slug === "demo"
          ? "DEMO LIVE"
          : (effectiveMatch.status || "LIVE").toUpperCase(),
      isLive:
        effectiveMatch.status === "live" || effectiveMatch.slug === "demo",
      format: effectiveMatch.format || "T20",
      title: effectiveMatch.title,
      subtitle: scoreText,
      isTeaser: false,
    });
  }

  for (const teaser of UPCOMING_SCHEDULE_CARDS) {
    if (cards.length >= 4) break;
    cards.push(teaser);
  }

  if (cards.length === 0) return null;

  return (
    <div className="border-b border-slate-800/80 bg-[#070d1b]">
      <div className="mx-auto flex max-w-[1200px] items-center gap-2.5 overflow-x-auto px-3 py-2 sm:px-4">
        <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-widest text-slate-500">
          Match Centre
        </span>
        {cards.map((card) => {
          const inner = (
            <div
              className={`flex min-w-[205px] shrink-0 items-center justify-between gap-3 rounded-xl border px-3 py-1.5 transition ${
                card.isLive
                  ? "border-emerald-500/35 bg-gradient-to-r from-emerald-950/40 to-slate-900/90 hover:border-emerald-400/60"
                  : "border-slate-800/90 bg-slate-900/70 hover:border-slate-700"
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <span
                    className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase tracking-wider ${
                      card.isLive
                        ? "bg-rose-500/20 text-rose-400"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {card.isLive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                    )}
                    {card.tag}
                  </span>
                  <span className="text-[10px] font-semibold text-slate-500">
                    {card.format}
                  </span>
                </div>
                <p className="mt-0.5 truncate text-xs font-bold text-slate-100">
                  {card.title}
                </p>
                <p className="tabular-nums truncate text-[11px] font-medium text-emerald-400">
                  {card.subtitle}
                </p>
              </div>
            </div>
          );

          return card.to ? (
            <Link key={card.id} to={card.to} className="shrink-0">
              {inner}
            </Link>
          ) : (
            <div key={card.id} className="shrink-0 opacity-85">
              {inner}
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default MatchTickerStrip;
