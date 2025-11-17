function sendEmailVerification(email, link) {
  console.log(`[EMAIL] To: ${email}\nVerify your account: ${link}`);
}
module.exports = { sendEmailVerification };
