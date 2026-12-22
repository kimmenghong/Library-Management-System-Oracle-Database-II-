const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const authMiddleware = require('../middleware/auth.middleware');
const { createRateLimiter } = require('../middleware/rateLimit.middleware');

const loginRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many sign-in attempts. Please wait before trying again.',
});
function isSharedRecoveryAccountLookup(req) {
  const recoveryEmail = String(
    process.env.PASSWORD_RESET_EMAIL || process.env.EMAIL_USER || process.env.SMTP_USER || ''
  ).trim().toLowerCase();
  const identifier = String(
    req.body?.identifier || req.body?.username || req.body?.email || req.body?.usernameOrEmail || ''
  ).trim().toLowerCase();
  const accountUsername = String(req.body?.account_username || '').trim();
  return Boolean(recoveryEmail && identifier === recoveryEmail && !accountUsername);
}
const sendOtpRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 30,
  message: 'Too many OTP send attempts. Please wait before trying again.',
  skip: isSharedRecoveryAccountLookup,
});
const verifyOtpRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 10,
  message: 'Too many OTP verification attempts. Please wait before trying again.',
});
const resetPasswordRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 6,
  message: 'Too many password reset attempts. Please wait before trying again.',
});
const resetRequestRateLimit = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxAttempts: 6,
  message: 'Too many password recovery requests. Please wait before trying again.',
});

router.post('/login', loginRateLimit, authController.login);
router.post('/send-otp', sendOtpRateLimit, authController.sendStaffOtp);
router.post('/verify-otp', verifyOtpRateLimit, authController.verifyStaffOtp);
router.post('/reset-password', resetPasswordRateLimit, authController.resetStaffPassword);
router.post('/password-reset-request', resetRequestRateLimit, authController.requestPasswordReset);
router.get('/me', authMiddleware, authController.me);
router.post('/change-password', authMiddleware, authController.changePassword);

module.exports = router;
