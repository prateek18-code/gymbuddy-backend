import { Router } from "express";

import authMiddleware from "../middlewares/auth.middleware.js";

import {
    getNotifications,
    getUnreadCount,
    markAsRead,
    markAllAsRead,
} from "../controllers/notification.controller.js";

const router = Router();

// All notification routes require authentication
router.use(authMiddleware);

// Get all notifications
router.get("/", getNotifications);

// Get unread notification count
router.get("/unread-count", getUnreadCount);

// Mark all notifications as read
router.patch("/read-all", markAllAsRead);

// Mark a particular notification as read
router.patch("/:notificationId/read", markAsRead);

export default router;
