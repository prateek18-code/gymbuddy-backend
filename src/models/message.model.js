import mongoose from "mongoose";

const messageSchema = new mongoose.Schema(                                  
  {
    // Buddy chats keep their connectionId (older messages only have this).
    connectionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Connection",
      default: null,
    },

    // Every new message belongs to a conversation (direct, request or group)
    conversation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Conversation",
      default: null,
    },

    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    // Empty for group messages
    receiver: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    // Text, or the emoji for a sticker. Can be empty for gif / post messages.
    content: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: "",
    },

    kind: {
      type: String,
      enum: ["text", "gif", "sticker", "post"],
      default: "text",
    },

    // gif: { url, previewUrl, title } . post: snapshot of the shared post
    attachment: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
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
  },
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

// Conversation history
messageSchema.index({
    conversation: 1,
    createdAt: -1,
});

// A message needs text or an attachment
messageSchema.pre("validate", function () {
    if (!this.content && !this.attachment) {
        this.invalidate("content", "Message content is required.");
    }
});

const Message = mongoose.model("Message", messageSchema);

export default Message;
