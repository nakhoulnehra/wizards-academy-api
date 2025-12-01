// routes/me.routes.js
const express = require("express");
const router = express.Router();
const prisma = require("../prismaClient");
const { requireAuth } = require("../middleware/auth");

// All /me routes require authentication
router.use(requireAuth);

/**
 * GET /me
 * Return the authenticated user's profile (for pre-filling the edit modal).
 */
router.get("/", async (req, res) => {
  const me = await prisma.user.findUnique({
    where: { id: req.user.id },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      phone: true,
      createdAt: true,
      updatedAt: true,
    },
  });
  return res.json({ user: me });
});

/**
 * PUT /me
 * Update profile fields. All fields optional.
 */
router.put("/", async (req, res) => {
  const { firstName, lastName, email, phone } = req.body || {};

  const data = {};

  if (typeof firstName === "string") {
    data.firstName = firstName.trim().slice(0, 100);
  }

  if (typeof lastName === "string") {
    data.lastName = lastName.trim().slice(0, 100);
  }

  if (typeof email === "string") {
    const e = email.trim().toLowerCase();
    const emailRx = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailRx.test(e)) {
      return res.status(400).json({ message: "Invalid email format." });
    }

    // unique email check (exclude current user)
    const exists = await prisma.user.findFirst({
      where: { email: e, NOT: { id: req.user.id } },
      select: { id: true },
    });

    if (exists) {
      return res.status(409).json({ message: "Email already in use." });
    }

    data.email = e;
  }

  if (typeof phone === "string") {
    data.phone = phone.trim().slice(0, 40);
  }

  if (Object.keys(data).length === 0) {
    return res.status(400).json({ message: "No valid fields to update." });
  }

  const updated = await prisma.user.update({
    where: { id: req.user.id },
    data,
    select: {
      id: true,
      firstName: true,
      lastName: true,
      email: true,
      role: true,
      phone: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return res.json({ message: "Profile updated.", user: updated });
});

module.exports = router;
