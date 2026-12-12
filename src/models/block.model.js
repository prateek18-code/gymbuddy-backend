import mongoose from "mongoose";

const blockSchema = new mongoose.Schema(
  {
    blockedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    blockedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent duplicate block records
blockSchema.index(
  { blockedBy: 1, blockedUser: 1 },
  { unique: true }
);

// Prevent self-blocking
blockSchema.pre("validate", function () {
  if (
    this.blockedBy &&
    this.blockedUser &&
    this.blockedBy.equals(this.blockedUser)
  ) {
    this.invalidate("blockedUser", "You cannot block yourself.");
  }
});

const Block = mongoose.model("Block", blockSchema);

export default Block;