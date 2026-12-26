import { Router } from "express";
import {
  createMatch,
  deleteMatch,
  getMatchBalls,
  getMatchById,
  listMatches,
  recordDelivery,
  simulateMatch,
  undoDelivery,
  updateMatch,
  updateMatchStatus,
} from "../controllers/match.controller.js";
import { askMatch } from "../controllers/ai.controller.js";
import {
  getMatchChatHistory,
  postChatMessage,
} from "../controllers/chat.controller.js";
import {
  createPrediction,
  getMatchLeaderboard,
  getMyPredictions,
} from "../controllers/prediction.controller.js";
import {
  authenticate,
  authorizeRoles,
} from "../middleware/auth.middleware.js";
import { chatRateLimit } from "../middleware/rateLimit.middleware.js";
import { USER_ROLES } from "../models/User.js";

const router = Router();

router.get("/", listMatches);
router.get("/:id", getMatchById);
router.get("/:id/balls", getMatchBalls);
router.get("/:id/leaderboard", getMatchLeaderboard);
router.get("/:id/predictions/me", authenticate, getMyPredictions);
router.get("/:id/chat", getMatchChatHistory);

router.post(
  "/:id/chat",
  authenticate,
  chatRateLimit(),
  postChatMessage
);
router.post("/:id/ask", askMatch);

router.post(
  "/:id/predictions",
  authenticate,
  authorizeRoles(USER_ROLES.FAN),
  createPrediction
);

router.post("/", authenticate, authorizeRoles(USER_ROLES.ADMIN), createMatch);
router.put("/:id", authenticate, authorizeRoles(USER_ROLES.ADMIN), updateMatch);
router.patch("/:id", authenticate, authorizeRoles(USER_ROLES.ADMIN), updateMatch);
router.delete(
  "/:id",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  deleteMatch
);
router.patch(
  "/:id/status",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  updateMatchStatus
);
router.post(
  "/:id/simulate",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  simulateMatch
);
router.post(
  "/:id/deliveries",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  recordDelivery
);
router.post(
  "/:id/undo",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  undoDelivery
);

export default router;
