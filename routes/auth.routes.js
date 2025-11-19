const router = require('express').Router();
const bcrypt = require('bcryptjs');

const prisma = require('../prismaClient');
const { randomToken, hoursFromNow } = require('../utils/tokens');
const { signJwt } = require('../utils/jwt');
const { sendEmailVerification } = require('../utils/mailer');

// POST /auth/signup  (public -> creates CLIENT with PENDING status)
router.post('/signup', async (req, res) => {
  try {
    const { email, password, firstName, lastName, phone } = req.body || {};
    if (!email || !password || !firstName || !lastName) {
      return res.status(400).json({ error: 'Missing required fields' });
    }
    const normalizedEmail = String(email).toLowerCase().trim();
    const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (existing) return res.status(409).json({ error: 'Email already in use' });

    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters' });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    // Create user (role=CLIENT, status=PENDING)
    const user = await prisma.user.create({
      data: {
        email: normalizedEmail,
        passwordHash,
        role: 'CLIENT',
        status: 'PENDING',
        firstName,
        lastName,
        phone: phone || null,
      },
    });

    // Create email verification token (24h)
    const token = randomToken(24);
    const expiresAt = hoursFromNow(24);
    await prisma.emailVerification.create({
      data: {
        userId: user.id,
        token,
        expiresAt,
      },
    });

    // Build verification link and “send” it
    const base = process.env.API_BASE_URL || 'http://localhost:3000';
    const link = `${base}/auth/verify-email?token=${encodeURIComponent(token)}`;
    sendEmailVerification(user.email, link);

    // Audit
    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: 'SIGNUP_INIT',
        entityType: 'user',
        entityId: user.id,
        metadata: { email: user.email },
      },
    });

    return res.status(201).json({ message: 'Signup successful. Check your email to verify.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /auth/verify-email?token=...
router.get('/verify-email', async (req, res) => {
  try {
    const token = String(req.query.token || '');
    if (!token) return res.status(400).json({ error: 'Missing token' });

    const record = await prisma.emailVerification.findUnique({ where: { token } });
    if (!record) return res.status(400).json({ error: 'Invalid token' });
    if (record.consumedAt) return res.status(400).json({ error: 'Token already used' });
    if (record.expiresAt < new Date()) return res.status(400).json({ error: 'Token expired' });

    // Activate user + consume token
    await prisma.$transaction([
      prisma.user.update({
        where: { id: record.userId },
        data: { status: 'ACTIVE' },
      }),
      prisma.emailVerification.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      }),
      prisma.auditLog.create({
        data: {
          actorUserId: record.userId,
          action: 'EMAIL_VERIFIED',
          entityType: 'user',
          entityId: record.userId,
        },
      }),
    ]);

    return res.json({ message: 'Email verified. You can now log in.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};
    if (!email || !password) return res.status(400).json({ error: 'Missing credentials' });

    const normalizedEmail = String(email).toLowerCase().trim();
    const user = await prisma.user.findUnique({ where: { email: normalizedEmail } });
    if (!user) return res.status(401).json({ error: 'Invalid email or password' });

    if (user.status !== 'ACTIVE') {
      return res.status(403).json({ error: 'Account not active. Verify your email or contact support.' });
    }

    const ok = await bcrypt.compare(password, user.passwordHash);
    if (!ok) {
      await prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: 'LOGIN_FAILED',
          entityType: 'user',
          entityId: user.id,
        },
      });
      return res.status(401).json({ error: 'Invalid email or password' });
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
          action: 'LOGIN_SUCCESS',
          entityType: 'user',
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
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
