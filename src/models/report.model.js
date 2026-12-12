import mongoose from "mongoose";

const reportSchema = new mongoose.Schema(
  {
    reportedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    reportedUser: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    reason: {
      type: String,
      enum: [
        "harassment",
        "fake-profile",
        "inappropriate-behaviour",
        "spam",
        "impersonation",
        "other",
      ],
      required: true,
    },

    description: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    status: {
      type: String,
      enum: ["pending", "under-review", "resolved", "dismissed"],
      default: "pending",
    },

    adminNote: {
      type: String,
      trim: true,
      maxlength: 1000,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Prevent self-reporting
reportSchema.pre("validate", function () {
  if (
    this.reportedBy &&
    this.reportedUser &&
    this.reportedBy.equals(this.reportedUser)
  ) {
    this.invalidate("reportedUser", "You cannot report yourself.");
  }
});

// Admin moderation queries
reportSchema.index({ status: 1, createdAt: -1 });

// User's submitted reports
reportSchema.index({ reportedBy: 1, createdAt: -1 });

const Report = mongoose.model("Report", reportSchema);

export default Report;