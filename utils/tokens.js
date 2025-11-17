const crypto = require('crypto');

function randomToken(len = 48) {
  return crypto.randomBytes(len).toString('hex');
}

function hoursFromNow(h) {
  return new Date(Date.now() + h * 60 * 60 * 1000);
}

module.exports = { randomToken, hoursFromNow };
