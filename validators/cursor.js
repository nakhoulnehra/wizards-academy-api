// validators/cursor.js
// Central validation dispatcher

const {
  validateAcademyCreate,
  validateAcademyUpdate,
} = require("./academy.validator");
const {
  validateProgramCreate,
  validateProgramUpdate,
} = require("./program.validator");

/**
 * Central validation dispatcher
 * Routes validation based on request type
 * @param {string} type - The validation type: "academy:create", "academy:update", "program:create", "program:update"
 * @param {Object} data - The request body data to validate
 * @returns {string[]} Array of error messages (empty if validation passes)
 */
function validationCursor(type, data) {
  switch (type) {
    case "academy:create":
      return validateAcademyCreate(data);

    case "academy:update":
      return validateAcademyUpdate(data);

    case "program:create":
      return validateProgramCreate(data);

    case "program:update":
      return validateProgramUpdate(data);

    default:
      return [`Unknown validation type: ${type}`];
  }
}

module.exports = {
  validationCursor,
};

