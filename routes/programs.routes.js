// routes/programs.routes.js
const express = require("express");
const router = express.Router();
const prisma = require("../prismaClient");
const {
  requireAuth,
  requireRoles,
  attachUserIfPresent,
} = require("../middleware/auth");
const { validationCursor } = require("../validators/cursor");

// ─────────────────────────────────────────────
// helpers (existing)
// ─────────────────────────────────────────────
const toTitle = (s) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
const mapTypeIn = (t) => {
  if (!t) return undefined;
  const v = String(t).toUpperCase();
  return ["ACADEMY", "CLINIC"].includes(v) ? v : undefined;
};
const slugify = (str) =>
  String(str)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);

// ─────────────────────────────────────────────
// audit helpers (non-blocking)
// ─────────────────────────────────────────────
const safeAudit = async (data) => {
  try {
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
// GET /programs/filters
// ─────────────────────────────────────────────
router.get("/filters", async (req, res) => {
  const t0 = Date.now();
  try {
    await safeAudit({
      action: "PROGRAM_FILTERS_REQUESTED",
      entityType: "program",
      metadata: { ...baseMeta(req) },
    });

    const citiesRaw = await prisma.academy.findMany({
      where: { isActive: true },
      distinct: ["city"],
      select: { city: true },
      orderBy: { city: "asc" },
    });
    const locations = citiesRaw.map((c) => c.city).filter(Boolean);

    const ag = await prisma.ageGroup.findMany({
      select: { code: true, minAge: true },
      orderBy: [{ minAge: "asc" }, { code: "asc" }],
    });
    const ageGroups = ag.map((x) => x.code);

    const types = ["Academy", "Clinic"];

    await safeAudit({
      action: "PROGRAM_FILTERS_SUCCESS",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        locationsCount: locations.length,
        ageGroupsCount: ageGroups.length,
        typesCount: types.length,
      },
    });

    res.json({ locations, ageGroups, types });
  } catch (err) {
    console.error("filters error", err);
    await safeAudit({
      action: "PROGRAM_FILTERS_ERROR",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      },
    });
    res.status(500).json({ message: "Failed to load filters" });
  }
});

// ─────────────────────────────────────────────
// GET /programs/recent
// ?limit=3 (optional, defaults to 3)
// ─────────────────────────────────────────────
router.get("/recent", attachUserIfPresent, async (req, res) => {
  const t0 = Date.now();
  try {
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 3));
    const userId = req.user?.id || null;

    await safeAudit({
      action: "PROGRAMS_RECENT_REQUESTED",
      entityType: "program",
      metadata: { ...baseMeta(req), limit },
    });

    const programs = await prisma.program.findMany({
      orderBy: [{ startDate: "asc" }, { title: "asc" }],
      take: limit,
      include: {
        academy: { select: { city: true, name: true } },
        ageGroup: { select: { code: true } },
        ...(userId
          ? {
              registrations: {
                where: { userId },
                select: { id: true },
              },
            }
          : {}),
      },
    });

    const formattedPrograms = programs.map((pr) => ({
      id: pr.id,
      title: pr.title,
      description: pr.description,
      location: pr.academy?.city ?? null,
      academyName: pr.academy?.name ?? null,
      ageGroup: pr.ageGroup?.code ?? null,
      type: toTitle(pr.type),
      season: pr.season,
      startDate: pr.startDate ? pr.startDate.toISOString().slice(0, 10) : null,
      endDate: pr.endDate ? pr.endDate.toISOString().slice(0, 10) : null,
      price: pr.price?.toString() ?? null,
      currency: pr.currency,
      createdAt: null,
      slug: slugify(`${pr.title}-${pr.season ?? ""}` || pr.title),
      isRegistered:
        userId && Array.isArray(pr.registrations) && pr.registrations.length > 0
          ? true
          : false,
    }));

    await safeAudit({
      action: "PROGRAMS_RECENT_SUCCESS",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        returned: formattedPrograms.length,
        ids: formattedPrograms.map((x) => x.id),
      },
    });

    res.json({ success: true, programs: formattedPrograms });
  } catch (err) {
    console.error("recent programs error", err);
    console.error("Error details:", err.message, err.stack);
    await safeAudit({
      action: "PROGRAMS_RECENT_ERROR",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      },
    });
    res.status(500).json({
      message: "Failed to load recent programs",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// ─────────────────────────────────────────────
// GET /programs/search
// ?city=Beirut&ageGroup=U14&type=Academy&page=1&pageSize=12&sortBy=startDate&sortDir=desc
// ─────────────────────────────────────────────
router.get("/search", attachUserIfPresent, async (req, res) => {
  const t0 = Date.now();
  try {
    const {
      city,
      ageGroup,
      type,
      page = "1",
      pageSize = "12",
      sortBy = "startDate",
      sortDir = "desc",
    } = req.query;

    const userId = req.user?.id || null;

    await safeAudit({
      action: "PROGRAMS_SEARCH_REQUESTED",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        city: city ?? null,
        ageGroup: ageGroup ?? null,
        type: type ?? null,
        page: Number(page),
        pageSize: Number(pageSize),
        sortBy,
        sortDir,
        hasUser: !!userId,
      },
    });

    const where = {
      academy: { isActive: true, ...(city ? { city: String(city) } : {}) },
      ...(ageGroup ? { ageGroup: { code: String(ageGroup) } } : {}),
      ...(type ? { type: mapTypeIn(type) } : {}),
    };

    const sortKey = ["startDate", "title", "price"].includes(String(sortBy))
      ? String(sortBy)
      : "startDate";
    const orderBy = [
      { [sortKey]: String(sortDir).toLowerCase() === "asc" ? "asc" : "desc" },
      { title: "asc" },
    ];

    const take = Math.max(1, Math.min(100, parseInt(pageSize)));
    const p = Math.max(1, parseInt(page));
    const skip = (p - 1) * take;

    const [total, items] = await Promise.all([
      prisma.program.count({ where }),
      prisma.program.findMany({
        where,
        orderBy,
        skip,
        take,
        include: {
          academy: { select: { city: true, name: true } },
          ageGroup: { select: { code: true } },
          ...(userId
            ? {
                registrations: {
                  where: { userId },
                  select: { id: true },
                },
              }
            : {}),
        },
      }),
    ]);

    const data = items.map((pr) => ({
      id: pr.id,
      title: pr.title,
      location: pr.academy?.city ?? null,
      ageGroup: pr.ageGroup?.code ?? null,
      type: toTitle(pr.type),
      startDate: pr.startDate ? pr.startDate.toISOString().slice(0, 10) : null,
      price: pr.price?.toString() ?? null,
      currency: pr.currency,
      slug: slugify(`${pr.title}-${pr.season ?? ""}` || pr.title),
      isRegistered:
        userId && Array.isArray(pr.registrations) && pr.registrations.length > 0
          ? true
          : false,
    }));

    await safeAudit({
      action: "PROGRAMS_SEARCH_SUCCESS",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        page: p,
        pageSize: take,
        total,
        returned: data.length,
      },
    });

    res.json({ page: p, pageSize: take, total, data });
  } catch (err) {
    console.error("search error", err);
    await safeAudit({
      action: "PROGRAMS_SEARCH_ERROR",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      },
    });
    res.status(500).json({ message: "Failed to search programs" });
  }
});

// ─────────────────────────────────────────────
// GET /programs/by-academy/:academyId
// Optional: ?type=Academy / Clinic
// ─────────────────────────────────────────────
router.get("/by-academy/:academyId", attachUserIfPresent, async (req, res) => {
  const t0 = Date.now();
  const { academyId } = req.params;
  const { type } = req.query;

  if (!academyId || typeof academyId !== "string") {
    return res.status(400).json({ message: "Invalid academyId" });
  }

  try {
    const userId = req.user?.id || null;

    await safeAudit({
      action: "PROGRAMS_BY_ACADEMY_REQUESTED",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        academyId,
        type: type ?? null,
        hasUser: !!userId,
      },
    });

    const where = {
      academyId,
      ...(type ? { type: mapTypeIn(type) } : {}),
    };

    const programs = await prisma.program.findMany({
      where,
      orderBy: [{ startDate: "asc" }, { title: "asc" }],
      include: {
        ageGroup: { select: { code: true } },
        ...(userId
          ? {
              registrations: {
                where: { userId },
                select: { id: true },
              },
            }
          : {}),
      },
    });

    const data = programs.map((pr) => ({
      id: pr.id,
      title: pr.title,
      description: pr.description,
      ageGroup: pr.ageGroup?.code ?? null,
      type: toTitle(pr.type),
      season: pr.season,
      startDate: pr.startDate ? pr.startDate.toISOString().slice(0, 10) : null,
      endDate: pr.endDate ? pr.endDate.toISOString().slice(0, 10) : null,
      price: pr.price?.toString() ?? null,
      currency: pr.currency,
      isRegistered:
        userId && Array.isArray(pr.registrations) && pr.registrations.length > 0
          ? true
          : false,
    }));

    await safeAudit({
      action: "PROGRAMS_BY_ACADEMY_SUCCESS",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        academyId,
        returned: data.length,
      },
    });

    res.json({ success: true, data });
  } catch (err) {
    console.error("programs by academy error", err);
    await safeAudit({
      action: "PROGRAMS_BY_ACADEMY_ERROR",
      entityType: "program",
      metadata: {
        ...baseMeta(req),
        academyId,
        error: err?.message || String(err),
      },
    });
    res.status(500).json({ message: "Failed to load programs for academy" });
  }
});

// -----------------------------------------------------
// POST /admin/programs/:academyId
// Create a program for a specific academy
// -----------------------------------------------------
router.post(
  "/admin/programs/:academyId",
  requireAuth,
  requireRoles(["ADMIN"]),
  async (req, res) => {
    try {
      console.log("CREATE PROGRAM BODY:", req.body); // <-- add this line

      const { academyId } = req.params;

      // Validate request body
      const errors = validationCursor("program:create", req.body);
      if (errors.length > 0) {
        return res.status(400).json({ errors });
      }

      const {
        title,
        description,
        startDate,
        endDate,
        ageGroupCode,
        type,
        price,
        currency,
        capacity,
      } = req.body;

      if (!ageGroupCode) {
        return res.status(400).json({ message: "ageGroupCode is required" });
      }

      const ageGroup = await prisma.ageGroup.findUnique({
        where: { code: String(ageGroupCode) },
      });

      if (!ageGroup) {
        return res.status(400).json({ message: "Invalid ageGroupCode" });
      }

      // 👉 Default capacity handling (if not provided, use 50)
      let normalizedCapacity = 50;
      if (capacity !== undefined && capacity !== null && capacity !== "") {
        const parsed = Number(capacity);
        if (!Number.isNaN(parsed) && parsed > 0) {
          normalizedCapacity = parsed;
        }
      }

      const program = await prisma.program.create({
        data: {
          academyId,
          ageGroupId: ageGroup.id,
          type: String(type).toUpperCase(),
          title,
          description,
          startDate: startDate ? new Date(startDate) : null,
          endDate: endDate ? new Date(endDate) : null,
          price,
          currency,
          capacity: normalizedCapacity, // 👈 this is the only new field in data
        },
      });

      res.json({ success: true, program });
    } catch (err) {
      console.error("create program error", err);
      res.status(500).json({ message: "Failed to create program" });
    }
  }
);

// -----------------------------------------------------
// GET /admin/programs/:programId  (admin)
// Fetch a single program for editing
// -----------------------------------------------------
router.get(
  "/admin/programs/:programId",
  requireAuth,
  requireRoles(["ADMIN"]),
  async (req, res) => {
    const { programId } = req.params;

    try {
      const program = await prisma.program.findUnique({
        where: { id: programId },
        include: {
          academy: { select: { id: true, name: true } },
          ageGroup: { select: { code: true } },
        },
      });

      if (!program) {
        return res.status(404).json({ message: "Program not found" });
      }

      const payload = {
        id: program.id,
        academyId: program.academyId,
        academyName: program.academy?.name ?? null,
        title: program.title,
        description: program.description,
        type: program.type, // "ACADEMY" | "CLINIC"
        ageGroupCode: program.ageGroup?.code ?? null,
        season: program.season,
        startDate: program.startDate
          ? program.startDate.toISOString().slice(0, 10)
          : null,
        endDate: program.endDate
          ? program.endDate.toISOString().slice(0, 10)
          : null,
        price: program.price?.toString() ?? null,
        currency: program.currency,
      };

      res.json({ success: true, program: payload });
    } catch (err) {
      console.error("get program error", err);
      res.status(500).json({ message: "Failed to load program" });
    }
  }
);

// -----------------------------------------------------
// GET /admin/programs/:programId/registrations  (admin)
// List enrolled players for a given program
// -----------------------------------------------------
router.get(
  "/admin/programs/:programId/registrations",
  requireAuth,
  requireRoles(["ADMIN"]),
  async (req, res) => {
    const t0 = Date.now();
    const { programId } = req.params;

    try {
      await safeAudit({
        action: "PROGRAM_REGISTRATIONS_LIST_REQUESTED",
        entityType: "program",
        metadata: { ...baseMeta(req), programId },
      });

      const program = await prisma.program.findUnique({
        where: { id: programId },
        select: { id: true, title: true, capacity: true },
      });

      if (!program) {
        return res.status(404).json({ message: "Program not found" });
      }

      const regs = await prisma.programRegistration.findMany({
        where: { programId },
        orderBy: { createdAt: "desc" },
        include: {
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              phone: true,
            },
          },
        },
      });

      const players = regs.map((r) => ({
        registrationId: r.id,
        userId: r.user?.id ?? null,
        fullName: r.user
          ? `${r.user.firstName} ${r.user.lastName}`.trim()
          : null,
        email: r.user?.email ?? null,
        phone: r.user?.phone ?? null,
        registeredAt: r.createdAt.toISOString(),
      }));

      const enrolledCount = players.length;
      const capacity = program.capacity ?? null;
      const remaining =
        capacity != null ? Math.max(0, capacity - enrolledCount) : null;

      await safeAudit({
        action: "PROGRAM_REGISTRATIONS_LIST_SUCCESS",
        entityType: "program",
        metadata: {
          ...baseMeta(req),
          durationMs: Date.now() - t0,
          programId,
          enrolledCount,
        },
      });

      return res.json({
        success: true,
        programId,
        title: program.title,
        capacity,
        enrolledCount,
        remaining,
        players,
      });
    } catch (err) {
      console.error("list program registrations error", err);
      await safeAudit({
        action: "PROGRAM_REGISTRATIONS_LIST_ERROR",
        entityType: "program",
        metadata: {
          ...baseMeta(req),
          durationMs: Date.now() - t0,
          programId,
          error: err?.message || String(err),
        },
      });
      return res
        .status(500)
        .json({ message: "Failed to load program registrations" });
    }
  }
);

router.delete(
  "/admin/programs/:programId/registrations/:registrationId",
  requireAuth,
  requireRoles(["ADMIN"]),
  async (req, res) => {
    const t0 = Date.now();
    const { programId, registrationId } = req.params;

    try {
      const reg = await prisma.programRegistration.findFirst({
        where: { id: registrationId, programId },
        select: { id: true },
      });

      if (!reg) {
        return res.status(404).json({ message: "Registration not found" });
      }

      await prisma.programRegistration.delete({ where: { id: reg.id } });

      return res.json({
        success: true,
        deletedRegistrationId: reg.id,
        programId,
        durationMs: Date.now() - t0,
      });
    } catch (err) {
      console.error("delete program registration error", err);
      return res
        .status(500)
        .json({ message: "Failed to remove player from program" });
    }
  }
);

// -----------------------------------------------------
// PUT /admin/programs/:programId  (admin)
// Update an existing program
// -----------------------------------------------------
router.put(
  "/admin/programs/:programId",
  requireAuth,
  requireRoles(["ADMIN"]),
  async (req, res) => {
    const { programId } = req.params;

    // Validate request body
    const errors = validationCursor("program:update", req.body);
    if (errors.length > 0) {
      return res.status(400).json({ errors });
    }

    const {
      title,
      description,
      startDate,
      endDate,
      ageGroupCode,
      type,
      price,
      currency,
    } = req.body;

    try {
      if (!ageGroupCode) {
        return res.status(400).json({ message: "ageGroupCode is required" });
      }

      const ageGroup = await prisma.ageGroup.findUnique({
        where: { code: String(ageGroupCode) },
      });

      if (!ageGroup) {
        return res.status(400).json({ message: "Invalid ageGroupCode" });
      }

      const program = await prisma.program.update({
        where: { id: programId },
        data: {
          title,
          description,
          startDate: startDate ? new Date(startDate) : null,
          endDate: endDate ? new Date(endDate) : null,
          ageGroupId: ageGroup.id,
          type: String(type).toUpperCase(),
          price,
          currency,
        },
      });

      res.json({ success: true, program });
    } catch (err) {
      console.error("update program error", err);
      if (err.code === "P2025") {
        // Prisma "record not found"
        return res.status(404).json({ message: "Program not found" });
      }
      res.status(500).json({ message: "Failed to update program" });
    }
  }
);

// -----------------------------------------------------
// DELETE /admin/programs/:programId  (admin)
// Delete a program (and its training groups)
// -----------------------------------------------------
router.delete(
  "/admin/programs/:programId",
  requireAuth,
  requireRoles(["ADMIN"]),
  async (req, res) => {
    const { programId } = req.params;

    try {
      // Delete training groups first to satisfy FK constraints
      await prisma.trainingGroup.deleteMany({
        where: { programId },
      });

      await prisma.program.delete({
        where: { id: programId },
      });

      res.json({ success: true });
    } catch (err) {
      console.error("delete program error", err);
      if (err.code === "P2025") {
        return res.status(404).json({ message: "Program not found" });
      }
      res.status(500).json({ message: "Failed to delete program" });
    }
  }
);

router.post("/:programId/register", requireAuth, async (req, res) => {
  const t0 = Date.now();
  const { programId } = req.params;

  try {
    const user = req.user;

    if (!user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    if (user.role !== "CLIENT") {
      return res
        .status(403)
        .json({ message: "Only clients can register for programs" });
    }

    if (!programId || typeof programId !== "string") {
      return res.status(400).json({ message: "Invalid programId" });
    }

    await safeAudit({
      action: "PROGRAM_REGISTER_REQUESTED",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
        programId,
      },
    });

    // 1) Load the program, including capacity
    const program = await prisma.program.findUnique({
      where: { id: programId },
      select: {
        id: true,
        title: true,
        type: true,
        capacity: true,
      },
    });

    if (!program) {
      return res.status(404).json({ message: "Program not found" });
    }

    // 2) Check if user is already registered in this program
    const existingRegistration = await prisma.programRegistration.findFirst({
      where: {
        programId,
        userId: user.id,
      },
    });

    if (existingRegistration) {
      return res
        .status(400)
        .json({ message: "You are already registered for this program" });
    }

    // 3) Check capacity (if capacity is set)
    if (program.capacity != null) {
      const currentCount = await prisma.programRegistration.count({
        where: { programId },
      });

      if (currentCount >= program.capacity) {
        await safeAudit({
          action: "PROGRAM_REGISTER_FULL",
          entityType: "program",
          actorUserId: user.id,
          metadata: {
            ...baseMeta(req),
            durationMs: Date.now() - t0,
            programId: program.id,
            capacity: program.capacity,
            currentCount,
          },
        });

        return res.status(400).json({ message: "Program is full" });
      }
    }

    // 4) Create the registration row
    const registration = await prisma.programRegistration.create({
      data: {
        programId,
        userId: user.id,
      },
    });

    await safeAudit({
      action: "PROGRAM_REGISTER_SUCCESS",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        programId: program.id,
        registrationId: registration.id,
      },
    });

    return res.json({
      success: true,
      message: "Successfully registered for this program",
      programId: program.id,
      registrationId: registration.id,
    });
  } catch (err) {
    console.error("program register error", err);

    // handle unique constraint (just in case of race conditions)
    if (err.code === "P2002") {
      return res
        .status(400)
        .json({ message: "You are already registered for this program" });
    }

    await safeAudit({
      action: "PROGRAM_REGISTER_ERROR",
      entityType: "program",
      actorUserId: req.user?.id,
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      },
    });

    return res.status(500).json({ message: "Failed to register for program" });
  }
});

router.get("/me/enrolled", requireAuth, async (req, res) => {
  const t0 = Date.now();
  const user = req.user;

  try {
    await safeAudit({
      action: "PROGRAMS_ENROLLED_ME_REQUESTED",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
      },
    });

    // Pull registrations for this user + the related program / academy / ageGroup
    const registrations = await prisma.programRegistration.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        program: {
          include: {
            academy: { select: { city: true, name: true } },
            ageGroup: { select: { code: true } },
          },
        },
      },
    });

    const data = registrations
      .filter((r) => !!r.program)
      .map((r) => {
        const p = r.program;

        return {
          registrationId: r.id,
          registeredAt: r.createdAt.toISOString(),
          id: p.id,
          title: p.title,
          description: p.description,
          location: p.academy?.city ?? null,
          academyName: p.academy?.name ?? null,
          ageGroup: p.ageGroup?.code ?? null,
          type: toTitle(p.type),
          season: p.season,
          startDate: p.startDate
            ? p.startDate.toISOString().slice(0, 10)
            : null,
          endDate: p.endDate ? p.endDate.toISOString().slice(0, 10) : null,
          price: p.price?.toString() ?? null,
          currency: p.currency,
          slug: slugify(`${p.title}-${p.season ?? ""}` || p.title),
        };
      });

    await safeAudit({
      action: "PROGRAMS_ENROLLED_ME_SUCCESS",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        count: data.length,
        programIds: data.map((x) => x.id),
      },
    });

    return res.json({ success: true, data });
  } catch (err) {
    console.error("programs me/enrolled error", err);

    await safeAudit({
      action: "PROGRAMS_ENROLLED_ME_ERROR",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      },
    });

    return res
      .status(500)
      .json({ message: "Failed to load enrolled programs" });
  }
});

router.get("/me/fees", requireAuth, async (req, res) => {
  const t0 = Date.now();
  const user = req.user;

  try {
    await safeAudit({
      action: "PROGRAMS_FEES_ME_REQUESTED",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
      },
    });

    const registrations = await prisma.programRegistration.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: "desc" },
      include: {
        program: true,
      },
    });

    const items = [];
    const totalsCents = {};

    for (const r of registrations) {
      const p = r.program;
      if (!p || p.price == null) continue;

      const priceStr = p.price.toString();
      const priceNumber = Number(priceStr);
      if (!Number.isFinite(priceNumber)) continue;

      const cents = Math.round(priceNumber * 100);
      const currency = p.currency || "UNK";

      if (!totalsCents[currency]) totalsCents[currency] = 0;
      totalsCents[currency] += cents;

      items.push({
        registrationId: r.id,
        programId: p.id,
        title: p.title,
        type: toTitle(p.type),
        season: p.season,
        price: priceStr,
        currency: p.currency,
      });
    }

    const totalsByCurrency = Object.entries(totalsCents).map(
      ([currency, cents]) => ({
        currency,
        total: (cents / 100).toFixed(2),
      })
    );

    await safeAudit({
      action: "PROGRAMS_FEES_ME_SUCCESS",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        count: items.length,
        currencies: totalsByCurrency.map((t) => t.currency),
      },
    });

    return res.json({
      success: true,
      items,
      totalsByCurrency,
    });
  } catch (err) {
    console.error("programs me/fees error", err);

    await safeAudit({
      action: "PROGRAMS_FEES_ME_ERROR",
      entityType: "program",
      actorUserId: user.id,
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: err?.message || String(err),
      },
    });

    return res.status(500).json({ message: "Failed to load due fees" });
  }
});

// ─────────────────────────────────────────────
// GET /programs/:programId   (public)
// Detailed info for one program
// ─────────────────────────────────────────────
router.get("/:programId", async (req, res) => {
  const { programId } = req.params;

  if (!programId || typeof programId !== "string") {
    return res.status(400).json({ message: "Invalid programId" });
  }

  try {
    const program = await prisma.program.findUnique({
      where: { id: programId },
      include: {
        academy: {
          select: { id: true, name: true, city: true, countryCode: true },
        },
        ageGroup: {
          select: { code: true, minAge: true, maxAge: true },
        },
      },
    });

    if (!program) {
      return res.status(404).json({ message: "Program not found" });
    }

    const payload = {
      id: program.id,
      title: program.title,
      description: program.description,
      type: toTitle(program.type),
      academyId: program.academyId,
      academyName: program.academy?.name ?? null,
      location: program.academy?.city ?? null,
      countryCode: program.academy?.countryCode ?? null,
      ageGroup: program.ageGroup?.code ?? null,
      minAge: program.ageGroup?.minAge ?? null,
      maxAge: program.ageGroup?.maxAge ?? null,
      season: program.season,
      startDate: program.startDate
        ? program.startDate.toISOString().slice(0, 10)
        : null,
      endDate: program.endDate
        ? program.endDate.toISOString().slice(0, 10)
        : null,
      price: program.price?.toString() ?? null,
      currency: program.currency,
    };

    return res.json({ success: true, program: payload });
  } catch (err) {
    console.error("public get program error", err);
    return res.status(500).json({ message: "Failed to load program" });
  }
});

module.exports = router;
