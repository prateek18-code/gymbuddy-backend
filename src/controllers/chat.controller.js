import mongoose from "mongoose";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

import {
    getChatMessages,
    getUnreadMessageCount,
} from "../services/chat.service.js";


// ========================================
// GET CHAT HISTORY
// ========================================

export const getChatHistory = asyncHandler(async (req, res) => {

    const { connectionId } = req.params;

    // Validate connection ID
    if (!mongoose.Types.ObjectId.isValid(connectionId)) {
        throw new ApiError(400, "Invalid connection ID");
    }

    // Pagination
    const page = Number.parseInt(req.query.page, 10) || 1;
    const limit = Number.parseInt(req.query.limit, 10) || 30;

    if (page < 1 || limit < 1) {
        throw new ApiError(400, "Invalid pagination parameters");
    }

    // Maximum 100 messages per request
    if (limit > 100) {
        throw new ApiError(400, "Maximum limit allowed is 100");
    }

    const result = await getChatMessages({
        connectionId,
        userId: req.user._id,
        page,
        limit,
    });

    res.status(200).json({
        success: true,
        message: "Chat history fetched successfully",
        data: result,
    });

});


// ========================================
// GET UNREAD MESSAGE COUNT
// ========================================

export const getUnreadCount = asyncHandler(async (req, res) => {

    const { connectionId } = req.params;

    // Validate connection ID
    if (!mongoose.Types.ObjectId.isValid(connectionId)) {
        throw new ApiError(400, "Invalid connection ID");
    }

    const unreadCount = await getUnreadMessageCount({
        connectionId,
        userId: req.user._id,
    });

    res.status(200).json({
        success: true,
        message: "Unread message count fetched successfully",
        data: {
            connectionId,
            unreadCount,
        },
    });

});
