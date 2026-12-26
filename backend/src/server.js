import http from "node:http";
import mongoose from "mongoose";
import app from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/db.js";
import {
  resumeActiveSimulations,
  startDemoSimulator,
} from "./services/simulator.service.js";
import { createSocketServer } from "./services/socket.service.js";

const server = http.createServer(app);
const wss = createSocketServer(server);

server.on("error", (err) => {
  console.error(`HTTP server error: ${err.message}`);
  process.exit(1);
});

async function shutdown(signal) {
  console.log(`Received ${signal}. Closing server gracefully...`);
  wss.close();
  server.close(async () => {
    try {
      await mongoose.disconnect();
    } catch {
      // Ignore disconnect errors on shutdown
    }
    process.exit(0);
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));

async function startServer() {
  const dbConnection = await connectDatabase();
  if (dbConnection) {
    await startDemoSimulator();
    await resumeActiveSimulations();
  }

  server.listen(env.port, () => {
    console.log(`Krikbuzz Live backend running on http://localhost:${env.port}`);
  });
}

startServer();
