import ApiError from "../utils/ApiError.js";
import asyncHandler from "../utils/asyncHandler.js";
import { getIO } from "../config/socket.js";
import { createNotification } from "../services/notification.service.js";
import { searchGifs } from "../services/gif.service.js";
import {
  addGroupMembers,
  createGroup,
  getConversationDetails,
  getConversationForConnection,
  getConversationMessages,
  getInboxSummary,
  getOrCreateDirectConversation,
  leaveGroup,
  listConversations,
  participantIds,
  removeGroupMember,
  renameGroup,
  respondToRequest,
} from "../services/conversation.service.js";

const parsePaging = (query) => {
  const page = Number.parseInt(query.page, 10) || 1;
  const limit = Number.parseInt(query.limit, 10) || 30;

  if (page < 1 || limit < 1) throw new ApiError(400, "Invalid pagination parameters");
  if (limit > 100) throw new ApiError(400, "Maximum limit allowed is 100");

  return { page, limit };
};

// Tell every open inbox that something changed. Real-time delivery is best effort.
const emitUpdated = (userIds, conversationId) => {
  try {
    const io = getIO();
    userIds.forEach((id) => io.to(`user:${id.toString()}`).emit("conversation_updated", { conversationId }));
  } catch {
    /* sockets not running (tests, scripts) */
  }
};

const notifySafely = (data) =>
  createNotification(data).catch((error) => console.error("Notification failed:", error.message));

// =================================
// INBOX
// =================================

export const listConversationsController = asyncHandler(async (req, res) => {
  const folder = req.query.folder === "requests" ? "requests" : "inbox";
  const data = await listConversations(req.user._id, { folder });

  res.status(200).json({ success: true, message: "Conversations fetched successfully", data });
});

export const inboxSummaryController = asyncHandler(async (req, res) => {
  const data = await getInboxSummary(req.user._id);

  res.status(200).json({ success: true, data });
});

// =================================
// OPEN / FETCH ONE
// =================================

// Start (or reopen) a chat with any user. Buddies get a normal chat, everyone else a message request.
export const openDirectController = asyncHandler(async (req, res) => {
  const { userId } = req.body ?? {};

  if (typeof userId !== "string") throw new ApiError(400, "userId is required");

  const conversation = await getOrCreateDirectConversation(req.user._id, userId);
  const data = await getConversationDetails(conversation._id, req.user._id);

  res.status(200).json({ success: true, data });
});

export const byConnectionController = asyncHandler(async (req, res) => {
  const conversation = await getConversationForConnection(req.params.connectionId, req.user._id);
  const data = await getConversationDetails(conversation._id, req.user._id);

  res.status(200).json({ success: true, data });
});

export const getConversationController = asyncHandler(async (req, res) => {
  const data = await getConversationDetails(req.params.conversationId, req.user._id);

  res.status(200).json({ success: true, data });
});

export const getMessagesController = asyncHandler(async (req, res) => {
  const { page, limit } = parsePaging(req.query);

  const data = await getConversationMessages({
    conversationId: req.params.conversationId,
    userId: req.user._id,
    page,
    limit,
  });

  res.status(200).json({ success: true, message: "Messages fetched successfully", data });
});

// =================================
// MESSAGE REQUESTS
// =================================

export const acceptRequestController = asyncHandler(async (req, res) => {
  const conversation = await respondToRequest({
    conversationId: req.params.conversationId,
    userId: req.user._id,
    accept: true,
  });

  emitUpdated(participantIds(conversation), conversation._id);

  res.status(200).json({ success: true, message: "Message request accepted" });
});

export const declineRequestController = asyncHandler(async (req, res) => {
  const conversation = await respondToRequest({
    conversationId: req.params.conversationId,
    userId: req.user._id,
    accept: false,
  });

  emitUpdated(participantIds(conversation), conversation._id);

  res.status(200).json({ success: true, message: "Message request declined" });
});

// =================================
// GROUPS
// =================================

export const createGroupController = asyncHandler(async (req, res) => {
  const { name, memberIds } = req.body ?? {};

  const { conversation, memberIds: members } = await createGroup({ creator: req.user, name, memberIds });

  members.forEach((id) => notifySafely({
    recipient: id,
    sender: req.user._id,
    type: "group_added",
    title: "Added to a group",
    message: `${req.user.name} added you to "${conversation.name}".`,
    data: { conversationId: conversation._id },
  }));

  emitUpdated(participantIds(conversation), conversation._id);

  const data = await getConversationDetails(conversation._id, req.user._id);

  res.status(201).json({ success: true, message: "Group created", data });
});

export const renameGroupController = asyncHandler(async (req, res) => {
  const conversation = await renameGroup({
    conversationId: req.params.conversationId,
    userId: req.user._id,
    name: req.body?.name,
  });

  emitUpdated(participantIds(conversation), conversation._id);

  res.status(200).json({ success: true, message: "Group renamed" });
});

export const addMembersController = asyncHandler(async (req, res) => {
  const { conversation, added } = await addGroupMembers({
    conversationId: req.params.conversationId,
    user: req.user,
    memberIds: req.body?.memberIds,
  });

  added.forEach((id) => notifySafely({
    recipient: id,
    sender: req.user._id,
    type: "group_added",
    title: "Added to a group",
    message: `${req.user.name} added you to "${conversation.name}".`,
    data: { conversationId: conversation._id },
  }));

  emitUpdated(participantIds(conversation), conversation._id);

  res.status(200).json({ success: true, message: "Members added" });
});

// Removed / leaving people must stop receiving the live messages of the group room
const dropFromRoom = (userId, conversationId) => {
  try {
    getIO().in(`user:${userId.toString()}`).socketsLeave(`chat:${conversationId.toString()}`);
  } catch {
    /* sockets not running */
  }
};

export const removeMemberController = asyncHandler(async (req, res) => {
  const conversation = await removeGroupMember({
    conversationId: req.params.conversationId,
    adminId: req.user._id,
    targetId: req.params.userId,
  });

  dropFromRoom(req.params.userId, conversation._id);
  emitUpdated([...participantIds(conversation), req.params.userId], conversation._id);

  res.status(200).json({ success: true, message: "Member removed" });
});

export const leaveGroupController = asyncHandler(async (req, res) => {
  const { conversation, deleted } = await leaveGroup({
    conversationId: req.params.conversationId,
    userId: req.user._id,
  });

  dropFromRoom(req.user._id, conversation._id);
  emitUpdated([...(deleted ? [] : participantIds(conversation)), req.user._id], conversation._id);

  res.status(200).json({ success: true, message: "You left the group" });
});

// =================================
// GIFS
// =================================

export const gifSearchController = asyncHandler(async (req, res) => {
  const data = await searchGifs({
    q: req.query.q,
    type: req.query.type,
    limit: req.query.limit,
    offset: req.query.offset,
  });

  res.status(200).json({ success: true, data });
});