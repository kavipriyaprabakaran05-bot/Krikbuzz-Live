import mongoose from "mongoose";

export const EXTRA_TYPES = Object.freeze({
  NONE: "none",
  WIDE: "wide",
  NOBALL: "noball",
  BYE: "bye",
  LEGBYE: "legbye",
});

const ballSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    seq: {
      type: Number,
      required: true,
      min: 1,
    },
    innings: {
      type: Number,
      enum: [1, 2],
      required: true,
    },
    over: {
      type: Number,
      required: true,
      min: 0,
    },
    ball: {
      type: Number,
      required: true,
      min: 1,
      max: 6,
    },
    ballInOver: {
      type: Number,
      min: 1,
      max: 6,
    },
    displayOver: {
      type: String,
      required: true,
    },
    batsman: {
      type: String,
      required: true,
      trim: true,
    },
    nonStriker: {
      type: String,
      default: null,
      trim: true,
    },
    bowler: {
      type: String,
      required: true,
      trim: true,
    },
    runs: {
      type: Number,
      default: 0,
      min: 0,
    },
    runsOffBat: {
      type: Number,
      default: 0,
      min: 0,
    },
    extraType: {
      type: String,
      enum: Object.values(EXTRA_TYPES),
      default: EXTRA_TYPES.NONE,
    },
    extras: {
      type: {
        type: String,
        enum: Object.values(EXTRA_TYPES),
        default: EXTRA_TYPES.NONE,
      },
      runs: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
    totalRuns: {
      type: Number,
      required: true,
      min: 0,
    },
    isLegal: {
      type: Boolean,
      required: true,
    },
    isBoundary: {
      type: Boolean,
      default: false,
    },
    isWicket: {
      type: Boolean,
      default: false,
    },
    wicket: {
      kind: { type: String, default: null },
      playerOut: { type: String, default: null },
    },
    commentary: {
      type: String,
      required: true,
      trim: true,
    },
    aiCommentary: {
      type: String,
      default: null,
      trim: true,
    },
    aiCommentaryStatus: {
      type: String,
      enum: ["pending", "ready", "fallback"],
      default: "pending",
    },
    scoreAfterBall: {
      runs: { type: Number, required: true },
      wickets: { type: Number, required: true },
      legalDeliveries: { type: Number, required: true },
      overs: { type: String, required: true },
      runRate: { type: Number, required: true },
      requiredRunRate: { type: Number, default: null },
      striker: { type: String, default: null },
      nonStriker: { type: String, default: null },
      currentBowler: { type: String, default: null },
    },
    matchStateBefore: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isSimulated: {
      type: Boolean,
      default: true,
    },
    timestamp: {
      type: Date,
      default: Date.now,
    },
  },
  {
    timestamps: true,
  }
);

ballSchema.index({ matchId: 1, seq: 1 }, { unique: true });

const Ball = mongoose.model("Ball", ballSchema);

export default Ball;
