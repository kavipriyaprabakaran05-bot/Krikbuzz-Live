const rawSocketUrl = import.meta.env.VITE_SOCKET_URL || "";

function buildWsUrl(matchId, since) {
  let base;
  if (rawSocketUrl) {
    base = rawSocketUrl
      .replace(/^http:\/\//i, "ws://")
      .replace(/^https:\/\//i, "wss://")
      .replace(/\/+$/, "");
  } else {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    base = `${protocol}//${window.location.host}`;
  }
  const params = new URLSearchParams({
    matchId: String(matchId),
    since: String(since ?? 0),
  });
  return `${base}/ws?${params.toString()}`;
}

/**
 * Create a native WebSocket connection to /ws?matchId=<id>&since=<seq>.
 * Automatically reconnects on drop and passes the latest received seq as `since`.
 */
export function createMatchSocket({
  matchId,
  getLastSeq,
  onSync,
  onBall,
  onMatchUpdate,
  onUndo,
  onLeaderboard,
  onChatMessage,
  onAiCommentary,
  onInningsSummary,
  onStatusChange,
  onError,
}) {
  let ws = null;
  let closedByCaller = false;
  let reconnectTimer = null;
  let attempt = 0;

  function connect() {
    if (closedByCaller) return;
    onStatusChange?.(attempt === 0 ? "connecting" : "reconnecting");

    const url = buildWsUrl(matchId, getLastSeq?.() ?? 0);
    ws = new WebSocket(url);

    ws.onopen = () => {
      attempt = 0;
      onStatusChange?.("connected");
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        switch (msg.type) {
          case "sync":
            onSync?.(msg);
            break;
          case "ball":
            onBall?.(msg);
            break;
          case "match_update":
          case "match_reset":
            onMatchUpdate?.(msg.match, msg.type);
            break;
          case "undo":
            onUndo?.(msg);
            break;
          case "leaderboard":
            onLeaderboard?.(msg);
            break;
          case "chat":
            onChatMessage?.(msg);
            break;
          case "commentary":
            onAiCommentary?.(msg);
            break;
          case "innings_summary":
            onInningsSummary?.(msg);
            break;
          case "error":
            onError?.(msg.error || "WebSocket error");
            break;
          default:
            break;
        }
      } catch {
        // Ignore malformed frames
      }
    };

    ws.onerror = () => {
      onStatusChange?.("error");
      onError?.("WebSocket connection error");
    };

    ws.onclose = () => {
      if (closedByCaller) {
        onStatusChange?.("disconnected");
        return;
      }
      onStatusChange?.("reconnecting");
      attempt += 1;
      const delayMs = Math.min(5000, 1000 * attempt);
      reconnectTimer = setTimeout(connect, delayMs);
    };
  }

  connect();

  return () => {
    closedByCaller = true;
    if (reconnectTimer) {
      clearTimeout(reconnectTimer);
    }
    if (ws) {
      ws.onopen = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (
        ws.readyState === WebSocket.OPEN ||
        ws.readyState === WebSocket.CONNECTING
      ) {
        ws.close();
      }
    }
  };
}
