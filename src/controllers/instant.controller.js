import Instant, { INSTANT_TTL_HOURS } from "../models/instant.model.js";
import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import {
  getRelationship,
  getBlockedUserIds,
  getConnectedUserIds,
} from "../services/access.service.js";
import { detectImageType } from "../utils/profileHelpers.js";

const MAX_ACTIVE_INSTANTS = 10;
const MAX_FEED_INSTANTS = 300;
const MAX_VIEWERS_SHOWN = 20;

const NOT_FOUND = "This instant is gone";

// =================================
// SEND AN INSTANT (multipart: instant + audience + caption)
// =================================

export const createInstant = asyncHandler(async (req, res) => {
  if (!req.file?.buffer?.length) {
    throw new ApiError(400, "Send the photo in the 'instant' form field");
  }

  const type = detectImageType(req.file.buffer);

  if (!type || type !== req.file.mimetype) {
    throw new ApiError(400, "The uploaded file is not a valid image");
  }

  const audience = req.body.audience ?? "connections";

  if (!["connections", "everyone"].includes(audience)) {
    throw new ApiError(400, "audience must be 'connections' or 'everyone'");
  }

  const caption = req.body.caption ?? "";

  if (typeof caption !== "string" || caption.trim().length > 100) {
    throw new ApiError(400, "caption must be a string of maximum 100 characters");
  }

  const profile = await Profile.findOne({ userId: req.user._id })
    .select("cityKey")
    .lean();

  if (!profile) {
    throw new ApiError(404, "Please complete your profile first");
  }

  const active = await Instant.countDocuments({
    user: req.user._id,
    expiresAt: { $gt: new Date() },
  });

  if (active >= MAX_ACTIVE_INSTANTS) {
    throw new ApiError(400, `You can have ${MAX_ACTIVE_INSTANTS} active instants. Unsend one or wait for them to expire.`);
  }

  const instant = await Instant.create({
    user: req.user._id,
    image: req.file.buffer,
    contentType: type,
    audience,
    caption: caption.trim(),
    cityKey: profile.cityKey || "",
    expiresAt: new Date(Date.now() + INSTANT_TTL_HOURS * 60 * 60 * 1000),
  });

  return res.status(201).json({
    success: true,
    message: "Instant sent",
    data: {
      _id: instant._id,
      audience: instant.audience,
      caption: instant.caption,
      createdAt: instant.createdAt,
      expiresAt: instant.expiresAt,
    },
  });
});

// =================================
// INSTANT FEED
// mine: what I sent (with who opened it)
// groups: instants I have NOT opened yet, from connections and from people in my city
// =================================

export const getInstantFeed = asyncHandler(async (req, res) => {
  const me = req.user._id;
  const now = new Date();

  const [profile, blockedIds, connectedIds] = await Promise.all([
    Profile.findOne({ userId: me }).select("cityKey").lean(),
    getBlockedUserIds(me),
    getConnectedUserIds(me),
  ]);

  const visibleTo = [];

  if (connectedIds.length) visibleTo.push({ user: { $in: connectedIds } });
  if (profile?.cityKey) visibleTo.push({ audience: "everyone", cityKey: profile.cityKey });

  const fields = "user audience caption createdAt expiresAt viewedBy";

  const [mine, others] = await Promise.all([
    Instant.find({ user: me, expiresAt: { $gt: now } })
      .sort({ createdAt: -1 })
      .select(fields)
      .lean(),

    visibleTo.length
      ? Instant.find({
          expiresAt: { $gt: now },
          user: { $nin: [me, ...blockedIds] },
          "viewedBy.user": { $ne: me }, // already opened = gone for me
          $or: visibleTo,
        })
          .sort({ createdAt: 1 })
          .limit(MAX_FEED_INSTANTS)
          .select("user audience caption createdAt expiresAt")
          .lean()
      : [],
  ]);

  // Names for "opened by" on my own instants
  const viewerIds = [
    ...new Set(
      mine.flatMap((instant) =>
        instant.viewedBy.slice(0, MAX_VIEWERS_SHOWN).map((view) => view.user.toString()),
      ),
    ),
  ];

  const posterIds = [...new Set(others.map((instant) => instant.user.toString()))];

  const [viewerUsers, posters, posterProfiles] = await Promise.all([
    viewerIds.length ? User.find({ _id: { $in: viewerIds } }).select("name").lean() : [],
    posterIds.length
      ? User.find({ _id: { $in: posterIds }, isActive: true, deletedAt: null }).select("name").lean()
      : [],
    posterIds.length
      ? Profile.find({ userId: { $in: posterIds } }).select("userId profilePhoto isVisible").lean()
      : [],
  ]);

  const viewerName = new Map(viewerUsers.map((user) => [user._id.toString(), user.name]));
  const posterMap = new Map(posters.map((user) => [user._id.toString(), user]));
  const profileMap = new Map(posterProfiles.map((item) => [item.userId.toString(), item]));
  const connectedSet = new Set(connectedIds.map((id) => id.toString()));

  const groups = new Map();

  for (const instant of others) {
    const posterId = instant.user.toString();
    const poster = posterMap.get(posterId);
    const posterProfile = profileMap.get(posterId);
    const isConnection = connectedSet.has(posterId);

    if (!poster) continue;
    if (!isConnection && posterProfile?.isVisible === false) continue;

    if (!groups.has(posterId)) {
      groups.set(posterId, {
        user: {
          _id: posterId,
          name: poster.name,
          profilePhoto: posterProfile?.profilePhoto ?? null,
          isConnection,
        },
        instants: [],
        latestAt: instant.createdAt,
      });
    }

    const group = groups.get(posterId);

    group.instants.push({
      _id: instant._id,
      caption: instant.caption,
      createdAt: instant.createdAt,
      expiresAt: instant.expiresAt,
    });

    if (instant.createdAt > group.latestAt) group.latestAt = instant.createdAt;
  }

  // Connections first, then most recent
  const ordered = [...groups.values()].sort((a, b) => {
    if (a.user.isConnection !== b.user.isConnection) return a.user.isConnection ? -1 : 1;
    return new Date(b.latestAt) - new Date(a.latestAt);
  });

  return res.status(200).json({
    success: true,
    message: "Instants fetched successfully",
    data: {
      mine: mine.map((instant) => ({
        _id: instant._id,
        audience: instant.audience,
        caption: instant.caption,
        createdAt: instant.createdAt,
        expiresAt: instant.expiresAt,
        viewCount: instant.viewedBy.length,
        viewers: instant.viewedBy.slice(0, MAX_VIEWERS_SHOWN).map((view) => ({
          _id: view.user,
          name: viewerName.get(view.user.toString()) ?? "Someone",
          at: view.at,
        })),
      })),
      groups: ordered.map(({ latestAt, ...group }) => group),
    },
  });
});

// =================================
// OPEN AN INSTANT (once)
// The view is recorded and the photo is returned in one atomic update. The first call
// gets the image; every later call from the same person gets 410 Gone.
// =================================

export const openInstant = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const now = new Date();

  // 1) Is this viewer allowed to see it at all? (nothing is consumed yet)
  const meta = await Instant.findOne({ _id: req.params.instantId, expiresAt: { $gt: now } })
    .select("user audience")
    .lean();

  if (!meta) throw new ApiError(404, NOT_FOUND);

  if (meta.user.equals(viewerId)) {
    throw new ApiError(410, "You can't replay your own instant. Open the Sent list to see who watched it.");
  }

  const [owner, ownerProfile, relationship] = await Promise.all([
    User.exists({ _id: meta.user, isActive: true, deletedAt: null }),
    Profile.findOne({ userId: meta.user }).select("isVisible").lean(),
    getRelationship(viewerId, meta.user),
  ]);

  const allowed =
    owner &&
    !relationship.blocked &&
    (relationship.isConnected ||
      (meta.audience === "everyone" && ownerProfile?.isVisible !== false));

  if (!allowed) throw new ApiError(404, NOT_FOUND);

  // 2) Record the view and fetch the image in a single atomic operation.
  //    The filter only matches while this viewer is NOT in viewedBy, so two parallel
  //    requests can never both succeed.
  const instant = await Instant.findOneAndUpdate(
    {
      _id: meta._id,
      expiresAt: { $gt: now },
      "viewedBy.user": { $ne: viewerId },
    },
    { $push: { viewedBy: { user: viewerId, at: now } } },
    { new: false },
  ).select("+image contentType");

  if (!instant) {
    throw new ApiError(410, "You've already opened this instant");
  }

  res.set({
    "Content-Type": instant.contentType,
    "Cache-Control": "no-store, no-cache, must-revalidate, private",
    Pragma: "no-cache",
    Expires: "0",
    "X-Content-Type-Options": "nosniff",
    "Content-Disposition": "inline",
    "Cross-Origin-Resource-Policy": "cross-origin",
  });

  return res.status(200).send(instant.image);
});

// =================================
// UNSEND MY INSTANT
// =================================

export const deleteInstant = asyncHandler(async (req, res) => {
  const result = await Instant.deleteOne({
    _id: req.params.instantId,
    user: req.user._id,
  });

  if (result.deletedCount === 0) {
    throw new ApiError(404, NOT_FOUND);
  }

  return res.status(200).json({ success: true, message: "Instant unsent" });
});
