import Block from "../models/block.model.js";
import Connection from "../models/connection.model.js";
import ConnectionRequest from "../models/connectionRequest.model.js";

// Everything we need to know about how two users relate to each other.
export const getRelationship = async (viewerId, targetId) => {
  const [blocked, connection, pending] = await Promise.all([
    Block.exists({
      $or: [
        { blockedBy: viewerId, blockedUser: targetId },
        { blockedBy: targetId, blockedUser: viewerId },
      ],
    }),

    Connection.findOne({
      users: { $all: [viewerId, targetId] },
      status: "active",
    }).select("_id").lean(),

    ConnectionRequest.findOne({
      status: "pending",
      $or: [
        { sender: viewerId, receiver: targetId },
        { sender: targetId, receiver: viewerId },
      ],
    }).select("sender").lean(),
  ]);

  return {
    blocked: Boolean(blocked),
    isConnected: Boolean(connection),
    connectionId: connection?._id ?? null,
    request: pending
      ? pending.sender.toString() === viewerId.toString() ? "sent" : "received"
      : null,
    requestId: pending?._id ?? null,
  };
};

// ObjectIds of everyone blocked in either direction
export const getBlockedUserIds = async (userId) => {
  const blocks = await Block.find({
    $or: [{ blockedBy: userId }, { blockedUser: userId }],
  }).select("blockedBy blockedUser").lean();

  return blocks.map((block) =>
    block.blockedBy.toString() === userId.toString()
      ? block.blockedUser
      : block.blockedBy,
  );
};

// ObjectIds of everyone the user is actively connected with
export const getConnectedUserIds = async (userId) => {
  const connections = await Connection.find({
    users: userId,
    status: "active",
  }).select("users").lean();

  return connections.flatMap((connection) =>
    connection.users.filter((id) => id.toString() !== userId.toString()),
  );
};
