import mongoose from "mongoose";

import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

import {
    getUserNotifications,
    getUnreadNotificationCount,
    markNotificationAsRead,
    markAllNotificationsAsRead,
} from "../services/notification.service.js";


// ========================================
// GET ALL NOTIFICATIONS
// ========================================

export const getNotifications = asyncHandler(async (req, res) => {

    const page = Number.parseInt(req.query.page, 10) || 1;
    const limit = Number.parseInt(req.query.limit, 10) || 20;

    if (page < 1 || limit < 1 || limit > 100) {
        throw new ApiError(400, "Invalid pagination parameters");
    }

    const result = await getUserNotifications({
        userId: req.user._id,
        page,
        limit,
    });

    res.status(200).json({
        success: true,
        message: "Notifications fetched successfully",
        data: result,
    });

});


// ========================================
// GET UNREAD NOTIFICATION COUNT
// ========================================

export const getUnreadCount = asyncHandler(async (req, res) => {

    const unreadCount = await getUnreadNotificationCount(
        req.user._id
    );

    res.status(200).json({
        success: true,
        message: "Unread notification count fetched successfully",
        data: {
            unreadCount,
        },
    });

});


// ========================================
// MARK SINGLE NOTIFICATION AS READ
// ========================================

export const markAsRead = asyncHandler(async (req, res) => {

    const { notificationId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(notificationId)) {
        throw new ApiError(400, "Invalid notification ID");
    }

    const notification = await markNotificationAsRead({
        notificationId,
        userId: req.user._id,
    });

    res.status(200).json({
        success: true,
        message: "Notification marked as read",
        data: notification,
    });

});


// ========================================
// MARK ALL NOTIFICATIONS AS READ
// ========================================

export const markAllAsRead = asyncHandler(async (req, res) => {

    const modifiedCount = await markAllNotificationsAsRead(
        req.user._id
    );

    res.status(200).json({
        success: true,
        message: "All notifications marked as read",
        data: {
            modifiedCount,
        },
    });

});
