import mongoose from "mongoose";

export const MATCH_STATUS = Object.freeze({
  UPCOMING: "upcoming",
  LIVE: "live",
  COMPLETED: "completed",
});

const extrasSchema = new mongoose.Schema(
  {
    total: { type: Number, default: 0 },
    wides: { type: Number, default: 0 },
    noBalls: { type: Number, default: 0 },
    byes: { type: Number, default: 0 },
    legByes: { type: Number, default: 0 },
  },
  { _id: false }
);

const inningsSchema = new mongoose.Schema(
  {
    inningsNumber: { type: Number, enum: [1, 2], required: true },
    battingTeam: { type: String, required: true },
    bowlingTeam: { type: String, required: true },
    runs: { type: Number, default: 0 },
    wickets: { type: Number, default: 0 },
    legalDeliveries: { type: Number, default: 0 },
    oversCompleted: { type: Number, default: 0 },
    ballsInCurrentOver: { type: Number, default: 0 },
    extras: { type: extrasSchema, default: () => ({}) },
    runRate: { type: Number, default: 0 },
    requiredRunRate: { type: Number, default: null },
    target: { type: Number, default: null },
    striker: { type: String, default: null },
    nonStriker: { type: String, default: null },
    currentBowler: { type: String, default: null },
    nextBatterIndex: { type: Number, default: 2 },
    completed: { type: Boolean, default: false },
    aiSummary: { type: String, default: null },
    aiSummaryStatus: {
      type: String,
      enum: ["pending", "ready", "fallback"],
      default: "pending",
    },
  },
  { _id: false }
);

const teamInfoSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true, uppercase: true },
    logoUrl: { type: String, trim: true, default: "" },
    players: { type: [String], default: [] },
  },
  { _id: false }
);

const tossSchema = new mongoose.Schema(
  {
    winner: { type: String, trim: true, default: null },
    decision: { type: String, enum: ["bat", "bowl", null], default: null },
  },
  { _id: false }
);

const matchSchema = new mongoose.Schema(
  {
    slug: {
      type: String,
      trim: true,
      index: true,
      sparse: true,
    },
    title: {
      type: String,
      required: true,
      trim: true,
    },
    format: {
      type: String,
      enum: ["T20", "ODI", "Test", "Custom"],
      default: "T20",
    },
    venue: {
      type: String,
      trim: true,
      default: "",
    },
    matchDate: {
      type: Date,
      default: Date.now,
    },
    oversPerInnings: {
      type: Number,
      default: 5,
      min: 1,
      max: 450,
    },
    teams: {
      teamA: { type: teamInfoSchema, required: true },
      teamB: { type: teamInfoSchema, required: true },
    },
    toss: {
      type: tossSchema,
      default: () => ({ winner: null, decision: null }),
    },
    status: {
      type: String,
      enum: Object.values(MATCH_STATUS),
      default: MATCH_STATUS.UPCOMING,
    },
    isSimulated: {
      type: Boolean,
      default: true,
    },
    simulationActive: {
      type: Boolean,
      default: false,
    },
    currentInnings: {
      type: Number,
      enum: [1, 2],
      default: 1,
    },
    innings: {
      type: [inningsSchema],
      default: [],
    },
    result: {
      type: String,
      default: null,
    },
    lastSeq: {
      type: Number,
      default: 0,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const Match = mongoose.model("Match", matchSchema);

export default Match;
