import express from "express";
import cors from "cors";
import { env } from "./config/env.js";
import healthRoutes from "./routes/health.routes.js";
import authRoutes from "./routes/auth.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import matchRoutes from "./routes/match.routes.js";

const app = express();

app.use(
  cors({
    origin: env.clientUrl,
    credentials: true,
  })
);
app.use(express.json());

app.use("/api", healthRoutes);
app.use("/api/auth", authRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/matches", matchRoutes);

app.use((_req, res) => {
  res.status(404).json({ error: "Route not found" });
});

app.use((err, _req, res, _next) => {
  console.error(err);
  const msg = err?.message || "Internal server error";
  const isDbUnavailable =
    err?.name === "MongooseError" ||
    /Client must be connected|buffering timed out|ECONNREFUSED/i.test(msg);

  if (isDbUnavailable) {
    return res.status(503).json({
      error:
        "Database unavailable: MongoDB is not connected. Start MongoDB or configure MONGODB_URI in backend/.env.",
    });
  }

  return res.status(err.status || 500).json({
    error: msg,
  });
});

export default app;
