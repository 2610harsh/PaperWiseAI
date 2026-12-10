
const express = require('express');
const path = require('path');
const fs = require('fs');

const { generateStudyPDF } = require('../services/pdfService');

const router = express.Router();

router.post('/generate', async (req, res) => {
  try {
    const { analysis } = req.body;

    if (!analysis || typeof analysis !== 'object') {
      return res.status(400).json({
        status: 'error',
        message: 'Analysis data is required.',
      });
    }

    const result = await generateStudyPDF(analysis);

    res.status(200).json({
      status: 'success',
      message: 'PDF generated successfully.',
      pdf: {
        filename: result.filename,
        url: `/api/pdf/download/${result.filename}`,
      },
    });
  } catch (error) {
    console.error('PDF generation error:', error);

    res.status(500).json({
      status: 'error',
      message: 'Unable to generate PDF.',
    });
  }
});

router.get('/download/:filename', (req, res) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(__dirname, '../generated', filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({
      status: 'error',
      message: 'PDF file not found.',
    });
  }

  res.download(filePath, filename);
});

module.exports = router;
