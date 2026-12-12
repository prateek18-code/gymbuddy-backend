import express from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import {
  getMyConnections,
  getConnectionDetails,
  removeConnection,
} from "../controllers/connection.controller.js";

const router = express.Router();
router.use(authMiddleware);
router.get("/", getMyConnections);
router.get("/:connectionId", validateObjectId("connectionId"), getConnectionDetails);
router.delete("/:connectionId", validateObjectId("connectionId"), removeConnection);
export default router;
