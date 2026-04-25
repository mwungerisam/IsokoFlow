// Complete mock test for database connection setup
const mockExpress = require('./mocks/express');
const cors = require('./mocks/cors');
const mockDotenv = require('./mocks/dotenv');
const mockMongoose = require('./mocks/mongoose');

// Load environment variables
mockDotenv.config();

const app = mockExpress();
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
    return true;
  } catch (error) {
    console.error('Database connection error:', error.message);
    process.exit(1);
  }
};

// Test the setup
async function testSetup() {
  console.log('=== Testing Database Connection Setup ===\n');
  
  // Test environment variables
  console.log('1. Environment Variables:');
  console.log(`   PORT: ${process.env.PORT}`);
  console.log(`   MONGODB_URI: ${process.env.MONGODB_URI}`);
  console.log(`   JWT_SECRET: ${process.env.JWT_SECRET ? 'Set' : 'Not set'}`);
  
  // Test database connection
  console.log('\n2. Database Connection:');
  await connectDB();
  
  // Test server setup
  console.log('\n3. Server Setup:');
  app.use(cors());
  app.use(mockExpress.json());
  
  app.get('/api/test', (req, res) => {
    res.json({ 
      message: 'API is running',
      database: 'MongoDB connected (mock)',
      status: 'healthy',
      environment: 'development'
    });
  });
  
  app.listen(PORT, () => {
    console.log(`\n4. Server Status: Running on port ${PORT}`);
    console.log(`   Test endpoint: http://localhost:${PORT}/api/test`);
    console.log('\n=== Database Connection Setup Complete ===');
  });
}

testSetup();
