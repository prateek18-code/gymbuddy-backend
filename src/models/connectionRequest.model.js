import mongoose from "mongoose";

const connectionRequestSchema = new mongoose.Schema(
  {
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    status: {
      type: String,
      enum: ["pending", "accepted", "rejected", "cancelled"],
      default: "pending",
    },

    message: {
      type: String,
      trim: true,
      maxlength: 200,
    },

    respondedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent a user from sending a request to themselves
connectionRequestSchema.pre("validate", function () {
  if (this.sender && this.receiver && this.sender.equals(this.receiver)) {
    this.invalidate("receiver", "You cannot send a request to yourself.");
  }
});

// Find requests received by a user
connectionRequestSchema.index({ receiver: 1, status: 1 });

// Find requests sent by a user
connectionRequestSchema.index({ sender: 1, status: 1 });

const ConnectionRequest = mongoose.model(
  "ConnectionRequest",
  connectionRequestSchema
);

export default ConnectionRequest;