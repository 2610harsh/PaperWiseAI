
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { OAuth2Client } = require('google-auth-library');
const { pool } = require('../config/db');

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

const OTP_EXPIRY_MINUTES = 10;
const OTP_RESEND_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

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

const generateOtp = () =>
  crypto.randomInt(100000, 1000000).toString();

const hashOtp = otp =>
  crypto
    .createHmac('sha256', process.env.OTP_SECRET)
    .update(otp)
    .digest('hex');

const verifyOtpHash = (otp, storedHash) => {
  const inputHash = Buffer.from(hashOtp(otp), 'hex');
  const savedHash = Buffer.from(storedHash, 'hex');

  return (
    inputHash.length === savedHash.length &&
    crypto.timingSafeEqual(inputHash, savedHash)
  );
};

const sendOtpEmail = async (email, otp, purpose) => {
  if (
    !process.env.BREVO_API_KEY ||
    !process.env.BREVO_SENDER_EMAIL ||
    !process.env.OTP_SECRET
  ) {
    throw new Error('Email OTP configuration is incomplete.');
  }

  const isRegistration = purpose === 'registration';

  const subject = isRegistration
    ? 'Verify your PaperWiseAI account'
    : 'Reset your PaperWiseAI password';

  const heading = isRegistration
    ? 'Verify your email address'
    : 'Reset your password';

  const htmlContent = `
    <div style="font-family:Arial,sans-serif;max-width:550px;margin:auto;padding:25px;color:#222;">
      <h2 style="color:#635BFF;">PaperWiseAI</h2>
      <h3>${heading}</h3>
      <p>Your verification code is:</p>
      <div style="font-size:32px;font-weight:bold;letter-spacing:8px;padding:15px;background:#f4f4f8;text-align:center;border-radius:8px;">
        ${otp}
      </div>
      <p>This code expires in ${OTP_EXPIRY_MINUTES} minutes.</p>
      <p>If you did not request this code, you can ignore this email.</p>
      <p>Regards,<br/>PaperWiseAI Team</p>
    </div>
  `;

  const response = await fetch(
    'https://api.brevo.com/v3/smtp/email',
    {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': process.env.BREVO_API_KEY,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: {
          name: process.env.BREVO_SENDER_NAME || 'PaperWiseAI',
          email: process.env.BREVO_SENDER_EMAIL,
        },
        to: [{ email }],
        subject,
        htmlContent,
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    console.error('Brevo email error:', response.status, errorText);
    throw new Error('Unable to send verification email.');
  }
};

const issueOtp = async (userId, email, purpose) => {
  const recentOtp = await pool.query(
    `SELECT created_at
     FROM email_otps
     WHERE user_id = $1 AND purpose = $2`,
    [userId, purpose]
  );

  if (recentOtp.rows.length > 0) {
    const createdAt = new Date(recentOtp.rows[0].created_at).getTime();
    const elapsedSeconds = (Date.now() - createdAt) / 1000;

    if (elapsedSeconds < OTP_RESEND_SECONDS) {
      const remaining = Math.ceil(
        OTP_RESEND_SECONDS - elapsedSeconds
      );

      const error = new Error(
        `Please wait ${remaining} seconds before requesting another code.`
      );
      error.statusCode = 429;
      throw error;
    }
  }

  const otp = generateOtp();
  const otpHash = hashOtp(otp);

  await pool.query(
    `INSERT INTO email_otps
       (user_id, purpose, otp_hash, expires_at, attempts, created_at)
     VALUES (
       $1, $2, $3,
       CURRENT_TIMESTAMP + INTERVAL '${OTP_EXPIRY_MINUTES} minutes',
       0,
       CURRENT_TIMESTAMP
     )
     ON CONFLICT (user_id, purpose)
     DO UPDATE SET
       otp_hash = EXCLUDED.otp_hash,
       expires_at = EXCLUDED.expires_at,
       attempts = 0,
       created_at = CURRENT_TIMESTAMP`,
    [userId, purpose, otpHash]
  );

  try {
    await sendOtpEmail(email, otp, purpose);
  } catch (error) {
    await pool.query(
      'DELETE FROM email_otps WHERE user_id = $1 AND purpose = $2',
      [userId, purpose]
    );
    throw error;
  }
};

const validateStoredOtp = async (userId, purpose, otp) => {
  const result = await pool.query(
    `SELECT *
     FROM email_otps
     WHERE user_id = $1 AND purpose = $2`,
    [userId, purpose]
  );

  if (result.rows.length === 0) {
    return { valid: false, message: 'Invalid or expired verification code.' };
  }

  const record = result.rows[0];

  if (new Date(record.expires_at).getTime() <= Date.now()) {
    await pool.query(
      'DELETE FROM email_otps WHERE user_id = $1 AND purpose = $2',
      [userId, purpose]
    );

    return { valid: false, message: 'Verification code has expired. Request a new one.' };
  }

  if (record.attempts >= MAX_OTP_ATTEMPTS) {
    await pool.query(
      'DELETE FROM email_otps WHERE user_id = $1 AND purpose = $2',
      [userId, purpose]
    );

    return { valid: false, message: 'Too many incorrect attempts. Request a new code.' };
  }

  if (!verifyOtpHash(otp, record.otp_hash)) {
    const attempts = record.attempts + 1;

    await pool.query(
      `UPDATE email_otps
       SET attempts = $3
       WHERE user_id = $1 AND purpose = $2`,
      [userId, purpose, attempts]
    );

    return {
      valid: false,
      message: attempts >= MAX_OTP_ATTEMPTS
        ? 'Too many incorrect attempts. Request a new code.'
        : `Incorrect code. ${MAX_OTP_ATTEMPTS - attempts} attempts remaining.`,
    };
  }

  return { valid: true };
};

// EMAIL REGISTRATION - SEND OTP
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

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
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

    let result = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = $1',
      [normalizedEmail]
    );

    let user;

    if (result.rows.length > 0) {
      user = result.rows[0];

      if (user.email_verified) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email already exists. Please log in.',
        });
      }

      if (user.auth_provider !== 'email' || !user.password_hash) {
        return res.status(409).json({
          success: false,
          message: 'This email is already associated with another sign-in method.',
        });
      }

      const passwordMatches = await bcrypt.compare(
        password,
        user.password_hash
      );

      if (!passwordMatches) {
        return res.status(409).json({
          success: false,
          message: 'An account with this email is pending verification. Please use its original password.',
        });
      }
    } else {
      const passwordHash = await bcrypt.hash(password, 12);

      result = await pool.query(
        `INSERT INTO users
         (full_name, email, password_hash, auth_provider, email_verified)
         VALUES ($1, $2, $3, 'email', FALSE)
         RETURNING *`,
        [fullName.trim(), normalizedEmail, passwordHash]
      );

      user = result.rows[0];
    }

    await issueOtp(user.id, normalizedEmail, 'registration');

    return res.status(200).json({
      success: true,
      requiresOtp: true,
      message: 'Verification code sent to your email address.',
      email: normalizedEmail,
    });
  } catch (error) {
    console.error('Register error:', error);

    return res.status(error.statusCode || 500).json({
      success: false,
      message: error.statusCode
        ? error.message
        : 'Unable to send verification code. Please try again.',
    });
  }
};

// VERIFY REGISTRATION OTP
const verifyRegistration = async (req, res) => {
  try {
    const { email, otp } = req.body;

    if (!email?.trim() || !otp?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email and verification code are required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const result = await pool.query(
      `SELECT * FROM users
       WHERE LOWER(email) = $1 AND auth_provider = 'email'`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid registration request.',
      });
    }

    const user = result.rows[0];

    if (user.email_verified) {
      return res.status(400).json({
        success: false,
        message: 'This email is already verified. Please log in.',
      });
    }

    const verification = await validateStoredOtp(
      user.id,
      'registration',
      otp.trim()
    );

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message,
      });
    }

    const updated = await pool.query(
      `UPDATE users
       SET email_verified = TRUE,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [user.id]
    );

    await pool.query(
      'DELETE FROM email_otps WHERE user_id = $1 AND purpose = $2',
      [user.id, 'registration']
    );

    const verifiedUser = updated.rows[0];
    const token = generateToken(verifiedUser);

    return res.status(200).json({
      success: true,
      message: 'Email verified and account created successfully.',
      token,
      user: formatUser(verifiedUser),
    });
  } catch (error) {
    console.error('Registration verification error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to verify your email. Please try again.',
    });
  }
};

// EMAIL LOGIN - NO OTP REQUIRED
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

    if (!user.email_verified) {
      return res.status(403).json({
        success: false,
        code: 'EMAIL_NOT_VERIFIED',
        message: 'Please verify your email address before logging in.',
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

// FORGOT PASSWORD - SEND OTP
const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    if (!email?.trim()) {
      return res.status(400).json({
        success: false,
        message: 'Email is required.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const result = await pool.query(
      `SELECT * FROM users
       WHERE LOWER(email) = $1
       AND auth_provider = 'email'
       AND password_hash IS NOT NULL
       AND email_verified = TRUE`,
      [normalizedEmail]
    );

    if (result.rows.length > 0) {
      try {
        await issueOtp(
          result.rows[0].id,
          normalizedEmail,
          'password_reset'
        );
      } catch (error) {
        if (error.statusCode !== 429) {
          console.error('Password reset email error:', error);
        }
      }
    }

    // Same response whether the account exists or not.
    return res.status(200).json({
      success: true,
      message: 'If an eligible account exists, a password reset code has been sent.',
    });
  } catch (error) {
    console.error('Forgot password error:', error);

    return res.status(200).json({
      success: true,
      message: 'If an eligible account exists, a password reset code has been sent.',
    });
  }
};

// RESET PASSWORD - VERIFY OTP AND SAVE NEW PASSWORD
const resetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;

    if (!email?.trim() || !otp?.trim() || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'Email, verification code and new password are required.',
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must contain at least 8 characters.',
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const result = await pool.query(
      `SELECT * FROM users
       WHERE LOWER(email) = $1
       AND auth_provider = 'email'
       AND password_hash IS NOT NULL`,
      [normalizedEmail]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Invalid or expired verification code.',
      });
    }

    const user = result.rows[0];

    const verification = await validateStoredOtp(
      user.id,
      'password_reset',
      otp.trim()
    );

    if (!verification.valid) {
      return res.status(400).json({
        success: false,
        message: verification.message,
      });
    }

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await pool.query(
      `UPDATE users
       SET password_hash = $1,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [passwordHash, user.id]
    );

    await pool.query(
      'DELETE FROM email_otps WHERE user_id = $1 AND purpose = $2',
      [user.id, 'password_reset']
    );

    return res.status(200).json({
      success: true,
      message: 'Password reset successful. You can now log in.',
    });
  } catch (error) {
    console.error('Reset password error:', error);

    return res.status(500).json({
      success: false,
      message: 'Unable to reset password. Please try again.',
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
  verifyRegistration,
  login,
  forgotPassword,
  resetPassword,
  googleLogin,
  getMe,
};
