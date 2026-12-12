import Connection from "../models/connection.model.js";
import Block from "../models/block.model.js";
import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";

const connectionMiddleware = asyncHandler(async (req, res, next) => {
    const { connectionId } = req.params;
    const userId = req.user._id;

    if (!connectionId) {
        throw new ApiError(400, "Connection ID is required");
    }

    // 1. Verify active connection and user membership
    const connection = await Connection.findOne({
        _id: connectionId,
        users: userId,
        status: "active",
    });

    if (!connection) {
        throw new ApiError(
            403,
            "You are not authorized to access this connection"
        );
    }

    // Find the other user in this connection
    const otherUserId = connection.users.find(
        (id) => id.toString() !== userId.toString()
    );

    if (!otherUserId) {
        throw new ApiError(403, "Invalid connection");
    }

    // 2. Check whether either user has blocked the other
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
        throw new ApiError(
            403,
            "This connection is unavailable"
        );
    }

    req.connection = connection;
    req.otherUserId = otherUserId;

    next();
});

export default connectionMiddleware;