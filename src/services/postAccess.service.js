import Post from "../models/post.model.js";
import Profile from "../models/profile.model.js";
import User from "../models/user.model.js";
import ApiError from "../utils/ApiError.js";
import { getRelationship } from "./access.service.js";

// Can `viewerId` see anything of `ownerId` at all? Returns the relationship too.
export const checkProfileAccess = async (viewerId, ownerId) => {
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
export const loadViewablePost = async (postId, viewerId, select = "user visibility likeCount commentCount imageUrl caption createdAt") => {
  const post = await Post.findById(postId).select(select).lean();

  if (!post) throw new ApiError(404, "Post not found");

  const access = await checkProfileAccess(viewerId, post.user);

  if (!access.allowed || (post.visibility === "private" && !access.isConnected)) {
    throw new ApiError(404, "Post not found");
  }

  return { post, access };
};