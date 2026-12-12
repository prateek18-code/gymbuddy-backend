import mongoose from "mongoose";

// A "swipe left". Hidden from the user's discover list until the record expires.
const PASS_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const buddyPassSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  passedUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "User",
    required: true,
  },

  createdAt: {
    type: Date,
    default: Date.now,
    expires: PASS_TTL_SECONDS,
  },
});

// One pass record per pair
buddyPassSchema.index({ user: 1, passedUser: 1 }, { unique: true });

const BuddyPass = mongoose.model("BuddyPass", buddyPassSchema);

export default BuddyPass;
