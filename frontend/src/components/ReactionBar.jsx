import { useState } from "react";

const REACTION_EMOJIS = ["🔥", "👏", "😱", "🏏"];

function ReactionBar({ initialCounts = {}, onReact }) {
  const [counts, setCounts] = useState(() => ({ ...initialCounts }));
  const [reacted, setReacted] = useState({});

  function handleClick(emoji) {
    setCounts((prev) => ({
      ...prev,
      [emoji]: (prev[emoji] || 0) + 1,
    }));
    setReacted((prev) => ({
      ...prev,
      [emoji]: true,
    }));
    onReact?.(emoji);
  }

  return (
    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
      {REACTION_EMOJIS.map((emoji) => {
        const count = counts[emoji] || 0;
        const isActive = Boolean(reacted[emoji]);
        return (
          <button
            key={emoji}
            type="button"
            aria-label={`React with ${emoji}`}
            aria-pressed={isActive}
            onClick={() => handleClick(emoji)}
            className={`tabular-nums inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium transition ${
              isActive
                ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                : "bg-slate-900/80 text-slate-300 ring-1 ring-slate-800 hover:bg-slate-800 hover:text-white"
            }`}
          >
            <span>{emoji}</span>
            {count > 0 && <span>{count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default ReactionBar;
