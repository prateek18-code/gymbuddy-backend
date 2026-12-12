import express from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import { profilePhotoUpload } from "../middlewares/upload.middleware.js";
import {
  createProfile,
  getMyProfile,
  updateMyProfile,
  updateGymVisibility,
  uploadProfilePhoto,
  deleteProfilePhoto,
  getPublicProfile,
} from "../controllers/profile.controller.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";

const router = express.Router();
router.use(authMiddleware);

router.post("/", createProfile);
router.get("/me", getMyProfile);
router.get("/user/:userId", validateObjectId("userId"), getPublicProfile);
router.patch("/me", updateMyProfile);
router.patch("/gym-visibility", updateGymVisibility);
router.post("/photo", profilePhotoUpload, uploadProfilePhoto);
router.delete("/photo", deleteProfilePhoto);

export default router;
