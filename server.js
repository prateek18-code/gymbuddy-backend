import "dotenv/config";
import dns from "node:dns";
import { createServer } from "node:http";
import mongoose from "mongoose";
import app from "./src/app.js";
import connectDB from "./src/config/db.js";
import redisClient from "./src/config/redis.js";
import { initializeSocket } from "./src/config/socket.js";

dns.setServers(["8.8.8.8", "8.8.4.4"]);

const PORT = Number(process.env.PORT) || 5000;

const startServer = async () => {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is missing");
  if (!process.env.REDIS_URI) throw new Error("REDIS_URI is missing");
  if (!process.env.ACCESS_TOKEN_SECRET || !process.env.REFRESH_TOKEN_SECRET) {
    throw new Error("JWT secrets are missing");
  }

  await connectDB();
  await redisClient.ping();

  const httpServer = createServer(app);
  initializeSocket(httpServer);

  httpServer.listen(PORT, () => {
    console.info(`GymBuddy server listening on port ${PORT}`);
  });

  const shutdown = async (signal) => {
    console.info(`${signal} received. Shutting down GymBuddy...`);
    httpServer.close(async () => {
      try {
        await redisClient.quit();
        await mongoose.disconnect();
        process.exit(0);
      } catch (error) {
        console.error("Graceful shutdown failed:", error.message);
        process.exit(1);
      }
    });
  };

  process.once("SIGINT", () => shutdown("SIGINT"));
  process.once("SIGTERM", () => shutdown("SIGTERM"));
};

startServer().catch(async (error) => {
  console.error("Server startup failed:", error.message);
  try { await redisClient.quit(); } catch {}
  process.exit(1);
});
