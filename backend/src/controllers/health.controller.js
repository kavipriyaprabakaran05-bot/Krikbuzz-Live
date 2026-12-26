import mongoose from "mongoose";

/**
 * Return basic API health status and database connection state.
 * @param {import("express").Request} _req
 * @param {import("express").Response} res
 */
export function getHealth(_req, res) {
  const dbConnected = mongoose.connection.readyState === 1;
  res.status(200).json({
    status: "ok",
    database: dbConnected ? "connected" : "disconnected",
  });
}
