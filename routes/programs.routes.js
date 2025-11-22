// routes/programs.routes.js
const express = require("express");
const router = express.Router();
const prisma = require("../prismaClient");

// ─────────────────────────────────────────────
// helpers (existing)
// ─────────────────────────────────────────────
const toTitle = (s) =>
  s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s;
const mapTypeIn = (t) => {
  if (!t) return undefined;
  const v = String(t).toUpperCase();
  return ["ACADEMY", "CLINIC", "TOURNAMENT"].includes(v) ? v : undefined;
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

    const types = ["Academy", "Clinic", "Tournament"];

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
router.get("/recent", async (req, res) => {
  const t0 = Date.now();
  try {
    const limit = Math.max(1, Math.min(100, parseInt(req.query.limit) || 3));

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
router.get("/search", async (req, res) => {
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
// Optional: ?type=Academy / Clinic / Tournament
// ─────────────────────────────────────────────
router.get("/by-academy/:academyId", async (req, res) => {
  const t0 = Date.now();
  const { academyId } = req.params;
  const { type } = req.query;

  if (!academyId || typeof academyId !== "string") {
    return res.status(400).json({ message: "Invalid academyId" });
  }

  try {
    await safeAudit({
      action: "PROGRAMS_BY_ACADEMY_REQUESTED",
      entityType: "program",
      metadata: { ...baseMeta(req), academyId, type: type ?? null },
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

module.exports = router;
