
const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const router = express.Router();

const uploadDirectory = path.join(__dirname, '..', 'uploads');

if (!fs.existsSync(uploadDirectory)) {
  fs.mkdirSync(uploadDirectory, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, callback) => {
    callback(null, uploadDirectory);
  },

  filename: (req, file, callback) => {
    const uniqueName =
      `${Date.now()}-${Math.round(Math.random() * 1e9)}.pdf`;

    callback(null, uniqueName);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: 15 * 1024 * 1024,
  },
  fileFilter: (req, file, callback) => {
    const isPDF =
      file.mimetype === 'application/pdf' &&
      path.extname(file.originalname).toLowerCase() === '.pdf';

    if (isPDF) {
      callback(null, true);
    } else {
      callback(new Error('Only PDF files are allowed.'));
    }
  },
});

// Upload PDF
router.post('/upload', upload.single('document'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      status: 'error',
      message: 'Please select a PDF file.',
    });
  }

  const category = req.query.category;

  if (!['papers', 'syllabus'].includes(category)) {
    fs.unlink(req.file.path, error => {
      if (error) {
        console.error('Invalid upload cleanup error:', error);
      }
    });

    return res.status(400).json({
      status: 'error',
      message: 'Invalid document category.',
    });
  }

  res.status(201).json({
    status: 'success',
    message: 'PDF uploaded successfully.',
    document: {
      id: req.file.filename,
      filename: req.file.filename,
      originalName: req.file.originalname,
      size: req.file.size,
      category,
    },
  });
});

// Extract PDF text
router.get('/:filename/text', async (req, res) => {
  try {
    const filename = req.params.filename;

    if (
      path.basename(filename) !== filename ||
      !/^\d+-\d+\.pdf$/.test(filename)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid filename.',
      });
    }

    const filePath = path.join(uploadDirectory, filename);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({
        status: 'error',
        message: 'PDF not found.',
      });
    }

    const pdf = require('pdf-parse');
    const pdfBuffer = await fs.promises.readFile(filePath);
    const data = await pdf(pdfBuffer);

    if (!data.text || !data.text.trim()) {
      return res.status(422).json({
        status: 'error',
        message: 'No readable text found. OCR is required.',
      });
    }

    res.json({
      status: 'success',
      message: 'PDF text extracted successfully.',
      document: {
        filename,
        totalPages: data.numpages,
        text: data.text,
      },
    });
  } catch (error) {
    console.error('PDF extraction error:', error);

    res.status(500).json({
      status: 'error',
      message: 'Unable to extract PDF text.',
    });
  }
});

// Delete temporary PDF
router.delete('/:filename', async (req, res) => {
  try {
    const filename = req.params.filename;

    if (
      path.basename(filename) !== filename ||
      !/^\d+-\d+\.pdf$/.test(filename)
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid filename.',
      });
    }

    const filePath = path.join(uploadDirectory, filename);

    try {
      await fs.promises.unlink(filePath);
    } catch (error) {
      if (error.code === 'ENOENT') {
        return res.status(404).json({
          status: 'error',
          message: 'Temporary PDF not found or already deleted.',
        });
      }

      throw error;
    }

    return res.json({
      status: 'success',
      message: 'Temporary PDF deleted successfully.',
      filename,
    });
  } catch (error) {
    console.error('PDF deletion error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Unable to delete temporary PDF.',
    });
  }
});

module.exports = router;
