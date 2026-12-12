import express from "express";

import authMiddleware from "../middlewares/auth.middleware.js";

import {
    createBuddyPreference,
    getMyBuddyPreference,
    updateBuddyPreference,
    toggleBuddyPreference,
} from "../controllers/buddyPreference.controller.js";

const router = express.Router();

// All routes require authentication
router.use(authMiddleware);

// Create buddy preferences
router.post("/", createBuddyPreference);

// Get logged-in user's preferences
router.get("/me", getMyBuddyPreference);

// Update preferences
router.patch("/me", updateBuddyPreference);

// Activate / deactivate preferences
router.patch("/toggle", toggleBuddyPreference);

export default router;
