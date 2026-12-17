import jwt from "jsonwebtoken";

import User from "../models/user.model.js";
import Profile from "../models/profile.model.js";
import BuddyPreference from "../models/buddyPreference.model.js";
import RefreshSession from "../models/refreshSession.model.js";
import ConnectionRequest from "../models/connectionRequest.model.js";
import Connection from "../models/connection.model.js";
import Block from "../models/block.model.js";
import Report from "../models/report.model.js";
import Message from "../models/message.model.js";
import Notification from "../models/notification.model.js";
import BuddyPass from "../models/buddyPass.model.js";
import Post from "../models/post.model.js";
import Instant from "../models/instant.model.js";
import PostLike from "../models/postLike.model.js";
import { deleteImage } from "../services/imagekit.service.js";
import Comment from "../models/comment.model.js";
import Conversation from "../models/conversation.model.js";
import redisClient from "../config/redis.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

// ========================================
// HELPER: REVOKE CURRENT SESSION
// ========================================

const revokeCurrentSession = async (req, res) => {
  const accessToken = req.cookies?.accessToken;

  if (accessToken) {
    const decoded = jwt.decode(accessToken);

    if (decoded?.exp) {
      const remainingSeconds = decoded.exp - Math.floor(Date.now() / 1000);

      if (remainingSeconds > 0) {
        await redisClient.set(
          `blacklist:${accessToken}`,
          "revoked",
          "EX",
          remainingSeconds,
        );
      }
    }
  }

  await RefreshSession.updateMany(
    {
      userId: req.user._id,
      revokedAt: null,
    },
    {
      $set: { revokedAt: new Date() },
    },
  );

  const { disconnectUserSockets } = await import("../config/socket.js");
  disconnectUserSockets(req.user._id);

  res.clearCookie("accessToken", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });

  res.clearCookie("refreshToken", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
  });
};

// ========================================
// DEACTIVATE ACCOUNT
// ========================================

export const deactivateAccount = asyncHandler(async (req, res) => {
  const user = await User.findById(req.user._id);

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  if (!user.isActive) {
    throw new ApiError(400, "Account is already deactivated");
  }

  user.isActive = false;
  await user.save();

  await revokeCurrentSession(req, res);

  return res.status(200).json({
    success: true,
    message: "Your account has been deactivated successfully",
  });
});

// ========================================
// PERMANENTLY DELETE ACCOUNT
// ========================================

export const deleteAccount = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  // Require explicit confirmation from the client.
  if (req.body?.confirmation !== "DELETE") {
    throw new ApiError(
      400,
      'Please provide confirmation: { "confirmation": "DELETE" }',
    );
  }

  const user = await User.findById(userId);

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  // Revoke active sessions before deleting account data.
  await revokeCurrentSession(req, res);

  // Delete profile and buddy preferences.
  await Profile.deleteMany({ userId });
  await BuddyPreference.deleteMany({ userId });

  // Delete connection requests involving this user.
  await ConnectionRequest.deleteMany({
    $or: [{ sender: userId }, { receiver: userId }],
  });

  // Delete connections involving this user.
  await Connection.deleteMany({
    users: userId,
  });

  // Delete blocks involving this user.
  await Block.deleteMany({
    $or: [{ blockedBy: userId }, { blockedUser: userId }],
  });

  // Delete reports submitted by or about this user.
  await Report.deleteMany({
    $or: [{ reportedBy: userId }, { reportedUser: userId }],
  });

  // Delete messages sent or received by this user.
  await Message.deleteMany({
    $or: [{ sender: userId }, { receiver: userId }],
  });

  // Delete notifications involving this user.
  await Notification.deleteMany({
    $or: [{ recipient: userId }, { sender: userId }],
  });

  // Delete posts (and their images) and snaps.
  const posts = await Post.find({ user: userId }).select("+imageFileId").lean();

  await Promise.all(
    posts.map((post) =>
      deleteImage(post.imageFileId).catch((error) =>
        console.error("Post image cleanup failed:", error.message),
      ),
    ),
  );

  // Likes on this user's posts, and this user's likes on other people's posts
  await PostLike.deleteMany({ post: { $in: posts.map((post) => post._id) } });

  const givenLikes = await PostLike.find({ user: userId })
    .select("post")
    .lean();

  if (givenLikes.length) {
    await Post.updateMany(
      { _id: { $in: givenLikes.map((like) => like.post) } },
      [
        {
          $set: { likeCount: { $max: [0, { $subtract: ["$likeCount", 1] }] } },
        },
      ],
    );
    await PostLike.deleteMany({ user: userId });
  }

  // Comments on this user's posts, and this user's comments on other people's posts
  await Comment.deleteMany({ post: { $in: posts.map((post) => post._id) } });

  const givenComments = await Comment.find({ user: userId })
    .select("post")
    .lean();

  for (const comment of givenComments) {
    await Post.updateOne({ _id: comment.post }, [
      {
        $set: {
          commentCount: {
            $max: [0, { $subtract: [{ $ifNull: ["$commentCount", 0] }, 1] }],
          },
        },
      },
    ]);
  }
  await Comment.deleteMany({ user: userId });

  await Post.deleteMany({ user: userId });
  await Instant.deleteMany({ user: userId });

  // Direct chats disappear with the account; the user just leaves groups.
  const directChats = await Conversation.find({
    type: "direct",
    "participants.user": userId,
  })
    .select("_id")
    .lean();
  await Message.deleteMany({
    conversation: { $in: directChats.map((chat) => chat._id) },
  });
  await Conversation.deleteMany({
    _id: { $in: directChats.map((chat) => chat._id) },
  });
  await Conversation.updateMany(
    { type: "group", "participants.user": userId },
    { $pull: { participants: { user: userId }, admins: userId } },
  );
  await Conversation.deleteMany({
    type: "group",
    "participants.0": { $exists: false },
  });

  // Delete swipe-left records involving this user.
  await BuddyPass.deleteMany({
    $or: [{ user: userId }, { passedUser: userId }],
  });

  // Delete refresh sessions.
  await RefreshSession.deleteMany({ userId });

  // Finally delete the user.
  await User.findByIdAndDelete(userId);

  return res.status(200).json({
    success: true,
    message: "Your account and associated data have been permanently deleted",
  });
});
