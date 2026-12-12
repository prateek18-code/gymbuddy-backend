import { Router } from "express";
import authMiddleware from "../middlewares/auth.middleware.js";
import validateObjectId from "../middlewares/validateObjectId.middleware.js";
import { postImageUpload } from "../middlewares/mediaUpload.middleware.js";
import {
  createPost,
  getUserPosts,
  likePost,
  unlikePost,
  getPostLikes,
  setPostVisibility,
  deletePost,
} from "../controllers/post.controller.js";

const router = Router();

router.use(authMiddleware);

router.post("/", postImageUpload, createPost);
router.get("/user/:userId", validateObjectId("userId"), getUserPosts);

router.post("/:postId/like", validateObjectId("postId"), likePost);
router.delete("/:postId/like", validateObjectId("postId"), unlikePost);
router.get("/:postId/likes", validateObjectId("postId"), getPostLikes);

router.patch("/:postId/visibility", validateObjectId("postId"), setPostVisibility);
router.delete("/:postId", validateObjectId("postId"), deletePost);

export default router;
