import jwt from "jsonwebtoken";
import User from "../models/user.model.js";
import redisClient from "../config/redis.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

const authMiddleware = asyncHandler(async (req, res, next) => {
  const accessToken = req.cookies?.accessToken;

  // Check token availability
  if (!accessToken) {
    throw new ApiError(401, "Access token is required");
  }

  // Check Redis blacklist
  const isBlacklisted = await redisClient.get(
    `blacklist:${accessToken}`
  );

  if (isBlacklisted) {
    throw new ApiError(401, "Session expired. Please login again");
  }

  // Verify JWT
  let decoded;

  try {
    decoded = jwt.verify(
      accessToken,
      process.env.ACCESS_TOKEN_SECRET
    );
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      throw new ApiError(401, "Access token expired");
    }

    throw new ApiError(401, "Invalid access token");
  }

  // Find user
  const user = await User.findById(decoded.id);

  if (!user) {
    throw new ApiError(401, "User not found");
  }

  if (!user.isActive || user.deletedAt) {
    throw new ApiError(403, "Your account is inactive");
  }

  // Attach authenticated user
  req.user = user;

  next();
});

export default authMiddleware;