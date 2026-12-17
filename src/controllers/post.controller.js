import Post from "../models/post.model.js";
import PostLike from "../models/postLike.model.js";
import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { uploadImage, deleteImage } from "../services/imagekit.service.js";
import { getRelationship, getBlockedUserIds } from "../services/access.service.js";
import { detectImageType } from "../utils/profileHelpers.js";
import Comment from "../models/comment.model.js";

const MAX_POSTS_PER_USER = 60;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 30;
const VISIBILITIES = ["public", "private"];

const formatPost = (post, likedSet = new Set()) => ({
  _id: post._id,
  user: post.user,
  imageUrl: post.imageUrl,
  caption: post.caption,
  visibility: post.visibility ?? "public",
  likeCount: post.likeCount ?? 0,
  commentCount: post.commentCount ?? 0,
  likedByMe: likedSet.has(post._id.toString()),
  createdAt: post.createdAt,
});

const parsePaging = (query, defaultLimit = DEFAULT_LIMIT, maxLimit = MAX_LIMIT) => ({
  page: Math.max(1, parseInt(query.page, 10) || 1),
  limit: Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit)),
});

// Can `viewerId` see anything of `ownerId` at all? Returns the relationship too.
const checkProfileAccess = async (viewerId, ownerId) => {
  if (viewerId.toString() === ownerId.toString()) {
    return { allowed: true, isSelf: true, isConnected: true };
  }

  const [user, profile, relationship] = await Promise.all([
    User.exists({ _id: ownerId, isActive: true, deletedAt: null }),
    Profile.findOne({ userId: ownerId }).select("isVisible").lean(),
    getRelationship(viewerId, ownerId),
  ]);

  const hidden = profile?.isVisible === false && !relationship.isConnected;

  return {
    allowed: Boolean(user && profile && !relationship.blocked && !hidden),
    isSelf: false,
    isConnected: relationship.isConnected,
  };
};

// Loads a post only if the viewer may see it. Everything else is a 404.
const loadViewablePost = async (postId, viewerId) => {
  const post = await Post.findById(postId).select("user visibility likeCount").lean();

  if (!post) throw new ApiError(404, "Post not found");

  const access = await checkProfileAccess(viewerId, post.user);

  if (!access.allowed || (post.visibility === "private" && !access.isConnected)) {
    throw new ApiError(404, "Post not found");
  }

  return { post, access };
};

// =================================
// CREATE POST (multipart: postImage + caption + visibility)
// =================================

export const createPost = asyncHandler(async (req, res) => {
  if (!req.file?.buffer?.length) {
    throw new ApiError(400, "Send the image in the 'postImage' form field");
  }

  const type = detectImageType(req.file.buffer);

  if (!type || type !== req.file.mimetype) {
    throw new ApiError(400, "The uploaded file is not a valid image");
  }

  const caption = req.body.caption === undefined ? "" : req.body.caption;

  if (typeof caption !== "string" || caption.trim().length > 300) {
    throw new ApiError(400, "caption must be a string of maximum 300 characters");
  }

  const visibility = req.body.visibility ?? "public";

  if (!VISIBILITIES.includes(visibility)) {
    throw new ApiError(400, "visibility must be 'public' or 'private'");
  }

  const count = await Post.countDocuments({ user: req.user._id });

  if (count >= MAX_POSTS_PER_USER) {
    throw new ApiError(400, `You can have at most ${MAX_POSTS_PER_USER} posts. Delete one first.`);
  }

  const extension = type === "image/jpeg" ? "jpg" : type === "image/png" ? "png" : "webp";

  const uploaded = await uploadImage(
    req.file.buffer,
    `post-${req.user._id}.${extension}`,
    "/gymbuddy/posts",
  );

  const post = await Post.create({
    user: req.user._id,
    imageUrl: uploaded.url,
    imageFileId: uploaded.fileId,
    caption: caption.trim(),
    visibility,
  });

  return res.status(201).json({
    success: true,
    message: "Post created successfully",
    data: formatPost(post),
  });
});

// =================================
// LIST A USER'S POSTS
// Owner and connections see everything. Everyone else only sees public posts.
// =================================

export const getUserPosts = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { userId } = req.params;
  const { page, limit } = parsePaging(req.query);

  const access = await checkProfileAccess(viewerId, userId);

  if (!access.allowed) {
    throw new ApiError(404, "User not found");
  }

  // `$ne: "private"` also matches older posts that have no visibility field
  const filter = access.isConnected
    ? { user: userId }
    : { user: userId, visibility: { $ne: "private" } };

  const [posts, total] = await Promise.all([
    Post.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Post.countDocuments(filter),
  ]);

  const likes = posts.length
    ? await PostLike.find({ user: viewerId, post: { $in: posts.map((post) => post._id) } })
        .select("post")
        .lean()
    : [];

  const likedSet = new Set(likes.map((like) => like.post.toString()));

  return res.status(200).json({
    success: true,
    message: "Posts fetched successfully",
    data: posts.map((post) => formatPost(post, likedSet)),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
    },
  });
});

// =================================
// LIKE / UNLIKE
// =================================

export const likePost = asyncHandler(async (req, res) => {
  const { post } = await loadViewablePost(req.params.postId, req.user._id);

  // Upsert makes liking twice harmless; only a new like changes the counter
  const result = await PostLike.updateOne(
    { post: post._id, user: req.user._id },
    { $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );

  const updated = result.upsertedCount
    ? await Post.findByIdAndUpdate(post._id, { $inc: { likeCount: 1 } }, { new: true }).select("likeCount").lean()
    : await Post.findById(post._id).select("likeCount").lean();

  return res.status(200).json({
    success: true,
    message: "Post liked",
    data: { liked: true, likeCount: updated?.likeCount ?? 0 },
  });
});

export const unlikePost = asyncHandler(async (req, res) => {
  const { post } = await loadViewablePost(req.params.postId, req.user._id);

  const result = await PostLike.deleteOne({ post: post._id, user: req.user._id });

  const updated = result.deletedCount
    ? await Post.findByIdAndUpdate(
        post._id,
        [{ $set: { likeCount: { $max: [0, { $subtract: ["$likeCount", 1] }] } } }],
        { new: true },
      ).select("likeCount").lean()
    : await Post.findById(post._id).select("likeCount").lean();

  return res.status(200).json({
    success: true,
    message: "Like removed",
    data: { liked: false, likeCount: updated?.likeCount ?? 0 },
  });
});

// =================================
// WHO LIKED THIS POST
// =================================

export const getPostLikes = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { post } = await loadViewablePost(req.params.postId, viewerId);
  const { page, limit } = parsePaging(req.query, 20, 50);

  const blockedIds = await getBlockedUserIds(viewerId);

  const filter = { post: post._id, user: { $nin: blockedIds } };

  const [likes, total] = await Promise.all([
    PostLike.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    PostLike.countDocuments(filter),
  ]);

  const ids = likes.map((like) => like.user);

  const [users, profiles] = ids.length
    ? await Promise.all([
        User.find({ _id: { $in: ids }, isActive: true, deletedAt: null }).select("name").lean(),
        Profile.find({ userId: { $in: ids } }).select("userId profilePhoto").lean(),
      ])
    : [[], []];

  const userMap = new Map(users.map((user) => [user._id.toString(), user]));
  const photoMap = new Map(profiles.map((item) => [item.userId.toString(), item.profilePhoto]));

  const data = likes
    .filter((like) => userMap.has(like.user.toString()))
    .map((like) => ({
      userId: like.user,
      name: userMap.get(like.user.toString()).name,
      profilePhoto: photoMap.get(like.user.toString()) ?? null,
      likedAt: like.createdAt,
      isMe: like.user.equals(viewerId),
    }));

  return res.status(200).json({
    success: true,
    message: "Likes fetched successfully",
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      hasNextPage: page * limit < total,
    },
  });
});

// =================================
// CHANGE MY POST'S VISIBILITY
// =================================

export const setPostVisibility = asyncHandler(async (req, res) => {
  const { visibility } = req.body;

  if (!VISIBILITIES.includes(visibility)) {
    throw new ApiError(400, "visibility must be 'public' or 'private'");
  }

  const post = await Post.findOneAndUpdate(
    { _id: req.params.postId, user: req.user._id },
    { $set: { visibility } },
    { new: true },
  );

  if (!post) {
    throw new ApiError(404, "Post not found");
  }

  return res.status(200).json({
    success: true,
    message: "Post visibility updated",
    data: formatPost(post),
  });
});

// =================================
// DELETE MY POST
// =================================

export const deletePost = asyncHandler(async (req, res) => {
  const post = await Post.findOne({
    _id: req.params.postId,
    user: req.user._id,
  }).select("+imageFileId");

  if (!post) {
    throw new ApiError(404, "Post not found");
  }

  await post.deleteOne();
  await PostLike.deleteMany({ post: post._id });

  // The post is already gone, so a failed image cleanup must not fail the request
  try {
    await deleteImage(post.imageFileId);
  } catch (error) {
    console.error("Post image cleanup failed:", error.message);
  }

  return res.status(200).json({
    success: true,
    message: "Post deleted successfully",
  });
});
