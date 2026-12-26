import mongoose from "mongoose";

export const PREDICTION_BUCKETS = Object.freeze(["0-5", "6-10", "11+"]);

export const PREDICTION_STATUS = Object.freeze({
  PENDING: "pending",
  SCORED: "scored",
});

const predictionSchema = new mongoose.Schema(
  {
    matchId: {
      type: String,
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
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
    bucket: {
      type: String,
      enum: PREDICTION_BUCKETS,
      required: true,
    },
    status: {
      type: String,
      enum: Object.values(PREDICTION_STATUS),
      default: PREDICTION_STATUS.PENDING,
    },
    actualRuns: {
      type: Number,
      default: null,
    },
    pointsAwarded: {
      type: Number,
      default: 0,
    },
    points: {
      type: Number,
      default: 0,
    },
    scored: {
      type: Boolean,
      default: false,
    },
    scoredAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate predictions: one prediction per fan per over per innings per match.
predictionSchema.index(
  { matchId: 1, userId: 1, innings: 1, over: 1 },
  { unique: true }
);

const Prediction = mongoose.model("Prediction", predictionSchema);

export default Prediction;
