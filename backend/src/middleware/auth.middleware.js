import User from "../models/User.js";
import { verifyToken } from "../utils/jwt.js";

/**
 * Validate the Bearer JWT token and attach the authenticated user to req.user.
 */
export async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization || "";
    if (!authHeader.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authentication token is required" });
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return res.status(401).json({ error: "Authentication token is required" });
    }

    const decoded = verifyToken(token);
    const userId = typeof decoded === "object" ? decoded.sub : null;

    if (!userId) {
      return res.status(401).json({ error: "Invalid authentication token" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res.status(401).json({ error: "User account no longer exists" });
    }

    req.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: String(user.role || "fan").toLowerCase(),
    };

    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return res.status(401).json({ error: "Authentication token has expired" });
    }
    if (error.name === "JsonWebTokenError") {
      return res.status(401).json({ error: "Invalid authentication token" });
    }
    return next(error);
  }
}

/**
 * Restrict route access to users whose role is in allowedRoles.
 * @param {...string} allowedRoles
 */
export function authorizeRoles(...allowedRoles) {
  const normalizedAllowed = allowedRoles.map((r) => String(r).toLowerCase());
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: "Authentication required" });
    }

    if (!normalizedAllowed.includes(String(req.user.role || "").toLowerCase())) {
      return res.status(403).json({
        error: "Forbidden: insufficient permissions for this resource",
      });
    }

    return next();
  };
}
