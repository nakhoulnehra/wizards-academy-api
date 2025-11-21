// routes/auth.routes.js
const router = require("express").Router();
const bcrypt = require("bcryptjs");

const prisma = require("../prismaClient");
const { signJwt } = require("../utils/jwt");

// ─────────────────────────────────────────────
// small helper so audit logging never breaks requests
// ─────────────────────────────────────────────
const safeAudit = async (data) => {
  try {
    // only include actorUserId if provided to avoid null issues
    const payload = { ...data };
    if (payload.actorUserId === undefined) delete payload.actorUserId;
    await prisma.auditLog.create({ data: payload });
  } catch (e) {
    console.error("Audit log error:", e?.message || e);
  }
};

const baseMeta = (req) => ({
  ip: req.ip,
  ua: req.get("user-agent") || undefined,
});

// ─────────────────────────────────────────────
// POST /auth/signup
// ─────────────────────────────────────────────
// Creates a CLIENT user with ACTIVE status immediately
// No verification email, no tokens
router.post("/signup", async (req, res) => {
  try {
    const { email, password, firstName, lastName, phone } = req.body || {};

    await safeAudit({
      action: "SIGNUP_ATTEMPT",
      entityType: "user",
      metadata: { ...baseMeta(req), email: email || null },
    });

    if (!email || !password || !firstName || !lastName) {
      await safeAudit({
        action: "SIGNUP_VALIDATION_FAILED",
        entityType: "user",
        metadata: { ...baseMeta(req), email: email || null, reason: "Missing required fields" },
      });
      return res.status(400).json({ error: "Missing required fields" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      await safeAudit({
        action: "SIGNUP_EMAIL_IN_USE",
        actorUserId: existing.id,
        entityType: "user",
        entityId: existing.id,
        metadata: { ...baseMeta(req), email: normalizedEmail },
      });
      return res.status(409).json({ error: "Email already in use" });
    }

    if (String(password).length < 8) {
      await safeAudit({
        action: "SIGNUP_WEAK_PASSWORD",
        entityType: "user",
        metadata: { ...baseMeta(req), email: normalizedEmail, minLen: 8 },
      });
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
    await safeAudit({
      actorUserId: user.id,
      action: "SIGNUP_COMPLETED",
      entityType: "user",
      entityId: user.id,
      metadata: { ...baseMeta(req), email: user.email },
    });

    return res
      .status(201)
      .json({ message: "Signup successful. You can now log in." });
  } catch (err) {
    console.error("Signup error:", err);
    // best-effort audit
    await safeAudit({
      action: "SIGNUP_ERROR",
      entityType: "user",
      metadata: { error: err?.message || String(err) },
    });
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

    await safeAudit({
      action: "LOGIN_ATTEMPT",
      entityType: "user",
      metadata: { ...baseMeta(req), email: email || null },
    });

    if (!email || !password) {
      await safeAudit({
        action: "LOGIN_VALIDATION_FAILED",
        entityType: "user",
        metadata: { ...baseMeta(req), email: email || null, reason: "Missing credentials" },
      });
      return res.status(400).json({ error: "Missing credentials" });
    }

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (!user) {
      await safeAudit({
        action: "LOGIN_USER_NOT_FOUND",
        entityType: "user",
        metadata: { ...baseMeta(req), email: normalizedEmail },
      });
      return res.status(401).json({ error: "Invalid email or password" });
    }

    // Allow ACTIVE and PENDING
    if (user.status === "DEACTIVATED" || user.status === "DELETED") {
      await safeAudit({
        actorUserId: user.id,
        action: "LOGIN_BLOCKED_STATUS",
        entityType: "user",
        entityId: user.id,
        metadata: { ...baseMeta(req), status: user.status },
      });
      return res
        .status(403)
        .json({ error: "Account not active. Please contact support." });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      await safeAudit({
        actorUserId: user.id,
        action: "LOGIN_FAILED",
        entityType: "user",
        entityId: user.id,
        metadata: { ...baseMeta(req) },
      });
      // add a more specific one too
      await safeAudit({
        actorUserId: user.id,
        action: "LOGIN_PASSWORD_MISMATCH",
        entityType: "user",
        entityId: user.id,
        metadata: { ...baseMeta(req) },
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
          metadata: { ...baseMeta(req) },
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
    await safeAudit({
      action: "LOGIN_ERROR",
      entityType: "user",
      metadata: { error: err?.message || String(err) },
    });
    return res.status(500).json({ error: "Server error" });
  }
});

module.exports = router;
