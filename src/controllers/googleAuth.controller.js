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
  const fail = (code) => res.redirect(`${clientUrl()}/login?error=${code}`);

  if (!isGoogleConfigured()) return fail("google_not_configured");

  const expectedState = req.cookies?.oauth_state;
  res.clearCookie("oauth_state", stateCookieOptions);

  if (req.query.error || !expectedState || req.query.state !== expectedState) {
    return fail("google_failed");
  }

  return passport.authenticate(
    "google",
    { session: false },
    async (error, user, info) => {
      if (error) {
        // "Failed to obtain access token" alone hides the cause. Google's own answer is in oauthError.data.
        const detail = String(error.oauthError?.data ?? "").slice(0, 300);
        console.error("Google auth error:", error.message, detail);
        console.error(explainGoogleError(detail));
        return fail("google_failed");
      }

      if (!user) {
        return fail(info?.message === "account_inactive" ? "account_inactive" : "google_failed");
      }

      try {
        const { accessToken, refreshToken } = await createSession(user._id);
        setAuthCookies(res, accessToken, refreshToken);
        return res.redirect(`${clientUrl()}/auth/callback`);
      } catch (sessionError) {
        console.error("Google session error:", sessionError.message);
        return fail("google_failed");
      }
    },
  )(req, res, next);
};
