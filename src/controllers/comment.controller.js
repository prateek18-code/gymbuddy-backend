import Comment from "../models/comment.model.js";
import Post from "../models/post.model.js";
import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { getBlockedUserIds } from "../services/access.service.js";
import { loadViewablePost } from "../services/postAccess.service.js";
import { createNotification } from "../services/notification.service.js";

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 50;

// =================================
// LIST COMMENTS (oldest first)
// =================================

export const getComments = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { post } = await loadViewablePost(req.params.postId, viewerId);

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(MAX_LIMIT, Math.max(1, parseInt(req.query.limit, 10) || DEFAULT_LIMIT));

  const blockedIds = await getBlockedUserIds(viewerId);
  const filter = { post: post._id, user: { $nin: blockedIds } };

  const [comments, total] = await Promise.all([
    Comment.find(filter).sort({ createdAt: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Comment.countDocuments(filter),
  ]);

  const ids = [...new Set(comments.map((comment) => comment.user.toString()))];

  const [users, profiles] = ids.length
    ? await Promise.all([
        User.find({ _id: { $in: ids } }).select("name").lean(),
        Profile.find({ userId: { $in: ids } }).select("userId profilePhoto").lean(),
      ])
    : [[], []];

  const userMap = new Map(users.map((user) => [user._id.toString(), user.name]));
  const photoMap = new Map(profiles.map((item) => [item.userId.toString(), item.profilePhoto]));

  const data = comments.map((comment) => ({
    _id: comment._id,
    postId: comment.post,
    text: comment.text,
    createdAt: comment.createdAt,
    user: {
      _id: comment.user,
      name: userMap.get(comment.user.toString()) ?? "Deleted user",
      profilePhoto: photoMap.get(comment.user.toString()) ?? null,
    },
    mine: comment.user.equals(viewerId),
    // the post owner may delete any comment on their post
    canDelete: comment.user.equals(viewerId) || post.user.equals(viewerId),
  }));

  return res.status(200).json({
    success: true,
    message: "Comments fetched successfully",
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
// ADD COMMENT
// =================================

export const addComment = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { post } = await loadViewablePost(req.params.postId, viewerId);

  const text = typeof req.body?.text === "string" ? req.body.text.trim() : "";

  if (!text || text.length > 500) {
    throw new ApiError(400, "Comment must be between 1 and 500 characters");
  }

  const comment = await Comment.create({ post: post._id, user: viewerId, text });

  const updated = await Post.findByIdAndUpdate(post._id, { $inc: { commentCount: 1 } }, { new: true })
    .select("commentCount")
    .lean();

  if (!post.user.equals(viewerId)) {
    createNotification({
      recipient: post.user,
      sender: viewerId,
      type: "post_comment",
      title: "New comment",
      message: `${req.user.name} commented: ${text.slice(0, 100)}`,
      data: { postId: post._id },
    }).catch((error) => console.error("Comment notification failed:", error.message));
  }

  const profile = await Profile.findOne({ userId: viewerId }).select("profilePhoto").lean();

  return res.status(201).json({
    success: true,
    message: "Comment added",
    data: {
      comment: {
        _id: comment._id,
        postId: post._id,
        text: comment.text,
        createdAt: comment.createdAt,
        user: { _id: viewerId, name: req.user.name, profilePhoto: profile?.profilePhoto ?? null },
        mine: true,
        canDelete: true,
      },
      commentCount: updated?.commentCount ?? 0,
    },
  });
});

// =================================
// DELETE COMMENT (author, or the owner of the post)
// =================================

export const deleteComment = asyncHandler(async (req, res) => {
  const viewerId = req.user._id;
  const { postId, commentId } = req.params;

  const [comment, post] = await Promise.all([
    Comment.findOne({ _id: commentId, post: postId }),
    Post.findById(postId).select("user").lean(),
  ]);

  if (!comment || !post) throw new ApiError(404, "Comment not found");

  if (!comment.user.equals(viewerId) && !post.user.equals(viewerId)) {
    throw new ApiError(403, "You can only delete your own comments");
  }

  await comment.deleteOne();

  const updated = await Post.findByIdAndUpdate(
    postId,
    [{ $set: { commentCount: { $max: [0, { $subtract: [{ $ifNull: ["$commentCount", 0] }, 1] }] } } }],
    { new: true },
  ).select("commentCount").lean();

  return res.status(200).json({
    success: true,
    message: "Comment deleted",
    data: { commentCount: updated?.commentCount ?? 0 },
  });
});