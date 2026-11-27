const mongoose = require('mongoose');

let connectionPromise;

const connectDB = (URI) => {
  if (mongoose.connection.readyState === 1) {
    return Promise.resolve(mongoose.connection);
  }

  // Netlify may reuse this module for later invocations. Keep the in-flight
  // promise too, so concurrent requests in one function instance share a
  // single MongoDB connection attempt.
  if (!connectionPromise) {
    connectionPromise = mongoose
      .connect(URI, {
        // Give up before Netlify's 10s function limit so the request can
        // still return a clean 503 instead of being killed with a 502.
        serverSelectionTimeoutMS: 5000,
      })
      .then(() => mongoose.connection)
      .catch((error) => {
        connectionPromise = undefined;
        throw error;
      });
  }

  return connectionPromise;
};

module.exports = connectDB;
