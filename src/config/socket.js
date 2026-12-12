import { Server } from "socket.io";
import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import redisClient from "./redis.js";
import { registerChatSocketEvents } from "../sockets/chat.socket.js";

let io;

const parseCookies = (cookieHeader = "") => Object.fromEntries(
  cookieHeader.split(";").map((part) => {
    const index = part.indexOf("=");
    if (index < 0) return ["", ""];
    const key = part.slice(0, index).trim();
    const raw = part.slice(index + 1).trim();
    try { return [key, decodeURIComponent(raw)]; }
    catch { return [key, raw]; }
  }).filter(([key]) => key),
);

const socketAuthMiddleware = async (socket, next) => {
  try {
    const accessToken = parseCookies(socket.handshake.headers.cookie).accessToken;
    if (!accessToken) return next(new Error("Authentication required"));

    if (await redisClient.get(`blacklist:${accessToken}`)) {
      return next(new Error("Session expired. Please login again"));
    }

    let decoded;
    try {
      decoded = jwt.verify(accessToken, process.env.ACCESS_TOKEN_SECRET);
    } catch (error) {
      return next(new Error(error.name === "TokenExpiredError"
        ? "Access token expired"
        : "Invalid access token"));
    }

    const user = await User.findOne({
      _id: decoded.id,
      isActive: true,
      deletedAt: null,
    }).select("_id name isActive deletedAt subscription");

    if (!user) return next(new Error("User account is unavailable"));

    socket.user = user;
    socket.accessToken = accessToken;
    socket.authCheckedAt = Date.now();

    // Every packet is checked for token revocation. Account status is refreshed
    // periodically to avoid a database query for every chat event.
    socket.use(async ([event], packetNext) => {
      try {
        if (await redisClient.get(`blacklist:${socket.accessToken}`)) {
          return packetNext(new Error("Session revoked"));
        }

        if (Date.now() - socket.authCheckedAt > 30_000) {
          const activeUser = await User.exists({
            _id: socket.user._id,
            isActive: true,
            deletedAt: null,
          });
          if (!activeUser) {
            socket.disconnect(true);
            return packetNext(new Error("Account is unavailable"));
          }
          socket.authCheckedAt = Date.now();
        }

        const limit = event === "send_message" ? 15 : event === "join_chat" ? 20 : 40;
        const key = `socket-rate:${socket.user._id}:${event}`;
        const count = await redisClient.incr(key);
        if (count === 1) await redisClient.expire(key, 10);
        if (count > limit) {
          return packetNext(new Error("Too many socket events. Please slow down."));
        }
        return packetNext();
      } catch {
        return packetNext(new Error("Unable to authorize socket event"));
      }
    });

    return next();
  } catch {
    return next(new Error("Socket authentication failed"));
  }
};

export const initializeSocket = (httpServer) => {
  io = new Server(httpServer, {
    cors: {
      origin: process.env.CLIENT_URL,
      credentials: true,
      methods: ["GET", "POST"],
    },
    maxHttpBufferSize: 1e6,
    pingTimeout: 20_000,
    pingInterval: 25_000,
  });

  io.use(socketAuthMiddleware);

  io.on("connection", (socket) => {
    registerChatSocketEvents(io, socket);
    socket.on("disconnect", (reason) => {
      console.info(`Socket disconnected for user ${socket.user._id}: ${reason}`);
    });
  });

  return io;
};

export const getIO = () => {
  if (!io) throw new Error("Socket.IO has not been initialized");
  return io;
};

export const disconnectUserSockets = (userId) => {
  if (!io) return;
  io.in(`user:${userId.toString()}`).disconnectSockets(true);
};
