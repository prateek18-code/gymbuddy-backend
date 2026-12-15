import crypto from "node:crypto";
import passport, { isGoogleConfigured } from "../config/passport.js";
import ApiError from "../utils/ApiError.js";
import { getApiBaseUrl } from "../utils/apiUrl.js";
import { createSession, setAuthCookies } from "./auth.controller.js";

const clientUrl = () => process.env.CLIENT_URL || "http://localhost:5173";

// Plain-language meaning of the error Google sends back during the code exchange
const explainGoogleError = (detail) => {
  const redirectUri = process.env.GOOGLE_CALLBACK_URL || `${getApiBaseUrl()}/api/auth/google/callback`;

  if (/invalid_client/.test(detail)) {
    return "Hint: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is wrong. Copy them again from Google Cloud Console (no quotes, no spaces) and restart the server.";
  }
  if (/redirect_uri_mismatch/.test(detail)) {
    return `Hint: add exactly this under "Authorized redirect URIs" in Google Cloud Console: ${redirectUri}`;
  }
  if (/invalid_grant/.test(detail)) {
    return `Hint: the login code was already used or expired (try again), or the redirect URI differs from the one used at the start. It must be exactly: ${redirectUri}`;
  }
  return "Hint: run `npm run check:google` to test your Google settings.";
};

// Short-lived cookie that protects the OAuth round trip against CSRF
const stateCookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax",
  path: "/api/auth/google",
};

// ============================================
// STEP 1: REDIRECT TO GOOGLE
// ============================================

export const googleStart = (req, res, next) => {
  if (!isGoogleConfigured()) {
    return next(new ApiError(501, "Google login is not configured"));
  }

  const state = crypto.randomBytes(16).toString("hex");

  res.cookie("oauth_state", state, {
    ...stateCookieOptions,
    maxAge: 10 * 60 * 1000,
  });

  return passport.authenticate("google", {
    scope: ["profile", "email"],
    session: false,
    prompt: "select_account",
    state,
  })(req, res, next);
};

// ============================================
// STEP 2: GOOGLE REDIRECTS BACK HERE
// ============================================


export const googleCallback = (req, res, next) => {
  const fail = (code) => {
    console.error("Google OAuth redirect failure:", code);
    return res.redirect(`${clientUrl()}/login?error=${code}`);
  };

  console.log("========== GOOGLE OAUTH CALLBACK ==========");
  console.log("Google callback reached");

  if (!isGoogleConfigured()) {
    console.error("Google OAuth credentials are missing");
    return fail("google_not_configured");
  }

  const expectedState = req.cookies?.oauth_state;

  console.log("Google query error:", req.query.error || "none");
  console.log("OAuth state cookie present:", Boolean(expectedState));
  console.log(
    "OAuth state matches:",
    Boolean(expectedState && req.query.state === expectedState),
  );

  res.clearCookie("oauth_state", stateCookieOptions);

  // Validate OAuth state
  if (req.query.error) {
    console.error("Google returned OAuth error:", req.query.error);
    return fail("google_failed");
  }

  if (!expectedState) {
    console.error("OAuth state cookie is missing");
    return fail("google_failed");
  }

  if (req.query.state !== expectedState) {
    console.error("OAuth state mismatch");
    return fail("google_failed");
  }

  console.log("OAuth state validation successful");
  console.log("Starting Passport Google authentication");

  return passport.authenticate(
    "google",
    { session: false },
    async (error, user, info) => {
      if (error) {
        const detail = String(error.oauthError?.data ?? "").slice(0, 300);

        console.error("Google auth error:", error.message);
        console.error("Google OAuth error details:", detail);
        console.error(explainGoogleError(detail));

        return fail("google_failed");
      }

      if (!user) {
        console.error("Google authentication returned no user");
        console.error("Passport info:", info?.message || "No additional information");

        return fail(
          info?.message === "account_inactive"
            ? "account_inactive"
            : "google_failed",
        );
      }

      try {
        console.log("Google user authenticated:", user._id.toString());

        const { accessToken, refreshToken } = await createSession(user._id);

        setAuthCookies(res, accessToken, refreshToken);

        console.log("Google session created successfully");
        console.log("Redirecting to frontend");

        return res.redirect(`${clientUrl()}/auth/callback`);
      } catch (sessionError) {
        console.error("Google session error:", sessionError.message);
        return fail("google_failed");
      }
    },
  )(req, res, next);
};
