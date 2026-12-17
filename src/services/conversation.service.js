import mongoose from "mongoose";
import Conversation from "../models/conversation.model.js";
import Message from "../models/message.model.js";
import Connection from "../models/connection.model.js";
import User from "../models/user.model.js";
import Profile from "../models/profile.model.js";
import Post from "../models/post.model.js";
import ApiError from "../utils/ApiError.js";
import { getRelationship, getBlockedUserIds, getConnectedUserIds } from "./access.service.js";
import { checkProfileAccess } from "./postAccess.service.js";
import { isGiphyUrl } from "./gif.service.js";

// =================================
// LIMITS
// =================================

// Messages a sender may send to someone who is not a buddy, before that person accepts
export const REQUEST_MESSAGE_LIMIT = 1;
// New message requests one person can start in 24 hours
const MAX_NEW_REQUESTS_PER_DAY = 20;
const MAX_GROUP_MEMBERS = 20;
const MAX_GROUP_NAME = 60;
const MAX_TEXT = 2000;

const toId = (value) => (value?._id ?? value).toString();

export const directKeyOf = (a, b) => [toId(a), toId(b)].sort().join(":");

export const isParticipant = (conversation, userId) =>
  conversation.participants.some((p) => toId(p.user) === toId(userId));

export const otherParticipantId = (conversation, userId) =>
  conversation.participants.find((p) => toId(p.user) !== toId(userId))?.user ?? null;

export const participantIds = (conversation) => conversation.participants.map((p) => toId(p.user));

// =================================
// ACCESS
// =================================

// Throws unless `viewerId` may start a chat with `targetId`. Returns the relationship.
const assertCanMessage = async (viewerId, targetId) => {
  if (toId(viewerId) === toId(targetId)) {
    throw new ApiError(400, "You cannot message yourself");
  }

  const [user, profile, relationship] = await Promise.all([
    User.exists({ _id: targetId, isActive: true, deletedAt: null }),
    Profile.findOne({ userId: targetId }).select("isVisible").lean(),
    getRelationship(viewerId, targetId),
  ]);

  if (relationship.blocked) throw new ApiError(403, "You cannot message this user");
  if (!user || !profile) throw new ApiError(404, "User not found");
  if (profile.isVisible === false && !relationship.isConnected) throw new ApiError(404, "User not found");

  return relationship;
};

// =================================
// DIRECT CONVERSATIONS
// =================================

export const getOrCreateDirectConversation = async (viewerId, targetId) => {
  const relationship = await assertCanMessage(viewerId, targetId);
  const directKey = directKeyOf(viewerId, targetId);

  let conversation = await Conversation.findOne({ directKey });

  if (conversation) {
    // Became buddies after the first message request: promote to a normal chat
    if (relationship.isConnected) {
      const connectionChanged = toId(conversation.connectionId ?? "") !== toId(relationship.connectionId);
      if (conversation.status !== "active" || connectionChanged) {
        conversation.status = "active";
        conversation.connectionId = relationship.connectionId;
        await conversation.save();
      }
    }
    return conversation;
  }

  if (!relationship.isConnected) {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const started = await Conversation.countDocuments({
      type: "direct",
      status: "request",
      requestedBy: viewerId,
      createdAt: { $gte: since },
    });

    if (started >= MAX_NEW_REQUESTS_PER_DAY) {
      throw new ApiError(429, "You have started too many new chats today. Try again tomorrow.");
    }
  }

  try {
    conversation = await Conversation.create({
      type: "direct",
      participants: [{ user: viewerId }, { user: targetId }],
      directKey,
      connectionId: relationship.connectionId ?? null,
      status: relationship.isConnected ? "active" : "request",
      requestedBy: relationship.isConnected ? null : viewerId,
    });
  } catch (error) {
    // Both people opened the chat at the same moment
    if (error?.code === 11000) return Conversation.findOne({ directKey });
    throw error;
  }

  return conversation;
};

// Used by /chat/:connectionId links (Buddies page, notifications)
export const getConversationForConnection = async (connectionId, userId) => {
  const connection = await Connection.findOne({
    _id: connectionId,
    users: userId,
    status: "active",
  }).lean();

  if (!connection) throw new ApiError(404, "Connection not found");

  const otherId = connection.users.find((id) => toId(id) !== toId(userId));
  return getOrCreateDirectConversation(userId, otherId);
};

// Buddy chats that existed before conversations were introduced get a conversation
// (and appear in the inbox) the first time the inbox is opened.
const syncLegacyConnectionChats = async (userId) => {
  const connections = await Connection.find({ users: userId, status: "active" }).select("users").lean();
  if (!connections.length) return;

  const keyed = connections.map((connection) => {
    const otherId = connection.users.find((id) => toId(id) !== toId(userId));
    return { connection, otherId, directKey: directKeyOf(userId, otherId) };
  });

  const existing = await Conversation.find({ directKey: { $in: keyed.map((k) => k.directKey) } })
    .select("directKey")
    .lean();
  const known = new Set(existing.map((c) => c.directKey));

  for (const item of keyed.filter((k) => !known.has(k.directKey))) {
    const last = await Message.findOne({ connectionId: item.connection._id })
      .sort({ createdAt: -1 })
      .select("sender content createdAt")
      .lean();

    if (!last) continue; // empty chats appear when somebody sends the first message

    try {
      await Conversation.create({
        type: "direct",
        participants: [{ user: userId }, { user: item.otherId }],
        directKey: item.directKey,
        connectionId: item.connection._id,
        status: "active",
        lastMessage: { text: String(last.content ?? "").slice(0, 100), kind: "text", sender: last.sender, at: last.createdAt },
        lastMessageAt: last.createdAt,
      });
    } catch (error) {
      if (error?.code !== 11000) throw error;
    }
  }
};

// =================================
// STATE OF A CONVERSATION FOR ONE VIEWER
// =================================

const REASONS = {
  no_longer_buddies: "You are no longer buddies. Send a buddy request to chat again.",
  request_pending: "Wait for them to accept your message request.",
  request_incoming: "Accept this message request to reply.",
  declined: "This message request was declined.",
};

// Everything the client needs to know about what the viewer can do in a chat
const directState = async (conversation, viewerId) => {
  const otherId = otherParticipantId(conversation, viewerId);
  const relationship = await getRelationship(viewerId, otherId);

  if (relationship.blocked) throw new ApiError(403, "Chat is unavailable");

  // Buddies (again): make sure the chat is active and linked to the current connection
  if (relationship.isConnected) {
    if (conversation.status !== "active" || toId(conversation.connectionId ?? "") !== toId(relationship.connectionId)) {
      conversation.status = "active";
      conversation.connectionId = relationship.connectionId;
      await conversation.save();
    }
    return { canSend: true, reason: null, isIncomingRequest: false, isOutgoingRequest: false, relationship };
  }

  if (conversation.status === "active") {
    // Was a buddy chat and the connection has been removed
    if (conversation.connectionId) {
      return { canSend: false, reason: "no_longer_buddies", isIncomingRequest: false, isOutgoingRequest: false, relationship };
    }
    // Accepted message request between people who are not buddies
    return { canSend: true, reason: null, isIncomingRequest: false, isOutgoingRequest: false, relationship };
  }

  const mine = toId(conversation.requestedBy ?? "") === toId(viewerId);

  if (conversation.status === "declined") {
    return { canSend: false, reason: "declined", isIncomingRequest: false, isOutgoingRequest: mine, relationship };
  }

  if (!mine) {
    return { canSend: false, reason: "request_incoming", isIncomingRequest: true, isOutgoingRequest: false, relationship };
  }

  const sent = await Message.countDocuments({ conversation: conversation._id, sender: viewerId });

  return {
    canSend: sent < REQUEST_MESSAGE_LIMIT,
    reason: sent < REQUEST_MESSAGE_LIMIT ? null : "request_pending",
    isIncomingRequest: false,
    isOutgoingRequest: true,
    relationship,
  };
};

export const stateReason = (key) => REASONS[key] ?? null;

// Loads a conversation the user belongs to (404 otherwise) together with their state
export const loadConversation = async (conversationId, userId) => {
  if (!mongoose.Types.ObjectId.isValid(conversationId)) {
    throw new ApiError(400, "Invalid conversation ID");
  }

  const conversation = await Conversation.findById(conversationId);

  if (!conversation || !isParticipant(conversation, userId)) {
    throw new ApiError(404, "Conversation not found");
  }

  if (conversation.type === "group") {
    return {
      conversation,
      state: { canSend: true, reason: null, isIncomingRequest: false, isOutgoingRequest: false, relationship: null },
    };
  }

  return { conversation, state: await directState(conversation, userId) };
};

// =================================
// MESSAGES
// =================================

// Old buddy messages only carry connectionId, new ones carry both
const messageFilter = async (conversation) => {
  if (conversation.type === "group") return { conversation: conversation._id };

  const [a, b] = participantIds(conversation);
  const connections = await Connection.find({ users: { $all: [a, b] } }).select("_id").lean();
  const ids = connections.map((c) => c._id);
  if (conversation.connectionId) ids.push(conversation.connectionId);

  return { $or: [{ conversation: conversation._id }, { connectionId: { $in: ids } }] };
};

const previewOf = ({ kind, content }) => {
  if (kind === "gif") return "GIF";
  if (kind === "post") return "Shared a post";
  return String(content ?? "").slice(0, 100);
};

// Turns the raw input of a send_message event into what gets stored
const buildMessageContent = async ({ kind = "text", content, attachment }, senderId, recipientIds) => {
  if (!["text", "gif", "sticker", "post"].includes(kind)) {
    throw new ApiError(400, "Unsupported message type");
  }

  if (kind === "text") {
    if (typeof content !== "string" || !content.trim()) throw new ApiError(400, "Message content is required");
    if (content.trim().length > MAX_TEXT) throw new ApiError(400, `Message cannot exceed ${MAX_TEXT} characters`);
    return { kind, content: content.trim(), attachment: null };
  }

  if (kind === "sticker") {
    const value = typeof content === "string" ? content.trim() : "";
    if (!value || value.length > 16) throw new ApiError(400, "Invalid sticker");
    return { kind, content: value, attachment: null };
  }

  if (kind === "gif") {
    if (!isGiphyUrl(attachment?.url)) throw new ApiError(400, "Invalid GIF");
    const previewUrl = isGiphyUrl(attachment?.previewUrl) ? attachment.previewUrl : attachment.url;
    return {
      kind,
      content: "",
      attachment: {
        url: attachment.url,
        previewUrl,
        title: String(attachment.title ?? "").slice(0, 100),
        width: Number(attachment.width) || null,
        height: Number(attachment.height) || null,
      },
    };
  }

  // post: store a snapshot so the card still shows if the post is deleted later
  const postId = attachment?.postId;
  if (!mongoose.Types.ObjectId.isValid(postId)) throw new ApiError(400, "Invalid post");

  const post = await Post.findById(postId).select("user imageUrl caption visibility").lean();
  if (!post) throw new ApiError(404, "Post not found");

  const senderAccess = await checkProfileAccess(senderId, post.user);
  if (!senderAccess.allowed || (post.visibility === "private" && !senderAccess.isConnected)) {
    throw new ApiError(404, "Post not found");
  }

  // A connections-only post may only go to people who are allowed to see it
  if (post.visibility === "private") {
    for (const recipientId of recipientIds) {
      if (toId(recipientId) === toId(post.user)) continue;
      const rel = await getRelationship(post.user, recipientId);
      if (!rel.isConnected) throw new ApiError(403, "This post is only for the author's buddies");
    }
  }

  const owner = await User.findById(post.user).select("name").lean();

  return {
    kind,
    content: String(content ?? "").trim().slice(0, 300),
    attachment: {
      postId: post._id,
      imageUrl: post.imageUrl,
      caption: String(post.caption ?? "").slice(0, 120),
      ownerId: post.user,
      ownerName: owner?.name ?? "",
    },
  };
};

export const saveConversationMessage = async ({ conversationId, senderId, kind, content, attachment }) => {
  const { conversation, state } = await loadConversation(conversationId, senderId);

  if (!state.canSend) {
    throw new ApiError(403, REASONS[state.reason] ?? "You cannot send messages in this chat");
  }

  const recipientIds = participantIds(conversation).filter((id) => id !== toId(senderId));
  const built = await buildMessageContent({ kind, content, attachment }, senderId, recipientIds);

  const message = await Message.create({
    conversation: conversation._id,
    connectionId: conversation.connectionId ?? null,
    sender: senderId,
    receiver: conversation.type === "direct" ? recipientIds[0] : null,
    ...built,
  });

  const at = message.createdAt;

  await Conversation.updateOne(
    { _id: conversation._id },
    {
      $set: {
        lastMessage: { text: previewOf(built), kind: built.kind, sender: senderId, at },
        lastMessageAt: at,
      },
    },
  );

  // The sender has obviously seen the chat up to this message
  await Conversation.updateOne(
    { _id: conversation._id, "participants.user": senderId },
    { $set: { "participants.$.lastReadAt": at } },
  );

  return { message, conversation, recipientIds };
};

export const formatMessage = (message, senderName = "") => ({
  _id: message._id,
  conversationId: message.conversation ?? null,
  connectionId: message.connectionId ?? null,
  sender: message.sender?._id ?? message.sender,
  senderName: senderName || message.sender?.name || "",
  receiver: message.receiver ?? null,
  content: message.content ?? "",
  kind: message.kind ?? "text",
  attachment: message.attachment ?? null,
  status: message.status ?? "sent",
  createdAt: message.createdAt,
});

export const getConversationMessages = async ({ conversationId, userId, page = 1, limit = 30 }) => {
  const { conversation } = await loadConversation(conversationId, userId);
  const filter = await messageFilter(conversation);

  const [messages, total] = await Promise.all([
    Message.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("sender", "name")
      .lean(),
    Message.countDocuments(filter),
  ]);

  return {
    messages: messages.reverse().map((message) => formatMessage(message)),
    pagination: {
      totalMessages: total,
      currentPage: page,
      totalPages: Math.ceil(total / limit),
      hasMore: page * limit < total,
    },
  };
};

export const markConversationRead = async ({ conversationId, userId }) => {
  const { conversation } = await loadConversation(conversationId, userId);

  await Conversation.updateOne(
    { _id: conversation._id, "participants.user": userId },
    { $set: { "participants.$.lastReadAt": new Date() } },
  );

  if (conversation.type === "group") return { modifiedCount: 0, conversation };

  const filter = await messageFilter(conversation);
  const result = await Message.updateMany(
    { ...filter, receiver: userId, status: { $ne: "read" } },
    { $set: { status: "read", readAt: new Date() } },
  );

  return { modifiedCount: result.modifiedCount, conversation };
};

// =================================
// LISTING (inbox)
// =================================

const unreadCounts = async (conversations, userId) => {
  const counts = new Map();
  const direct = conversations.filter((c) => c.type === "direct");
  const groups = conversations.filter((c) => c.type === "group");

  if (direct.length) {
    const byConnection = new Map();
    direct.forEach((c) => c.connectionId && byConnection.set(toId(c.connectionId), toId(c._id)));

    const rows = await Message.aggregate([
      {
        $match: {
          receiver: new mongoose.Types.ObjectId(toId(userId)),
          status: { $ne: "read" },
          $or: [
            { conversation: { $in: direct.map((c) => c._id) } },
            { connectionId: { $in: [...byConnection.keys()].map((id) => new mongoose.Types.ObjectId(id)) } },
          ],
        },
      },
      { $group: { _id: { conversation: "$conversation", connectionId: "$connectionId" }, count: { $sum: 1 } } },
    ]);

    for (const row of rows) {
      const key = row._id.conversation ? toId(row._id.conversation) : byConnection.get(toId(row._id.connectionId));
      if (key) counts.set(key, (counts.get(key) ?? 0) + row.count);
    }
  }

  await Promise.all(
    groups.map(async (group) => {
      const me = group.participants.find((p) => toId(p.user) === toId(userId));
      const count = await Message.countDocuments({
        conversation: group._id,
        sender: { $ne: userId },
        createdAt: { $gt: me?.lastReadAt ?? new Date(0) },
      });
      counts.set(toId(group._id), count);
    }),
  );

  return counts;
};

const peopleMap = async (ids) => {
  const unique = [...new Set(ids.map(toId))];
  if (!unique.length) return new Map();

  const [users, profiles] = await Promise.all([
    User.find({ _id: { $in: unique } }).select("name").lean(),
    Profile.find({ userId: { $in: unique } }).select("userId profilePhoto").lean(),
  ]);

  const photos = new Map(profiles.map((p) => [toId(p.userId), p.profilePhoto ?? null]));

  return new Map(users.map((u) => [toId(u._id), { _id: u._id, name: u.name, profilePhoto: photos.get(toId(u._id)) ?? null }]));
};

export const formatConversation = (conversation, viewerId, { people, unread = 0, state = null, withMembers = false }) => {
  const me = toId(viewerId);
  const isGroup = conversation.type === "group";
  const other = isGroup ? null : people.get(toId(otherParticipantId(conversation, viewerId) ?? ""));

  const lastMessage = conversation.lastMessage?.at
    ? {
        text: conversation.lastMessage.text,
        kind: conversation.lastMessage.kind,
        at: conversation.lastMessage.at,
        mine: toId(conversation.lastMessage.sender ?? "") === me,
      }
    : null;

  const incoming = conversation.type === "direct"
    && conversation.status === "request"
    && toId(conversation.requestedBy ?? "") !== me;

  const result = {
    _id: conversation._id,
    type: conversation.type,
    status: conversation.status,
    name: isGroup ? conversation.name : (other?.name ?? "Deleted user"),
    photo: isGroup ? null : (other?.profilePhoto ?? null),
    user: other ?? null,
    connectionId: conversation.connectionId ?? null,
    isIncomingRequest: incoming,
    isOutgoingRequest: conversation.type === "direct" && conversation.status === "request" && !incoming,
    isAdmin: isGroup && conversation.admins.some((id) => toId(id) === me),
    memberCount: conversation.participants.length,
    lastMessage,
    lastMessageAt: conversation.lastMessageAt,
    unreadCount: unread,
    createdAt: conversation.createdAt,
  };

  if (state) {
    result.canSend = state.canSend;
    result.sendBlockedReason = state.reason ? REASONS[state.reason] : null;
  }

  if (withMembers && isGroup) {
    result.members = conversation.participants.map((p) => ({
      ...(people.get(toId(p.user)) ?? { _id: p.user, name: "Deleted user", profilePhoto: null }),
      isAdmin: conversation.admins.some((id) => toId(id) === toId(p.user)),
    }));
  }

  return result;
};

const baseFilter = (userId) => ({ "participants.user": userId, lastMessageAt: { $ne: null } });

// folder "requests": message requests other people sent me. Otherwise the main inbox.
export const listConversations = async (userId, { folder = "inbox" } = {}) => {
  await syncLegacyConnectionChats(userId);

  const incomingRequest = { type: "direct", status: "request", requestedBy: { $ne: userId } };

  const filter = folder === "requests"
    ? { ...baseFilter(userId), ...incomingRequest }
    : { ...baseFilter(userId), $nor: [incomingRequest, { status: "declined" }] };

  const conversations = await Conversation.find(filter).sort({ lastMessageAt: -1 }).limit(100);

  const people = await peopleMap(
    conversations.flatMap((c) =>
      c.type === "group" ? [] : [otherParticipantId(c, userId)].filter(Boolean),
    ),
  );
  const counts = await unreadCounts(conversations, userId);

  return conversations.map((c) =>
    formatConversation(c, userId, { people, unread: counts.get(toId(c._id)) ?? 0 }),
  );
};

export const getInboxSummary = async (userId) => {
  const conversations = await Conversation.find({
    ...baseFilter(userId),
    status: { $ne: "declined" },
  })
    .select("type status requestedBy connectionId participants")
    .limit(200)
    .lean();

  const requests = conversations.filter(
    (c) => c.type === "direct" && c.status === "request" && toId(c.requestedBy ?? "") !== toId(userId),
  ).length;

  const rest = conversations.filter(
    (c) => !(c.type === "direct" && c.status === "request" && toId(c.requestedBy ?? "") !== toId(userId)),
  );

  const counts = await unreadCounts(rest, userId);
  const unread = [...counts.values()].reduce((sum, n) => sum + (n > 0 ? 1 : 0), 0);

  return { unreadChats: unread, requests };
};

export const getConversationDetails = async (conversationId, userId) => {
  const { conversation, state } = await loadConversation(conversationId, userId);

  const ids = conversation.type === "group"
    ? participantIds(conversation)
    : [otherParticipantId(conversation, userId)];

  const people = await peopleMap(ids);
  const counts = await unreadCounts([conversation], userId);

  return formatConversation(conversation, userId, {
    people,
    state,
    unread: counts.get(toId(conversation._id)) ?? 0,
    withMembers: true,
  });
};

// =================================
// MESSAGE REQUESTS
// =================================

export const respondToRequest = async ({ conversationId, userId, accept }) => {
  const { conversation, state } = await loadConversation(conversationId, userId);

  if (!state.isIncomingRequest) {
    throw new ApiError(400, "There is no message request to answer in this chat");
  }

  conversation.status = accept ? "active" : "declined";
  await conversation.save();

  return conversation;
};

// =================================
// GROUPS
// =================================

const uniqueObjectIds = (list) => {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((id) => mongoose.Types.ObjectId.isValid(id)).map(toId))];
};

// Only buddies can be added to a group, and nobody who blocked / is blocked by the adder
const assertAddable = async (adderId, memberIds) => {
  const [connected, blocked] = await Promise.all([getConnectedUserIds(adderId), getBlockedUserIds(adderId)]);
  const connectedSet = new Set(connected.map(toId));
  const blockedSet = new Set(blocked.map(toId));

  for (const id of memberIds) {
    if (!connectedSet.has(id) || blockedSet.has(id)) {
      throw new ApiError(400, "You can only add your buddies to a group");
    }
  }
};

const cleanGroupName = (name) => {
  const value = typeof name === "string" ? name.trim() : "";
  if (value.length < 1 || value.length > MAX_GROUP_NAME) {
    throw new ApiError(400, `Group name must be between 1 and ${MAX_GROUP_NAME} characters`);
  }
  return value;
};

export const createGroup = async ({ creator, name, memberIds }) => {
  const groupName = cleanGroupName(name);
  const members = uniqueObjectIds(memberIds).filter((id) => id !== toId(creator._id));

  if (members.length < 1) throw new ApiError(400, "Pick at least one buddy for the group");
  if (members.length + 1 > MAX_GROUP_MEMBERS) {
    throw new ApiError(400, `A group can have at most ${MAX_GROUP_MEMBERS} members`);
  }

  await assertAddable(creator._id, members);

  const now = new Date();

  const conversation = await Conversation.create({
    type: "group",
    name: groupName,
    createdBy: creator._id,
    admins: [creator._id],
    participants: [creator._id, ...members].map((user) => ({ user, lastReadAt: now, joinedAt: now })),
    lastMessage: { text: `${creator.name} created the group`, kind: "text", sender: creator._id, at: now },
    lastMessageAt: now,
  });

  return { conversation, memberIds: members };
};

const loadGroupAsAdmin = async (conversationId, userId) => {
  const { conversation } = await loadConversation(conversationId, userId);

  if (conversation.type !== "group") throw new ApiError(400, "This is not a group chat");
  if (!conversation.admins.some((id) => toId(id) === toId(userId))) {
    throw new ApiError(403, "Only a group admin can do this");
  }

  return conversation;
};

export const renameGroup = async ({ conversationId, userId, name }) => {
  const conversation = await loadGroupAsAdmin(conversationId, userId);
  conversation.name = cleanGroupName(name);
  await conversation.save();
  return conversation;
};

export const addGroupMembers = async ({ conversationId, user, memberIds }) => {
  const conversation = await loadGroupAsAdmin(conversationId, user._id);

  const existing = new Set(participantIds(conversation));
  const fresh = uniqueObjectIds(memberIds).filter((id) => !existing.has(id));

  if (!fresh.length) throw new ApiError(400, "Those buddies are already in the group");
  if (existing.size + fresh.length > MAX_GROUP_MEMBERS) {
    throw new ApiError(400, `A group can have at most ${MAX_GROUP_MEMBERS} members`);
  }

  await assertAddable(user._id, fresh);

  const now = new Date();
  conversation.participants.push(...fresh.map((id) => ({ user: id, lastReadAt: now, joinedAt: now })));
  await conversation.save();

  return { conversation, added: fresh };
};

export const removeGroupMember = async ({ conversationId, adminId, targetId }) => {
  const conversation = await loadGroupAsAdmin(conversationId, adminId);

  if (toId(adminId) === toId(targetId)) throw new ApiError(400, "Use leave group to leave");
  if (!isParticipant(conversation, targetId)) throw new ApiError(404, "That person is not in this group");

  conversation.participants = conversation.participants.filter((p) => toId(p.user) !== toId(targetId));
  conversation.admins = conversation.admins.filter((id) => toId(id) !== toId(targetId));
  await conversation.save();

  return conversation;
};

export const leaveGroup = async ({ conversationId, userId }) => {
  const { conversation } = await loadConversation(conversationId, userId);

  if (conversation.type !== "group") throw new ApiError(400, "This is not a group chat");

  conversation.participants = conversation.participants.filter((p) => toId(p.user) !== toId(userId));
  conversation.admins = conversation.admins.filter((id) => toId(id) !== toId(userId));

  if (conversation.participants.length === 0) {
    await Message.deleteMany({ conversation: conversation._id });
    await conversation.deleteOne();
    return { conversation, deleted: true };
  }

  // Someone must always be able to manage the group
  if (conversation.admins.length === 0) {
    const oldest = [...conversation.participants].sort((a, b) => a.joinedAt - b.joinedAt)[0];
    conversation.admins = [oldest.user];
  }

  await conversation.save();
  return { conversation, deleted: false };
};