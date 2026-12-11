
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: {
    rejectUnauthorized: false,
  },
});

pool.on('connect', () => {
  console.log('PostgreSQL connected successfully');
});

pool.on('error', error => {
  console.error('PostgreSQL pool error:', error.message);
});

const initializeDatabase = async () => {
  // USERS TABLE
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      full_name VARCHAR(150) NOT NULL,

      email VARCHAR(255) NOT NULL,

      password_hash TEXT,

      google_id VARCHAR(255) UNIQUE,

      profile_picture TEXT,

      auth_provider VARCHAR(20) NOT NULL DEFAULT 'email'
        CHECK (auth_provider IN ('email', 'google')),

      email_verified BOOLEAN DEFAULT FALSE,

      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );
  `);

  // UNIQUE EMAIL INDEX
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique
    ON users (LOWER(email));
  `);

  console.log('Users table is ready');

  // EMAIL OTP TABLE
  await pool.query(`
    CREATE TABLE IF NOT EXISTS email_otps (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      purpose VARCHAR(30) NOT NULL
        CHECK (purpose IN ('registration', 'password_reset')),

      otp_hash TEXT NOT NULL,

      expires_at TIMESTAMP NOT NULL,

      attempts INTEGER NOT NULL DEFAULT 0,

      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,

      UNIQUE (user_id, purpose)
    );
  `);

  console.log('Email OTP table is ready');

  // DAILY AI ANALYSIS USAGE TABLE
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ai_analysis_usage (
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

      usage_date DATE NOT NULL,

      successful_analyses INTEGER NOT NULL DEFAULT 0
        CHECK (successful_analyses >= 0),

      PRIMARY KEY (user_id, usage_date)
    );
  `);

  console.log('AI analysis usage table is ready');
};

module.exports = {
  pool,
  initializeDatabase,
};
