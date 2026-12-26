/**
 * Merge incoming balls into existing balls, deduplicating by seq
 * and maintaining ascending seq order.
 */
export function mergeBalls(existingBalls, incomingBalls) {
  const bySeq = new Map();

  for (const ball of existingBalls) {
    if (ball && typeof ball.seq === "number") {
      bySeq.set(ball.seq, ball);
    }
  }

  for (const ball of incomingBalls) {
    if (ball && typeof ball.seq === "number") {
      bySeq.set(ball.seq, ball);
    }
  }

  const balls = Array.from(bySeq.values()).sort((a, b) => a.seq - b.seq);
  const lastSeq = balls.length > 0 ? balls[balls.length - 1].seq : 0;

  return { balls, lastSeq };
}

/**
 * Return only deliveries belonging to the active innings and current over
 * (including wides and no-balls bowled in that over).
 */
export function getCurrentOverBalls(balls, currentInnings = 1, legalDeliveries = 0) {
  if (!Array.isArray(balls) || balls.length === 0) return [];
  const targetInnings = currentInnings === 2 ? 2 : 1;
  const currentOver = Math.floor(Math.max(0, legalDeliveries) / 6);
  return balls.filter(
    (b) => (b.innings ?? 1) === targetInnings && Number(b.over) === currentOver
  );
}
