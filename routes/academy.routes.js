// routes/academies.routes.js
const express = require("express");
const router = express.Router();

const prisma = require("../prismaClient"); 
const { requireAuth, requireStaff} = require("../middleware/auth");
const { requireRoles } = require("../middleware/auth");
const { validateCreateAcademy, validateUpdateAcademy } = require("../validators/academy.validator");

// POST /academies  (staff-only)
router.post(
  "/",
  requireAuth,
  requireStaff,
  validateCreateAcademy,
  async (req, res) => {
    try {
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

      return res.status(201).json({
        id: created.id,
        name: created.name,
        city: created.city,
        countryCode: created.countryCode,
        latitude: created.latitude,
        longitude: created.longitude,
        addressLine1: created.addressLine1,
        phone: created.phone,
        isActive: created.isActive,
      });
    } catch (e) {
      // Unique (name, city)
      if (e.code === "P2002") {
        return res.status(409).json({
          message: "An academy with this name already exists in this city.",
        });
      }
      console.error("Create academy error:", e);
      return res.status(500).json({ message: "Failed to create academy" });
    }
  }
);

// DELETE /academies/:id  (ADMIN & SUPPORT)
router.delete(
  "/:id",
  requireAuth,
  requireRoles(["ADMIN", "SUPPORT"]),
  async (req, res) => {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid id" });

    try {
      await prisma.academy.delete({ where: { id } });
      return res.status(204).send();
    } catch (e) {
      // Not found
      if (e.code === "P2025") {
        return res.status(404).json({ message: "Academy not found" });
      }
      // FK constraint: Programs/TrainingGroups exist for this Academy
      if (e.code === "P2003") {
        return res.status(409).json({
          message:
            "Cannot delete academy because it has related programs/training groups. Deactivate it (isActive=false) instead.",
        });
      }
      console.error("Delete academy error:", e);
      return res.status(500).json({ message: "Failed to delete academy" });
    }
  }
);

// PATCH /academies/:id  (ADMIN & SUPPORT)
// Partial update; supports toggling isActive for deactivate/activate
router.patch(
  "/:id",
  requireAuth,
  requireRoles(["ADMIN", "SUPPORT"]),
  validateUpdateAcademy,
  async (req, res) => {
    const id = Number(req.params.id);
    if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid id" });

    // Optional trim for name/city if present
    if (typeof req.body.name === "string") req.body.name = req.body.name.trim();
    if (typeof req.body.city === "string") req.body.city = req.body.city.trim();

    try {
      const updated = await prisma.academy.update({
        where: { id },
        data: req.body, // safe: validator normalized/checked types
      });
      return res.json(updated);
    } catch (e) {
      // Unique (name, city) collision
      if (e.code === "P2002") {
        return res.status(409).json({
          message: "An academy with this name already exists in this city.",
        });
      }
      if (e.code === "P2025") {
        return res.status(404).json({ message: "Academy not found" });
      }
      console.error("Update academy error:", e);
      return res.status(500).json({ message: "Failed to update academy" });
    }
  }
);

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
  // tie-break by name to keep stable ordering
  return [{ [key]: order }, { name: "asc" }];
};

// GET /academies/filters  -> dropdown data
router.get("/filters", async (_req, res) => {
  try {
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

    res.json({
      cities,
      countries,
      status: ["Active", "Inactive"],
      hasPrograms: ["Any", "Yes", "No"],
    });
  } catch (e) {
    console.error("filters error", e);
    res.status(500).json({ message: "Failed to load filters" });
  }
});

// GET /academies  -> list with filters + pagination + sorting
// ?city=&country=&status=Active|Inactive&hasPrograms=Yes|No&q=&page=1&pageSize=12&sortBy=name|city|createdAt|updatedAt&sortDir=asc|desc
router.get("/", async (req, res) => {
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
          _count: { select: { programs: true } }, // programCount for cards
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

    res.json({ page: p, pageSize: take, total, data });
  } catch (e) {
    console.error("list academies error", e);
    res.status(500).json({ message: "Failed to load academies" });
  }
});

// GET /academies/:id  -> details for Edit form prefill
router.get("/:id", async (req, res) => {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) return res.status(400).json({ message: "Invalid id" });
  try {
    const a = await prisma.academy.findUnique({
      where: { id },
      include: { _count: { select: { programs: true } } },
    });
    if (!a) return res.status(404).json({ message: "Academy not found" });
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
    res.status(500).json({ message: "Failed to load academy" });
  }
});

module.exports = router;
