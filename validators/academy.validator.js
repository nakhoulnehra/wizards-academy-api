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

module.exports = { validateCreateAcademy };
