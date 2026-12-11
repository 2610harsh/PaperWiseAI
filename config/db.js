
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

  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS users_email_lower_unique
    ON users (LOWER(email));
  `);

  console.log('Users table is ready');
};

module.exports = {
  pool,
  initializeDatabase,
};
