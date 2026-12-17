import asyncHandler from "../utils/asyncHandler.js";
import {
  discoverBuddies,
  discoverEveryone,
} from "../services/buddyMatching.service.js";

// =================================
// DISCOVER BUDDIES
// =================================

export const discoverBuddiesController = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const { page = 1, limit = 10 } = req.query;

  // Swipe deck: skipped people are hidden. Feed: pass includePassed=true to see them again.
  const includePassed = req.query.includePassed === "true";

  // scope=everyone (Feed tab): everybody visible, not only people whose preferences match
  const result =
    req.query.scope === "everyone"
      ? await discoverEveryone({ userId, page, limit })
      : await discoverBuddies({
          userId,
          page,
          limit,
          includePassed,
        });

  return res.status(200).json({
    success: true,
    message: "Buddy suggestions fetched successfully",
    data: result.buddies,
    pagination: result.pagination,
  });
});
