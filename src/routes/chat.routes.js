import { Router } from "express";

import authMiddleware from "../middlewares/auth.middleware.js";
import ApiError from "../utils/ApiError.js";
import { canUseChat } from "../services/entitlement.service.js";

import {
    getChatHistory,
    getUnreadCount,
} from "../controllers/chat.controller.js";

const router = Router();

// All chat routes require authentication
router.use(authMiddleware);

// Becomes active once REQUIRE_SUBSCRIPTION_FOR_CHAT=true (off by default)
router.use((req, res, next) => {
    if (canUseChat(req.user)) return next();
    return next(new ApiError(402, "Subscription required to use chat"));
});

// Get chat history
router.get(
    "/:connectionId/messages",
    getChatHistory
);

// Get unread message count
router.get(
    "/:connectionId/unread-count",
    getUnreadCount
);

export default router;
