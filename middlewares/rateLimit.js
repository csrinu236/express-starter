const RateLimit = require('../models/RateLimit');

// Counters live in MongoDB, not memory: Netlify runs many short-lived copies
// of the function, so in-memory counters would reset with each one.

// Client IP: Netlify's header first, then the usual proxy header.
const clientIp = (req) =>
  req.headers['x-nf-client-connection-ip'] ||
  (req.headers['x-forwarded-for'] || '').split(',')[0].trim() ||
  req.ip ||
  'unknown';

const emailKey = (req) => String(req.body?.email || '').trim().toLowerCase() || null;
const userKey = (req) => req.user?.userId || null;

/**
 * rateLimit({ name, windowMinutes, max, key, message })
 * Allows `max` requests per `windowMinutes` for each value of key(req)
 * (IP, email or user). Over the limit: 429 with Retry-After.
 * key(req) returning null skips the limit (e.g. no email given).
 */
const rateLimit = ({ name, windowMinutes, max, key = clientIp, message }) => async (req, res, next) => {
  const id = key(req);
  if (!id) return next();

  const now = new Date();
  const resetAt = new Date(now.getTime() + windowMinutes * 60 * 1000);
  let counter;
  try {
    // One atomic step: count up inside the current window, or start a new one.
    counter = await RateLimit.findOneAndUpdate(
      { key: `${name}:${id}` },
      [
        {
          $set: {
            count: { $cond: [{ $gt: ['$expiresAt', now] }, { $add: ['$count', 1] }, 1] },
            expiresAt: { $cond: [{ $gt: ['$expiresAt', now] }, '$expiresAt', resetAt] },
          },
        },
      ],
      { upsert: true, new: true }
    ).lean();
  } catch (error) {
    // Don't lock everyone out because the limiter itself failed.
    console.error('Rate limit check failed', error?.message || error);
    return next();
  }

  if (counter.count > max) {
    const retryAfterSeconds = Math.max(1, Math.ceil((new Date(counter.expiresAt) - now) / 1000));
    const minutes = Math.ceil(retryAfterSeconds / 60);
    res.set('Retry-After', String(retryAfterSeconds));
    return res.status(429).json({
      msg: `${message} Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`,
    });
  }
  next();
};

const limits = {
  loginByIp: rateLimit({ name: 'login-ip', windowMinutes: 15, max: 20, message: 'Too many login attempts from this network.' }),
  loginByEmail: rateLimit({ name: 'login-email', windowMinutes: 15, max: 8, key: emailKey, message: 'Too many login attempts for this account.' }),
  register: rateLimit({ name: 'register-ip', windowMinutes: 60, max: 5, message: 'Too many sign-ups from this network.' }),
  verify: rateLimit({ name: 'verify-ip', windowMinutes: 60, max: 20, message: 'Too many verification attempts.' }),
  forgotByIp: rateLimit({ name: 'forgot-ip', windowMinutes: 60, max: 10, message: 'Too many reset requests from this network.' }),
  forgotByEmail: rateLimit({ name: 'forgot-email', windowMinutes: 60, max: 3, key: emailKey, message: 'Too many reset emails for this address.' }),
  reset: rateLimit({ name: 'reset-ip', windowMinutes: 60, max: 10, message: 'Too many password reset attempts.' }),
  passwordChange: rateLimit({ name: 'password-user', windowMinutes: 15, max: 10, key: userKey, message: 'Too many password change attempts.' }),
  deleteAccount: rateLimit({ name: 'delete-user', windowMinutes: 60, max: 5, key: userKey, message: 'Too many attempts.' }),
};

module.exports = { rateLimit, limits, clientIp };
