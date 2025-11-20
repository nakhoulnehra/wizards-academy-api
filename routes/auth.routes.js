const router = require("express").Router();
const bcrypt = require("bcryptjs");

const prisma = require("../prismaClient");
const { signJwt } = require("../utils/jwt");

// ─────────────────────────────────────────────
// POST /auth/signup
// ─────────────────────────────────────────────
// Creates a CLIENT user with ACTIVE status immediately
// No verification email, no tokens
router.post("/signup", async (req, res) => {
  try {
    const { email, password, firstName, lastName, phone } = req.body || {};

    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      return res.status(409).json({ error: "Email already in use" });
    }

    if (password.length < 8) {
      return res
        .status(400)
        .json({ error: "Password must be at least 8 characters" });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Create user ACTIVE immediately
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        role: "CLIENT",
        status: "ACTIVE", // <─ ACTIVATED IMMEDIATELY
        firstName,
        lastName,
        phone: phone || null,
      },
    });

    // Audit log
    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "SIGNUP_COMPLETED",
        entityType: "user",
        entityId: user.id,
        metadata: { email: user.email },
      },
    });

    return res
      .status(201)
      .json({ message: "Signup successful. You can now log in." });
  } catch (err) {
    console.error("Signup error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

// ─────────────────────────────────────────────
// POST /auth/login
// ─────────────────────────────────────────────
// Allows ACTIVE and PENDING users (if any remain)
// Blocks DELETED and DEACTIVATED only
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) {
      return res.status(400).json({ error: "Missing credentials" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      return res.status(401).json({ error: "Invalid email or password" });
    }

    // Allow ACTIVE and PENDING
    if (user.status === "DEACTIVATED" || user.status === "DELETED") {
      return res
        .status(403)
        .json({ error: "Account not active. Please contact support." });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      await prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "LOGIN_FAILED",
          entityType: "user",
          entityId: user.id,
        },
      });
      return res.status(401).json({ error: "Invalid email or password" });
    }

    const token = signJwt({ sub: user.id, role: user.role });

    await prisma.$transaction([
      prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: new Date() },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: "LOGIN_SUCCESS",
          entityType: "user",
          entityId: user.id,
        },
      }),
    ]);

    return res.json({
      token,
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.firstName,
        lastName: user.lastName,
      },
    });
  } catch (err) {
    console.error("Login error:", err);
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
