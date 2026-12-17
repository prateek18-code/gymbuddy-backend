import mongoose from "mongoose";

const participantSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    // Used for unread counts in group chats
    lastReadAt: { type: Date, default: Date.now },
    joinedAt: { type: Date, default: Date.now },
  },
  { _id: false },
);

const conversationSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["direct", "group"], required: true },

    participants: {
      type: [participantSchema],
      validate: {
        // direct chats are always exactly two people; a group may shrink down to one
        validator(list) {
          return this.type === "group" ? list.length >= 1 : list.length === 2;
        },
        message: "Invalid number of participants.",
      },
    },

    // Direct chats only: both user ids sorted and joined, so a pair can never have two chats
    directKey: { type: String, default: undefined },

    // Direct chats between buddies link back to their connection (old messages use connectionId)
    connectionId: { type: mongoose.Schema.Types.ObjectId, ref: "Connection", default: null },

    // "request" = first message sent to someone who is not a buddy (Instagram style).
    // The receiver can accept or decline. "declined" blocks further messages from the sender.
    status: { type: String, enum: ["active", "request", "declined"], default: "active" },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },

    // Group chats only
    name: { type: String, trim: true, maxlength: 60, default: "" },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    admins: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],

    lastMessage: {
      text: { type: String, default: "" },
      kind: { type: String, default: "text" },
      sender: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
      at: { type: Date, default: null },
    },
    lastMessageAt: { type: Date, default: null },
  },
  { timestamps: true },
);

// One direct chat per pair (only direct chats have a directKey)
conversationSchema.index({ directKey: 1 }, { unique: true, partialFilterExpression: { directKey: { $type: "string" } } });
// Inbox: my conversations, newest activity first
conversationSchema.index({ "participants.user": 1, lastMessageAt: -1 });
conversationSchema.index({ connectionId: 1 }, { sparse: true });

const Conversation = mongoose.model("Conversation", conversationSchema);

export default Conversation;