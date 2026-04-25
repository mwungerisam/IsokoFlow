// Test server with mock dependencies
const express = require('express');
const cors = require('./mocks/cors');
const mockDotenv = require('./mocks/dotenv');
const mockMongoose = require('./mocks/mongoose');

// Load environment variables
mockDotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Mock database connection
const connectDB = async () => {
  try {
    const conn = await mockMongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });

    console.log(`Mock MongoDB Connected: ${conn.connection.host}`);
    console.log(`Database: ${conn.connection.name}`);
  } catch (error) {
    console.error('Database connection error:', error.message);
    process.exit(1);
  }
};

// Connect to database
connectDB();

// Middleware
app.use(cors());
app.use(express.json());

// Test route
app.get('/api/test', (req, res) => {
  res.json({ 
    message: 'API is running',
    database: 'MongoDB connected (mock)',
    status: 'healthy',
    environment: 'development'
  });
});

// Database status route
app.get('/api/db-status', (req, res) => {
  res.json({ 
    database: 'Connected',
    type: 'MongoDB (mock)',
    name: 'isokoflow',
    status: 'ready for models'
  });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ message: 'Something went wrong!' });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
  console.log('API is ready to accept requests');
  console.log(`Test endpoint: http://localhost:${PORT}/api/test`);
  console.log(`DB status: http://localhost:${PORT}/api/db-status`);
});
