// Mock dotenv for testing
const mockDotenv = {
  config: () => {
    console.log('Mock environment variables loaded');
    // Set default environment variables
    process.env.PORT = process.env.PORT || '5000';
    process.env.MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/isokoflow';
    process.env.JWT_SECRET = process.env.JWT_SECRET || 'mock_jwt_secret_key';
  }
};

module.exports = mockDotenv;
