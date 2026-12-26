import { useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { isAdminRole } from "../services/authService.js";

function navLinkClass({ isActive }) {
  return `rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
    isActive
      ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/30"
      : "text-slate-300 hover:bg-slate-800/90 hover:text-white"
  }`;
}

const MATCH_TABS = [
  { key: "feed", label: "Live Match" },
  { key: "scorecard", label: "Scorecard" },
  { key: "predictions", label: "Predictions" },
  { key: "leaderboard", label: "Leaderboard" },
];

function Navbar({ user, onLogout, wsStatus = "disconnected" }) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  const onMatchPage = location.pathname.startsWith("/matches/");
  const matchBasePath = onMatchPage ? location.pathname : "/matches/demo";
  const currentTab = new URLSearchParams(location.search).get("tab") || "feed";

  function handleLogoutClick() {
    onLogout();
    setMobileOpen(false);
    navigate("/");
  }

  const isLiveConnected = wsStatus === "connected";
  const isReconnecting =
    wsStatus === "reconnecting" || wsStatus === "connecting";

  return (
    <header className="sticky top-0 z-40 border-b border-slate-800/90 bg-[#080f1e]/95 backdrop-blur-md">
      <div className="mx-auto flex max-w-[1200px] items-center justify-between gap-3 px-3 py-2.5 sm:px-4">
        {/* Left: Wordmark + Pulsing LIVE Badge */}
        <div className="flex items-center gap-3">
          <Link
            to="/"
            className="flex items-center gap-2 text-sm font-black tracking-tight text-white sm:text-base"
          >
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-emerald-600 text-slate-950 shadow-md shadow-emerald-500/25">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <circle cx="12" cy="12" r="9" />
                <path d="M7.5 6.5c2.5 3.5 2.5 7.5 0 11" />
                <path d="M16.5 6.5c-2.5 3.5-2.5 7.5 0 11" />
              </svg>
            </span>
            <span className="tracking-wide">KRIKBUZZ LIVE</span>
          </Link>

          <Link
            to="/matches/demo"
            className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-1 text-[10px] font-extrabold uppercase tracking-wider text-rose-400 ring-1 ring-rose-500/35 hover:bg-rose-500/25"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-rose-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-rose-500" />
            </span>
            LIVE
          </Link>
        </div>

        {/* Center: Broadcast View Tabs */}
        <nav
          aria-label="Primary navigation"
          className="hidden items-center gap-1 lg:flex"
        >
          {MATCH_TABS.map((tab) => {
            const active = onMatchPage && currentTab === tab.key;
            return (
              <Link
                key={tab.key}
                to={`${matchBasePath}?tab=${tab.key}`}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-600 text-white shadow-sm shadow-emerald-600/30"
                    : "text-slate-300 hover:bg-slate-800/90 hover:text-white"
                }`}
              >
                {tab.label}
              </Link>
            );
          })}
          <NavLink to="/matches" end className={navLinkClass}>
            All Matches
          </NavLink>
          {isAdminRole(user?.role) && (
            <NavLink to="/admin" className={navLinkClass}>
              Admin
            </NavLink>
          )}
        </nav>

        {/* Right: WebSocket Status Pill + User + Sign Out */}
        <div className="hidden items-center gap-2.5 md:flex">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${
              isLiveConnected
                ? "bg-emerald-500/15 text-emerald-400 ring-emerald-500/30"
                : isReconnecting
                  ? "bg-amber-500/15 text-amber-300 ring-amber-500/30"
                  : "bg-slate-800/80 text-slate-400 ring-slate-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isLiveConnected
                  ? "bg-emerald-400"
                  : isReconnecting
                    ? "animate-pulse bg-amber-400"
                    : "bg-slate-500"
              }`}
            />
            {isLiveConnected
              ? "Live"
              : isReconnecting
                ? "Reconnecting..."
                : "Standby"}
          </span>

          {user ? (
            <>
              <div className="flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900/90 px-2.5 py-1 text-xs">
                <span className="font-semibold text-slate-200">{user.name}</span>
                <span className="rounded bg-sky-500/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-sky-400">
                  {user.role}
                </span>
              </div>
              <button
                type="button"
                onClick={handleLogoutClick}
                className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500"
              >
                Sign Out
              </button>
            </>
          ) : (
            <>
              <NavLink to="/login" className={navLinkClass}>
                Login
              </NavLink>
              <Link
                to="/signup"
                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-500"
              >
                Sign Up
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          aria-label="Toggle navigation menu"
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((prev) => !prev)}
          className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-200 md:hidden"
        >
          {mobileOpen ? "Close" : "Menu"}
        </button>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile navigation"
          className="space-y-2 border-t border-slate-800 bg-slate-950 px-4 py-3 md:hidden"
        >
          <div className="grid grid-cols-2 gap-1.5">
            {MATCH_TABS.map((tab) => (
              <Link
                key={tab.key}
                to={`${matchBasePath}?tab=${tab.key}`}
                onClick={() => setMobileOpen(false)}
                className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 text-xs font-semibold text-slate-200 hover:border-emerald-500/40"
              >
                {tab.label}
              </Link>
            ))}
            <NavLink
              to="/"
              end
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              Home
            </NavLink>
            <NavLink
              to="/matches"
              onClick={() => setMobileOpen(false)}
              className={navLinkClass}
            >
              All Matches
            </NavLink>
            {isAdminRole(user?.role) && (
              <NavLink
                to="/admin"
                onClick={() => setMobileOpen(false)}
                className={navLinkClass}
              >
                Admin Dashboard
              </NavLink>
            )}
          </div>

          <div className="border-t border-slate-800 pt-2">
            {user ? (
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-300">
                  {user.name} ({user.role})
                </span>
                <button
                  type="button"
                  onClick={handleLogoutClick}
                  className="rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Sign Out
                </button>
              </div>
            ) : (
              <div className="flex gap-2">
                <Link
                  to="/login"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg border border-slate-700 py-2 text-center text-xs font-semibold text-slate-200"
                >
                  Login
                </Link>
                <Link
                  to="/signup"
                  onClick={() => setMobileOpen(false)}
                  className="flex-1 rounded-lg bg-emerald-600 py-2 text-center text-xs font-semibold text-white"
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}

export default Navbar;
