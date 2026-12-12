import rateLimit from "express-rate-limit";

const createRateLimiter = (windowMs, limit, message) => rateLimit({
  windowMs,
  limit,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  handler(req, res) {
    return res.status(429).json({
      success: false,
      message,
      retryAfter: res.getHeader("Retry-After") ?? null,
    });
  },
});

export const apiLimiter = createRateLimiter(
  15 * 60 * 1000,
  300,
  "Too many API requests. Please try again later.",
);

export const loginLimiter = createRateLimiter(
  15 * 60 * 1000,
  5,
  "Too many login attempts. Please try again later.",
);

export const registerLimiter = createRateLimiter(
  60 * 60 * 1000,
  5,
  "Too many registration attempts. Please try again later.",
);

export const forgotPasswordLimiter = createRateLimiter(
  60 * 60 * 1000,
  3,
  "Too many password reset requests. Please try again later.",
);

export const resetPasswordLimiter = createRateLimiter(
  15 * 60 * 1000,
  5,
  "Too many password reset attempts. Please try again later.",
);

export const refreshLimiter = createRateLimiter(
  15 * 60 * 1000,
  20,
  "Too many refresh attempts. Please try again later.",
);

export const accountActionLimiter = createRateLimiter(
  60 * 60 * 1000,
  5,
  "Too many account security attempts. Please try again later.",
);

export const reportLimiter = createRateLimiter(
  60 * 60 * 1000,
  5,
  "Too many reports submitted. Please try again later.",
);
