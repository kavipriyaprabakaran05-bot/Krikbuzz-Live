import { useState } from "react";
import { askMatchQuestion } from "../services/aiService.js";

const QUICK_QUESTIONS = [
  "Who is the top scorer?",
  "Current run rate?",
  "Last over summary?",
];

function AiMatchPanel({ matchId, balls, innings = [] }) {
  const [question, setQuestion] = useState("");
  const [asking, setAsking] = useState(false);
  const [qaHistory, setQaHistory] = useState([]);
  const [askError, setAskError] = useState("");

  if (!matchId) return null;

  const aiCommentaryItems = [...balls]
    .filter((b) => b.aiCommentary)
    .reverse()
    .slice(0, 6);

  const completedInnings = innings.filter((inn) => inn.completed);

  async function submitQuestion(rawQuestion) {
    const trimmed = rawQuestion.trim();
    if (!trimmed) return;

    setAsking(true);
    setAskError("");
    try {
      const res = await askMatchQuestion(matchId, trimmed);
      setQaHistory((prev) => [
        { id: Date.now(), question: trimmed, answer: res.answer },
        ...prev,
      ]);
      setQuestion("");
    } catch (err) {
      setAskError(
        err.response?.data?.error ||
          err.message ||
          "Unable to get an answer right now"
      );
    } finally {
      setAsking(false);
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    submitQuestion(question);
  }

  return (
    <div className="mt-4 space-y-5">
      <div>
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-lg bg-sky-500/20 text-sky-400">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3.5 w-3.5"
              aria-hidden="true"
            >
              <path d="M12 3l1.9 5.8L20 10.7l-5.8 1.9L12 19l-1.9-6.4L4 10.7l6.1-1.9L12 3z" />
            </svg>
          </span>
          <div>
            <h3 className="text-sm font-bold text-white">Ask the Match (AI)</h3>
            <p className="text-[11px] text-slate-400">
              Grounded strictly in persisted match &amp; ball records.
            </p>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {QUICK_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={asking}
              onClick={() => submitQuestion(q)}
              className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-[11px] font-medium text-slate-200 transition hover:border-sky-500 hover:bg-slate-800 hover:text-white disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="mt-3 flex gap-2">
          <input
            type="text"
            aria-label="Ask the Match question"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            maxLength={500}
            placeholder="Ask about runs, wickets, batters, or bowlers..."
            className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={asking || !question.trim()}
            className="rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-sky-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {asking ? "Asking..." : "Ask"}
          </button>
        </form>

        {askError && (
          <p
            role="alert"
            className="mt-2 rounded-xl border border-rose-500/30 bg-rose-950/30 px-3 py-2 text-xs text-rose-300"
          >
            {askError}
          </p>
        )}

        {qaHistory.length > 0 ? (
          <div className="mt-3 max-h-60 space-y-2.5 overflow-y-auto pr-1">
            {qaHistory.map((item) => (
              <div
                key={item.id}
                className="rounded-xl border border-slate-800 bg-slate-950/80 p-3 text-xs"
              >
                <p className="font-bold text-sky-400">Q: {item.question}</p>
                <p className="mt-1.5 leading-relaxed text-slate-200">
                  {item.answer}
                </p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-slate-800/70 bg-slate-950/50 py-5 text-center text-xs text-slate-500">
            Tap a quick prompt or ask any question about this match.
          </p>
        )}
      </div>

      {completedInnings.length > 0 && (
        <div className="border-t border-slate-800 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            AI Innings Summary
          </h3>
          <div className="mt-2 space-y-2">
            {completedInnings.map((inn) => (
              <div
                key={`summary-${inn.inningsNumber}`}
                className="rounded-xl border border-emerald-500/25 bg-emerald-950/20 p-3 text-xs"
              >
                <p className="tabular-nums font-bold text-emerald-400">
                  Innings {inn.inningsNumber} · {inn.battingTeam} ({inn.runs}/
                  {inn.wickets})
                </p>
                <p className="mt-1 text-slate-200">
                  {inn.aiSummary || "Generating AI innings summary..."}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {aiCommentaryItems.length > 0 && (
        <div className="border-t border-slate-800 pt-4">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
            Recent AI Commentary
          </h3>
          <ul className="mt-2 max-h-40 space-y-1.5 overflow-y-auto pr-1">
            {aiCommentaryItems.map((ball) => (
              <li
                key={`ai-${ball.seq}`}
                className="rounded-lg border border-slate-800/80 bg-slate-900/50 px-3 py-2 text-xs"
              >
                <span className="tabular-nums font-mono font-bold text-emerald-400">
                  {ball.displayOver}
                </span>{" "}
                <span className="text-slate-200">{ball.aiCommentary}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

export default AiMatchPanel;
