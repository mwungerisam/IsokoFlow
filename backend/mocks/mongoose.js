// Mock mongoose for testing without npm install
const mockMongoose = {
  connect: async (uri, options) => {
    console.log(`Mock MongoDB connection to: ${uri}`);
    return {
      connection: {
        host: 'localhost',
        name: 'isokoflow'
      }
    };
  },
  Schema: class Schema {
    constructor(schema) {
      this.schema = schema;
    }
  },
  model: (name, schema) => {
    console.log(`Mock model created: ${name}`);
    return class MockModel {};
  }
};

module.exports = mockMongoose;
