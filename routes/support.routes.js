// routes/support.routes.js
const express = require("express");
const router = express.Router();

const prisma = require("../prismaClient");
const { requireAuth, requireStaff } = require("../middleware/auth");

// Helper: basic validation
function validateSupportPayload(body) {
  const errors = [];
  if (!body.email || typeof body.email !== "string") {
    errors.push("Email is required");
  }
  if (!body.message || typeof body.message !== "string") {
    errors.push("Message is required");
  }
  return errors;
}

/**
 * POST /support
 * Public endpoint – create a support request
 */
router.post("/", async (req, res) => {
  try {
    const { name, email, message, subject } = req.body || {};

    if (!email || !message) {
      return res
        .status(400)
        .json({ message: "Email and message are required" });
    }

    let userId = null;
    if (req.user && req.user.id) {
      userId = req.user.id;
    }

    const created = await prisma.supportRequest.create({
      data: {
        userId,
        email,
        subject: subject || name || null,
        message: name ? `From: ${name}\n\n${message}` : message,
      },
    });

    return res.status(201).json({ success: true, data: created });
  } catch (err) {
    console.error("Create support request error:", err);
    return res.status(500).json({
      message: "Failed to send message",
      error: String(err), // 👈 this is new
    });
  }
});

/**
 * GET /support
 * Admin/support only – list all messages
 */
router.get("/", requireAuth, requireStaff, async (req, res) => {
  try {
    const requests = await prisma.supportRequest.findMany({
      orderBy: { createdAt: "desc" },
    });

    const items = requests.map((r) => ({
      id: r.id,
      email: r.email,
      subject: r.subject || null,
      message: r.message,
      createdAt: r.createdAt,
      adminReply: r.adminReply || null,
      repliedAt: r.repliedAt || null,
    }));

    return res.json({ success: true, data: items });
  } catch (err) {
    console.error("List support requests error:", err);
    return res.status(500).json({ message: "Failed to load messages" });
  }
});

/**
 * POST /support/:id/reply
 * Admin/support only – save reply so user can see it
 */
router.post("/:id/reply", requireAuth, requireStaff, async (req, res) => {
  try {
    const { reply } = req.body || {};
    if (!reply || typeof reply !== "string") {
      return res.status(400).json({ message: "Reply text is required" });
    }

    const item = await prisma.supportRequest.findUnique({
      where: { id: req.params.id },
    });

    if (!item) {
      return res.status(404).json({ message: "Support request not found" });
    }

    const updated = await prisma.supportRequest.update({
      where: { id: req.params.id },
      data: {
        adminReply: reply,
        repliedAt: new Date(),
        repliedByUserId: req.user?.id || null,
      },
    });

    // (Optional) still log it on the server
    console.log("Admin reply saved for support request:", updated.id);

    return res.json({
      success: true,
      message: "Reply saved",
      data: {
        id: updated.id,
        email: updated.email,
        subject: updated.subject,
        message: updated.message,
        adminReply: updated.adminReply,
        createdAt: updated.createdAt,
        repliedAt: updated.repliedAt,
      },
    });
  } catch (err) {
    console.error("Reply to support request error:", err);
    return res.status(500).json({ message: "Failed to record reply" });
  }
});
/**
 * GET /support/my
 * Authenticated client – list their own support requests + replies
 */
router.get("/my", requireAuth, async (req, res) => {
  try {
    const userId = req.user.id;

    // Fetch user's email (so we can match old messages that only stored email)
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { email: true },
    });

    const where = {
      OR: [
        { userId: userId }, // requests tied to their userId
        { email: user?.email || undefined }, // or same email
      ],
    };

    const requests = await prisma.supportRequest.findMany({
      where,
      orderBy: { createdAt: "desc" },
    });

    const data = requests.map((r) => ({
      id: r.id,
      email: r.email,
      subject: r.subject || null,
      message: r.message,
      createdAt: r.createdAt,
      adminReply: r.adminReply || null,
      repliedAt: r.repliedAt || null,
    }));

    return res.json({ success: true, data });
  } catch (err) {
    console.error("List my support requests error:", err);
    return res
      .status(500)
      .json({ message: "Failed to load your support messages" });
  }
});

module.exports = router;
