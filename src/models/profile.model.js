import mongoose from "mongoose";

const profileSchema = new mongoose.Schema(
  {
    // User reference
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
    },

    // Basic information
    bio: {
      type: String,
      trim: true,
      maxlength: 250,
      default: "",
    },

    profilePhoto: {
      type: String,
      default: null,
    },

    profilePhotoFileId: {
      type: String,
      default: null,
      select: false,
    },
    gender: {
      type: String,
      enum: ["male", "female", "other"],
      default: null,
    },

    dateOfBirth: {
      type: Date,
      default: null,
    },

    // Fitness information
    fitnessGoal: {
      type: String,
      enum: [
        "weight-loss",
        "weight-gain",
        "muscle-gain",
        "strength",
        "general-fitness",
        "endurance",
      ],
      default: null,
    },

    experienceLevel: {
      type: String,
      enum: ["beginner", "intermediate", "advanced"],
      default: null,
    },

    workoutType: {
      type: [
        {
          type: String,
          enum: [
            "weight-training",
            "cardio",
            "crossfit",
            "calisthenics",
            "yoga",
            "functional-training",
          ],
        },
      ],
      default: [],
    },

    // Gym information
    gym: {
      isCurrentlyGoingToGym: {
        type: Boolean,
        default: false,
      },

      gymName: {
        type: String,
        trim: true,
        maxlength: 100,
        default: "",
      },

      showGymName: {
        type: Boolean,
        default: false,
      },
    },

    // Optional location for buddy discovery
    location: {
      type: {
        type: String,
        enum: ["Point"],
        default: "Point",
      },

      coordinates: {
        type: [Number],
        validate: {
          validator: function (coordinates) {
            if (!coordinates || coordinates.length === 0) {
              return true;
            }

            return (
              coordinates.length === 2 &&
              coordinates.every(Number.isFinite) &&
              coordinates[0] >= -180 &&
              coordinates[0] <= 180 &&
              coordinates[1] >= -90 &&
              coordinates[1] <= 90
            );
          },
          message: "Invalid geographical coordinates",
        },
      },
    },

    // City shown on the profile and used for the "people in your city" list
    city: {
      type: String,
      trim: true,
      maxlength: 60,
      default: "",
    },

    // Lower-cased city used for matching
    cityKey: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 60,
      default: "",
      index: true,
    },

    // When false the user is hidden from suggestions, the city list and public profile views
    isVisible: {
      type: Boolean,
      default: true,
    },

    // Calculated by backend
    isProfileComplete: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  },
);

// Nearby buddy discovery
profileSchema.index({ location: "2dsphere" });

const Profile = mongoose.model("Profile", profileSchema);

export default Profile;
