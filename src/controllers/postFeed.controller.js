import Post from "../models/post.model.js";
import PostLike from "../models/postLike.model.js";
import asyncHandler from "../utils/asyncHandler.js";
import { getBlockedUserIds, getConnectedUserIds } from "../services/access.service.js";
import { loadViewablePost } from "../services/postAccess.service.js";
import User from "../models/user.model.js";
import Profile from "../models/profile.model.js";

const DEFAULT_LIMIT = 10;
const MAX_LIMIT = 30;

const formatFeedPost = (post, author, likedSet) => ({
  _id: post._id,
  user: post.user,
  author,
  imageUrl: post.imageUrl,
  caption: post.caption,
  visibility: post.visibility ?? "public",
  likeCount: post.likeCount ?? 0,
  commentCount: post.commentCount ?? 0,
  likedByMe: likedSet.has(post._id.toString()),
  createdAt: post.createdAt,
});

// =================================
// POSTS FEED
//   scope=connections  my buddies' posts (and my own)
//   scope=everyone     public posts of everyone visible, plus my buddies' connections-only posts
// =================================

export const getPostFeed = asyncHandler(async (req, res) => {
  const me = req.user._id;
  const scope = req.query.scope === "connections" ? "connections" : "everyone";

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));

  const [blockedIds, connectedIds] = await Promise.all([
    getBlockedUserIds(me),
    getConnectedUserIds(me),
  ]);

  // Posts by these people are always allowed (buddies + me)
  const circle = [me, ...connectedIds];

  const match = scope === "connections"
    ? { user: { $in: circle } }
    : {
        user: { $nin: blockedIds },
        $or: [{ visibility: { $ne: "private" } }, { user: { $in: circle } }],
      };

  const pipeline = [
    { $match: match },
    { $sort: { createdAt: -1 } },

    // Author must be an active account
    {
      $lookup: {
        from: "users",
        localField: "user",
        foreignField: "_id",
        pipeline: [{ $match: { isActive: true, deletedAt: null } }, { $project: { name: 1 } }],
        as: "author",
      },
    },
    { $unwind: "$author" },

    // ...with a profile that is visible (hidden profiles only show to their buddies)
    {
      $lookup: {
        from: "profiles",
        localField: "user",
        foreignField: "userId",
        pipeline: [{ $project: { isVisible: 1, profilePhoto: 1 } }],
        as: "profile",
      },
    },
    { $unwind: "$profile" },
    { $match: { $or: [{ "profile.isVisible": { $ne: false } }, { user: { $in: circle } }] } },

    {
      $facet: {
        items: [{ $skip: (page - 1) * limit }, { $limit: limit }],
        total: [{ $count: "count" }],
      },
    },
  ];

  const [result] = await Post.aggregate(pipeline);
  const items = result?.items ?? [];
  const total = result?.total?.[0]?.count ?? 0;

  const likes = items.length
    ? await PostLike.find({ user: me, post: { $in: items.map((post) => post._id) } }).select("post").lean()
    : [];
  const likedSet = new Set(likes.map((like) => like.post.toString()));

  const data = items.map((post) =>
    formatFeedPost(
      post,
      { _id: post.user, name: post.author.name, profilePhoto: post.profile.profilePhoto ?? null },
      likedSet,
    ),
  );

  return res.status(200).json({
    success: true,
    message: "Posts feed fetched successfully",
    scope,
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
// ONE POST (for the post page and shared post cards)
// =================================

export const getPostById = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { post } = await loadViewablePost(req.params.postId, viewerId);

  const [user, profile, like] = await Promise.all([
    User.findById(post.user).select("name").lean(),
    Profile.findOne({ userId: post.user }).select("profilePhoto").lean(),
    PostLike.exists({ post: post._id, user: viewerId }),
  ]);

  return res.status(200).json({
    success: true,
    message: "Post fetched successfully",
    data: formatFeedPost(
      post,
      { _id: post.user, name: user?.name ?? "Deleted user", profilePhoto: profile?.profilePhoto ?? null },
      new Set(like ? [post._id.toString()] : []),
    ),
  });
});