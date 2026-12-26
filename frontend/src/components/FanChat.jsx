import { useCallback, useEffect, useRef, useState } from "react";
import ReactionBar from "./ReactionBar.jsx";
import { getChatHistory, sendChatMessage } from "../services/chatService.js";

function getInitials(name = "Fan") {
  const parts = String(name).trim().split(/\s+/);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return String(name).slice(0, 2).toUpperCase() || "FN";
}

function FanChat({ matchId, user, incomingMessage }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState({ status: null, message: "" });
  const listEndRef = useRef(null);

  const fetchHistory = useCallback(async () => {
    if (!matchId) return;
    setLoading(true);
    setLoadError("");
    try {
      const data = await getChatHistory(matchId);
      setMessages(data.messages || []);
    } catch (err) {
      setLoadError(
        err.response?.data?.error || err.message || "Failed to load chat"
      );
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    setMessages([]);
    setSendError({ status: null, message: "" });
    fetchHistory();
  }, [fetchHistory]);

  useEffect(() => {
    if (!incomingMessage || incomingMessage.matchId !== matchId) return;
    setMessages((prev) => {
      if (prev.some((m) => m._id === incomingMessage._id)) {
        return prev;
      }
      return [...prev, incomingMessage];
    });
  }, [incomingMessage, matchId]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length]);

  async function handleSubmit(event) {
    event.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !matchId) return;

    setSending(true);
    setSendError({ status: null, message: "" });
    try {
      const res = await sendChatMessage(matchId, trimmed);
      if (res.chatMessage) {
        setMessages((prev) =>
          prev.some((m) => m._id === res.chatMessage._id)
            ? prev
            : [...prev, res.chatMessage]
        );
      }
      setText("");
    } catch (err) {
      setSendError({
        status: err.response?.status || null,
        message:
          err.response?.data?.error || err.message || "Could not send message",
      });
    } finally {
      setSending(false);
    }
  }

  if (!matchId) return null;

  const isRateLimit = sendError.status === 429;
  const isModeration = sendError.status === 422;

  return (
    <div className="mt-4 space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-bold text-white">Fan Chat</h3>
        <span className="rounded-full bg-slate-900 px-2.5 py-0.5 text-[10px] font-semibold text-slate-400 ring-1 ring-slate-800">
          AI Moderated · 5/10s
        </span>
      </div>

      <div className="rounded-xl border border-slate-800 bg-slate-950/70 p-3">
        {loading ? (
          <div className="space-y-2 py-2">
            <div className="kb-skeleton h-8 w-3/4 rounded-lg" />
            <div className="kb-skeleton ml-auto h-8 w-2/3 rounded-lg" />
            <div className="kb-skeleton h-8 w-1/2 rounded-lg" />
          </div>
        ) : loadError ? (
          <div className="py-5 text-center">
            <p className="text-xs text-rose-400">{loadError}</p>
            <button
              type="button"
              onClick={fetchHistory}
              className="mt-2 rounded-lg border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
            >
              Retry
            </button>
          </div>
        ) : messages.length === 0 ? (
          <p className="py-10 text-center text-xs text-slate-500">
            No messages yet. Start the match conversation!
          </p>
        ) : (
          <ul className="max-h-72 space-y-3 overflow-y-auto pr-1">
            {messages.map((msg) => {
              const isSelf = user && String(msg.userId) === String(user.id);
              const initials = getInitials(msg.userName);
              return (
                <li
                  key={msg._id}
                  className={`flex items-start gap-2 ${
                    isSelf ? "flex-row-reverse" : "flex-row"
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold ${
                      isSelf
                        ? "bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-500/40"
                        : "bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40"
                    }`}
                  >
                    {initials}
                  </span>
                  <div
                    className={`flex min-w-0 max-w-[82%] flex-col ${
                      isSelf ? "items-end" : "items-start"
                    }`}
                  >
                    <div
                      className={`w-full rounded-2xl px-3.5 py-2 text-xs ${
                        isSelf
                          ? "rounded-tr-sm bg-emerald-600/20 text-emerald-100 ring-1 ring-emerald-500/30"
                          : "rounded-tl-sm bg-slate-900 text-slate-200 ring-1 ring-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <span
                          className={`text-[10px] font-bold ${
                            isSelf ? "text-emerald-400" : "text-sky-400"
                          }`}
                        >
                          {msg.userName}
                        </span>
                        {(msg.timestamp || msg.createdAt) && (
                          <span className="tabular-nums text-[10px] text-slate-500">
                            {new Date(
                              msg.timestamp || msg.createdAt
                            ).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 break-words leading-relaxed">
                        {msg.text}
                      </p>
                    </div>
                    <ReactionBar />
                  </div>
                </li>
              );
            })}
            <div ref={listEndRef} />
          </ul>
        )}
      </div>

      {user ? (
        <form
          onSubmit={handleSubmit}
          className="sticky bottom-0 space-y-2 bg-[#0b1324] pt-1"
        >
          <div className="flex gap-2">
            <input
              type="text"
              aria-label="Fan chat message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              placeholder="Cheer for your team..."
              className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !text.trim()}
              className="rounded-xl bg-emerald-600 px-4 py-2 text-xs font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sending ? "Sending..." : "Send"}
            </button>
          </div>
          {sendError.message && (
            <div
              role="alert"
              className={`rounded-xl border px-3 py-2 text-xs ${
                isRateLimit
                  ? "border-amber-500/40 bg-amber-950/35 text-amber-200"
                  : isModeration
                    ? "border-rose-500/45 bg-rose-950/40 text-rose-200"
                    : "border-rose-500/30 bg-rose-950/30 text-rose-300"
              }`}
            >
              <span className="font-bold uppercase tracking-wider">
                {isRateLimit
                  ? "Rate Limit (429): "
                  : isModeration
                    ? "AI Moderation (422): "
                    : "Error: "}
              </span>
              {sendError.message}
            </div>
          )}
        </form>
      ) : (
        <p className="rounded-lg border border-slate-800 bg-slate-900/50 px-3 py-2 text-xs text-slate-400">
          Sign in to send messages in the fan chat.
        </p>
      )}
    </div>
  );
}

export default FanChat;
