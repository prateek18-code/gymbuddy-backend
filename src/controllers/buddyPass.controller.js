import BuddyPass from "../models/buddyPass.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

// =================================
// UNDO A PASS (put the user back in swipe suggestions)
// =================================

export const unpassBuddy = asyncHandler(async (req, res) => {
  await BuddyPass.deleteOne({
    user: req.user._id,
    passedUser: req.params.userId,
  });

  return res.status(200).json({
    success: true,
    message: "Skip undone",
  });
});

// =================================
// PASS (SWIPE LEFT) ON A BUDDY
// =================================

export const passBuddy = asyncHandler(async (req, res) => {
  const { userId } = req.params;

  if (req.user._id.toString() === userId) {
    throw new ApiError(400, "You cannot pass on yourself");
  }

  const user = await User.exists({
    _id: userId,
    isActive: true,
    deletedAt: null,
  });

  if (!user) {
    throw new ApiError(404, "User not found");
  }

  // Upsert so passing twice just refreshes the expiry
  await BuddyPass.findOneAndUpdate(
    { user: req.user._id, passedUser: userId },
    { $set: { createdAt: new Date() } },
    { upsert: true },
  );

  return res.status(200).json({
    success: true,
    message: "Buddy skipped",
  });
});
