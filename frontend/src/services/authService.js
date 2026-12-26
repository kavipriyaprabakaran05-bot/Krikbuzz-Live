import api, { TOKEN_STORAGE_KEY } from "./api.js";

export function getStoredToken() {
  if (typeof window === "undefined" || !window.localStorage) {
    return null;
  }
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}

export function saveToken(token) {
  if (typeof window !== "undefined" && window.localStorage) {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  }
}

export function clearToken() {
  if (typeof window !== "undefined" || window?.localStorage) {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  }
}

export function isAdminRole(role) {
  return String(role || "").toLowerCase() === "admin";
}

export function isFanRole(role) {
  return String(role || "").toLowerCase() === "fan";
}

export async function signup({ name, email, password }) {
  const response = await api.post("/auth/signup", { name, email, password });
  if (response.data?.token) {
    saveToken(response.data.token);
  }
  return response.data;
}

export async function login({ email, password }) {
  const response = await api.post("/auth/login", { email, password });
  if (response.data?.token) {
    saveToken(response.data.token);
  }
  return response.data;
}

export async function adminLogin({ email, password }) {
  const response = await api.post("/admin/login", { email, password });
  if (response.data?.token) {
    saveToken(response.data.token);
  }
  return response.data;
}

export async function getAdminStats() {
  const response = await api.get("/admin/stats");
  return response.data;
}

export async function getCurrentUser() {
  const response = await api.get("/auth/me");
  return response.data;
}

export async function checkAdminStatus() {
  const response = await api.get("/admin/status");
  return response.data;
}
