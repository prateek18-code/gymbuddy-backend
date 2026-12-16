import express from "express";

import {
  register,
  login,
  logout,
  refreshAccessToken,
  forgotPassword,
  resetPassword,
  changePassword,
  renderForgotPassword,
  renderResetPassword,
  renderPasswordUpdated,
  getMe,
  getSocketToken,
} from "../controllers/auth.controller.js";

import {
  googleStart,
  googleCallback,
} from "../controllers/googleAuth.controller.js";

import authMiddleware from "../middlewares/auth.middleware.js";

import {
  loginLimiter,
  registerLimiter,
  forgotPasswordLimiter,
  resetPasswordLimiter,
  refreshLimiter,
} from "../middlewares/rateLimiter.middleware.js";

const router = express.Router();

// =================================
// AUTH APIs
// =================================

router.post("/register", registerLimiter, register);

router.post("/login", loginLimiter, login);

router.post("/refresh-token", refreshLimiter, refreshAccessToken);

router.post("/logout", logout);

// Current logged-in user (used by the frontend after Google login)
router.get("/me", authMiddleware, getMe);

router.get("/socket-token", authMiddleware, getSocketToken);
// =================================
// GOOGLE OAUTH
// =================================

router.get("/google", googleStart);

router.get("/google/callback", googleCallback);

// =================================
// PASSWORD APIs
// =================================

router.post(
  "/forgot-password",
  forgotPasswordLimiter,
  forgotPassword
);

router.post(
  "/reset-password/:token",
  resetPasswordLimiter,
  resetPassword
);

router.patch(
  "/change-password",
  authMiddleware,
  changePassword
);

// =================================
// EJS PAGES
// =================================

router.get("/forgot-password", renderForgotPassword);

router.get("/reset-password/:token", renderResetPassword);

router.get("/password-updated", renderPasswordUpdated);

export default router;