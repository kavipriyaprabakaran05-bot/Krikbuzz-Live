import mongoose from "mongoose";

const chatMessageSchema = new mongoose.Schema(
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
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    userRole: {
      type: String,
      required: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: [500, "Message must be at most 500 characters"],
    },
    moderationStatus: {
      type: String,
      enum: ["approved"],
      default: "approved",
    },
    moderationProvider: {
      type: String,
      enum: ["gemini", "fallback", "custom"],
      default: "fallback",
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

chatMessageSchema.index({ matchId: 1, createdAt: 1 });

const ChatMessage = mongoose.model("ChatMessage", chatMessageSchema);

export default ChatMessage;
