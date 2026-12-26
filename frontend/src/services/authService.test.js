import { describe, expect, it, vi } from "vitest";
import api from "./api.js";
import { checkAdminStatus, getCurrentUser, login, signup } from "./authService.js";

describe("authService", () => {
  it("posts signup payload to /auth/signup", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: {
        message: "Account created successfully",
        user: { id: "1", name: "Test Fan", email: "fan@example.com", role: "Fan" },
      },
    });

    const result = await signup({
      name: "Test Fan",
      email: "fan@example.com",
      password: "password123",
    });

    expect(postSpy).toHaveBeenCalledWith("/auth/signup", {
      name: "Test Fan",
      email: "fan@example.com",
      password: "password123",
    });
    expect(result.user.role).toBe("Fan");
    postSpy.mockRestore();
  });

  it("posts login payload to /auth/login and returns token + user", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValueOnce({
      data: {
        message: "Login successful",
        token: "jwt-token-123",
        user: { id: "1", name: "Test Fan", email: "fan@example.com", role: "Fan" },
      },
    });

    const result = await login({
      email: "fan@example.com",
      password: "password123",
    });

    expect(postSpy).toHaveBeenCalledWith("/auth/login", {
      email: "fan@example.com",
      password: "password123",
    });
    expect(result.token).toBe("jwt-token-123");
    postSpy.mockRestore();
  });

  it("fetches current user from /auth/me and admin status from /admin/status", async () => {
    const getSpy = vi
      .spyOn(api, "get")
      .mockResolvedValueOnce({ data: { user: { id: "1", role: "Fan" } } })
      .mockResolvedValueOnce({ data: { message: "Admin access granted" } });

    const me = await getCurrentUser();
    const admin = await checkAdminStatus();

    expect(getSpy).toHaveBeenNthCalledWith(1, "/auth/me");
    expect(getSpy).toHaveBeenNthCalledWith(2, "/admin/status");
    expect(me.user.role).toBe("Fan");
    expect(admin.message).toBe("Admin access granted");
    getSpy.mockRestore();
  });
});
