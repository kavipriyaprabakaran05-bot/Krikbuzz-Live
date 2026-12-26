import { EXTRA_TYPES } from "../models/Ball.js";
import { MATCH_STATUS } from "../models/Match.js";

const DEFAULT_TEAM_A_PLAYERS = [
  "R. Sharma (Sim)",
  "S. Gill (Sim)",
  "V. Kohli (Sim)",
  "S. Yadav (Sim)",
  "R. Pant (Sim)",
  "H. Pandya (Sim)",
  "R. Jadeja (Sim)",
  "A. Patel (Sim)",
  "J. Bumrah (Sim)",
  "M. Siraj (Sim)",
  "A. Singh (Sim)",
];

const DEFAULT_TEAM_B_PLAYERS = [
  "T. Head (Sim)",
  "M. Marsh (Sim)",
  "S. Smith (Sim)",
  "G. Maxwell (Sim)",
  "M. Stoinis (Sim)",
  "T. David (Sim)",
  "J. Inglis (Sim)",
  "P. Cummins (Sim)",
  "M. Starc (Sim)",
  "A. Zampa (Sim)",
  "J. Hazlewood (Sim)",
];

export const DEFAULT_TEAMS = {
  teamA: {
    name: "India XI (Simulated)",
    shortName: "IND",
    players: DEFAULT_TEAM_A_PLAYERS,
  },
  teamB: {
    name: "Australia XI (Simulated)",
    shortName: "AUS",
    players: DEFAULT_TEAM_B_PLAYERS,
  },
};

const WICKET_KINDS = ["bowled", "caught", "lbw", "run out"];

export function formatOvers(legalDeliveries) {
  const completed = Math.floor(legalDeliveries / 6);
  const balls = legalDeliveries % 6;
  return `${completed}.${balls}`;
}

export function calculateRunRate(runs, legalDeliveries) {
  if (legalDeliveries <= 0) {
    return 0;
  }
  return Number(((runs * 6) / legalDeliveries).toFixed(2));
}

export function calculateRequiredRunRate(
  target,
  runs,
  maxLegalDeliveries,
  legalDeliveries
) {
  if (target === null || target === undefined) {
    return null;
  }
  const runsNeeded = Math.max(0, target - runs);
  const ballsRemaining = Math.max(0, maxLegalDeliveries - legalDeliveries);
  if (ballsRemaining <= 0) {
    return 0;
  }
  return Number(((runsNeeded * 6) / ballsRemaining).toFixed(2));
}

export function createInitialInnings(teamA, teamB, toss = null) {
  const emptyExtras = () => ({
    total: 0,
    wides: 0,
    noBalls: 0,
    byes: 0,
    legByes: 0,
  });

  let firstBatting = teamA;
  let firstBowling = teamB;

  if (toss?.winner && toss?.decision) {
    const winnerIsA =
      toss.winner === teamA.shortName || toss.winner === teamA.name;
    const winnerIsB =
      toss.winner === teamB.shortName || toss.winner === teamB.name;

    if (
      (winnerIsA && toss.decision === "bowl") ||
      (winnerIsB && toss.decision === "bat")
    ) {
      firstBatting = teamB;
      firstBowling = teamA;
    }
  }

  const getDefaultOpeners = (team) => ({
    striker: team.players?.[0] || `${team.shortName} Batter 1`,
    nonStriker: team.players?.[1] || `${team.shortName} Batter 2`,
  });

  const getDefaultBowler = (team) =>
    team.players?.[team.players.length - 1] || `${team.shortName} Bowler 1`;

  const inn1Openers = getDefaultOpeners(firstBatting);
  const inn2Openers = getDefaultOpeners(firstBowling);

  return [
    {
      inningsNumber: 1,
      battingTeam: firstBatting.shortName,
      bowlingTeam: firstBowling.shortName,
      runs: 0,
      wickets: 0,
      legalDeliveries: 0,
      oversCompleted: 0,
      ballsInCurrentOver: 0,
      extras: emptyExtras(),
      runRate: 0,
      requiredRunRate: null,
      target: null,
      striker: inn1Openers.striker,
      nonStriker: inn1Openers.nonStriker,
      currentBowler: getDefaultBowler(firstBowling),
      nextBatterIndex: 2,
      completed: false,
    },
    {
      inningsNumber: 2,
      battingTeam: firstBowling.shortName,
      bowlingTeam: firstBatting.shortName,
      runs: 0,
      wickets: 0,
      legalDeliveries: 0,
      oversCompleted: 0,
      ballsInCurrentOver: 0,
      extras: emptyExtras(),
      runRate: 0,
      requiredRunRate: null,
      target: null,
      striker: inn2Openers.striker,
      nonStriker: inn2Openers.nonStriker,
      currentBowler: getDefaultBowler(firstBatting),
      nextBatterIndex: 2,
      completed: false,
    },
  ];
}

function getActiveInnings(match) {
  const idx = match.currentInnings === 2 ? 1 : 0;
  return match.innings[idx];
}

function getActivePlayers(match, innings) {
  const battingTeamObj =
    innings.battingTeam === match.teams.teamA.shortName
      ? match.teams.teamA
      : match.teams.teamB;
  const bowlingTeamObj =
    innings.bowlingTeam === match.teams.teamA.shortName
      ? match.teams.teamA
      : match.teams.teamB;

  const batters =
    battingTeamObj.players?.length > 0
      ? battingTeamObj.players
      : DEFAULT_TEAM_A_PLAYERS;
  const bowlers =
    bowlingTeamObj.players?.length > 0
      ? bowlingTeamObj.players
      : DEFAULT_TEAM_B_PLAYERS;

  const batsman = innings.striker || batters[0];
  const bowlerIdx =
    (bowlers.length - 1 - (Math.floor(innings.legalDeliveries / 6) % 5) + bowlers.length) %
    bowlers.length;

  return {
    batsman,
    bowler: bowlers[bowlerIdx],
  };
}

function buildCommentary(displayOver, batsman, bowler, outcome) {
  if (outcome.extraType === EXTRA_TYPES.WIDE) {
    return `${displayOver} [SIM]: ${bowler} bowls a wide down the leg side (+${outcome.extraRuns} extra).`;
  }
  if (outcome.extraType === EXTRA_TYPES.NOBALL) {
    const batNote =
      outcome.runsOffBat > 0 ? ` and ${batsman} scores ${outcome.runsOffBat} off the bat` : "";
    return `${displayOver} [SIM]: NO BALL from ${bowler}! (+${outcome.extraRuns} extra${batNote}).`;
  }
  if (outcome.isWicket) {
    return `${displayOver} [SIM]: WICKET! ${batsman} is out (${outcome.wicketKind}) off ${bowler}!`;
  }
  if (outcome.runsOffBat === 6) {
    return `${displayOver} [SIM]: SIX! ${batsman} launches ${bowler} over the ropes!`;
  }
  if (outcome.runsOffBat === 4) {
    return `${displayOver} [SIM]: FOUR! ${batsman} threads the gap off ${bowler}.`;
  }
  if (outcome.runsOffBat === 0) {
    return `${displayOver} [SIM]: Dot ball. ${bowler} keeps ${batsman} quiet.`;
  }
  return `${displayOver} [SIM]: ${batsman} works ${bowler} for ${outcome.runsOffBat} run${
    outcome.runsOffBat > 1 ? "s" : ""
  }.`;
}

/**
 * Generate a realistic, clearly simulated cricket delivery outcome.
 */
export function generateSimulatedDelivery(match) {
  const innings = getActiveInnings(match);
  const { batsman, bowler } = getActivePlayers(match, innings);
  const roll = Math.random();

  let runsOffBat = 0;
  let extraType = EXTRA_TYPES.NONE;
  let extraRuns = 0;
  let isWicket = false;
  let wicketKind = null;

  if (roll < 0.30) {
    runsOffBat = 0;
  } else if (roll < 0.60) {
    runsOffBat = 1;
  } else if (roll < 0.72) {
    runsOffBat = 2;
  } else if (roll < 0.75) {
    runsOffBat = 3;
  } else if (roll < 0.86) {
    runsOffBat = 4;
  } else if (roll < 0.91) {
    runsOffBat = 6;
  } else if (roll < 0.95) {
    isWicket = true;
    wicketKind = WICKET_KINDS[Math.floor(Math.random() * WICKET_KINDS.length)];
  } else if (roll < 0.98) {
    extraType = EXTRA_TYPES.WIDE;
    extraRuns = 1;
  } else {
    extraType = EXTRA_TYPES.NOBALL;
    extraRuns = 1;
    runsOffBat = Math.random() < 0.25 ? 4 : 0;
  }

  return {
    batsman,
    bowler,
    runsOffBat,
    extraType,
    extraRuns,
    isWicket,
    wicketKind,
  };
}

/**
 * Apply a single delivery to a Match document/object using standard cricket rules.
 * Mutates `match` in place and returns `{ match, ballRecord }`.
 */
export function applyDeliveryToMatch(match, deliveryInput) {
  if (match.status !== MATCH_STATUS.LIVE) {
    throw new Error("Cannot apply delivery when match is not live");
  }

  const innings = getActiveInnings(match);
  if (!innings || innings.completed) {
    throw new Error("Current innings is already completed");
  }

  const matchStateBefore = {
    status: match.status,
    currentInnings: match.currentInnings,
    result: match.result ?? null,
    lastSeq: match.lastSeq || 0,
    innings: JSON.parse(JSON.stringify(match.innings)),
  };

  const battingTeamObj =
    innings.battingTeam === match.teams.teamA.shortName
      ? match.teams.teamA
      : match.teams.teamB;
  const bowlingTeamObj =
    innings.bowlingTeam === match.teams.teamA.shortName
      ? match.teams.teamA
      : match.teams.teamB;

  const batters = battingTeamObj.players || [];
  const bowlers = bowlingTeamObj.players || [];

  let batsman =
    deliveryInput.batsman ||
    innings.striker ||
    batters[0] ||
    `${innings.battingTeam} Batter 1`;
  let nonStriker =
    deliveryInput.nonStriker ||
    innings.nonStriker ||
    batters[1] ||
    `${innings.battingTeam} Batter 2`;
  if (batsman === nonStriker) {
    const alt = batters.find((p) => p !== batsman);
    nonStriker = alt || `${innings.battingTeam} Batter ${innings.wickets + 2}`;
  }
  const bowler =
    deliveryInput.bowler ||
    innings.currentBowler ||
    bowlers[bowlers.length - 1] ||
    `${innings.bowlingTeam} Bowler 1`;

  innings.striker = batsman;
  innings.nonStriker = nonStriker;
  innings.currentBowler = bowler;

  const runsOffBat = Number(deliveryInput.runsOffBat || 0);
  const extraType = deliveryInput.extraType || EXTRA_TYPES.NONE;
  const extraRuns = Number(deliveryInput.extraRuns || 0);
  const isWicket = Boolean(deliveryInput.isWicket);
  const wicketKind = isWicket ? deliveryInput.wicketKind || "bowled" : null;

  const isLegal =
    extraType !== EXTRA_TYPES.WIDE && extraType !== EXTRA_TYPES.NOBALL;

  const over = Math.floor(innings.legalDeliveries / 6);
  const ball = (innings.legalDeliveries % 6) + 1;
  const displayOver = `${over}.${ball}`;

  const totalRuns = runsOffBat + extraRuns;
  innings.runs += totalRuns;

  if (extraRuns > 0 && extraType !== EXTRA_TYPES.NONE) {
    innings.extras.total += extraRuns;
    if (extraType === EXTRA_TYPES.WIDE) innings.extras.wides += extraRuns;
    if (extraType === EXTRA_TYPES.NOBALL) innings.extras.noBalls += extraRuns;
    if (extraType === EXTRA_TYPES.BYE) innings.extras.byes += extraRuns;
    if (extraType === EXTRA_TYPES.LEGBYE) innings.extras.legByes += extraRuns;
  }

  if (isLegal) {
    innings.legalDeliveries += 1;
  }

  if (isWicket && innings.wickets < 10) {
    innings.wickets += 1;
    let nextIdx = innings.nextBatterIndex ?? innings.wickets + 1;
    while (nextIdx < batters.length && batters[nextIdx] === innings.nonStriker) {
      nextIdx += 1;
    }
    innings.striker =
      batters[nextIdx] || `${innings.battingTeam} Batter ${innings.wickets + 2}`;
    innings.nextBatterIndex = nextIdx + 1;
  }

  innings.oversCompleted = Math.floor(innings.legalDeliveries / 6);
  innings.ballsInCurrentOver = innings.legalDeliveries % 6;
  innings.runRate = calculateRunRate(innings.runs, innings.legalDeliveries);

  const maxLegalDeliveries = match.oversPerInnings * 6;
  innings.requiredRunRate =
    match.currentInnings === 2
      ? calculateRequiredRunRate(
          innings.target,
          innings.runs,
          maxLegalDeliveries,
          innings.legalDeliveries
        )
      : null;

  // Strike rotation: odd runs off the bat swap strike
  if (runsOffBat % 2 === 1) {
    const temp = innings.striker;
    innings.striker = innings.nonStriker;
    innings.nonStriker = temp;
  }

  // Over completion: 6th legal delivery swaps strike
  const isOverComplete = isLegal && innings.legalDeliveries % 6 === 0;
  if (isOverComplete) {
    const temp = innings.striker;
    innings.striker = innings.nonStriker;
    innings.nonStriker = temp;
  }

  const oversFormatted = formatOvers(innings.legalDeliveries);
  const commentary =
    deliveryInput.commentary ||
    buildCommentary(displayOver, batsman, bowler, {
      runsOffBat,
      extraType,
      extraRuns,
      isWicket,
      wicketKind,
    });

  match.lastSeq = (match.lastSeq || 0) + 1;

  const ballRecord = {
    matchId: match.slug ? String(match.slug) : String(match._id),
    seq: match.lastSeq,
    innings: innings.inningsNumber,
    over,
    ball,
    ballInOver: ball,
    displayOver,
    batsman,
    nonStriker,
    bowler,
    runs: runsOffBat,
    runsOffBat,
    extraType,
    extras: {
      type: extraType,
      runs: extraRuns,
    },
    totalRuns,
    isLegal,
    isBoundary: runsOffBat === 4 || runsOffBat === 6,
    isWicket,
    wicket: {
      kind: wicketKind,
      playerOut: isWicket ? batsman : null,
    },
    commentary,
    scoreAfterBall: {
      runs: innings.runs,
      wickets: innings.wickets,
      legalDeliveries: innings.legalDeliveries,
      overs: oversFormatted,
      runRate: innings.runRate,
      requiredRunRate: innings.requiredRunRate,
      striker: innings.striker,
      nonStriker: innings.nonStriker,
      currentBowler: innings.currentBowler,
    },
    matchStateBefore,
    isSimulated:
      deliveryInput.isSimulated !== undefined
        ? Boolean(deliveryInput.isSimulated)
        : true,
    timestamp: new Date(),
  };

  // Evaluate innings & match completion
  const isAllOut = innings.wickets >= 10;
  const isOversComplete = innings.legalDeliveries >= maxLegalDeliveries;
  const isTargetChased =
    match.currentInnings === 2 &&
    innings.target !== null &&
    innings.runs >= innings.target;

  if (isAllOut || isOversComplete || isTargetChased) {
    innings.completed = true;

    if (match.currentInnings === 1) {
      match.currentInnings = 2;
      match.innings[1].target = innings.runs + 1;
      match.innings[1].requiredRunRate = calculateRequiredRunRate(
        match.innings[1].target,
        0,
        maxLegalDeliveries,
        0
      );
    } else {
      const firstInnings = match.innings[0];
      const secondInnings = match.innings[1];
      match.status = MATCH_STATUS.COMPLETED;
      match.simulationActive = false;

      if (secondInnings.runs > firstInnings.runs) {
        const wicketsRemaining = 10 - secondInnings.wickets;
        match.result = `${secondInnings.battingTeam} won by ${wicketsRemaining} wicket${
          wicketsRemaining === 1 ? "" : "s"
        }`;
      } else if (firstInnings.runs > secondInnings.runs) {
        const runMargin = firstInnings.runs - secondInnings.runs;
        match.result = `${firstInnings.battingTeam} won by ${runMargin} run${
          runMargin === 1 ? "" : "s"
        }`;
      } else {
        match.result = "Match tied";
      }
    }
  }

  return { match, ballRecord };
}

/**
 * Restore a Match document to its exact state before `ballDoc` was applied.
 */
export function restoreMatchStateFromBall(match, ballDoc) {
  if (!ballDoc?.matchStateBefore) {
    throw new Error("Cannot undo delivery: prior match state snapshot missing");
  }

  const prev = ballDoc.matchStateBefore;
  match.status = prev.status;
  match.currentInnings = prev.currentInnings;
  match.result = prev.result;
  match.lastSeq = prev.lastSeq;
  match.innings = JSON.parse(JSON.stringify(prev.innings));
  return match;
}
