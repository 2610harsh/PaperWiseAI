
const express = require('express');

const router = express.Router();

const {
  testGemini,
  analyzeDocuments,
} = require('../services/geminiService');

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

// Analyze extracted document text
router.post('/analyze', async (req, res) => {
  try {
    const { documents = [] } = req.body;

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

    const analysis = await analyzeDocuments(validDocuments);

    res.json({
      status: 'success',
      message: 'Document analysis completed.',
      analysis,
    });
  } catch (error) {
    console.error('Document analysis error:', error);

    res.status(500).json({
      status: 'error',
      message: error.message || 'Unable to analyze documents.',
    });
  }
});

module.exports = router;
