import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(
    {
        connectionId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Connection",
            required: true,
        },

        sender: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        receiver: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },

        content: {
            type: String,
            required: true,
            trim: true,
            minlength: 1,
            maxlength: 2000,
        },

        status: {
            type: String,
            enum: ["sent", "delivered", "read"],
            default: "sent",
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

// Efficient chat history queries
messageSchema.index({
    connectionId: 1,
    createdAt: -1,
});

// Efficient unread message queries
messageSchema.index({
    connectionId: 1,
    receiver: 1,
    status: 1,
});

const Message = mongoose.model("Message", messageSchema);

export default Message;