import Connection from "../models/connection.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

import { createNotification } from "../services/notification.service.js";


// ========================================
// SAFE NOTIFICATION HELPER
// ========================================

const sendNotificationSafely = async (notificationData) => {
    try {
        await createNotification(notificationData);
    } catch (error) {
        console.error("Notification creation failed:", error.message);
    }
};


// ========================================
// GET MY CONNECTIONS
// ========================================

export const getMyConnections = asyncHandler(async (req, res) => {
    const userId = req.user._id;

    const connections = await Connection.find({
        users: userId,
        status: "active",
    })
        .populate({
            path: "users",
            select: "name",
        })
        .sort({ connectedAt: -1 });

    const formattedConnections = connections.map((connection) => {
        const otherUser = connection.users.find(
            (user) => user._id.toString() !== userId.toString()
        );

        return {
            connectionId: connection._id,
            connectedAt: connection.connectedAt,
            user: otherUser,
        };
    });

    res.status(200).json({
        success: true,
        count: formattedConnections.length,
        data: formattedConnections,
    });
});


// ========================================
// GET CONNECTION DETAILS
// ========================================

export const getConnectionDetails = asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const { connectionId } = req.params;

    const connection = await Connection.findOne({
        _id: connectionId,
        users: userId,
        status: "active",
    }).populate({
        path: "users",
        select: "name",
    });

    if (!connection) {
        throw new ApiError(404, "Connection not found");
    }

    const otherUser = connection.users.find(
        (user) => user._id.toString() !== userId.toString()
    );

    res.status(200).json({
        success: true,
        data: {
            connectionId: connection._id,
            connectedAt: connection.connectedAt,
            user: otherUser,
        },
    });
});


// ========================================
// REMOVE CONNECTION
// ========================================

export const removeConnection = asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const { connectionId } = req.params;

    const connection = await Connection.findOne({
        _id: connectionId,
        users: userId,
        status: "active",
    });

    if (!connection) {
        throw new ApiError(404, "Active connection not found");
    }

    const otherUserId = connection.users.find(
        (id) => id.toString() !== userId.toString()
    );

    connection.status = "removed";
    connection.removedBy = userId;

    await connection.save();

    // Notify the other participant
    await sendNotificationSafely({
        recipient: otherUserId,
        sender: userId,
        type: "connection_removed",
        title: "Connection Update",
        message: `${req.user.name} removed the connection.`,
        data: {
            connectionId: connection._id,
        },
    });

    res.status(200).json({
        success: true,
        message: "Connection removed successfully",
    });
});
