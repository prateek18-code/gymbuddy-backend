import { Router } from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import ApiError from "../utils/ApiError.js";
import { canUseChat } from "../services/entitlement.service.js";
import {
  acceptRequestController,
  addMembersController,
  byConnectionController,
  createGroupController,
  declineRequestController,
  getConversationController,
  getMessagesController,
  gifSearchController,
  inboxSummaryController,
  leaveGroupController,
  listConversationsController,
  openDirectController,
  removeMemberController,
  renameGroupController,
} from "../controllers/conversation.controller.js";

const router = Router();

router.use(authMiddleware);

// Same switch as /chat: becomes active once REQUIRE_SUBSCRIPTION_FOR_CHAT=true
router.use((req, res, next) => {
  if (canUseChat(req.user)) return next();
  return next(new ApiError(402, "Subscription required to use chat"));
});

// Fixed paths first, then the ones with an :id
router.get("/", listConversationsController);
router.get("/summary", inboxSummaryController);
router.get("/gifs", gifSearchController);
router.post("/direct", openDirectController);
router.post("/groups", createGroupController);
router.get("/by-connection/:connectionId", validateObjectId("connectionId"), byConnectionController);

router.get("/:conversationId", validateObjectId("conversationId"), getConversationController);
router.get("/:conversationId/messages", validateObjectId("conversationId"), getMessagesController);

router.post("/:conversationId/accept", validateObjectId("conversationId"), acceptRequestController);
router.post("/:conversationId/decline", validateObjectId("conversationId"), declineRequestController);

router.patch("/:conversationId/group", validateObjectId("conversationId"), renameGroupController);
router.post("/:conversationId/members", validateObjectId("conversationId"), addMembersController);
router.delete(
  "/:conversationId/members/:userId",
  validateObjectId("conversationId"),
  validateObjectId("userId"),
  removeMemberController,
);
router.post("/:conversationId/leave", validateObjectId("conversationId"), leaveGroupController);

export default router;