import User, { USER_ROLES } from "../models/User.js";
import { signToken } from "../utils/jwt.js";
import { comparePassword, hashPassword } from "../utils/password.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sanitizeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: String(user.role || USER_ROLES.FAN).toLowerCase(),
  };
}

function normalizeEmail(email) {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

function validateSignupInput({ name, email, password }) {
  const errors = [];

  if (typeof name !== "string" || name.trim().length < 2) {
    errors.push("Name must be at least 2 characters long");
  }

  const normalizedEmail = normalizeEmail(email);
  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    errors.push("A valid email address is required");
  }

  if (typeof password !== "string" || password.length < 6) {
    errors.push("Password must be at least 6 characters long");
  }

  return errors;
}

function validateLoginInput({ email, password }) {
  const errors = [];
  const normalizedEmail = normalizeEmail(email);

  if (!normalizedEmail || !EMAIL_REGEX.test(normalizedEmail)) {
    errors.push("A valid email address is required");
  }

  if (typeof password !== "string" || password.length === 0) {
    errors.push("Password is required");
  }

  return errors;
}

/**
 * POST /api/auth/signup
 * Public registration endpoint. Always assigns the Fan role.
 */
export async function signup(req, res, next) {
  try {
    const { name, email, password } = req.body ?? {};
    const errors = validateSignupInput({ name, email, password });

    if (errors.length > 0) {
      return res.status(400).json({
        error: errors[0],
        details: errors,
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return res.status(409).json({
        error: "An account with this email already exists",
      });
    }

    const passwordHash = await hashPassword(password);

    // Public signup always assigns the Fan role regardless of any client payload.
    const user = await User.create({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash,
      role: USER_ROLES.FAN,
    });

    const token = signToken({
      sub: String(user._id),
      role: USER_ROLES.FAN,
    });

    return res.status(201).json({
      message: "Account created successfully",
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(409).json({
        error: "An account with this email already exists",
      });
    }
    return next(error);
  }
}

/**
 * POST /api/auth/login
 * Authenticate a user and return a signed JWT token.
 */
export async function login(req, res, next) {
  try {
    const { email, password } = req.body ?? {};
    const errors = validateLoginInput({ email, password });

    if (errors.length > 0) {
      return res.status(400).json({
        error: errors[0],
        details: errors,
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(401).json({
        error: "Invalid email or password",
      });
    }

    const isPasswordValid = await comparePassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        error: "Invalid email or password",
      });
    }

    const token = signToken({
      sub: String(user._id),
      role: String(user.role || USER_ROLES.FAN).toLowerCase(),
    });

    return res.status(200).json({
      message: "Login successful",
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * POST /api/admin/login
 * Authenticate an Administrator account with server-side role enforcement.
 */
export async function adminLogin(req, res, next) {
  try {
    const { email, password } = req.body ?? {};
    const errors = validateLoginInput({ email, password });

    if (errors.length > 0) {
      return res.status(400).json({
        error: errors[0],
        details: errors,
      });
    }

    const normalizedEmail = normalizeEmail(email);
    const user = await User.findOne({ email: normalizedEmail });

    if (!user) {
      return res.status(401).json({
        error: "Invalid email or password",
      });
    }

    const isPasswordValid = await comparePassword(password, user.passwordHash);
    if (!isPasswordValid) {
      return res.status(401).json({
        error: "Invalid email or password",
      });
    }

    if (String(user.role).toLowerCase() !== USER_ROLES.ADMIN) {
      return res.status(403).json({
        error: "Forbidden: administrator privileges required",
      });
    }

    const token = signToken({
      sub: String(user._id),
      role: USER_ROLES.ADMIN,
    });

    return res.status(200).json({
      message: "Admin login successful",
      token,
      user: sanitizeUser(user),
    });
  } catch (error) {
    return next(error);
  }
}

/**
 * GET /api/auth/me
 * Return the currently authenticated user profile.
 */
export function getCurrentUser(req, res) {
  return res.status(200).json({
    user: req.user,
  });
}
