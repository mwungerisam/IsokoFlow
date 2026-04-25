// Mock express for testing without npm install
const mockExpress = () => {
  const app = {
    use: (middleware) => {
      console.log('Middleware registered');
    },
    get: (path, handler) => {
      console.log(`GET route registered: ${path}`);
    },
    post: (path, handler) => {
      console.log(`POST route registered: ${path}`);
    },
    listen: (port, callback) => {
      console.log(`Mock server listening on port ${port}`);
      if (callback) callback();
    }
  };
  
  return app;
};

mockExpress.json = () => {
  return (req, res, next) => {
    console.log('JSON middleware applied');
    next();
  };
};

module.exports = mockExpress;
