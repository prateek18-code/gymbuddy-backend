import mongoose from "mongoose";
import Message from "../models/message.model.js";
import { createNotification } from "../services/notification.service.js";
import { canUseChat } from "../services/entitlement.service.js";
import {
  formatMessage,
  getConversationForConnection,
  loadConversation,
  markConversationRead,
  participantIds,
  saveConversationMessage,
} from "../services/conversation.service.js";

const SUBSCRIPTION_REQUIRED = "Subscription required to use chat";

const connectedUsers = new Map();

const acknowledge = (callback, payload) => {
  if (typeof callback === "function") callback(payload);
};

// Clients send conversationId. Older clients (and buddy links) still send connectionId.
const resolveConversationId = async (data, userId) => {
  if (typeof data?.conversationId === "string") {
    if (!mongoose.Types.ObjectId.isValid(data.conversationId)) throw new Error("Invalid conversation ID");
    return data.conversationId;
  }

  if (typeof data?.connectionId === "string") {
    if (!mongoose.Types.ObjectId.isValid(data.connectionId)) throw new Error("Invalid connection ID");
    const conversation = await getConversationForConnection(data.connectionId, userId);
    return conversation._id.toString();
  }

  throw new Error("Conversation ID is required");
};

const addConnectedSocket = (userId, socketId) => {
  const current = connectedUsers.get(userId) ?? new Set();
  current.add(socketId);
  connectedUsers.set(userId, current);
};

const removeConnectedSocket = (userId, socketId) => {
  const current = connectedUsers.get(userId);
  if (!current) return;
  current.delete(socketId);
  if (current.size === 0) connectedUsers.delete(userId);
};

const preview = (payload) => {
  if (payload.kind === "gif") return "sent a GIF";
  if (payload.kind === "post") return "shared a post";
  if (payload.kind === "sticker") return `sent a sticker ${payload.content}`;
  return payload.content.slice(0, 100);
};

export const registerChatSocketEvents = (io, socket) => {
  const userId = socket.user._id.toString();
  socket.join(`user:${userId}`);
  addConnectedSocket(userId, socket.id);

  socket.on("join_chat", async (data, callback) => {
    try {
      if (!canUseChat(socket.user)) throw new Error(SUBSCRIPTION_REQUIRED);
      const conversationId = await resolveConversationId(data, userId);
      const { conversation } = await loadConversation(conversationId, userId);
      await socket.join(`chat:${conversation._id}`);
      acknowledge(callback, {
        success: true,
        message: "Chat room joined successfully",
        data: { conversationId: conversation._id },
      });
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  socket.on("send_message", async (data, callback) => {
    try {
      if (!canUseChat(socket.user)) throw new Error(SUBSCRIPTION_REQUIRED);

      const conversationId = await resolveConversationId(data, userId);
      if (!socket.rooms.has(`chat:${conversationId}`)) {
        throw new Error("Join the chat before sending messages");
      }

      const { message, conversation, recipientIds } = await saveConversationMessage({
        conversationId,
        senderId: socket.user._id,
        kind: data?.kind,
        content: data?.content,
        attachment: data?.attachment,
      });

      const payload = formatMessage(message, socket.user.name);

      io.to(`chat:${conversationId}`).emit("receive_message", payload);

      // Inboxes (unread badge, last message line) refresh even if the chat is not open
      participantIds(conversation).forEach((id) => {
        io.to(`user:${id}`).emit("conversation_updated", { conversationId });
      });

      acknowledge(callback, { success: true, data: payload });

      // Saved independently of socket delivery; failures here never fail the send
      const isRequest = conversation.type === "direct" && conversation.status === "request";
      const title = conversation.type === "group"
        ? conversation.name
        : isRequest ? "New message request" : "New Message";

      recipientIds.forEach((recipient) => {
        createNotification({
          recipient,
          sender: socket.user._id,
          type: isRequest ? "message_request" : "new_message",
          title,
          message: `${socket.user.name}: ${preview(payload)}`,
          data: {
            connectionId: conversation.connectionId ?? null,
            conversationId: conversation._id,
            messageId: message._id,
          },
        }).catch((error) => console.error("Chat notification failed:", error.message));
      });
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  // Recipient client emits this only after it has received the message (direct chats).
  socket.on("ack_message_delivered", async (data, callback) => {
    try {
      const { messageId } = data ?? {};
      if (!mongoose.Types.ObjectId.isValid(messageId)) throw new Error("Invalid message ID");

      const conversationId = await resolveConversationId(data, userId);
      await loadConversation(conversationId, userId);

      const message = await Message.findOneAndUpdate(
        { _id: messageId, receiver: socket.user._id, status: "sent" },
        { $set: { status: "delivered" } },
        { new: true },
      );

      if (message) {
        io.to(`chat:${conversationId}`).emit("message_status", {
          messageId,
          conversationId,
          connectionId: message.connectionId ?? null,
          status: "delivered",
        });
      }
      acknowledge(callback, { success: true, updated: Boolean(message) });
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  socket.on("mark_messages_read", async (data, callback) => {
    try {
      const conversationId = await resolveConversationId(data, userId);
      if (!socket.rooms.has(`chat:${conversationId}`)) throw new Error("Join the chat first");

      const { modifiedCount, conversation } = await markConversationRead({
        conversationId,
        userId: socket.user._id,
      });

      io.to(`chat:${conversationId}`).emit("messages_read", {
        conversationId,
        connectionId: conversation.connectionId ?? null,
        readBy: userId,
        modifiedCount,
      });
      io.to(`user:${userId}`).emit("conversation_updated", { conversationId });

      acknowledge(callback, { success: true, data: { modifiedCount } });
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  socket.on("disconnect", () => removeConnectedSocket(userId, socket.id));
};

export const isUserOnline = (userId) => {
  return (connectedUsers.get(userId.toString())?.size ?? 0) > 0;
};