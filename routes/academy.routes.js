// routes/academies.routes.js
const express = require("express");
const router = express.Router();

const prisma = require("../prismaClient");
const {
  requireAuth,
  requireStaff,
  requireRoles,
} = require("../middleware/auth");
const { validationCursor } = require("../validators/cursor");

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

// ---------------------------------------
// POST /academies  (staff-only)
// ---------------------------------------
router.post(
  "/",
  requireAuth,
  requireStaff,
  async (req, res) => {
    try {
      const errors = validationCursor("academy:create", req.body);
      if (errors.length > 0) {
        return res.status(400).json({ errors });
      }

      const {
        name,
        city,
        countryCode,
        latitude = null,
        longitude = null,
        addressLine1 = null,
        phone = null,
        isActive = true,
      } = req.body;

      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_CREATE_ATTEMPT",
        entityType: "academy",
        metadata: { ...baseMeta(req), name, city, countryCode, isActive },
      });

      const created = await prisma.academy.create({
        data: {
          name: name.trim(),
          city: city.trim(),
          countryCode,
          latitude,
          longitude,
          addressLine1,
          phone,
          isActive,
        },
      });

      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_CREATE_SUCCESS",
        entityType: "academy",
        entityId: created.id,
        metadata: { ...baseMeta(req) },
      });

      return res.status(201).json(created);
    } catch (e) {
      if (e.code === "P2002") {
        await safeAudit({
          actorUserId: req.user?.id,
          action: "ACADEMY_CREATE_CONFLICT",
          entityType: "academy",
          metadata: { ...baseMeta(req), reason: "Unique name+city" },
        });
        return res.status(409).json({
          message: "An academy with this name already exists in this city.",
        });
      }
      console.error("Create academy error:", e);
      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_CREATE_ERROR",
        entityType: "academy",
        metadata: { ...baseMeta(req), error: e?.message || String(e) },
      });
      return res.status(500).json({ message: "Failed to create academy" });
    }
  }
);

// ---------------------------------------
// GET /academies/featured   (public)
// returns up to N active academies whose next ACADEMY program is soonest
// ---------------------------------------
router.get("/featured", async (req, res) => {
  const t0 = Date.now();
  try {
    const limit = Math.max(1, Math.min(12, parseInt(req.query.limit) || 3));
    const now = new Date();

    await safeAudit({
      action: "ACADEMY_FEATURED_REQUESTED",
      entityType: "academy",
      metadata: { ...baseMeta(req), limit },
    });

    // 1) find upcoming ACADEMY programs, including their academies
    const candidates = await prisma.program.findMany({
      where: {
        type: "ACADEMY",
        startDate: { gte: now },
        academy: { isActive: true },
      },
      orderBy: [{ startDate: "asc" }, { title: "asc" }],
      take: limit * 10, // buffer to allow dedupe by academy
      include: {
        academy: {
          include: {
            _count: { select: { programs: true } },
          },
        },
      },
    });

    const seenAcademies = new Set();
    const featured = [];

    // 2) first fill with academies that have upcoming programs
    for (const pr of candidates) {
      if (!pr.academy || seenAcademies.has(pr.academyId)) continue;
      seenAcademies.add(pr.academyId);

      featured.push({
        id: pr.academy.id,
        name: pr.academy.name,
        city: pr.academy.city,
        countryCode: pr.academy.countryCode,
        latitude: pr.academy.latitude,
        longitude: pr.academy.longitude,
        addressLine1: pr.academy.addressLine1 || null,
        phone: pr.academy.phone || null,
        isActive: pr.academy.isActive,
        programCount: pr.academy._count?.programs ?? 0,
        nextProgram: {
          id: pr.id,
          title: pr.title,
          startDate: pr.startDate
            ? pr.startDate.toISOString().slice(0, 10)
            : null,
          price: pr.price?.toString() ?? null,
          currency: pr.currency,
        },
      });

      if (featured.length >= limit) break;
    }

    // 3) if we still need more, fill with other active academies (no upcoming ACADEMY program)
    if (featured.length < limit) {
      const remaining = limit - featured.length;

      const fillers = await prisma.academy.findMany({
        where: {
          isActive: true,
          id: { notIn: Array.from(seenAcademies) },
        },
        orderBy: { name: "asc" },
        take: remaining,
        include: {
          _count: { select: { programs: true } },
        },
      });

      for (const ac of fillers) {
        featured.push({
          id: ac.id,
          name: ac.name,
          city: ac.city,
          countryCode: ac.countryCode,
          latitude: ac.latitude,
          longitude: ac.longitude,
          addressLine1: ac.addressLine1 || null,
          phone: ac.phone || null,
          isActive: ac.isActive,
          programCount: ac._count?.programs ?? 0,
          nextProgram: null,
        });
      }
    }

    await safeAudit({
      action: "ACADEMY_FEATURED_SUCCESS",
      entityType: "academy",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        returned: featured.length,
        ids: featured.map((x) => x.id),
      },
    });

    res.json({ success: true, academies: featured });
  } catch (err) {
    console.error("featured academies error", err);
    await safeAudit({
      action: "ACADEMY_FEATURED_ERROR",
      entityType: "academy",
      metadata: { ...baseMeta(req), error: err?.message || String(err) },
    });
    res.status(500).json({
      message: "Failed to load featured academies",
      error: process.env.NODE_ENV === "development" ? err.message : undefined,
    });
  }
});

// ---------------------------------------
// DELETE /academies/:id  (ADMIN & SUPPORT)
// ---------------------------------------
router.delete(
  "/:id",
  requireAuth,
  requireRoles(["ADMIN", "SUPPORT"]),
  async (req, res) => {
    const { id } = req.params; // UUID string

    if (!id || typeof id !== "string") {
      return res.status(400).json({ message: "Invalid id" });
    }

    try {
      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_DELETE_ATTEMPT",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req) },
      });

      await prisma.academy.delete({ where: { id } });

      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_DELETE_SUCCESS",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req) },
      });

      return res.status(204).send();
    } catch (e) {
      if (e.code === "P2025") {
        await safeAudit({
          actorUserId: req.user?.id,
          action: "ACADEMY_DELETE_NOT_FOUND",
          entityType: "academy",
          entityId: id,
          metadata: { ...baseMeta(req) },
        });
        return res.status(404).json({ message: "Academy not found" });
      }
      if (e.code === "P2003") {
        await safeAudit({
          actorUserId: req.user?.id,
          action: "ACADEMY_DELETE_CONFLICT",
          entityType: "academy",
          entityId: id,
          metadata: {
            ...baseMeta(req),
            reason: "Related programs/training groups",
          },
        });
        return res.status(409).json({
          message:
            "Cannot delete academy because it has related programs/training groups. Deactivate it (isActive=false) instead.",
        });
      }
      console.error("Delete academy error:", e);
      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_DELETE_ERROR",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req), error: e?.message || String(e) },
      });
      return res.status(500).json({ message: "Failed to delete academy" });
    }
  }
);

// ---------------------------------------
// PATCH /academies/:id (ADMIN & SUPPORT)
// ---------------------------------------
router.patch(
  "/:id",
  requireAuth,
  requireRoles(["ADMIN", "SUPPORT"]),
  async (req, res) => {
    const { id } = req.params; // UUID string

    if (!id || typeof id !== "string") {
      return res.status(400).json({ message: "Invalid id" });
    }

    const errors = validationCursor("academy:update", req.body);
    if (errors.length > 0) {
      return res.status(400).json({ errors });
    }

    if (typeof req.body.name === "string") req.body.name = req.body.name.trim();
    if (typeof req.body.city === "string") req.body.city = req.body.city.trim();

    try {
      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_UPDATE_ATTEMPT",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req), patchKeys: Object.keys(req.body || {}) },
      });

      const updated = await prisma.academy.update({
        where: { id },
        data: req.body,
      });

      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_UPDATE_SUCCESS",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req) },
      });

      return res.json(updated);
    } catch (e) {
      if (e.code === "P2002") {
        await safeAudit({
          actorUserId: req.user?.id,
          action: "ACADEMY_UPDATE_CONFLICT",
          entityType: "academy",
          entityId: id,
          metadata: { ...baseMeta(req), reason: "Unique name+city" },
        });
        return res.status(409).json({
          message: "An academy with this name already exists in this city.",
        });
      }
      if (e.code === "P2025") {
        await safeAudit({
          actorUserId: req.user?.id,
          action: "ACADEMY_UPDATE_NOT_FOUND",
          entityType: "academy",
          entityId: id,
          metadata: { ...baseMeta(req) },
        });
        return res.status(404).json({ message: "Academy not found" });
      }
      console.error("Update academy error:", e);
      await safeAudit({
        actorUserId: req.user?.id,
        action: "ACADEMY_UPDATE_ERROR",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req), error: e?.message || String(e) },
      });
      return res.status(500).json({ message: "Failed to update academy" });
    }
  }
);

// ---------------------------------------
// FILTER HELPERS
// ---------------------------------------
const mapStatus = (s) => {
  if (!s) return undefined;
  const v = String(s).toLowerCase();
  if (v === "active") return true;
  if (v === "inactive") return false;
  return undefined;
};

const mapHasPrograms = (v) => {
  if (!v) return undefined;
  const x = String(v).toLowerCase();
  if (["yes", "true", "1"].includes(x)) return "yes";
  if (["no", "false", "0"].includes(x)) return "no";
  return undefined;
};

const sortSpec = (by, dir) => {
  const key = ["name", "city", "createdAt", "updatedAt"].includes(String(by))
    ? String(by)
    : "name";
  const order = String(dir).toLowerCase() === "desc" ? "desc" : "asc";
  return [{ [key]: order }, { name: "asc" }];
};

// ---------------------------------------
// GET /academies/filters
// ---------------------------------------
router.get("/filters", async (req, res) => {
  const t0 = Date.now();
  try {
    await safeAudit({
      action: "ACADEMY_FILTERS_REQUESTED",
      entityType: "academy",
      metadata: { ...baseMeta(req) },
    });

    const citiesRows = await prisma.academy.findMany({
      distinct: ["city"],
      select: { city: true },
      orderBy: { city: "asc" },
    });
    const countriesRows = await prisma.academy.findMany({
      distinct: ["countryCode"],
      select: { countryCode: true },
      orderBy: { countryCode: "asc" },
    });

    const cities = citiesRows.map((r) => r.city).filter(Boolean);
    const countries = countriesRows.map((r) => r.countryCode).filter(Boolean);

    await safeAudit({
      action: "ACADEMY_FILTERS_SUCCESS",
      entityType: "academy",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        citiesCount: cities.length,
        countriesCount: countries.length,
      },
    });

    res.json({
      cities,
      countries,
      status: ["Active", "Inactive"],
      hasPrograms: ["Any", "Yes", "No"],
    });
  } catch (e) {
    console.error("filters error", e);
    await safeAudit({
      action: "ACADEMY_FILTERS_ERROR",
      entityType: "academy",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: e?.message || String(e),
      },
    });
    res.status(500).json({ message: "Failed to load filters" });
  }
});

// ---------------------------------------
// GET /academies (list)
// ---------------------------------------
router.get("/", async (req, res) => {
  const t0 = Date.now();
  try {
    const {
      city,
      country,
      status,
      hasPrograms,
      q,
      page = "1",
      pageSize = "12",
      sortBy = "name",
      sortDir = "asc",
    } = req.query;

    await safeAudit({
      action: "ACADEMY_LIST_REQUESTED",
      entityType: "academy",
      metadata: {
        ...baseMeta(req),
        city: city ?? null,
        country: country ?? null,
        status: status ?? null,
        hasPrograms: hasPrograms ?? null,
        q: q ?? null,
        page: Number(page),
        pageSize: Number(pageSize),
        sortBy,
        sortDir,
      },
    });

    const isActive = mapStatus(status);
    const hp = mapHasPrograms(hasPrograms);

    const where = {
      ...(city ? { city: String(city) } : {}),
      ...(country ? { countryCode: String(country).toUpperCase() } : {}),
      ...(isActive !== undefined ? { isActive } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: String(q), mode: "insensitive" } },
              { city: { contains: String(q), mode: "insensitive" } },
            ],
          }
        : {}),
      ...(hp === "yes" ? { programs: { some: {} } } : {}),
      ...(hp === "no" ? { programs: { none: {} } } : {}),
    };

    const take = Math.max(1, Math.min(100, parseInt(pageSize)));
    const p = Math.max(1, parseInt(page));
    const skip = (p - 1) * take;

    const orderBy = sortSpec(sortBy, sortDir);

    const [total, items] = await Promise.all([
      prisma.academy.count({ where }),
      prisma.academy.findMany({
        where,
        orderBy,
        skip,
        take,
        include: {
          _count: { select: { programs: true } },
        },
      }),
    ]);

    const data = items.map((a) => ({
      id: a.id,
      name: a.name,
      city: a.city,
      countryCode: a.countryCode,
      addressLine1: a.addressLine1,
      phone: a.phone,
      isActive: a.isActive,
      programCount: a._count?.programs ?? 0,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    }));

    await safeAudit({
      action: "ACADEMY_LIST_SUCCESS",
      entityType: "academy",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        total,
        returned: data.length,
        page: p,
        pageSize: take,
      },
    });

    res.json({ page: p, pageSize: take, total, data });
  } catch (e) {
    console.error("list academies error", e);
    await safeAudit({
      action: "ACADEMY_LIST_ERROR",
      entityType: "academy",
      metadata: {
        ...baseMeta(req),
        durationMs: Date.now() - t0,
        error: e?.message || String(e),
      },
    });
    res.status(500).json({ message: "Failed to load academies" });
  }
});

// ---------------------------------------
// GET /academies/:id
// ---------------------------------------
router.get("/:id", async (req, res) => {
  const { id } = req.params; // UUID string

  if (!id || typeof id !== "string") {
    return res.status(400).json({ message: "Invalid id" });
  }

  try {
    await safeAudit({
      action: "ACADEMY_GET_REQUESTED",
      entityType: "academy",
      entityId: id,
      metadata: { ...baseMeta(req) },
    });

    const a = await prisma.academy.findUnique({
      where: { id },
      include: { _count: { select: { programs: true } } },
    });

    if (!a) {
      await safeAudit({
        action: "ACADEMY_GET_NOT_FOUND",
        entityType: "academy",
        entityId: id,
        metadata: { ...baseMeta(req) },
      });
      return res.status(404).json({ message: "Academy not found" });
    }

    await safeAudit({
      action: "ACADEMY_GET_SUCCESS",
      entityType: "academy",
      entityId: id,
      metadata: { ...baseMeta(req) },
    });

    res.json({
      id: a.id,
      name: a.name,
      city: a.city,
      countryCode: a.countryCode,
      addressLine1: a.addressLine1,
      phone: a.phone,
      latitude: a.latitude,
      longitude: a.longitude,
      isActive: a.isActive,
      programCount: a._count?.programs ?? 0,
      createdAt: a.createdAt,
      updatedAt: a.updatedAt,
    });
  } catch (e) {
    console.error("get academy error", e);
    await safeAudit({
      action: "ACADEMY_GET_ERROR",
      entityType: "academy",
      entityId: req.params?.id,
      metadata: { ...baseMeta(req), error: e?.message || String(e) },
    });
    res.status(500).json({ message: "Failed to load academy" });
  }
});

module.exports = router;
