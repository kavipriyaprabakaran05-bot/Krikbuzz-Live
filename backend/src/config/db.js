import dns from "node:dns";
import mongoose from "mongoose";
import Ball from "../models/Ball.js";
import Prediction from "../models/Prediction.js";
import { env } from "./env.js";

let listenersAttached = false;

function attachConnectionListeners() {
  if (listenersAttached) return;
  listenersAttached = true;

  mongoose.connection.on("disconnected", () => {
    console.warn("MongoDB disconnected.");
  });

  mongoose.connection.on("error", (err) => {
    console.error(`MongoDB connection error: ${err.message}`);
  });

  mongoose.connection.on("reconnected", () => {
    console.log("MongoDB reconnected.");
  });
}

/**
 * Connect to MongoDB when MONGODB_URI is configured.
 * Logs a warning instead of exiting if MongoDB is unavailable.
 */
export async function connectDatabase() {
  if (!env.mongodbUri) {
    mongoose.set("bufferCommands", false);
    console.warn("MONGODB_URI is not set. Skipping database connection.");
    return null;
  }

  attachConnectionListeners();

  if (env.mongodbUri.startsWith("mongodb+srv://")) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  try {
    const connection = await mongoose.connect(env.mongodbUri, {
      serverSelectionTimeoutMS: 8000,
    });
    console.log(`MongoDB connected: ${connection.connection.host}`);

    try {
      await Promise.all([Ball.createIndexes(), Prediction.createIndexes()]);
      console.log("MongoDB unique indexes verified (Ball, Prediction).");
    } catch (indexErr) {
      console.warn(`Index verification warning: ${indexErr.message}`);
    }

    return connection;
  } catch (error) {
    mongoose.set("bufferCommands", false);
    console.warn(`MongoDB connection skipped/failed: ${error.message}`);
    return null;
  }
}
