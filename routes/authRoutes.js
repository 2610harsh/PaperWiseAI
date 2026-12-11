
const express = require('express');

const {
  register,
  verifyRegistration,
  login,
  forgotPassword,
  resetPassword,
  googleLogin,
  getMe,
} = require('../controllers/authController');

const authMiddleware = require('../middleware/authMiddleware');

const router = express.Router();

// Email registration and verification
router.post('/register', register);
router.post('/verify-registration', verifyRegistration);

// Email login (password only)
router.post('/login', login);

// Forgot and reset password
router.post('/forgot-password', forgotPassword);
router.post('/reset-password', resetPassword);

// Google login
router.post('/google', googleLogin);

// Current user
router.get('/me', authMiddleware, getMe);

module.exports = router;
