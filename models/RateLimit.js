const mongoose = require('mongoose');

// One counter per limited action and client (e.g. "login-ip:1.2.3.4").
// MongoDB deletes each document shortly after expiresAt (TTL index).
const RateLimitSchema = new mongoose.Schema({
  key: { type: String, required: true, unique: true },
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
});

module.exports = mongoose.model('rate-limits', RateLimitSchema);
