import "dotenv/config";
import passport from "passport";
import { Strategy as GoogleStrategy } from "passport-google-oauth20";
import User from "../models/user.model.js";
import { getApiBaseUrl } from "../utils/apiUrl.js";

export const isGoogleConfigured = () =>
  Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);

const callbackURL = process.env.GOOGLE_CALLBACK_URL || `${getApiBaseUrl()}/api/auth/google/callback`;

if (isGoogleConfigured()) {
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET,
        callbackURL,
      },
      async (accessToken, refreshToken, profile, done) => {
        try {
          const googleEmail =
            profile.emails?.find((item) => item.verified)?.value;

          // Only trust verified Google emails
          if (!googleEmail) {
            return done(null, false, { message: "email_not_verified" });
          }

          const email = googleEmail.trim().toLowerCase();

          // 1) Returning Google user
          let user = await User.findOne({ googleId: profile.id });

          // 2) Existing email/password account -> link Google to it
          if (!user) {
            user = await User.findOne({ email });

            if (user) {
              user.googleId = profile.id;
              user.isEmailVerified = true;
              await user.save();
            }
          }

          // 3) Brand new user
          if (!user) {
            const rawName = (profile.displayName || email.split("@")[0]).trim();
            const name = rawName.length >= 2 ? rawName.slice(0, 50) : "GymBuddy User";

            user = await User.create({
              name,
              email,
              googleId: profile.id,
              isEmailVerified: true,
            });
          }

          if (!user.isActive || user.deletedAt) {
            return done(null, false, { message: "account_inactive" });
          }

          return done(null, user);
        } catch (error) {
          return done(error);
        }
      },
    ),
  );
}

export default passport;
