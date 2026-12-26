import { Router } from "express";
import { adminLogin } from "../controllers/auth.controller.js";
import {
  authenticate,
  authorizeRoles,
} from "../middleware/auth.middleware.js";
import Match, { MATCH_STATUS } from "../models/Match.js";
import User, { USER_ROLES } from "../models/User.js";

const router = Router();

router.post("/login", adminLogin);

router.get(
  "/status",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  (req, res) => {
    res.status(200).json({
      message: "Admin access granted",
      user: req.user,
    });
  }
);

router.get(
  "/stats",
  authenticate,
  authorizeRoles(USER_ROLES.ADMIN),
  async (_req, res, next) => {
    try {
      const [
        totalMatches,
        liveMatches,
        upcomingMatches,
        completedMatches,
        totalUsers,
      ] = await Promise.all([
        Match.countDocuments(),
        Match.countDocuments({ status: MATCH_STATUS.LIVE }),
        Match.countDocuments({ status: MATCH_STATUS.UPCOMING }),
        Match.countDocuments({ status: MATCH_STATUS.COMPLETED }),
        User.countDocuments(),
      ]);

      return res.status(200).json({
        stats: {
          totalMatches,
          liveMatches,
          upcomingMatches,
          completedMatches,
          totalUsers,
        },
      });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
