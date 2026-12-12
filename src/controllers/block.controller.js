import mongoose from "mongoose";
import Block from "../models/block.model.js";
import User from "../models/user.model.js";
import Connection from "../models/connection.model.js";
import ConnectionRequest from "../models/connectionRequest.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

export const blockUser = asyncHandler(async (req, res) => {
  const blockedBy = req.user._id;
  const { userId } = req.params;

  if (!mongoose.Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID");
  if (blockedBy.toString() === userId) throw new ApiError(400, "You cannot block yourself");

  const user = await User.findOne({ _id: userId, isActive: true, deletedAt: null });
  if (!user) throw new ApiError(404, "User not found");

  const session = await mongoose.startSession();
  let block;
  try {
    await session.withTransaction(async () => {
      const existing = await Block.findOne({ blockedBy, blockedUser: userId }).session(session);
      if (existing) throw new ApiError(409, "User is already blocked");

      const created = await Block.create([{ blockedBy, blockedUser: userId }], { session });
      block = created[0];

      await Connection.updateMany(
        { users: { $all: [blockedBy, userId] }, status: "active" },
        { $set: { status: "blocked", removedBy: blockedBy } },
        { session },
      );

      await ConnectionRequest.updateMany(
        {
          $or: [
            { sender: blockedBy, receiver: userId },
            { sender: userId, receiver: blockedBy },
          ],
          status: "pending",
        },
        { $set: { status: "cancelled", respondedAt: new Date() } },
        { session },
      );
    });
  } catch (error) {
    if (error?.code === 11000) throw new ApiError(409, "User is already blocked");
    throw error;
  } finally {
    await session.endSession();
  }

  return res.status(201).json({
    success: true,
    message: "User blocked successfully",
    data: block,
  });
});

export const unblockUser = asyncHandler(async (req, res) => {
  const { userId } = req.params;
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new ApiError(400, "Invalid user ID");

  const block = await Block.findOneAndDelete({
    blockedBy: req.user._id,
    blockedUser: userId,
  });
  if (!block) throw new ApiError(404, "Blocked user not found");

  return res.status(200).json({
    success: true,
    message: "User unblocked successfully",
  });
});

export const getBlockedUsers = asyncHandler(async (req, res) => {
  const blockedUsers = await Block.find({ blockedBy: req.user._id })
    .populate("blockedUser", "name")
    .sort({ createdAt: -1 })
    .lean();

  return res.status(200).json({
    success: true,
    count: blockedUsers.length,
    data: blockedUsers,
  });
});
