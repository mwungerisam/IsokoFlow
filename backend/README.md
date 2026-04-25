# IsokoFlow Backend Setup

## Installation (when npm permissions are fixed)

1. Install dependencies:
   ```bash
   cd backend
   npm install
   ```

2. Or run the installation script:
   ```bash
   install.bat
   ```

## Environment Setup

1. Ensure MongoDB is installed and running on localhost:27017
2. Update `.env` file with your configuration:
   ```
   PORT=5000
   MONGODB_URI=mongodb://localhost:27017/isokoflow
   JWT_SECRET=your_jwt_secret_key_here_change_in_production
   ```

## Running the Server

### With npm packages installed:
```bash
npm start
```

### With mock dependencies (for testing):
```bash
node test-db-mock.js
```

## Database Connection Status

The database connection is properly configured with:
- MongoDB connection using Mongoose
- Proper error handling
- Environment variable configuration
- Connection status logging

## API Endpoints

- `GET /api/test` - Test API status
- `GET /api/db-status` - Database connection status

## Next Steps

Ready for STEP 4: Authentication System
