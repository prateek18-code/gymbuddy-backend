import express from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import {
  sendConnectionRequest,
  getReceivedRequests,
  getSentRequests,
  acceptConnectionRequest,
  rejectConnectionRequest,
  cancelConnectionRequest,
} from "../controllers/connectionRequest.controller.js";

const router = express.Router();
router.use(authMiddleware);
router.post("/", sendConnectionRequest);
router.get("/received", getReceivedRequests);
router.get("/sent", getSentRequests);
router.patch("/:requestId/accept", validateObjectId("requestId"), acceptConnectionRequest);
router.patch("/:requestId/reject", validateObjectId("requestId"), rejectConnectionRequest);
router.patch("/:requestId/cancel", validateObjectId("requestId"), cancelConnectionRequest);
export default router;
