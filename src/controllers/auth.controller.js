import "dotenv/config";

import crypto from "node:crypto";
import jwt from "jsonwebtoken";

import User from "../models/user.model.js";
import RefreshSession from "../models/refreshSession.model.js";

import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import generateToken from "../utils/generateToken.js";
import hashToken from "../utils/hashToken.js";
import { getEntitlements } from "../services/entitlement.service.js";
import { getApiBaseUrl } from "../utils/apiUrl.js";
import { sendPasswordResetEmail, getMissingEmailConfig } from "../services/emailjs.service.js";

import redisClient from "../config/redis.js";


// ============================================
// PASSWORD RESET SETTINGS
// ============================================

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000; // reset links are valid for 15 minutes
const RESET_COOLDOWN_MS = 60 * 1000;       // at most one reset email per account per minute


// ============================================
// COOKIE CONFIGURATION
// ============================================

const isProd = process.env.NODE_ENV === "production";

// The browser talks to the API through the Vercel proxy (/api/...), so these cookies
// belong to the frontend's own site (first-party) and work in every browser.
const cookieOptions = {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/",
};

const REFRESH_COOKIE_MAX_AGE = 7 * 24 * 60 * 60 * 1000; // 7 days (match REFRESH_TOKEN_EXPIRY)

export const setAuthCookies = (res, accessToken, refreshToken) => {
    res.cookie("accessToken", accessToken, cookieOptions);
    res.cookie("refreshToken", refreshToken, {
        ...cookieOptions,
        maxAge: REFRESH_COOKIE_MAX_AGE,
    });
};


// ============================================
// SESSION CREATION
// ============================================

export const createSession = async (userId) => {

    const accessToken = generateToken(
        userId,
        process.env.ACCESS_TOKEN_SECRET,
        process.env.ACCESS_TOKEN_EXPIRY
    );

    const refreshToken = generateToken(
        userId,
        process.env.REFRESH_TOKEN_SECRET,
        process.env.REFRESH_TOKEN_EXPIRY
    );

    const decodedToken = jwt.decode(refreshToken);

    await RefreshSession.create({
        userId,
        tokenHash: hashToken(refreshToken),
        expiresAt: new Date(decodedToken.exp * 1000),
    });

    return { accessToken, refreshToken };
};


// ============================================
// REGISTER
// ============================================

export const register = asyncHandler(async (req, res) => {

    const { name, email, password } = req.body;

    if (typeof name !== "string" || typeof email !== "string" || typeof password !== "string") {
        throw new ApiError(400, "Name, email and password are required");
    }

    const normalizedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (normalizedName.length < 2 || normalizedName.length > 50) {
        throw new ApiError(400, "Name must be between 2 and 50 characters");
    }
    if (normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new ApiError(400, "Please provide a valid email address");
    }
    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
        throw new ApiError(400, "Password must be at least 8 characters and no more than 72 bytes");
    }

    const existingUser = await User.findOne({
        email: normalizedEmail,
    });

    if (existingUser) {
        throw new ApiError(409, "Email already registered");
    }

    const user = await User.create({
        name: normalizedName,
        email: normalizedEmail,
        password,
    });

    const { accessToken, refreshToken } = await createSession(user._id);

    setAuthCookies(res, accessToken, refreshToken);

    return res.status(201).json({
        success: true,
        message: "Registration successful",
        data: {
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
            },
        },
    });
});


// ============================================
// LOGIN
// ============================================

export const login = asyncHandler(async (req, res) => {

    const { email, password } = req.body;

    if (typeof email !== "string" || typeof password !== "string" || !email || !password) {
        throw new ApiError(400, "Email and password are required");
    }

    const user = await User.findOne({
        email: email.trim().toLowerCase(),
    }).select("+password");

    if (!user || !user.password) {
        throw new ApiError(401, "Invalid email or password");
    }

    if (!user.isActive) {
        throw new ApiError(403, "Your account is inactive");
    }

    const isPasswordCorrect = await user.comparePassword(password);

    if (!isPasswordCorrect) {
        throw new ApiError(401, "Invalid email or password");
    }

    const { accessToken, refreshToken } = await createSession(user._id);

    setAuthCookies(res, accessToken, refreshToken);

    return res.status(200).json({
        success: true,
        message: "Login successful",
        data: {
            user: {
                id: user._id,
                name: user.name,
                email: user.email,
            },
        },
    });
});


// ============================================
// REFRESH ACCESS TOKEN
// ============================================

export const refreshAccessToken = asyncHandler(async (req, res) => {

    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) {
        throw new ApiError(401, "Refresh token is required");
    }

    let decoded;

    try {
        decoded = jwt.verify(
            refreshToken,
            process.env.REFRESH_TOKEN_SECRET
        );
    } catch {
        throw new ApiError(401, "Invalid or expired refresh token");
    }

    const oldSession = await RefreshSession.findOneAndUpdate(
        {
            userId: decoded.id,
            tokenHash: hashToken(refreshToken),
            revokedAt: null,
            expiresAt: { $gt: new Date() },
        },
        {
            $set: { revokedAt: new Date() },
        }
    );

    if (!oldSession) {
        throw new ApiError(401, "Refresh session expired or revoked");
    }

    const user = await User.findById(decoded.id);

    if (!user || !user.isActive) {
        throw new ApiError(401, "User session is invalid");
    }

    const {
        accessToken,
        refreshToken: newRefreshToken,
    } = await createSession(user._id);

    setAuthCookies(res, accessToken, newRefreshToken);

    return res.status(200).json({
        success: true,
        message: "Access token refreshed successfully",
    });
});


// ============================================
// LOGOUT
// ============================================

export const logout = asyncHandler(async (req, res) => {
    const accessToken = req.cookies?.accessToken;
    const refreshToken = req.cookies?.refreshToken;
    let userId = null;

    if (refreshToken) {
        const revokedSession = await RefreshSession.findOneAndUpdate(
            { tokenHash: hashToken(refreshToken), revokedAt: null },
            { $set: { revokedAt: new Date() } },
            { new: true },
        );
        userId = revokedSession?.userId ?? null;
    }

    if (accessToken) {
        try {
            const decoded = jwt.verify(accessToken, process.env.ACCESS_TOKEN_SECRET);
            userId = userId ?? decoded.id;
            const ttl = decoded.exp - Math.floor(Date.now() / 1000);
            if (ttl > 0) {
                await redisClient.set(`blacklist:${accessToken}`, "1", "EX", ttl);
            }
        } catch {
            // Expired or invalid access tokens are still cleared from the browser.
        }
    }

    if (userId) {
        const { disconnectUserSockets } = await import("../config/socket.js");
        disconnectUserSockets(userId);
    }

    res.clearCookie("accessToken", cookieOptions);
    res.clearCookie("refreshToken", cookieOptions);

    return res.status(200).json({
        success: true,
        message: "Logout successful",
    });
});


// ============================================
// RENDER FORGOT PASSWORD PAGE
// ============================================

export const renderForgotPassword = (req, res) => {

    return res.render("auth/forgot-password");

};


// ============================================
// FORGOT PASSWORD
// ============================================

export const forgotPassword = asyncHandler(async (req, res) => {

    const { email } = req.body;

    if (typeof email !== "string" || !email.trim()) {
        throw new ApiError(400, "A valid email is required");
    }

    const user = await User.findOne({
        email: email.trim().toLowerCase(),
    }).select("+passwordResetExpiresAt");

    // Same answer whether or not the account exists (and whether or not the email goes out),
    // so this endpoint can't be used to find out who has an account.
    const response = {
        success: true,
        message: "If your account exists, a reset link will be sent to your email.",
    };

    if (!user) {
        return res.status(200).json(response);
    }

    // A link was issued less than a minute ago: don't send another one.
    // This stops someone from flooding a victim's inbox and burning the EmailJS quota.
    if (
        user.passwordResetExpiresAt &&
        user.passwordResetExpiresAt.getTime() - Date.now() > RESET_TOKEN_TTL_MS - RESET_COOLDOWN_MS
    ) {
        return res.status(200).json(response);
    }

    // Generate secure random token
    const resetToken = crypto.randomBytes(32).toString("hex");

    // Store only token hash in database
    user.passwordResetTokenHash = hashToken(resetToken);

    // Token expires in 15 minutes
    user.passwordResetExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);

    await user.save();

    // Send in the background so the response time is the same for existing and unknown emails.
    // deliverResetEmail never throws; it cleans up the token if delivery fails.
    deliverResetEmail(user, resetToken);

    return res.status(200).json(response);
});

// Sends the reset email through EmailJS. If it can't be delivered, the token is
// removed so a link nobody received can't be used later.
const deliverResetEmail = async (user, resetToken) => {

    const resetUrl = `${getApiBaseUrl()}/api/auth/reset-password/${resetToken}`;

    try {

        await sendPasswordResetEmail({
            to: user.email,
            name: user.name,
            resetUrl,
            expiresInMinutes: RESET_TOKEN_TTL_MS / 60000,
        });

    } catch (error) {

        console.error("Password reset email failed:", error.message);

        // Local development without EmailJS keys: print the link so the flow can still be tested
        if (process.env.NODE_ENV !== "production" && getMissingEmailConfig().length) {
            console.warn(`[dev] Reset link for ${user.email}: ${resetUrl}`);
            return;
        }

        try {
            // Only clear OUR token (a newer request may have replaced it)
            await User.updateOne(
                { _id: user._id, passwordResetTokenHash: hashToken(resetToken) },
                { $unset: { passwordResetTokenHash: 1, passwordResetExpiresAt: 1 } }
            );
        } catch (cleanupError) {
            console.error("Could not clear unused reset token:", cleanupError.message);
        }
    }
};


// ============================================
// RENDER RESET PASSWORD PAGE
// ============================================

export const renderResetPassword = asyncHandler(async (req, res) => {

    const { token } = req.params;

    const tokenHash = hashToken(token);

    const user = await User.findOne({
        passwordResetTokenHash: tokenHash,
        passwordResetExpiresAt: { $gt: new Date() },
    }).select("+passwordResetTokenHash +passwordResetExpiresAt");

    if (!user) {

        return res.status(400).render("auth/reset-password", {
            validToken: false,
            token: null,
        });
    }

    return res.render("auth/reset-password", {
        validToken: true,
        token,
    });
});


// ============================================
// RESET PASSWORD
// ============================================

export const resetPassword = asyncHandler(async (req, res) => {

    const { token } = req.params;
    const { password, confirmPassword } = req.body;

    if (typeof password !== "string" || typeof confirmPassword !== "string" || !password || !confirmPassword) {
        throw new ApiError(400, "Both password fields are required");
    }

    if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
        throw new ApiError(400, "Password must be at least 8 characters and no more than 72 bytes");
    }

    if (password !== confirmPassword) {
        throw new ApiError(400, "Passwords do not match");
    }

    const user = await User.findOne({
        passwordResetTokenHash: hashToken(token),
        passwordResetExpiresAt: { $gt: new Date() },
    }).select("+passwordResetTokenHash +passwordResetExpiresAt");

    if (!user) {
        throw new ApiError(400, "Invalid or expired reset link");
    }

    // Update password
    user.password = password;

    // Invalidate reset token
    user.passwordResetTokenHash = undefined;
    user.passwordResetExpiresAt = undefined;

    // Existing pre-save middleware hashes password
    await user.save();

    // Revoke all refresh sessions
    await RefreshSession.updateMany(
        {
            userId: user._id,
            revokedAt: null,
        },
        {
            $set: { revokedAt: new Date() },
        }
    );

    const { disconnectUserSockets } = await import("../config/socket.js");
    disconnectUserSockets(user._id);

    return res.status(200).json({
        success: true,
        message: "Password reset successful. Please login again.",
    });
});


// ============================================
// CHANGE PASSWORD
// ============================================

export const changePassword = asyncHandler(async (req, res) => {

    const {
        currentPassword,
        newPassword,
        confirmPassword,
    } = req.body;

    if ([currentPassword, newPassword, confirmPassword].some((value) => typeof value !== "string" || !value)) {
        throw new ApiError(400, "All password fields are required");
    }

    if (newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72) {
        throw new ApiError(400, "New password must be at least 8 characters and no more than 72 bytes");
    }

    if (newPassword !== confirmPassword) {
        throw new ApiError(400, "New passwords do not match");
    }

    if (currentPassword === newPassword) {
        throw new ApiError(400, "New password must be different");
    }

    const user = await User.findById(req.user._id).select("+password");

    if (!user || !user.password) {
        throw new ApiError(400, "Password change is unavailable for this account");
    }

    const isPasswordCorrect = await user.comparePassword(currentPassword);

    if (!isPasswordCorrect) {
        throw new ApiError(401, "Current password is incorrect");
    }

    user.password = newPassword;

    await user.save();

    // Revoke all refresh sessions
    await RefreshSession.updateMany(
        {
            userId: user._id,
            revokedAt: null,
        },
        {
            $set: { revokedAt: new Date() },
        }
    );

    const { disconnectUserSockets } = await import("../config/socket.js");
    disconnectUserSockets(user._id);

    // Blacklist current access token
    const accessToken = req.cookies?.accessToken;

    if (accessToken) {

        const decoded = jwt.decode(accessToken);

        if (decoded?.exp) {

            const ttl = decoded.exp - Math.floor(Date.now() / 1000);

            if (ttl > 0) {
                await redisClient.set(
                    `blacklist:${accessToken}`,
                    "1",
                    "EX",
                    ttl
                );
            }
        }
    }

    res.clearCookie("accessToken", cookieOptions);
    res.clearCookie("refreshToken", cookieOptions);

    return res.status(200).json({
        success: true,
        message: "Password changed successfully. Please login again.",
    });
});


// ============================================
// GET CURRENT USER
// ============================================

export const getMe = (req, res) => {

    return res.status(200).json({
        success: true,
        data: {
            user: {
                id: req.user._id,
                name: req.user.name,
                email: req.user.email,
            },
            entitlements: getEntitlements(req.user),
        },
    });

};


// ============================================
// SOCKET TOKEN
// ============================================

// Short-lived token for the socket.io handshake. The socket server lives on a different
// host than the page, so the browser does not send the auth cookie there. The frontend
// fetches this token through the same-origin /api proxy (cookie works) and passes it in
// the handshake `auth` payload. Signed with a different secret than access tokens so it
// can never be used as an access token on the REST API.
export const getSocketToken = (req, res) => {

    const token = jwt.sign(
        { id: req.user._id.toString(), purpose: "socket" },
        `${process.env.ACCESS_TOKEN_SECRET}:socket`,
        { expiresIn: "2m" }
    );

    return res.status(200).json({
        success: true,
        data: { token },
    });
};


// ============================================
// RENDER PASSWORD UPDATED PAGE
// ============================================

export const renderPasswordUpdated = (req, res) => {

    return res.render("auth/password-updated");

};