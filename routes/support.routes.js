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
    }));

    return res.json({ success: true, data: items });
  } catch (err) {
    console.error("List support requests error:", err);
    return res.status(500).json({ message: "Failed to load messages" });
  }
});

/**
 * POST /support/:id/reply
 * Admin/support only – NO EMAIL, just log the reply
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

    console.log("Admin reply to support request:");
    console.log("To:", item.email);
    console.log("Reply:", reply);

    return res.json({
      success: true,
      message: "Reply recorded (no email sent)",
    });
  } catch (err) {
    console.error("Reply to support request error:", err);
    return res.status(500).json({ message: "Failed to record reply" });
  }
});

module.exports = router;
