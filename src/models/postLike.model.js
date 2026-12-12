import mongoose from "mongoose";

const postLikeSchema = new mongoose.Schema({
  post: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Post",
    required: true,
  },

  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  createdAt: {
    type: Date,
    default: Date.now,
  },
});

// One like per user per post
postLikeSchema.index({ post: 1, user: 1 }, { unique: true });
// "Liked by" list, newest first
postLikeSchema.index({ post: 1, createdAt: -1 });
// Cleanup when an account is deleted
postLikeSchema.index({ user: 1 });

const PostLike = mongoose.model("PostLike", postLikeSchema);

export default PostLike;
