import express from "express";
import authMiddleware from "../middlewares/auth.middleware.js";

import {
    deactivateAccount,
    deleteAccount,
} from "../controllers/account.controller.js";

const router = express.Router();

router.use(authMiddleware);

router.patch("/deactivate", deactivateAccount);
router.delete("/delete", deleteAccount);

export default router;