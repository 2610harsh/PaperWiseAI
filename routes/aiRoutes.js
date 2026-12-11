
const express = require('express');

const router = express.Router();

const { pool } = require('../config/db');
const authMiddleware = require('../middleware/authMiddleware');

const {
  testGemini,
  analyzeDocuments,
} = require('../services/geminiService');

const DAILY_ANALYSIS_LIMIT = 3;

// Test Gemini connection
router.get('/test', async (req, res) => {
  try {
    const response = await testGemini();

    res.json({
      status: 'success',
      message: 'Gemini connected successfully!',
      response,
    });
  } catch (error) {
    console.error('Gemini error:', error);

    res.status(500).json({
      status: 'error',
      message: error.message,
    });
  }
});

// Get logged-in user's daily AI analysis usage
router.get('/usage', authMiddleware, async (req, res) => {
  try {
    const result = await pool.query(
      `
        SELECT COALESCE(usage.successful_analyses, 0)::int AS used
        FROM (
          SELECT (NOW() AT TIME ZONE 'Asia/Kolkata')::date AS usage_date
        ) AS today
        LEFT JOIN ai_analysis_usage AS usage
          ON usage.user_id = $1
          AND usage.usage_date = today.usage_date
      `,
      [req.user.userId],
    );

    const used = Number(result.rows[0].used);

    return res.json({
      status: 'success',
      usage: {
        limit: DAILY_ANALYSIS_LIMIT,
        used,
        remaining: Math.max(0, DAILY_ANALYSIS_LIMIT - used),
      },
    });
  } catch (error) {
    console.error('Daily usage error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to fetch daily analysis usage.',
    });
  }
});

// Analyze extracted document text
router.post('/analyze', authMiddleware, async (req, res) => {
  let client;
  let transactionStarted = false;

  try {
    const userId = req.user.userId;

    const { documents = [] } = req.body;

    // Validate documents
    if (!Array.isArray(documents)) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid document list.',
      });
    }

    if (documents.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Please upload at least one document.',
      });
    }

    if (documents.length > 10) {
      return res.status(400).json({
        status: 'error',
        message: 'Maximum 10 documents allowed per analysis.',
      });
    }

    const validDocuments = [];

    for (const doc of documents) {
      if (
        !doc ||
        typeof doc.text !== 'string' ||
        !doc.text.trim() ||
        !['papers', 'syllabus'].includes(doc.category)
      ) {
        return res.status(400).json({
          status: 'error',
          message: 'A document has invalid or missing extracted text.',
        });
      }

      validDocuments.push({
        filename:
          typeof doc.name === 'string' ? doc.name : 'Study document',
        category: doc.category,
        text: doc.text.trim(),
      });
    }

    const totalCharacters = validDocuments.reduce(
      (total, doc) => total + doc.text.length,
      0,
    );

    if (totalCharacters > 120000) {
      return res.status(413).json({
        status: 'error',
        message:
          'Documents contain too much text for this analysis. Please analyze fewer or shorter PDFs.',
      });
    }

    // Start database transaction
    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    // Lock this user's quota to prevent simultaneous requests
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
      [userId],
    );

    // Get current date in Indian Standard Time
    const dateResult = await client.query(`
      SELECT (NOW() AT TIME ZONE 'Asia/Kolkata')::date AS usage_date
    `);

    const usageDate = dateResult.rows[0].usage_date;

    // Get current daily usage
    const usageResult = await client.query(
      `
        SELECT successful_analyses
        FROM ai_analysis_usage
        WHERE user_id = $1
          AND usage_date = $2
      `,
      [userId, usageDate],
    );

    const used = usageResult.rows.length
      ? usageResult.rows[0].successful_analyses
      : 0;

    // Check daily limit
    if (used >= DAILY_ANALYSIS_LIMIT) {
      await client.query('ROLLBACK');
      transactionStarted = false;

      return res.status(429).json({
        status: 'error',
        code: 'DAILY_LIMIT_REACHED',
        message:
          'You have reached your daily limit of 3 successful analyses. Please try again after midnight IST.',
        limit: DAILY_ANALYSIS_LIMIT,
        used,
        remaining: 0,
      });
    }

    // Run AI analysis
    // Failed analyses will not consume the daily quota.
    const analysis = await analyzeDocuments(validDocuments);

    // Increase usage only after successful AI analysis
    const updateResult = await client.query(
      `
        INSERT INTO ai_analysis_usage (
          user_id,
          usage_date,
          successful_analyses
        )
        VALUES ($1, $2, 1)

        ON CONFLICT (user_id, usage_date)
        DO UPDATE SET
          successful_analyses =
            ai_analysis_usage.successful_analyses + 1

        RETURNING successful_analyses
      `,
      [userId, usageDate],
    );

    const updatedCount = updateResult.rows[0].successful_analyses;

    // Commit successful analysis and usage
    await client.query('COMMIT');
    transactionStarted = false;

    return res.json({
      status: 'success',
      message: 'Document analysis completed.',
      analysis,
      usage: {
        limit: DAILY_ANALYSIS_LIMIT,
        used: updatedCount,
        remaining: DAILY_ANALYSIS_LIMIT - updatedCount,
      },
    });

  } catch (error) {
    // Rollback if anything fails
    if (client && transactionStarted) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('Transaction rollback error:', rollbackError);
      }
    }

    console.error('Document analysis error:', error);

    return res.status(500).json({
      status: 'error',
      message: error.message || 'Unable to analyze documents.',
    });

  } finally {
    if (client) {
      client.release();
    }
  }
});

module.exports = router;
