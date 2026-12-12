import express from "express";

import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import { passBuddy, unpassBuddy } from "../controllers/buddyPass.controller.js";
import { getCityPeople } from "../controllers/cityPeople.controller.js";

import {
    discoverBuddiesController,
} from "../controllers/buddy.controller.js";

const router = express.Router();

// All buddy routes require authentication
router.use(authMiddleware);

// Discover compatible workout buddies
router.get("/discover", discoverBuddiesController);

// Everyone visible in my city, nearest first
router.get("/city", getCityPeople);

// Swipe left: hide this user from the swipe deck (they still show in the feed)
router.post("/:userId/pass", validateObjectId("userId"), passBuddy);

// Undo a swipe left
router.delete("/:userId/pass", validateObjectId("userId"), unpassBuddy);

export default router;