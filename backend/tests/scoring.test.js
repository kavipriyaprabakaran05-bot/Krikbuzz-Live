import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { EXTRA_TYPES } from "../src/models/Ball.js";
import { MATCH_STATUS } from "../src/models/Match.js";
import {
  applyDeliveryToMatch,
  calculateRequiredRunRate,
  calculateRunRate,
  createInitialInnings,
  DEFAULT_TEAMS,
  formatOvers,
  generateSimulatedDelivery,
} from "../src/services/scoring.service.js";

function createTestMatch(oversPerInnings = 2) {
  return {
    _id: "match-1",
    title: "IND vs AUS (Test)",
    format: "T20",
    oversPerInnings,
    teams: DEFAULT_TEAMS,
    status: MATCH_STATUS.LIVE,
    isSimulated: true,
    simulationActive: false,
    currentInnings: 1,
    innings: createInitialInnings(DEFAULT_TEAMS.teamA, DEFAULT_TEAMS.teamB),
    result: null,
    lastSeq: 0,
  };
}

describe("Cricket Scoring Engine", () => {
  it("counts normal runs and calculates overs and run rate", () => {
    const match = createTestMatch(5);

    applyDeliveryToMatch(match, {
      batsman: "R. Sharma",
      bowler: "M. Starc",
      runsOffBat: 1,
    });
    applyDeliveryToMatch(match, {
      batsman: "S. Gill",
      bowler: "M. Starc",
      runsOffBat: 2,
    });

    const inn = match.innings[0];
    assert.equal(inn.runs, 3);
    assert.equal(inn.legalDeliveries, 2);
    assert.equal(formatOvers(inn.legalDeliveries), "0.2");
    assert.equal(inn.runRate, calculateRunRate(3, 2)); // 9.00
    assert.equal(match.lastSeq, 2);
  });

  it("handles boundaries (4 and 6) and sets isBoundary", () => {
    const match = createTestMatch(5);

    const { ballRecord: fourBall } = applyDeliveryToMatch(match, {
      batsman: "V. Kohli",
      bowler: "P. Cummins",
      runsOffBat: 4,
    });
    const { ballRecord: sixBall } = applyDeliveryToMatch(match, {
      batsman: "V. Kohli",
      bowler: "P. Cummins",
      runsOffBat: 6,
    });

    assert.equal(fourBall.isBoundary, true);
    assert.equal(sixBall.isBoundary, true);
    assert.equal(match.innings[0].runs, 10);
    assert.equal(match.innings[0].legalDeliveries, 2);
  });

  it("handles wickets separately from extras and counts legal deliveries", () => {
    const match = createTestMatch(5);

    const { ballRecord } = applyDeliveryToMatch(match, {
      batsman: "R. Sharma",
      bowler: "J. Hazlewood",
      runsOffBat: 0,
      isWicket: true,
      wicketKind: "caught",
    });

    assert.equal(ballRecord.isWicket, true);
    assert.equal(ballRecord.wicket.kind, "caught");
    assert.equal(ballRecord.isLegal, true);
    assert.equal(match.innings[0].wickets, 1);
    assert.equal(match.innings[0].legalDeliveries, 1);
    assert.equal(match.innings[0].extras.total, 0);
  });

  it("does not count wides as legal deliveries and tracks wide extras", () => {
    const match = createTestMatch(5);

    const { ballRecord } = applyDeliveryToMatch(match, {
      batsman: "S. Gill",
      bowler: "M. Starc",
      runsOffBat: 0,
      extraType: EXTRA_TYPES.WIDE,
      extraRuns: 1,
    });

    assert.equal(ballRecord.isLegal, false);
    assert.equal(ballRecord.extras.type, EXTRA_TYPES.WIDE);
    assert.equal(ballRecord.extras.runs, 1);
    assert.equal(match.innings[0].runs, 1);
    assert.equal(match.innings[0].legalDeliveries, 0);
    assert.equal(match.innings[0].extras.wides, 1);
    assert.equal(match.innings[0].extras.total, 1);
  });

  it("does not count no-balls as legal deliveries and includes bat + extra runs", () => {
    const match = createTestMatch(5);

    const { ballRecord } = applyDeliveryToMatch(match, {
      batsman: "V. Kohli",
      bowler: "P. Cummins",
      runsOffBat: 4,
      extraType: EXTRA_TYPES.NOBALL,
      extraRuns: 1,
    });

    assert.equal(ballRecord.isLegal, false);
    assert.equal(ballRecord.totalRuns, 5);
    assert.equal(ballRecord.isBoundary, true);
    assert.equal(match.innings[0].runs, 5);
    assert.equal(match.innings[0].legalDeliveries, 0);
    assert.equal(match.innings[0].extras.noBalls, 1);
    assert.equal(match.innings[0].extras.total, 1);
  });

  it("completes an over after 6 legal deliveries even with wides and no-balls", () => {
    const match = createTestMatch(5);

    // 1 wide (not legal) + 5 legal + 1 no-ball (not legal) + 1 legal = 6 legal -> 1.0
    applyDeliveryToMatch(match, {
      batsman: "A",
      bowler: "B",
      extraType: EXTRA_TYPES.WIDE,
      extraRuns: 1,
    });
    for (let i = 0; i < 5; i++) {
      applyDeliveryToMatch(match, { batsman: "A", bowler: "B", runsOffBat: 1 });
    }
    applyDeliveryToMatch(match, {
      batsman: "A",
      bowler: "B",
      extraType: EXTRA_TYPES.NOBALL,
      extraRuns: 1,
    });
    assert.equal(match.innings[0].legalDeliveries, 5);
    assert.equal(formatOvers(match.innings[0].legalDeliveries), "0.5");

    const { ballRecord: sixthLegal } = applyDeliveryToMatch(match, {
      batsman: "A",
      bowler: "B",
      runsOffBat: 0,
    });
    assert.equal(sixthLegal.displayOver, "0.6");
    assert.equal(match.innings[0].legalDeliveries, 6);
    assert.equal(match.innings[0].oversCompleted, 1);
    assert.equal(match.innings[0].ballsInCurrentOver, 0);
    assert.equal(formatOvers(match.innings[0].legalDeliveries), "1.0");

    const { ballRecord: nextOverBall } = applyDeliveryToMatch(match, {
      batsman: "A",
      bowler: "C",
      runsOffBat: 2,
    });
    assert.equal(nextOverBall.displayOver, "1.1");
    assert.equal(formatOvers(match.innings[0].legalDeliveries), "1.1");
  });

  it("transitions to 2nd innings after overs complete and completes match on target chase", () => {
    const match = createTestMatch(1); // 1 over per innings (6 legal balls)

    for (let i = 0; i < 6; i++) {
      applyDeliveryToMatch(match, { batsman: "A", bowler: "B", runsOffBat: 2 });
    }

    assert.equal(match.innings[0].completed, true);
    assert.equal(match.currentInnings, 2);
    assert.equal(match.innings[1].target, 13);
    assert.equal(match.status, MATCH_STATUS.LIVE);

    // Chase target in 3 balls (6 + 6 + 1 = 13)
    applyDeliveryToMatch(match, { batsman: "C", bowler: "D", runsOffBat: 6 });
    applyDeliveryToMatch(match, { batsman: "C", bowler: "D", runsOffBat: 6 });
    applyDeliveryToMatch(match, { batsman: "C", bowler: "D", runsOffBat: 1 });

    assert.equal(match.innings[1].completed, true);
    assert.equal(match.status, MATCH_STATUS.COMPLETED);
    assert.match(match.result, /AUS won by 10 wickets/);
  });

  it("keeps striker and non-striker distinct across wickets, odd runs, and over changes", () => {
    const match = createTestMatch(5);

    // Run 25 simulated deliveries (covering wickets, odd runs, and over changes)
    for (let i = 0; i < 25 && match.status === MATCH_STATUS.LIVE; i++) {
      const simInput = generateSimulatedDelivery(match);
      applyDeliveryToMatch(match, simInput);
      const inn = match.innings[match.currentInnings === 2 ? 1 : 0];
      assert.notEqual(
        inn.striker,
        inn.nonStriker,
        `Striker and non-striker collided at delivery ${i + 1}: ${inn.striker}`
      );
    }

    // Explicit wicket after odd-run rotation must still keep striker != nonStriker
    const m2 = createTestMatch(5);
    applyDeliveryToMatch(m2, { runsOffBat: 1 }); // swaps openers
    applyDeliveryToMatch(m2, { isWicket: true }); // replaces striker
    assert.notEqual(m2.innings[0].striker, m2.innings[0].nonStriker);

    // Verify RRR formula matches target, runs, and balls remaining
    assert.equal(calculateRequiredRunRate(46, 18, 30, 7), 7.3);
  });
});
