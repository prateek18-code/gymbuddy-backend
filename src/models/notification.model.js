import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
    {
        recipient: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },

        type: {
            type: String,
            enum: [
                "buddy_request",
                "request_accepted",
                "request_rejected",
                "new_message",
                "connection_removed",
            ],
            required: true,
        },

        title: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },

        message: {
            type: String,
            required: true,
            trim: true,
            maxlength: 300,
        },

        data: {
            type: mongoose.Schema.Types.Mixed,
            default: {},
        },

        isRead: {
            type: Boolean,
            default: false,
        },

        readAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
    }
);

// Fetch user's notifications efficiently
notificationSchema.index({
    recipient: 1,
    createdAt: -1,
});

// Fetch unread notifications efficiently
notificationSchema.index({
    recipient: 1,
    isRead: 1,
});

const Notification = mongoose.model(
    "Notification",
    notificationSchema
);

export default Notification;
