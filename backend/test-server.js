// Simple test server without dependencies
const http = require('http');

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  
  if (req.url === '/api/test') {
    res.end(JSON.stringify({ message: 'API is running' }));
  } else {
    res.end(JSON.stringify({ message: 'IsokoFlow Backend Server' }));
  }
});

const PORT = 5000;
server.listen(PORT, () => {
  console.log(`Test server is running on port ${PORT}`);
  console.log('API test endpoint: http://localhost:5000/api/test');
});
