import api from "./api.js";

/**
 * Verify backend API availability via GET /api/health.
 * @returns {Promise<{ status: string }>}
 */
export async function checkHealth() {
  const response = await api.get("/health");
  return response.data;
}
