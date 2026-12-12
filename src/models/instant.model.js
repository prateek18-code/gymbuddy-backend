import mongoose from "mongoose";

export const INSTANT_TTL_HOURS = 24;

// An "instant" is a view-once photo. Each recipient can open it exactly one time.
// The image bytes live in MongoDB and are only released through POST /:id/open, which
// records the view and sends the photo in the same atomic step, so there is no URL to
// share and no second look. Unopened instants disappear after INSTANT_TTL_HOURS.
const instantSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    image: {
      type: Buffer,
      required: true,
      select: false,
    },

    contentType: {
      type: String,
      enum: ["image/jpeg", "image/png", "image/webp"],
      required: true,
    },

    audience: {
      type: String,
      enum: ["connections", "everyone"],
      default: "connections",
    },

    caption: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },

    // Copied from the sender's profile so "everyone" instants can be shown locally
    cityKey: {
      type: String,
      default: "",
    },

    // Who has already opened it (and when)
    viewedBy: {
      type: [
        {
          _id: false,
          user: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },

    expiresAt: {
      type: Date,
      required: true,
    },
  },
  { timestamps: true },
);

// TTL: MongoDB deletes the document (image included) once expiresAt has passed
instantSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
instantSchema.index({ user: 1, expiresAt: -1 });
instantSchema.index({ audience: 1, cityKey: 1, expiresAt: -1 });

const Instant = mongoose.model("Instant", instantSchema);

export default Instant;
