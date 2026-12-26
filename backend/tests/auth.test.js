import { after, before, beforeEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";

process.env.JWT_SECRET = process.env.JWT_SECRET || "test_jwt_secret_key";
process.env.JWT_EXPIRES_IN = "1h";

const { default: app } = await import("../src/app.js");
const { default: User, USER_ROLES } = await import("../src/models/User.js");
const { hashPassword } = await import("../src/utils/password.js");

const usersById = new Map();
let nextId = 1;

const originalFindOne = User.findOne.bind(User);
const originalCreate = User.create.bind(User);
const originalFindById = User.findById.bind(User);

let server;
let baseUrl;

async function request(path, options = {}) {
  const response = await fetch(`${baseUrl}${path}`, {
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
    ...options,
  });
  const data = await response.json();
  return { status: response.status, data };
}

describe("Authentication and Role Management API", () => {
  before(async () => {
    User.findOne = async ({ email }) => {
      for (const user of usersById.values()) {
        if (user.email === email) return user;
      }
      return null;
    };

    User.create = async (doc) => {
      const user = {
        _id: String(nextId++),
        ...doc,
      };
      usersById.set(user._id, user);
      return user;
    };

    User.findById = async (id) => usersById.get(String(id)) || null;

    await new Promise((resolve) => {
      server = http.createServer(app);
      server.listen(0, "127.0.0.1", () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  beforeEach(() => {
    usersById.clear();
    nextId = 1;
  });

  after(async () => {
    User.findOne = originalFindOne;
    User.create = originalCreate;
    User.findById = originalFindById;
    await new Promise((resolve) => server.close(resolve));
  });

  it("registers a new Fan user on POST /api/auth/signup and ignores client-supplied Admin role", async () => {
    const { status, data } = await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "Virat Fan",
        email: "fan@example.com",
        password: "password123",
        role: "Admin",
      }),
    });

    assert.equal(status, 201);
    assert.ok(data.token);
    assert.equal(data.user.email, "fan@example.com");
    assert.equal(data.user.role, USER_ROLES.FAN);
    assert.equal(data.user.passwordHash, undefined);

    const stored = await User.findOne({ email: "fan@example.com" });
    assert.ok(stored.passwordHash);
    assert.notEqual(stored.passwordHash, "password123");
  });

  it("rejects duplicate email registration with 409", async () => {
    await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "First User",
        email: "dup@example.com",
        password: "password123",
      }),
    });

    const { status, data } = await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "Second User",
        email: "DUP@example.com",
        password: "password456",
      }),
    });

    assert.equal(status, 409);
    assert.match(data.error, /already exists/i);
  });

  it("validates signup input and returns 400 for invalid fields", async () => {
    const { status, data } = await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "A",
        email: "not-an-email",
        password: "123",
      }),
    });

    assert.equal(status, 400);
    assert.ok(Array.isArray(data.details));
    assert.equal(data.details.length, 3);
  });

  it("logs in with valid credentials and returns a JWT token", async () => {
    await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "Rohit Fan",
        email: "rohit@example.com",
        password: "secretPassword",
      }),
    });

    const { status, data } = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "rohit@example.com",
        password: "secretPassword",
      }),
    });

    assert.equal(status, 200);
    assert.ok(data.token);
    assert.equal(data.user.email, "rohit@example.com");
    assert.equal(data.user.role, USER_ROLES.FAN);
  });

  it("rejects login with an invalid password with 401", async () => {
    await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "MS Fan",
        email: "ms@example.com",
        password: "correctPassword",
      }),
    });

    const { status, data } = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "ms@example.com",
        password: "wrongPassword",
      }),
    });

    assert.equal(status, 401);
    assert.match(data.error, /invalid email or password/i);
  });

  it("protects authenticated and Admin-only routes by JWT and role", async () => {
    // Unauthenticated request -> 401
    const unauthRes = await request("/api/admin/status");
    assert.equal(unauthRes.status, 401);

    // Sign up and log in as Fan -> 200 on /me, 403 on /admin/status
    await request("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name: "Regular Fan",
        email: "regular@example.com",
        password: "password123",
      }),
    });

    const fanLogin = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "regular@example.com",
        password: "password123",
      }),
    });

    const meRes = await request("/api/auth/me", {
      headers: { Authorization: `Bearer ${fanLogin.data.token}` },
    });
    assert.equal(meRes.status, 200);
    assert.equal(meRes.data.user.role, USER_ROLES.FAN);

    const fanAdminRes = await request("/api/admin/status", {
      headers: { Authorization: `Bearer ${fanLogin.data.token}` },
    });
    assert.equal(fanAdminRes.status, 403);

    // Seed an Admin user directly in store -> 200 on /admin/status
    const adminHash = await hashPassword("adminPass123");
    await User.create({
      name: "Match Admin",
      email: "admin@example.com",
      passwordHash: adminHash,
      role: USER_ROLES.ADMIN,
    });

    const adminLogin = await request("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({
        email: "admin@example.com",
        password: "adminPass123",
      }),
    });

    const adminRes = await request("/api/admin/status", {
      headers: { Authorization: `Bearer ${adminLogin.data.token}` },
    });
    assert.equal(adminRes.status, 200);
    assert.equal(adminRes.data.user.role, USER_ROLES.ADMIN);
  });
});
