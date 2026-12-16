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

// Allowed browser origins (CLIENT_URL may hold several, comma separated)
const toOrigin = (url) => {
  try { return new URL(String(url).trim()).origin; } catch { return null; }
};
const allowedOrigins = () => (process.env.CLIENT_URL ?? "")
  .split(",").map(toOrigin).filter(Boolean);

// Returns the user id for this socket, or throws an Error with a client-safe message.
// 1) Preferred: short-lived socket token sent in the handshake `auth` payload
//    (needed because the browser does not send cross-site cookies to this server).
// 2) Fallback: accessToken cookie (works when frontend and backend share a site, e.g. local dev).
const authenticateHandshake = async (socket) => {
  const socketToken = socket.handshake.auth?.token;

  if (typeof socketToken === "string" && socketToken) {
    let decoded;
    try {
      decoded = jwt.verify(socketToken, `${process.env.ACCESS_TOKEN_SECRET}:socket`);
    } catch (error) {
      throw new Error(error.name === "TokenExpiredError"
        ? "Access token expired"
        : "Invalid access token");
    }
    if (decoded.purpose !== "socket") throw new Error("Invalid access token");
    return decoded.id;
  }

  const accessToken = parseCookies(socket.handshake.headers.cookie).accessToken;
  if (!accessToken) throw new Error("Authentication required");

  if (await redisClient.get(`blacklist:${accessToken}`)) {
    throw new Error("Session expired. Please login again");
  }

  try {
    return jwt.verify(accessToken, process.env.ACCESS_TOKEN_SECRET).id;
  } catch (error) {
    throw new Error(error.name === "TokenExpiredError"
      ? "Access token expired"
      : "Invalid access token");
  }
};

const socketAuthMiddleware = async (socket, next) => {
  try {
    let userId;
    try {
      userId = await authenticateHandshake(socket);
    } catch (authError) {
      return next(authError);
    }

    const user = await User.findOne({
      _id: userId,
      isActive: true,
      deletedAt: null,
    }).select("_id name isActive deletedAt subscription");

    if (!user) return next(new Error("User account is unavailable"));

    socket.user = user;
    socket.authCheckedAt = Date.now();

    // Revocation: logout / password change call disconnectUserSockets(), which drops
    // live sockets immediately. Account status is re-checked periodically here so a
    // deactivated account is cut off without a database query for every chat event.
    socket.use(async ([event], packetNext) => {
      try {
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
      origin: allowedOrigins(),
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