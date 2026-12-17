import mongoose from "mongoose";

const postSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    imageUrl: {
      type: String,
      required: true,
    },

    // ImageKit file id, needed to delete the image later
    imageFileId: {
      type: String,
      default: null,
      select: false,
    },

    caption: {
      type: String,
      trim: true,
      maxlength: 300,
      default: "",
    },

    // public: anyone who can see the profile. private: only the owner's connections.
    visibility: {
      type: String,
      enum: ["public", "private"],
      default: "public",
    },

    // Kept in sync with the PostLike collection
    likeCount: {
      type: Number,
      default: 0,
      min: 0,
    },
        // Kept in sync with the Comment collection
    commentCount: {
      type: Number,
      default: 0,
      min: 0,
    },
  },
  { timestamps: true },
);

// A user's posts, newest first
postSchema.index({ user: 1, createdAt: -1 });

// Posts feed (everyone / connections), newest first
postSchema.index({ createdAt: -1 });

const Post = mongoose.model("Post", postSchema);

export default Post;
