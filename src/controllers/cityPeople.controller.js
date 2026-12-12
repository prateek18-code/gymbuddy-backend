import Profile from "../models/profile.model.js";
import ConnectionRequest from "../models/connectionRequest.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { getBlockedUserIds, getConnectedUserIds } from "../services/access.service.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

// =================================
// PEOPLE IN MY CITY (nearest first, only users whose visibility is on)
// =================================

export const getCityPeople = asyncHandler(async (req, res) => {
  const me = req.user._id;

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));

  const myProfile = await Profile.findOne({ userId: me })
    .select("city cityKey location")
    .lean();

  if (!myProfile) {
    throw new ApiError(404, "Please complete your profile first");
  }

  // Without a city there is nothing to list yet. The client shows a prompt.
  if (!myProfile.cityKey) {
    return res.status(200).json({
      success: true,
      message: "Add your city to see people near you",
      needsCity: true,
      city: null,
      data: [],
      pagination: { page, limit, total: 0, totalPages: 0, hasNextPage: false },
    });
  }

  const [blockedIds, connectedIds, pending] = await Promise.all([
    getBlockedUserIds(me),
    getConnectedUserIds(me),
    ConnectionRequest.find({
      status: "pending",
      $or: [{ sender: me }, { receiver: me }],
    }).select("sender receiver").lean(),
  ]);

  const sentTo = new Set();
  const receivedFrom = new Set();

  pending.forEach((request) => {
    if (request.sender.toString() === me.toString()) {
      sentTo.add(request.receiver.toString());
    } else {
      receivedFrom.add(request.sender.toString());
    }
  });

  const connectedSet = new Set(connectedIds.map((id) => id.toString()));

  const match = {
    cityKey: myProfile.cityKey,
    isVisible: { $ne: false },
    userId: { $nin: [me, ...blockedIds] },
  };

  const coordinates = myProfile.location?.coordinates;
  const hasLocation = Array.isArray(coordinates) && coordinates.length === 2;

  const pipeline = [
    // $geoNear must be the first stage and returns documents nearest first
    hasLocation
      ? {
          $geoNear: {
            near: { type: "Point", coordinates },
            distanceField: "distanceMeters",
            spherical: true,
            query: match,
          },
        }
      : { $match: match },

    {
      $lookup: {
        from: "users",
        localField: "userId",
        foreignField: "_id",
        pipeline: [
          { $match: { isActive: true, deletedAt: null } },
          { $project: { name: 1 } },
        ],
        as: "user",
      },
    },
    { $unwind: "$user" },

    ...(hasLocation ? [] : [{ $sort: { createdAt: -1 } }]),

    {
      $facet: {
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await Profile.aggregate(pipeline);
  const total = result?.total?.[0]?.count ?? 0;

  const people = (result?.items ?? []).map((item) => {
    const id = item.userId.toString();

    return {
      userId: item.userId,
      name: item.user.name,
      bio: item.bio,
      profilePhoto: item.profilePhoto,
      fitnessGoal: item.fitnessGoal,
      experienceLevel: item.experienceLevel,
      workoutType: item.workoutType,
      city: item.city || null,
      gym: { gymName: item.gym?.showGymName ? item.gym.gymName : null },
      distanceKm:
        typeof item.distanceMeters === "number"
          ? Number((item.distanceMeters / 1000).toFixed(1))
          : null,
      relationship: connectedSet.has(id)
        ? "connected"
        : sentTo.has(id)
          ? "request_sent"
          : receivedFrom.has(id)
            ? "request_received"
            : "none",
    };
  });

  return res.status(200).json({
    success: true,
    message: "People in your city fetched successfully",
    needsCity: false,
    city: myProfile.city,
    data: people,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
    },
  });
});
