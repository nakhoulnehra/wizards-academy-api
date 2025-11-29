// validators/program.validator.js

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
 * Validates that a field is numeric
 * @param {Object} data - The data object to validate
 * @param {string} field - The field name to validate
 * @returns {string[]} Array of error messages
 */
function numberFormat(data, field) {
  const errors = [];
  if (data[field] !== undefined && data[field] !== null) {
    // For price, it might come as string or number
    const value = data[field];
    if (typeof value === "string") {
      const num = parseFloat(value);
      if (isNaN(num)) {
        errors.push(`${field} must be a valid number`);
      }
    } else if (typeof value !== "number" || isNaN(value)) {
      errors.push(`${field} must be a number`);
    }
  }
  return errors;
}

/**
 * Validates program creation data
 * @param {Object} data - The request body data
 * @returns {string[]} Array of error messages
 */
function validateProgramCreate(data) {
  const errors = [];
  const body = data || {};

  // Required fields
  errors.push(...requiredFields(body, ["title", "description", "type", "ageGroupCode", "price", "currency"]));

  // Required string fields must not be empty
  if (body.title !== undefined && typeof body.title === "string" && !body.title.trim()) {
    errors.push("title cannot be empty");
  }
  if (body.description !== undefined && typeof body.description === "string" && !body.description.trim()) {
    errors.push("description cannot be empty");
  }

  // type validation
  if (body.type !== undefined) {
    const type = String(body.type).toUpperCase().trim();
    const validTypes = ["ACADEMY", "CLINIC", "TOURNAMENT"];
    if (!validTypes.includes(type)) {
      errors.push(`type must be one of: ${validTypes.join(", ")}`);
    } else {
      // Normalize type
      body.type = type;
    }
  }

  // ageGroupCode validation
  if (body.ageGroupCode !== undefined) {
    if (typeof body.ageGroupCode !== "string" || !body.ageGroupCode.trim()) {
      errors.push("ageGroupCode must be a non-empty string");
    }
  }

  // currency validation (3-letter code)
  if (body.currency !== undefined) {
    if (typeof body.currency !== "string") {
      errors.push("currency must be a string");
    } else {
      const curr = body.currency.toUpperCase().trim();
      if (curr.length !== 3) {
        errors.push("currency must be exactly 3 letters (e.g., EUR, USD)");
      } else {
        // Normalize currency
        body.currency = curr;
      }
    }
  }

  // price validation (must be numeric)
  errors.push(...numberFormat(body, "price"));
  if (body.price !== undefined && body.price !== null) {
    const priceValue = typeof body.price === "string" ? parseFloat(body.price) : body.price;
    if (!isNaN(priceValue) && priceValue < 0) {
      errors.push("price must be greater than or equal to 0");
    }
  }

  // Optional string fields
  if (body.season !== undefined && body.season !== null) {
    if (typeof body.season !== "string") {
      errors.push("season must be a string");
    } else if (!body.season.trim()) {
      errors.push("season cannot be empty");
    }
  }

  // Date fields (optional, but must be valid dates if provided)
  if (body.startDate !== undefined && body.startDate !== null) {
    const startDate = new Date(body.startDate);
    if (isNaN(startDate.getTime())) {
      errors.push("startDate must be a valid date");
    }
  }

  if (body.endDate !== undefined && body.endDate !== null) {
    const endDate = new Date(body.endDate);
    if (isNaN(endDate.getTime())) {
      errors.push("endDate must be a valid date");
    }
  }

  // Validate date range if both are provided
  if (body.startDate && body.endDate) {
    const startDate = new Date(body.startDate);
    const endDate = new Date(body.endDate);
    if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime()) && endDate < startDate) {
      errors.push("endDate must be after or equal to startDate");
    }
  }

  return errors;
}

/**
 * Validates program update data
 * @param {Object} data - The request body data
 * @returns {string[]} Array of error messages
 */
function validateProgramUpdate(data) {
  const errors = [];
  const body = data || {};

  // All fields are optional in update, but if provided, must be correct type

  // String fields
  if (body.title !== undefined) {
    if (typeof body.title !== "string") {
      errors.push("title must be a string");
    } else if (!body.title.trim()) {
      errors.push("title cannot be empty");
    }
  }

  if (body.description !== undefined) {
    if (typeof body.description !== "string") {
      errors.push("description must be a string");
    } else if (!body.description.trim()) {
      errors.push("description cannot be empty");
    }
  }

  if (body.season !== undefined && body.season !== null) {
    if (typeof body.season !== "string") {
      errors.push("season must be a string");
    } else if (!body.season.trim()) {
      errors.push("season cannot be empty");
    }
  }

  // type validation
  if (body.type !== undefined) {
    const type = String(body.type).toUpperCase().trim();
    const validTypes = ["ACADEMY", "CLINIC", "TOURNAMENT"];
    if (!validTypes.includes(type)) {
      errors.push(`type must be one of: ${validTypes.join(", ")}`);
    } else {
      // Normalize type
      body.type = type;
    }
  }

  // ageGroupCode validation
  if (body.ageGroupCode !== undefined) {
    if (typeof body.ageGroupCode !== "string" || !body.ageGroupCode.trim()) {
      errors.push("ageGroupCode must be a non-empty string");
    }
  }

  // currency validation
  if (body.currency !== undefined) {
    if (typeof body.currency !== "string") {
      errors.push("currency must be a string");
    } else {
      const curr = body.currency.toUpperCase().trim();
      if (curr.length !== 3) {
        errors.push("currency must be exactly 3 letters (e.g., EUR, USD)");
      } else {
        // Normalize currency
        body.currency = curr;
      }
    }
  }

  // price validation
  errors.push(...numberFormat(body, "price"));
  if (body.price !== undefined && body.price !== null) {
    const priceValue = typeof body.price === "string" ? parseFloat(body.price) : body.price;
    if (!isNaN(priceValue) && priceValue < 0) {
      errors.push("price must be greater than or equal to 0");
    }
  }

  // Date fields
  if (body.startDate !== undefined && body.startDate !== null) {
    const startDate = new Date(body.startDate);
    if (isNaN(startDate.getTime())) {
      errors.push("startDate must be a valid date");
    }
  }

  if (body.endDate !== undefined && body.endDate !== null) {
    const endDate = new Date(body.endDate);
    if (isNaN(endDate.getTime())) {
      errors.push("endDate must be a valid date");
    }
  }

  // Validate date range if both are provided
  if (body.startDate && body.endDate) {
    const startDate = new Date(body.startDate);
    const endDate = new Date(body.endDate);
    if (!isNaN(startDate.getTime()) && !isNaN(endDate.getTime()) && endDate < startDate) {
      errors.push("endDate must be after or equal to startDate");
    }
  }

  return errors;
}

module.exports = {
  requiredFields,
  optionalFields,
  numberFormat,
  validateProgramCreate,
  validateProgramUpdate,
};

