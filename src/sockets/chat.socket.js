import mongoose from "mongoose";
import Connection from "../models/connection.model.js";
import Block from "../models/block.model.js";
import Message from "../models/message.model.js";
import { saveMessage, markMessagesAsRead } from "../services/chat.service.js";
import { createNotification } from "../services/notification.service.js";
import { canUseChat } from "../services/entitlement.service.js";

const SUBSCRIPTION_REQUIRED = "Subscription required to use chat";

const connectedUsers = new Map();

const acknowledge = (callback, payload) => {
  if (typeof callback === "function") callback(payload);
};

const verifyChatAccess = async (connectionId, userId) => {
  if (!mongoose.Types.ObjectId.isValid(connectionId)) {
    throw new Error("Invalid connection ID");
  }

  const connection = await Connection.findOne({
    _id: connectionId,
    users: userId,
    status: "active",
  });

  if (!connection) throw new Error("You are not authorized to access this chat");

  const otherUserId = connection.users.find(
    (id) => id.toString() !== userId.toString(),
  );
  if (!otherUserId) throw new Error("Invalid connection");

  const blocked = await Block.exists({
    $or: [
      { blockedBy: userId, blockedUser: otherUserId },
      { blockedBy: otherUserId, blockedUser: userId },
    ],
  });
  if (blocked) throw new Error("Chat is unavailable");

  return otherUserId;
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

export const registerChatSocketEvents = (io, socket) => {
  const userId = socket.user._id.toString();
  socket.join(`user:${userId}`);
  addConnectedSocket(userId, socket.id);

  socket.on("join_chat", async (data, callback) => {
    try {
      const { connectionId } = data ?? {};
      if (typeof connectionId !== "string") throw new Error("Connection ID is required");
      if (!canUseChat(socket.user)) throw new Error(SUBSCRIPTION_REQUIRED);
      await verifyChatAccess(connectionId, userId);
      await socket.join(`chat:${connectionId}`);
      acknowledge(callback, { success: true, message: "Chat room joined successfully" });
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  socket.on("send_message", async (data, callback) => {
    try {
      const { connectionId, content } = data ?? {};
      if (typeof connectionId !== "string") throw new Error("Connection ID is required");
      if (typeof content !== "string" || !content.trim()) throw new Error("Message content is required");
      if (content.trim().length > 2000) throw new Error("Message cannot exceed 2000 characters");
      if (!socket.rooms.has(`chat:${connectionId}`)) {
        throw new Error("Join the chat before sending messages");
      }

      if (!canUseChat(socket.user)) throw new Error(SUBSCRIPTION_REQUIRED);
      const receiverId = await verifyChatAccess(connectionId, userId);
      const message = await saveMessage({
        connectionId,
        senderId: socket.user._id,
        content,
      });

      const messageData = {
        _id: message._id,
        connectionId: message.connectionId,
        sender: message.sender,
        receiver: message.receiver,
        content: message.content,
        status: "sent",
        createdAt: message.createdAt,
      };

      io.to(`chat:${connectionId}`).emit("receive_message", messageData);
      acknowledge(callback, { success: true, data: messageData });

      // Persist notification independently of socket delivery; notification
      // service catches real-time delivery errors after the DB record is saved.
      createNotification({
        recipient: receiverId,
        sender: socket.user._id,
        type: "new_message",
        title: "New Message",
        message: `${socket.user.name}: ${message.content.slice(0, 100)}`,
        data: { connectionId, messageId: message._id },
      }).catch((error) => console.error("Chat notification failed:", error.message));
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  // Recipient client emits this only after it has received the message.
  socket.on("ack_message_delivered", async (data, callback) => {
    try {
      const { messageId, connectionId } = data ?? {};
      if (!mongoose.Types.ObjectId.isValid(messageId) ||
          !mongoose.Types.ObjectId.isValid(connectionId)) {
        throw new Error("Invalid message or connection ID");
      }

      await verifyChatAccess(connectionId, userId);
      const message = await Message.findOneAndUpdate(
        {
          _id: messageId,
          connectionId,
          receiver: socket.user._id,
          status: "sent",
        },
        { $set: { status: "delivered" } },
        { new: true },
      );

      if (message) {
        io.to(`chat:${connectionId}`).emit("message_status", {
          messageId,
          connectionId,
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
      const { connectionId } = data ?? {};
      if (typeof connectionId !== "string") throw new Error("Connection ID is required");
      if (!socket.rooms.has(`chat:${connectionId}`)) throw new Error("Join the chat first");

      const result = await markMessagesAsRead({
        connectionId,
        userId: socket.user._id,
      });

      io.to(`chat:${connectionId}`).emit("messages_read", {
        connectionId,
        readBy: userId,
        modifiedCount: result.modifiedCount,
      });
      acknowledge(callback, { success: true, data: result });
    } catch (error) {
      acknowledge(callback, { success: false, message: error.message });
    }
  });

  socket.on("disconnect", () => removeConnectedSocket(userId, socket.id));
};

export const isUserOnline = (userId) => {
  return (connectedUsers.get(userId.toString())?.size ?? 0) > 0;
};
