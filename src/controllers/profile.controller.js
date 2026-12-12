import Profile from "../models/profile.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { uploadImage, deleteImage } from "../services/imagekit.service.js";
import User from "../models/user.model.js";
import Post from "../models/post.model.js";
import { getRelationship } from "../services/access.service.js";
import { calculateAge, distanceKm, normalizeCity } from "../utils/profileHelpers.js";

// =================================
// PROFILE COMPLETION CHECK
// =================================

const calculateProfileCompletion = (profile) => {
  return Boolean(
    profile.fitnessGoal &&
    profile.experienceLevel &&
    profile.workoutType.length > 0,
  );
};


const validateGymPayload = (gym) => {
  if (gym === undefined) return;
  if (typeof gym !== "object" || gym === null || Array.isArray(gym)) {
    throw new ApiError(400, "Invalid gym information");
  }
  if (gym.isCurrentlyGoingToGym !== undefined && typeof gym.isCurrentlyGoingToGym !== "boolean") {
    throw new ApiError(400, "isCurrentlyGoingToGym must be a boolean");
  }
  if (gym.showGymName !== undefined && typeof gym.showGymName !== "boolean") {
    throw new ApiError(400, "showGymName must be a boolean");
  }
  if (gym.gymName !== undefined &&
      (typeof gym.gymName !== "string" || gym.gymName.trim().length > 100)) {
    throw new ApiError(400, "gymName must be a string of maximum 100 characters");
  }
};

const validateProfilePayload = ({ bio, workoutType }) => {
  if (bio !== undefined && (typeof bio !== "string" || bio.trim().length > 250)) {
    throw new ApiError(400, "bio must be a string of maximum 250 characters");
  }
  if (workoutType !== undefined &&
      (!Array.isArray(workoutType) || workoutType.some((item) => typeof item !== "string"))) {
    throw new ApiError(400, "workoutType must be an array of strings");
  }
};

// =================================
// DATE OF BIRTH VALIDATION
// =================================

const validateDateOfBirth = (dateOfBirth) => {
  if (dateOfBirth === null) {
    return null;
  }

  if (
    typeof dateOfBirth !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)
  ) {
    throw new ApiError(400, "Date of birth must be in YYYY-MM-DD format");
  }

  const date = new Date(`${dateOfBirth}T00:00:00.000Z`);

  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateOfBirth
  ) {
    throw new ApiError(400, "Invalid date of birth");
  }

  const today = new Date();
  const todayUTC = new Date(
    Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
  );

  if (date >= todayUTC) {
    throw new ApiError(400, "Date of birth cannot be in the future");
  }

  let age = todayUTC.getUTCFullYear() - date.getUTCFullYear();

  const hasBirthdayPassed =
    todayUTC.getUTCMonth() > date.getUTCMonth() ||
    (todayUTC.getUTCMonth() === date.getUTCMonth() &&
      todayUTC.getUTCDate() >= date.getUTCDate());

  if (!hasBirthdayPassed) {
    age--;
  }

  if (age < 18) {
    throw new ApiError(400, "You must be at least 18 years old");
  }

  return date;
};

// =================================
// LOCATION VALIDATION
// =================================

const validateLocation = (location) => {
  if (
    !location ||
    !Array.isArray(location.coordinates) ||
    location.coordinates.length !== 2
  ) {
    throw new ApiError(400, "Invalid location coordinates");
  }

  const [longitude, latitude] = location.coordinates;

  if (
    typeof longitude !== "number" ||
    typeof latitude !== "number" ||
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw new ApiError(400, "Invalid geographical coordinates");
  }

  return {
    type: "Point",
    coordinates: [longitude, latitude],
  };
};

const validateCity = (city) => {
  if (typeof city !== "string" || city.trim().length > 60) {
    throw new ApiError(400, "city must be a string of maximum 60 characters");
  }

  return normalizeCity(city);
};

const validateVisibility = (isVisible) => {
  if (typeof isVisible !== "boolean") {
    throw new ApiError(400, "isVisible must be a boolean");
  }

  return isVisible;
};

// =================================
// CREATE PROFILE
// =================================

export const createProfile = asyncHandler(async (req, res) => {
  const userId = req.user._id;

  const existingProfile = await Profile.findOne({ userId });

  if (existingProfile) {
    throw new ApiError(409, "Profile already exists");
  }

  const {
    bio,
    gender,
    dateOfBirth,
    fitnessGoal,
    experienceLevel,
    workoutType,
    gym,
    location,
  } = req.body;

  // Validate gender
  const allowedGenders = ["male", "female", "other"];

  if (
    gender !== undefined &&
    gender !== null &&
    !allowedGenders.includes(gender)
  ) {
    throw new ApiError(400, "Invalid gender");
  }

  // Validate DOB
  const validatedDateOfBirth =
    dateOfBirth !== undefined ? validateDateOfBirth(dateOfBirth) : undefined;

  validateProfilePayload({ bio, workoutType });
  validateGymPayload(gym);

  // Validate gym visibility
  if (gym?.showGymName === true && !gym?.gymName?.trim()) {
    throw new ApiError(400, "Gym name is required to show gym publicly");
  }

  const validatedLocation = location ? validateLocation(location) : undefined;

  const { city, isVisible } = req.body;

  const profile = new Profile({
    userId,
    ...(city !== undefined ? validateCity(city) : {}),
    ...(isVisible !== undefined ? { isVisible: validateVisibility(isVisible) } : {}),
    bio,
    gender,
    dateOfBirth: validatedDateOfBirth,
    fitnessGoal,
    experienceLevel,
    workoutType,

    gym: {
      isCurrentlyGoingToGym: gym?.isCurrentlyGoingToGym ?? false,

      gymName: gym?.isCurrentlyGoingToGym ? gym?.gymName || "" : "",

      showGymName: gym?.isCurrentlyGoingToGym
        ? (gym?.showGymName ?? false)
        : false,
    },

    location: validatedLocation,
  });

  profile.isProfileComplete = calculateProfileCompletion(profile);

  await profile.save();

  return res.status(201).json({
    success: true,
    message: "Profile created successfully",
    data: profile,
  });
});

// =================================
// GET MY PROFILE
// =================================

export const getMyProfile = asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({
    userId: req.user._id,
  });

  if (!profile) {
    throw new ApiError(404, "Profile not found");
  }

  return res.status(200).json({
    success: true,
    message: "Profile fetched successfully",
    data: profile,
  });
});

// =================================
// UPDATE MY PROFILE
// =================================

export const updateMyProfile = asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({
    userId: req.user._id,
  });

  if (!profile) {
    throw new ApiError(404, "Profile not found");
  }

  const {
    bio,
    gender,
    dateOfBirth,
    fitnessGoal,
    experienceLevel,
    workoutType,
    gym,
    location,
  } = req.body;

  validateProfilePayload({ bio, workoutType });
  validateGymPayload(gym);

  if (bio !== undefined) {
    profile.bio = bio;
  }

  // Update gender
  if (gender !== undefined) {
    const allowedGenders = ["male", "female", "other"];

    if (gender !== null && !allowedGenders.includes(gender)) {
      throw new ApiError(400, "Invalid gender");
    }

    profile.gender = gender;
  }

  // Update DOB
  if (dateOfBirth !== undefined) {
    profile.dateOfBirth = validateDateOfBirth(dateOfBirth);
  }

  if (fitnessGoal !== undefined) {
    profile.fitnessGoal = fitnessGoal;
  }

  if (experienceLevel !== undefined) {
    profile.experienceLevel = experienceLevel;
  }

  if (workoutType !== undefined) {
    profile.workoutType = workoutType;
  }

  // Update gym information
  if (gym !== undefined) {
    if (typeof gym !== "object" || gym === null || Array.isArray(gym)) {
      throw new ApiError(400, "Invalid gym information");
    }

    if (gym.isCurrentlyGoingToGym !== undefined) {
      if (typeof gym.isCurrentlyGoingToGym !== "boolean") {
        throw new ApiError(400, "isCurrentlyGoingToGym must be a boolean");
      }

      profile.gym.isCurrentlyGoingToGym = gym.isCurrentlyGoingToGym;

      // Clear gym information if user stops going
      if (gym.isCurrentlyGoingToGym === false) {
        profile.gym.gymName = "";
        profile.gym.showGymName = false;
      }
    }

    if (gym.gymName !== undefined) {
      profile.gym.gymName = gym.gymName;
    }

    if (gym.showGymName !== undefined) {
      if (typeof gym.showGymName !== "boolean") {
        throw new ApiError(400, "showGymName must be a boolean");
      }

      profile.gym.showGymName = gym.showGymName;
    }

    if (profile.gym.showGymName && !profile.gym.gymName?.trim()) {
      throw new ApiError(400, "Gym name is required to show gym publicly");
    }

    if (!profile.gym.isCurrentlyGoingToGym) {
      profile.gym.gymName = "";
      profile.gym.showGymName = false;
    }
  }

  // Update city and visibility
  const { city, isVisible } = req.body;

  if (city !== undefined) {
    const normalized = validateCity(city);
    profile.city = normalized.city;
    profile.cityKey = normalized.cityKey;
  }

  if (isVisible !== undefined) {
    profile.isVisible = validateVisibility(isVisible);
  }

  // Update location
  if (location !== undefined) {
    profile.location = location === null ? undefined : validateLocation(location);
  }

  profile.isProfileComplete = calculateProfileCompletion(profile);

  await profile.save();

  return res.status(200).json({
    success: true,
    message: "Profile updated successfully",
    data: profile,
  });
});

// =================================
// UPDATE GYM VISIBILITY
// =================================

export const updateGymVisibility = asyncHandler(async (req, res) => {
  const { showGymName } = req.body;

  if (typeof showGymName !== "boolean") {
    throw new ApiError(400, "showGymName must be a boolean");
  }

  const profile = await Profile.findOne({
    userId: req.user._id,
  });

  if (!profile) {
    throw new ApiError(404, "Profile not found");
  }

  if (!profile.gym.isCurrentlyGoingToGym) {
    throw new ApiError(
      400,
      "You must currently go to a gym to enable gym visibility",
    );
  }

  if (showGymName && !profile.gym.gymName?.trim()) {
    throw new ApiError(400, "Add your gym name before making it visible");
  }

  profile.gym.showGymName = showGymName;

  await profile.save();

  return res.status(200).json({
    success: true,
    message: "Gym visibility updated successfully",
    data: {
      showGymName: profile.gym.showGymName,
    },
  });
});


// =================================
// UPLOAD / REPLACE PROFILE PHOTO
// =================================

export const uploadProfilePhoto = asyncHandler(async (req, res) => {
  // multer (upload.single("profilePhoto")) puts the file on req.file
  if (!req.file || !Buffer.isBuffer(req.file.buffer) || req.file.buffer.length === 0) {
    throw new ApiError(400, "Send the image in the 'profilePhoto' form field");
  }

  const bytes = req.file.buffer;
  const mimeType = req.file.mimetype;
  const isJpeg = bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng = bytes.length >= 8 && bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isWebp = bytes.length >= 12 && bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
  const validSignature =
    (mimeType === "image/jpeg" && isJpeg) ||
    (mimeType === "image/png" && isPng) ||
    (mimeType === "image/webp" && isWebp);
  if (!validSignature) throw new ApiError(400, "Image content does not match its declared file type");

  const profile = await Profile.findOne({ userId: req.user._id }).select("+profilePhotoFileId");
  if (!profile) {
    throw new ApiError(404, "Create your profile before uploading a photo");
  }

  const extension = mimeType === "image/jpeg"
    ? "jpg"
    : mimeType === "image/png"
      ? "png"
      : "webp";

  const uploaded = await uploadImage(
    bytes,
    `profile-${req.user._id}-${Date.now()}.${extension}`
  );

  const oldFileId = profile.profilePhotoFileId;
  profile.profilePhoto = uploaded.url;
  profile.profilePhotoFileId = uploaded.fileId;

  try {
    await profile.save();
  } catch (error) {
    deleteImage(uploaded.fileId).catch(() => {});
    throw error;
  }

  // Do not fail the successful replacement if cleanup of the old image fails.
  if (oldFileId) {
    deleteImage(oldFileId).catch((error) => {
      console.error("Old profile photo cleanup failed:", error.message);
    });
  }

  return res.status(200).json({
    success: true,
    message: "Profile photo uploaded successfully",
    data: {
      profilePhoto: profile.profilePhoto,
    },
  });
});

// =================================
// DELETE PROFILE PHOTO
// =================================

// =================================
// VIEW ANOTHER USER'S PROFILE
// =================================

export const getPublicProfile = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { userId } = req.params;
  const isSelf = viewerId.toString() === userId;

  const [profile, user, viewerProfile] = await Promise.all([
    Profile.findOne({ userId }).lean(),
    User.findOne({ _id: userId, isActive: true, deletedAt: null }).select("name").lean(),
    Profile.findOne({ userId: viewerId }).select("location").lean(),
  ]);

  if (!profile || !user) {
    throw new ApiError(404, "Profile not found");
  }

  const relationship = isSelf
    ? { blocked: false, isConnected: false, connectionId: null, request: null, requestId: null }
    : await getRelationship(viewerId, userId);

  // Blocked users look exactly like missing users
  if (relationship.blocked) {
    throw new ApiError(404, "Profile not found");
  }

  // Hidden profiles are only visible to the owner and their connections
  if (!isSelf && profile.isVisible === false && !relationship.isConnected) {
    throw new ApiError(404, "Profile not found");
  }

  const distance = isSelf
    ? null
    : distanceKm(viewerProfile?.location?.coordinates, profile.location?.coordinates);

  // Private posts are only counted for the owner and their connections
  const postsCount = await Post.countDocuments({
    user: userId,
    ...(isSelf || relationship.isConnected ? {} : { visibility: { $ne: "private" } }),
  });

  return res.status(200).json({
    success: true,
    message: "Profile fetched successfully",
    data: {
      userId: profile.userId,
      name: user.name,
      bio: profile.bio,
      profilePhoto: profile.profilePhoto,
      gender: profile.gender,
      age: calculateAge(profile.dateOfBirth),
      fitnessGoal: profile.fitnessGoal,
      experienceLevel: profile.experienceLevel,
      workoutType: profile.workoutType,
      city: profile.city || null,
      gym: {
        gymName: profile.gym?.showGymName ? profile.gym.gymName : null,
      },
      distanceKm: distance !== null ? Number(distance.toFixed(1)) : null,
      postsCount,
      isSelf,
      isConnected: relationship.isConnected,
      connectionId: relationship.connectionId,
      request: relationship.request, // null | "sent" | "received"
      requestId: relationship.requestId,
    },
  });
});

export const deleteProfilePhoto = asyncHandler(async (req, res) => {
  const profile = await Profile.findOne({ userId: req.user._id }).select("+profilePhotoFileId");
  if (!profile) throw new ApiError(404, "Profile not found");
  if (!profile.profilePhoto) {
    return res.status(200).json({ success: true, message: "No profile photo to delete" });
  }

  const oldFileId = profile.profilePhotoFileId;
  profile.profilePhoto = null;
  profile.profilePhotoFileId = null;
  await profile.save();

  if (oldFileId) {
    deleteImage(oldFileId).catch((error) => {
      console.error("Profile photo deletion failed:", error.message);
    });
  }

  return res.status(200).json({
    success: true,
    message: "Profile photo deleted successfully",
  });
});
