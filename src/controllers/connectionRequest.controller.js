import ConnectionRequest from "../models/connectionRequest.model.js";
import Connection from "../models/connection.model.js";
import User from "../models/user.model.js";
import Block from "../models/block.model.js";
import mongoose from "mongoose";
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
// SEND CONNECTION REQUEST
// ========================================

export const sendConnectionRequest = asyncHandler(async (req, res) => {
    const senderId = req.user._id;
    const { receiverId, message } = req.body;

    if (!mongoose.Types.ObjectId.isValid(receiverId)) {
        throw new ApiError(400, "Invalid receiver ID");
    }

    if (message !== undefined && (typeof message !== "string" || message.trim().length > 200)) {
        throw new ApiError(400, "Request message must be a string of maximum 200 characters");
    }

    if (senderId.toString() === receiverId.toString()) {
        throw new ApiError(400, "You cannot send a request to yourself");
    }

    const receiver = await User.findOne({
        _id: receiverId,
        isActive: true,
        deletedAt: null,
    });

    if (!receiver) {
        throw new ApiError(404, "User not found");
    }

    const blocked = await Block.exists({
        $or: [
            { blockedBy: senderId, blockedUser: receiverId },
            { blockedBy: receiverId, blockedUser: senderId },
        ],
    });
    if (blocked) throw new ApiError(403, "You cannot send a request to this user");

    const existingConnection = await Connection.findOne({
        users: { $all: [senderId, receiverId] },
        status: "active",
    });

    if (existingConnection) {
        throw new ApiError(409, "You are already connected with this user");
    }

    const existingRequest = await ConnectionRequest.findOne({
        $or: [
            { sender: senderId, receiver: receiverId },
            { sender: receiverId, receiver: senderId },
        ],
        status: "pending",
    });

    if (existingRequest) {
        throw new ApiError(409, "A pending connection request already exists");
    }

    const request = await ConnectionRequest.create({
        sender: senderId,
        receiver: receiverId,
        message: message?.trim() || "",
    });

    // Notify receiver
    await sendNotificationSafely({
        recipient: receiverId,
        sender: senderId,
        type: "buddy_request",
        title: "New Buddy Request",
        message: `${req.user.name} sent you a buddy request.`,
        data: {
            requestId: request._id,
        },
    });

    res.status(201).json({
        success: true,
        message: "Connection request sent successfully",
        data: request,
    });
});


// ========================================
// GET RECEIVED REQUESTS
// ========================================

export const getReceivedRequests = asyncHandler(async (req, res) => {
    const requests = await ConnectionRequest.find({
        receiver: req.user._id,
        status: "pending",
    })
        .populate("sender", "name email")
        .sort({ createdAt: -1 });

    res.status(200).json({
        success: true,
        count: requests.length,
        data: requests,
    });
});


// ========================================
// GET SENT REQUESTS
// ========================================

export const getSentRequests = asyncHandler(async (req, res) => {
    const requests = await ConnectionRequest.find({
        sender: req.user._id,
        status: "pending",
    })
        .populate("receiver", "name email")
        .sort({ createdAt: -1 });

    res.status(200).json({
        success: true,
        count: requests.length,
        data: requests,
    });
});


// ========================================
// ACCEPT CONNECTION REQUEST
// ========================================

export const acceptConnectionRequest = asyncHandler(async (req, res) => {
    const { requestId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
        throw new ApiError(400, "Invalid request ID");
    }

    const session = await mongoose.startSession();
    let request;
    let connection;

    try {
        await session.withTransaction(async () => {
            request = await ConnectionRequest.findOne({
                _id: requestId,
                receiver: req.user._id,
                status: "pending",
            }).session(session);

            if (!request) {
                throw new ApiError(404, "Pending connection request not found");
            }

            const blocked = await Block.exists({
                $or: [
                    { blockedBy: request.sender, blockedUser: request.receiver },
                    { blockedBy: request.receiver, blockedUser: request.sender },
                ],
            }).session(session);

            if (blocked) {
                throw new ApiError(403, "This request cannot be accepted because one user has blocked the other");
            }

            const existingConnection = await Connection.findOne({
                users: { $all: [request.sender, request.receiver] },
                status: "active",
            }).session(session);

            if (existingConnection) {
                throw new ApiError(409, "You are already connected");
            }

            const created = await Connection.create([{
                users: [request.sender, request.receiver],
                status: "active",
                connectedAt: new Date(),
            }], { session });

            connection = created[0];

            const updatedRequest = await ConnectionRequest.findOneAndUpdate(
                { _id: requestId, receiver: req.user._id, status: "pending" },
                { $set: { status: "accepted", respondedAt: new Date() } },
                { new: true, session },
            );

            if (!updatedRequest) {
                throw new ApiError(409, "This request has already been handled");
            }

            request = updatedRequest;
        });
    } finally {
        await session.endSession();
    }

    await sendNotificationSafely({
        recipient: request.sender,
        sender: req.user._id,
        type: "request_accepted",
        title: "Buddy Request Accepted",
        message: `${req.user.name} accepted your buddy request.`,
        data: {
            requestId: request._id,
            connectionId: connection._id,
        },
    });

    return res.status(200).json({
        success: true,
        message: "Connection request accepted",
        data: { request, connection },
    });
});


// ========================================
// REJECT CONNECTION REQUEST
// ========================================

export const rejectConnectionRequest = asyncHandler(async (req, res) => {
    const { requestId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
        throw new ApiError(400, "Invalid request ID");
    }

    const request = await ConnectionRequest.findOne({
        _id: requestId,
        receiver: req.user._id,
        status: "pending",
    });

    if (!request) {
        throw new ApiError(404, "Pending connection request not found");
    }

    request.status = "rejected";
    request.respondedAt = new Date();

    await request.save();

    // Notify original request sender
    await sendNotificationSafely({
        recipient: request.sender,
        sender: req.user._id,
        type: "request_rejected",
        title: "Buddy Request Update",
        message: `${req.user.name} declined your buddy request.`,
        data: {
            requestId: request._id,
        },
    });

    res.status(200).json({
        success: true,
        message: "Connection request rejected",
        data: request,
    });
});


// ========================================
// CANCEL CONNECTION REQUEST
// ========================================

export const cancelConnectionRequest = asyncHandler(async (req, res) => {
    const { requestId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(requestId)) {
        throw new ApiError(400, "Invalid request ID");
    }

    const request = await ConnectionRequest.findOne({
        _id: requestId,
        sender: req.user._id,
        status: "pending",
    });

    if (!request) {
        throw new ApiError(404, "Pending connection request not found");
    }

    request.status = "cancelled";
    request.respondedAt = new Date();

    await request.save();

    res.status(200).json({
        success: true,
        message: "Connection request cancelled",
        data: request,
    });
});
