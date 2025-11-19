// routes/academies.routes.js
const express = require("express");
const router = express.Router();

const prisma = require("../prismaClient"); 
const { requireAuth, requireStaff } = require("../middleware/auth");
const { validateCreateAcademy } = require("../validators/academy.validator");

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

module.exports = router;
