import { describe, expect, it } from "vitest";
import { getCurrentOverBalls, mergeBalls } from "./ballBuffer.js";

describe("ballBuffer.mergeBalls", () => {
  it("deduplicates overlapping seq numbers and sorts ascending", () => {
    const existing = [
      { seq: 1, totalRuns: 1 },
      { seq: 2, totalRuns: 4 },
    ];
    const replayed = [
      { seq: 2, totalRuns: 4 },
      { seq: 4, totalRuns: 6 },
      { seq: 3, totalRuns: 0 },
    ];

    const result = mergeBalls(existing, replayed);

    expect(result.balls.map((b) => b.seq)).toEqual([1, 2, 3, 4]);
    expect(result.lastSeq).toBe(4);
  });
});

describe("ballBuffer.getCurrentOverBalls", () => {
  it("returns only deliveries from the current over including wides and no-balls", () => {
    const balls = [
      // Over 0 (6 legal balls)
      { seq: 1, innings: 1, over: 0, ball: 1, totalRuns: 1 },
      { seq: 2, innings: 1, over: 0, ball: 2, totalRuns: 0 },
      { seq: 3, innings: 1, over: 0, ball: 3, totalRuns: 4 },
      { seq: 4, innings: 1, over: 0, ball: 4, totalRuns: 0 },
      { seq: 5, innings: 1, over: 0, ball: 5, totalRuns: 2 },
      { seq: 6, innings: 1, over: 0, ball: 6, totalRuns: 1 },
      // Over 1 at 1.1 overs (1 wide + 1 legal ball)
      { seq: 7, innings: 1, over: 1, ball: 1, extraType: "wide", totalRuns: 1 },
      { seq: 8, innings: 1, over: 1, ball: 1, totalRuns: 6 },
    ];

    const current = getCurrentOverBalls(balls, 1, 7);
    expect(current.map((b) => b.seq)).toEqual([7, 8]);
  });
});
