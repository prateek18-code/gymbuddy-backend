import mongoose from "mongoose";

const buddyPreferenceSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    // Fitness goals the user prefers in a workout buddy
    preferredGoals: {
      type: [String],
      enum: [
        "weight-loss",
        "weight-gain",
        "muscle-gain",
        "strength",
        "general-fitness",
        "endurance",
      ],
      default: [],
    },

    // Preferred fitness experience
    preferredExperience: {
      type: [String],
      enum: ["beginner", "intermediate", "advanced"],
      default: [],
    },

    // Preferred workout activities
    preferredWorkoutTypes: {
      type: [String],
      enum: [
        "weight-training",
        "cardio",
        "crossfit",
        "calisthenics",
        "yoga",
        "functional-training",
      ],
      default: [],
    },

    // Gender preference for finding a buddy
    preferredGender: {
      type: String,
      enum: ["male", "female", "any"],
      default: "any",
    },

    // Maximum distance in kilometers
    maxDistance: {
      type: Number,
      default: 5,
      min: 1,
      max: 50,
    },

    // Preferred age range
    ageRange: {
      min: {
        type: Number,
        min: 18,
      },
      max: {
        type: Number,
        min: 18,
      },
    },

    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

buddyPreferenceSchema.index({ isActive: 1, userId: 1 });

const BuddyPreference = mongoose.model(
  "BuddyPreference",
  buddyPreferenceSchema
);

export default BuddyPreference;