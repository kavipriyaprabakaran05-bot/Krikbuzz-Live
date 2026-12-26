import dns from "node:dns";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import User, { USER_ROLES } from "../models/User.js";
import { hashPassword } from "../utils/password.js";

async function seedAdmin() {
  if (!env.mongodbUri) {
    console.error("MONGODB_URI is not configured in backend/.env");
    process.exit(1);
  }

  if (env.mongodbUri.startsWith("mongodb+srv://")) {
    dns.setServers(["8.8.8.8", "1.1.1.1"]);
  }

  const email = (process.env.ADMIN_EMAIL || "admin@krikbuzz.live")
    .trim()
    .toLowerCase();
  const password = process.env.ADMIN_PASSWORD || "Admin@12345";
  const name = process.env.ADMIN_NAME || "Krikbuzz Admin";

  await mongoose.connect(env.mongodbUri, { serverSelectionTimeoutMS: 8000 });

  const existing = await User.findOne({ email });
  if (existing) {
    if (existing.role !== USER_ROLES.ADMIN) {
      existing.role = USER_ROLES.ADMIN;
      await existing.save();
      console.log(`Updated existing user (${email}) to Admin role.`);
    } else {
      console.log(`Admin user already exists: ${email}`);
    }
  } else {
    const passwordHash = await hashPassword(password);
    await User.create({
      name,
      email,
      passwordHash,
      role: USER_ROLES.ADMIN,
    });
    console.log(`Created Admin user: ${email}`);
  }

  await mongoose.disconnect();
}

seedAdmin().catch((err) => {
  console.error("Failed to seed admin:", err.message);
  process.exit(1);
});
