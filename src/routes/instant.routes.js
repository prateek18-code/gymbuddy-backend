import { Router } from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import { instantImageUpload } from "../middlewares/mediaUpload.middleware.js";
import {
  createInstant,
  getInstantFeed,
  openInstant,
  deleteInstant,
} from "../controllers/instant.controller.js";

const router = Router();

router.use(authMiddleware);

router.post("/", instantImageUpload, createInstant);
router.get("/feed", getInstantFeed);

// POST on purpose: opening an instant changes state (it uses up the view)
router.post("/:instantId/open", validateObjectId("instantId"), openInstant);

router.delete("/:instantId", validateObjectId("instantId"), deleteInstant);

export default router;
