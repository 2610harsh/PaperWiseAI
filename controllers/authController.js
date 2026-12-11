
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');
const { pool } = require('../config/db');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const generateToken = user => {
  return jwt.sign(
    {
      userId: user.id,
      email: user.email,
    },
    process.env.JWT_SECRET,
    { expiresIn: '7d' }
  );
};

const formatUser = user => ({
  id: user.id,
  fullName: user.full_name,
  email: user.email,
  profilePicture: user.profile_picture,
  authProvider: user.auth_provider,
  emailVerified: user.email_verified,
  createdAt: user.created_at,
});

// EMAIL SIGNUP
const register = async (req, res) => {
  try {
    const { fullName, email, password } = req.body;

    if (!fullName?.trim() || !email?.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email and password are required.',
      });
    }

    if (fullName.trim().length > 150) {
      return res.status(400).json({
        success: false,
        message: 'Full name is too long.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

    if (!emailPattern.test(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: 'Please enter a valid email address.',
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must contain at least 8 characters.',
      });
    }

    const existingUser = await pool.query(
      'SELECT id FROM users WHERE LOWER(email) = $1',
      [normalizedEmail]
    );

    if (existingUser.rows.length > 0) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists. Please log in.',
      });
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const result = await pool.query(
      `INSERT INTO users
       (full_name, email, password_hash, auth_provider, email_verified)
       VALUES ($1, $2, $3, 'email', FALSE)
       RETURNING *`,
      [fullName.trim(), normalizedEmail, passwordHash]
    );

    const user = result.rows[0];
    const token = generateToken(user);

    return res.status(201).json({
      success: true,
      message: 'Account created successfully.',
      token,
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Register error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to create account. Please try again.',
    });
  }
};

// EMAIL LOGIN
const login = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email?.trim() || !password) {
      return res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = $1',
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const user = result.rows[0];

    if (!user.password_hash) {
      return res.status(401).json({
        success: false,
        message: 'This account uses Google sign-in. Please continue with Google.',
      });
    }

    const passwordMatches = await bcrypt.compare(
      password,
      user.password_hash
    );

    if (!passwordMatches) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: 'Login successful.',
      token,
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Login error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to log in. Please try again.',
    });
  }
};

// GOOGLE SIGN-IN
const googleLogin = async (req, res) => {
  try {
    const { idToken } = req.body;

    if (!idToken) {
      return res.status(400).json({
        success: false,
        message: 'Google ID token is required.',
      });
    }

    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(500).json({
        success: false,
        message: 'Google sign-in is not configured on the server.',
      });
    }

    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: process.env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();

    if (!payload || !payload.email || !payload.email_verified) {
      return res.status(401).json({
        success: false,
        message: 'Google account email could not be verified.',
      });
    }

    const googleId = payload.sub;
    const email = payload.email.toLowerCase();

    let result = await pool.query(
      'SELECT * FROM users WHERE google_id = $1',
      [googleId]
    );

    let user;

    if (result.rows.length > 0) {
      user = result.rows[0];
    } else {
      result = await pool.query(
        'SELECT * FROM users WHERE LOWER(email) = $1',
        [email]
      );

      if (result.rows.length > 0) {
        user = result.rows[0];

        await pool.query(
          `UPDATE users
           SET google_id = $1,
               profile_picture = COALESCE($2, profile_picture),
               email_verified = TRUE,
               updated_at = CURRENT_TIMESTAMP
           WHERE id = $3`,
          [googleId, payload.picture || null, user.id]
        );

        result = await pool.query(
          'SELECT * FROM users WHERE id = $1',
          [user.id]
        );

        user = result.rows[0];
      } else {
        result = await pool.query(
          `INSERT INTO users
           (full_name, email, google_id, profile_picture,
            auth_provider, email_verified)
           VALUES ($1, $2, $3, $4, 'google', TRUE)
           RETURNING *`,
          [
            payload.name || email.split('@')[0],
            email,
            googleId,
            payload.picture || null,
          ]
        );

        user = result.rows[0];
      }
    }

    const token = generateToken(user);

    return res.status(200).json({
      success: true,
      message: 'Google login successful.',
      token,
      user: formatUser(user),
    });
  } catch (error) {
    console.error('Google login error:', error);

    return res.status(401).json({
      success: false,
      message: 'Google sign-in failed. Please try again.',
    });
  }
};

// GET CURRENT USER
const getMe = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, full_name, email, profile_picture,
              auth_provider, email_verified, created_at
       FROM users WHERE id = $1`,
      [req.user.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'User not found.',
      });
    }

    return res.status(200).json({
      success: true,
      user: formatUser(result.rows[0]),
    });
  } catch (error) {
    console.error('Get user error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to fetch user profile.',
    });
  }
};

module.exports = {
  register,
  login,
  googleLogin,
  getMe,
};
