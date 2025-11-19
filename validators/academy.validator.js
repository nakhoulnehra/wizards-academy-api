// validators/academy.validator.js
function validateCreateAcademy(req, res, next) {
  const errors = [];
  const {
    name,
    city,
    countryCode,
    latitude,
    longitude,
    addressLine1,
    phone,
    isActive
  } = req.body || {};

  if (!name || typeof name !== "string" || !name.trim()) errors.push("name is required");
  if (!city || typeof city !== "string" || !city.trim()) errors.push("city is required");

  if (!countryCode || typeof countryCode !== "string") {
    errors.push("countryCode (2 letters) is required");
  } else {
    const cc = countryCode.toUpperCase().trim();
    if (cc.length !== 2) errors.push("countryCode must be 2 letters");
    req.body.countryCode = cc;
  }

  if (latitude !== undefined && typeof latitude !== "number") errors.push("latitude must be a number");
  if (longitude !== undefined && typeof longitude !== "number") errors.push("longitude must be a number");
  if (typeof isActive !== "undefined" && typeof isActive !== "boolean") errors.push("isActive must be boolean");
  if (addressLine1 !== undefined && typeof addressLine1 !== "string") errors.push("addressLine1 must be string");
  if (phone !== undefined && typeof phone !== "string") errors.push("phone must be string");

  if (errors.length) return res.status(422).json({ message: "Validation error", errors });
  next();
}

function validateUpdateAcademy(req, res, next) {
  const errors = [];
  const b = req.body || {};

  const ensureType = (field, type) => {
    if (b[field] !== undefined && typeof b[field] !== type) {
      errors.push(`${field} must be ${type}`);
    }
  };

  // Strings
  ["name", "city", "addressLine1", "phone"].forEach((f) => ensureType(f, "string"));

  // countryCode -> uppercase & length 2 if provided
  if (b.countryCode !== undefined) {
    if (typeof b.countryCode !== "string") errors.push("countryCode must be string");
    else {
      const cc = b.countryCode.toUpperCase().trim();
      if (cc.length !== 2) errors.push("countryCode must be 2 letters");
      else b.countryCode = cc;
    }
  }

  // Numbers
  ["latitude", "longitude"].forEach((f) => {
    if (b[f] !== undefined && typeof b[f] !== "number") errors.push(`${f} must be number`);
  });

  // Boolean
  if (b.isActive !== undefined && typeof b.isActive !== "boolean") {
    errors.push("isActive must be boolean");
  }

  if (errors.length) return res.status(422).json({ message: "Validation error", errors });
  next();
}

module.exports = { validateCreateAcademy, validateUpdateAcademy };
