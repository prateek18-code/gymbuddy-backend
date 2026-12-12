import express from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import { blockUser, unblockUser, getBlockedUsers } from "../controllers/block.controller.js";

const router = express.Router();
router.use(authMiddleware);
router.post("/:userId", validateObjectId("userId"), blockUser);
router.delete("/:userId", validateObjectId("userId"), unblockUser);
router.get("/", getBlockedUsers);
export default router;
