import Notification from "../models/notification.model.js";
import { getIO } from "../config/socket.js";
import ApiError from "../utils/ApiError.js";

// ========================================
// CREATE NOTIFICATION
// ========================================

export const createNotification = async ({
    recipient,
    sender = null,
    type,
    title,
    message,
    data = {},
}) => {

    const notification = await Notification.create({
        recipient,
        sender,
        type,
        title,
        message,
        data,
    });

    // Populate sender details
    await notification.populate(
        "sender",
        "name profilePhoto"
    );

    // Send real-time notification if recipient is online
    try {
        const io = getIO();

        io.to(`user:${recipient.toString()}`).emit(
            "new_notification",
            notification
        );

    } catch (error) {
        // Database notification is already saved.
        // Socket delivery failure should not undo it.
        console.error(
            "Notification socket delivery failed:",
            error.message
        );
    }

    return notification;
};


// ========================================
// GET USER NOTIFICATIONS
// ========================================

export const getUserNotifications = async ({
    userId,
    page = 1,
    limit = 20,
}) => {

    const skip = (page - 1) * limit;

    const [notifications, total] = await Promise.all([

        Notification.find({
            recipient: userId,
        })
            .populate("sender", "name profilePhoto")
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean(),

        Notification.countDocuments({
            recipient: userId,
        }),

    ]);

    return {
        notifications,
        pagination: {
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
            hasNextPage: page * limit < total,
            hasPrevPage: page > 1,
        },
    };
};


// ========================================
// GET UNREAD COUNT
// ========================================

export const getUnreadNotificationCount = async (userId) => {

    return await Notification.countDocuments({
        recipient: userId,
        isRead: false,
    });

};


// ========================================
// MARK SINGLE NOTIFICATION AS READ
// ========================================

export const markNotificationAsRead = async ({
    notificationId,
    userId,
}) => {

    const notification = await Notification.findOne({
        _id: notificationId,
        recipient: userId,
    });

    if (!notification) {
        throw new ApiError(404, "Notification not found");
    }

    if (!notification.isRead) {
        notification.isRead = true;
        notification.readAt = new Date();

        await notification.save();
    }

    return notification;
};


// ========================================
// MARK ALL NOTIFICATIONS AS READ
// ========================================

export const markAllNotificationsAsRead = async (userId) => {

    const result = await Notification.updateMany(
        {
            recipient: userId,
            isRead: false,
        },
        {
            $set: {
                isRead: true,
                readAt: new Date(),
            },
        }
    );

    return result.modifiedCount;

};
