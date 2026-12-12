import mongoose from "mongoose";

const connectionSchema = new mongoose.Schema(
  {
    users: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        required: true,
      },
    ],

    connectedAt: {
      type: Date,
      default: Date.now,
    },

    status: {
      type: String,
      enum: ["active", "removed", "blocked"],
      default: "active",
    },

    removedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// A connection must contain exactly two users
connectionSchema.path("users").validate(function (users) {
  return users.length === 2 && !users[0].equals(users[1]);
}, "A connection must have two different users.");

// Find a user's connections
connectionSchema.index({ users: 1, status: 1 });

const Connection = mongoose.model("Connection", connectionSchema);

export default Connection;