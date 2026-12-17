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
import { getPostFeed, getPostById } from "../controllers/postFeed.controller.js";
import { getComments, addComment, deleteComment } from "../controllers/comment.controller.js";

const router = Router();

router.use(authMiddleware);

router.post("/", postImageUpload, createPost);

// Posts from buddies / everyone (must be declared before the /:postId routes)
router.get("/feed", getPostFeed);

router.get("/user/:userId", validateObjectId("userId"), getUserPosts);
router.get("/:postId", validateObjectId("postId"), getPostById);

router.get("/:postId/comments", validateObjectId("postId"), getComments);
router.post("/:postId/comments", validateObjectId("postId"), addComment);
router.delete(
  "/:postId/comments/:commentId",
  validateObjectId("postId"),
  validateObjectId("commentId"),
  deleteComment,
);

router.post("/:postId/like", validateObjectId("postId"), likePost);
router.delete("/:postId/like", validateObjectId("postId"), unlikePost);
router.get("/:postId/likes", validateObjectId("postId"), getPostLikes);

router.patch("/:postId/visibility", validateObjectId("postId"), setPostVisibility);
router.delete("/:postId", validateObjectId("postId"), deletePost);

export default router;