import jwt from "jsonwebtoken";
import { env } from "../config/env.js";

function getJwtSecret() {
  if (!env.jwtSecret) {
    throw new Error("JWT_SECRET is not configured");
  }
  return env.jwtSecret;
}

/**
 * Sign a JWT token for an authenticated user.
 * @param {{ sub: string, role: string }} payload
 * @returns {string}
 */
export function signToken(payload) {
  return jwt.sign(payload, getJwtSecret(), {
    expiresIn: env.jwtExpiresIn,
  });
}

/**
 * Verify and decode a JWT token.
 * @param {string} token
 * @returns {import("jsonwebtoken").JwtPayload | string}
 */
export function verifyToken(token) {
  return jwt.verify(token, getJwtSecret());
}
