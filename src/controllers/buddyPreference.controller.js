import BuddyPreference from "../models/buddyPreference.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

const allowedGoals = [
  "weight-loss", "weight-gain", "muscle-gain", "strength",
  "general-fitness", "endurance",
];
const allowedExperience = ["beginner", "intermediate", "advanced"];
const allowedWorkoutTypes = [
  "weight-training", "cardio", "crossfit", "calisthenics", "yoga", "functional-training",
];

const validatePreferencePayload = (payload) => {
  const arrayRules = [
    ["preferredGoals", allowedGoals],
    ["preferredExperience", allowedExperience],
    ["preferredWorkoutTypes", allowedWorkoutTypes],
  ];

  for (const [field, allowed] of arrayRules) {
    if (payload[field] !== undefined) {
      if (!Array.isArray(payload[field]) || payload[field].some((value) => !allowed.includes(value))) {
        throw new ApiError(400, `${field} must be an array containing only supported values`);
      }
      if (new Set(payload[field]).size !== payload[field].length) {
        throw new ApiError(400, `${field} cannot contain duplicate values`);
      }
    }
  }

  if (payload.preferredGender !== undefined &&
      !["male", "female", "any"].includes(payload.preferredGender)) {
    throw new ApiError(400, "Invalid preferredGender");
  }

  if (payload.maxDistance !== undefined &&
      (typeof payload.maxDistance !== "number" ||
       !Number.isFinite(payload.maxDistance) ||
       payload.maxDistance < 1 ||
       payload.maxDistance > 50)) {
    throw new ApiError(400, "maxDistance must be a number between 1 and 50");
  }

  if (payload.ageRange !== undefined && payload.ageRange !== null) {
    if (typeof payload.ageRange !== "object" || Array.isArray(payload.ageRange)) {
      throw new ApiError(400, "ageRange must be an object");
    }
    const { min, max } = payload.ageRange;
    if (min !== undefined && (!Number.isInteger(min) || min < 18 || min > 100)) {
      throw new ApiError(400, "ageRange.min must be an integer between 18 and 100");
    }
    if (max !== undefined && (!Number.isInteger(max) || max < 18 || max > 100)) {
      throw new ApiError(400, "ageRange.max must be an integer between 18 and 100");
    }
    if (min !== undefined && max !== undefined && min > max) {
      throw new ApiError(400, "ageRange.min cannot exceed ageRange.max");
    }
  }
};

const allowedFields = [
  "preferredGoals",
  "preferredExperience",
  "preferredWorkoutTypes",
  "preferredGender",
  "maxDistance",
  "ageRange",
];

export const createBuddyPreference = asyncHandler(async (req, res) => {
  const userId = req.user._id;
  if (await BuddyPreference.exists({ userId })) {
    throw new ApiError(409, "Buddy preferences already exist. Please update them instead.");
  }

  validatePreferencePayload(req.body);
  const payload = Object.fromEntries(
    allowedFields
      .filter((field) => req.body[field] !== undefined)
      .map((field) => [field, req.body[field]]),
  );

  const preference = await BuddyPreference.create({ userId, ...payload });
  return res.status(201).json({
    success: true,
    message: "Buddy preferences created successfully",
    data: preference,
  });
});

export const getMyBuddyPreference = asyncHandler(async (req, res) => {
  const preference = await BuddyPreference.findOne({ userId: req.user._id });
  if (!preference) throw new ApiError(404, "Buddy preferences not found");
  return res.status(200).json({ success: true, data: preference });
});

export const updateBuddyPreference = asyncHandler(async (req, res) => {
  validatePreferencePayload(req.body);
  const preference = await BuddyPreference.findOne({ userId: req.user._id });
  if (!preference) throw new ApiError(404, "Buddy preferences not found");

  for (const field of allowedFields) {
    if (req.body[field] !== undefined) preference[field] = req.body[field];
  }

  await preference.save();
  return res.status(200).json({
    success: true,
    message: "Buddy preferences updated successfully",
    data: preference,
  });
});

export const toggleBuddyPreference = asyncHandler(async (req, res) => {
  const { isActive } = req.body;
  if (typeof isActive !== "boolean") {
    throw new ApiError(400, "isActive must be a boolean value");
  }

  const preference = await BuddyPreference.findOne({ userId: req.user._id });
  if (!preference) throw new ApiError(404, "Buddy preferences not found");

  preference.isActive = isActive;
  await preference.save();
  return res.status(200).json({
    success: true,
    message: `Buddy preferences ${isActive ? "activated" : "deactivated"} successfully`,
    data: preference,
  });
});
