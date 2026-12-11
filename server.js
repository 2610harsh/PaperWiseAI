
const express = require('express');
const cors = require('cors');
const ngrok = require("@ngrok/ngrok");
require('dotenv').config();
const documentRoutes = require('./routes/documentRoutes');
const aiRoutes = require('./routes/aiRoutes');
const pdfRoutes = require('./routes/pdfRoutes');
const authRoutes = require('./routes/authRoutes');
const { initializeDatabase } = require('./config/db');
const app = express();

app.use(cors({
    origin:"*"
}));
app.use(express.json());

app.get('/', (req, res) => {
  res.status(200).json({
    message: 'PaperWise AI Backend is running!',
  });
});

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'success',
    message: 'Server is healthy',
  });
});
app.use('/api/documents', documentRoutes);
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await initializeDatabase();

    app.listen(PORT, () => {
      console.log(`Server is running on PORT ${PORT}`);
    });
  } catch (error) {
    console.error('Database initialization failed:', error);
    process.exit(1);
  }
};

startServer();

app.use('/api/ai', aiRoutes);
app.use('/api/pdf', pdfRoutes);
app.use('/api/auth', authRoutes);
