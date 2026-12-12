import express from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import { reportLimiter } from "../middlewares/rateLimiter.middleware.js";
import { reportUser, getMyReports } from "../controllers/report.controller.js";

const router = express.Router();
router.use(authMiddleware);
router.post("/:userId", reportLimiter, validateObjectId("userId"), reportUser);
router.get("/my-reports", getMyReports);
export default router;
