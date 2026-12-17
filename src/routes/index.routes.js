import { Router } from "express";
import profileRoutes from "./profile.routes.js";
import buddyRoutes from "./buddy.routes.js";
import buddyPreferenceRoutes from "./buddyPreference.routes.js";
import connectionRoutes from "./connection.routes.js";
import connectionRequestRoutes from "./connectionRequest.routes.js";
import blockRoutes from "./block.routes.js";
import reportRoutes from "./report.routes.js";
import chatRoutes from "./chat.routes.js";
import notificationRoutes from "./notification.routes.js";
import accountRoutes from "./account.routes.js";
import postRoutes from "./post.routes.js";
import instantRoutes from "./instant.routes.js";
import conversationRoutes from "./conversation.routes.js";

const router = Router();

router.use("/profile", profileRoutes);
router.use("/buddies", buddyRoutes);
router.use("/buddy-preferences", buddyPreferenceRoutes);
router.use("/connections", connectionRoutes);
router.use("/connection-requests", connectionRequestRoutes);
router.use("/blocks", blockRoutes);
router.use("/reports", reportRoutes);
router.use("/chat", chatRoutes);
router.use("/notifications", notificationRoutes);
router.use("/account", accountRoutes);
router.use("/posts", postRoutes);
router.use("/instants", instantRoutes);
router.use("/conversations", conversationRoutes);

export default router;
