const DEFAULT_WINDOW_MS = 10_000;
const DEFAULT_MAX_REQUESTS = 5;

const requestTimestampsByUser = new Map();

export function resetChatRateLimits() {
  requestTimestampsByUser.clear();
}

/**
 * Sliding-window rate limiter per authenticated user (default: 5 messages / 10 seconds).
 */
export function chatRateLimit({
  windowMs = DEFAULT_WINDOW_MS,
  maxRequests = DEFAULT_MAX_REQUESTS,
} = {}) {
  return (req, res, next) => {
    const userId = req.user?.id;
    if (!userId) {
      return res.status(401).json({ error: "Authentication required" });
    }

    const now = Date.now();
    const windowStart = now - windowMs;
    const timestamps = (requestTimestampsByUser.get(userId) || []).filter(
      (ts) => ts > windowStart
    );

    if (timestamps.length >= maxRequests) {
      return res.status(429).json({
        error: `Rate limit exceeded: maximum ${maxRequests} messages every ${
          windowMs / 1000
        } seconds`,
      });
    }

    timestamps.push(now);
    requestTimestampsByUser.set(userId, timestamps);
    return next();
  };
}
