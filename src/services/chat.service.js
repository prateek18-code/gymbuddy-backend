import Message from "../models/message.model.js";
import Connection from "../models/connection.model.js";
import Block from "../models/block.model.js";
import ApiError from "../utils/ApiError.js";

// ========================================
// VERIFY CHAT ACCESS
// ========================================

const verifyChatAccess = async (connectionId, userId) => {
    const connection = await Connection.findOne({
        _id: connectionId,
        users: userId,
        status: "active",
    });

    if (!connection) {
        throw new ApiError(403, "You are not authorized to access this chat");
    }

    const otherUserId = connection.users.find(
        (id) => id.toString() !== userId.toString()
    );

    if (!otherUserId) {
        throw new ApiError(403, "Invalid connection");
    }

    const existingBlock = await Block.findOne({
        $or: [
            {
                blockedBy: userId,
                blockedUser: otherUserId,
            },
            {
                blockedBy: otherUserId,
                blockedUser: userId,
            },
        ],
    });

    if (existingBlock) {
        throw new ApiError(403, "Chat is unavailable");
    }

    return {
        connection,
        otherUserId,
    };
};


// ========================================
// SAVE MESSAGE
// ========================================

export const saveMessage = async ({
    connectionId,
    senderId,
    content,
}) => {
    if (typeof content !== "string" || !content.trim()) {
        throw new ApiError(400, "Message content is required");
    }

    if (content.trim().length > 2000) {
        throw new ApiError(400, "Message cannot exceed 2000 characters");
    }

    const { otherUserId } = await verifyChatAccess(
        connectionId,
        senderId
    );

    const message = await Message.create({
        connectionId,
        sender: senderId,
        receiver: otherUserId,
        content: content.trim(),
    });

    return message;
};


// ========================================
// GET CHAT MESSAGES
// ========================================

export const getChatMessages = async ({
    connectionId,
    userId,
    page = 1,
    limit = 30,
}) => {
    await verifyChatAccess(connectionId, userId);

    const skip = (page - 1) * limit;

    const messages = await Message.find({
        connectionId,
    })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate("sender", "name")
        .populate("receiver", "name")
        .lean();

    const totalMessages = await Message.countDocuments({
        connectionId,
    });

    return {
        messages: messages.reverse(),
        pagination: {
            totalMessages,
            currentPage: page,
            totalPages: Math.ceil(totalMessages / limit),
            hasMore: page * limit < totalMessages,
        },
    };
};


// ========================================
// MARK MESSAGES AS READ
// ========================================

export const markMessagesAsRead = async ({
    connectionId,
    userId,
}) => {
    await verifyChatAccess(connectionId, userId);

    const result = await Message.updateMany(
        {
            connectionId,
            receiver: userId,
            status: { $ne: "read" },
        },
        {
            $set: {
                status: "read",
                readAt: new Date(),
            },
        }
    );

    return {
        modifiedCount: result.modifiedCount,
    };
};


// ========================================
// GET UNREAD MESSAGE COUNT
// ========================================

export const getUnreadMessageCount = async ({
    connectionId,
    userId,
}) => {
    await verifyChatAccess(connectionId, userId);

    const unreadCount = await Message.countDocuments({
        connectionId,
        receiver: userId,
        status: { $ne: "read" },
    });

    return unreadCount;
};
