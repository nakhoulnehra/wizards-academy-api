// validators/academy.validator.js

/**
 * Validates that required fields exist and are not undefined
 * @param {Object} data - The data object to validate
 * @param {string[]} fields - Array of required field names
 * @returns {string[]} Array of error messages
 */
function requiredFields(data, fields) {
  const errors = [];
  for (const field of fields) {
    if (data[field] === undefined || data[field] === null) {
      errors.push(`${field} is required`);
    }
  }
  return errors;
}

/**
 * Validates that optional fields, if provided, are not empty strings
 * @param {Object} data - The data object to validate
 * @param {string[]} fields - Array of optional field names
 * @returns {string[]} Array of error messages
 */
function optionalFields(data, fields) {
  const errors = [];
  for (const field of fields) {
    if (data[field] !== undefined && data[field] !== null) {
      if (typeof data[field] === "string" && !data[field].trim()) {
        errors.push(`${field} cannot be empty`);
      }
    }
  }
  return errors;
}

/**
 * Validates email format
 * @param {Object} data - The data object to validate
 * @param {string} field - The field name containing the email
 * @returns {string[]} Array of error messages
 */
function emailFormat(data, field) {
  const errors = [];
  if (data[field] !== undefined && data[field] !== null) {
    const email = String(data[field]).trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (email && !emailRegex.test(email)) {
      errors.push(`${field} must be a valid email address`);
    }
  }
  return errors;
}

/**
 * Validates phone number format
 * Default: digits only
 * If country === "LB": must be exactly 8 digits
 * @param {Object} data - The data object to validate
 * @param {string} field - The field name containing the phone
 * @param {string} countryCode - Optional country code for country-specific rules
 * @returns {string[]} Array of error messages
 */
function phoneFormat(data, field, countryCode = null) {
  const errors = [];
  if (data[field] !== undefined && data[field] !== null) {
    const phone = String(data[field]).trim();
    if (phone) {
      // Remove common phone formatting characters
      const digitsOnly = phone.replace(/[\s\-\(\)\+]/g, "");

      // Check if contains only digits
      if (!/^\d+$/.test(digitsOnly)) {
        errors.push(`${field} must contain only digits`);
      } else if (countryCode === "LB" && digitsOnly.length !== 8) {
        errors.push(`${field} must be exactly 8 digits for Lebanon (LB)`);
      }
    }
  }
  return errors;
}

/**
 * Validates that a field is numeric
 * @param {Object} data - The data object to validate
 * @param {string} field - The field name to validate
 * @returns {string[]} Array of error messages
 */
function numberFormat(data, field) {
  const errors = [];
  if (data[field] !== undefined && data[field] !== null) {
    if (typeof data[field] !== "number" || isNaN(data[field])) {
      errors.push(`${field} must be a number`);
    }
  }
  return errors;
}

/**
 * Validates academy creation data
 * @param {Object} data - The request body data
 * @returns {string[]} Array of error messages
 */
function validateAcademyCreate(data) {
  const errors = [];
  const body = data || {};

  // Required fields
  errors.push(...requiredFields(body, ["name", "city", "countryCode"]));

  // Required fields must not be empty strings
  if (
    body.name !== undefined &&
    typeof body.name === "string" &&
    !body.name.trim()
  ) {
    errors.push("name cannot be empty");
  }
  if (
    body.city !== undefined &&
    typeof body.city === "string" &&
    !body.city.trim()
  ) {
    errors.push("city cannot be empty");
  }

  // countryCode validation
  if (body.countryCode !== undefined) {
    if (typeof body.countryCode !== "string") {
      errors.push("countryCode must be a string");
    } else {
      const cc = body.countryCode.toUpperCase().trim();
      if (cc.length !== 2) {
        errors.push("countryCode must be exactly 2 letters");
      } else {
        // Normalize countryCode
        body.countryCode = cc;
      }
    }
  }

  // Optional string fields (must not be empty if provided)
  errors.push(...optionalFields(body, ["addressLine1", "phone"]));

  // Phone format validation (if provided)
  if (body.phone !== undefined && body.phone !== null && body.phone !== "") {
    errors.push(...phoneFormat(body, "phone", body.countryCode));
  }

  // Numeric fields
  errors.push(...numberFormat(body, "latitude"));
  errors.push(...numberFormat(body, "longitude"));

  // Boolean field
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    errors.push("isActive must be a boolean");
  }

  return errors;
}

/**
 * Validates academy update data
 * @param {Object} data - The request body data
 * @returns {string[]} Array of error messages
 */
function validateAcademyUpdate(data) {
  const errors = [];
  const body = data || {};

  // All fields are optional in update, but if provided, must be correct type

  // String fields
  if (body.name !== undefined) {
    if (typeof body.name !== "string") {
      errors.push("name must be a string");
    } else if (!body.name.trim()) {
      errors.push("name cannot be empty");
    }
  }

  if (body.city !== undefined) {
    if (typeof body.city !== "string") {
      errors.push("city must be a string");
    } else if (!body.city.trim()) {
      errors.push("city cannot be empty");
    }
  }

  if (body.addressLine1 !== undefined) {
    if (typeof body.addressLine1 !== "string") {
      errors.push("addressLine1 must be a string");
    } else if (!body.addressLine1.trim()) {
      errors.push("addressLine1 cannot be empty");
    }
  }

  if (body.phone !== undefined) {
    if (typeof body.phone !== "string") {
      errors.push("phone must be a string");
    } else if (body.phone.trim()) {
      // Only validate format if phone is not empty
      errors.push(...phoneFormat(body, "phone", body.countryCode));
    }
  }

  // countryCode validation
  if (body.countryCode !== undefined) {
    if (typeof body.countryCode !== "string") {
      errors.push("countryCode must be a string");
    } else {
      const cc = body.countryCode.toUpperCase().trim();
      if (cc.length !== 2) {
        errors.push("countryCode must be exactly 2 letters");
      } else {
        // Normalize countryCode
        body.countryCode = cc;
      }
    }
  }

  // Numeric fields
  errors.push(...numberFormat(body, "latitude"));
  errors.push(...numberFormat(body, "longitude"));

  // Boolean field
  if (body.isActive !== undefined && typeof body.isActive !== "boolean") {
    errors.push("isActive must be a boolean");
  }

  return errors;
}

// Export middleware functions for backward compatibility (if needed)
function validateCreateAcademy(req, res, next) {
  const errors = validateAcademyCreate(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }
  next();
}

function validateUpdateAcademy(req, res, next) {
  const errors = validateAcademyUpdate(req.body);
  if (errors.length > 0) {
    return res.status(400).json({ errors });
  }
  next();
}

module.exports = {
  requiredFields,
  optionalFields,
  emailFormat,
  phoneFormat,
  numberFormat,
  validateAcademyCreate,
  validateAcademyUpdate,
  validateCreateAcademy,
  validateUpdateAcademy,
};
