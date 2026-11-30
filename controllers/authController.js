const CustomError = require('../customError.js');
const User = require('../models/User.js');
const { StatusCodes } = require('http-status-codes');
const jwt = require('jsonwebtoken');
const {
  createJwtToken,
  attachCookieToResponse,
  clearAuthCookie,
  sendEmailVerificationLink,
  sendPasswordResetLink,
} = require('../utils/index.js');
const crypto = require('crypto');
const getHtml = require('../utils/getHtml.js');

// Entry 2
const generateGoogleAuthLink = async (req, res) => {
  const rootUrl = 'https://accounts.google.com/o/oauth2/v2/auth';

  const options = {
    redirect_uri: `${process.env.GOOGLE_REDIRECT_URI}`,
    client_id: process.env.GOOGLE_CLIENT_ID,
    response_type: 'code',
    // No prompt: 'consent' / access_type: 'offline'. Those forced Google's
    // permission screen on every login to issue a refresh token this app never
    // uses. Now Google skips straight back once the user has approved once.

    scope: [
      'openid',
      'https://www.googleapis.com/auth/userinfo.profile',
      'https://www.googleapis.com/auth/userinfo.email',
    ].join(' '),
  };
  // Scopes are embedded inside access_token => the above access_token can't be used for
  // other google services because we only mentioned profile and email scope, not spreadsheets, drive.
  // so this access_token can't be used to access spreadsheets, drive, docs, etc
  // https://www.googleapis.com/auth/spreadsheets
  // https://www.googleapis.com/auth/drive.
  // https://www.googleapis.com/auth/documents

  const queryParams = new URLSearchParams(options);

  return res.redirect(`${rootUrl}?${queryParams.toString()}`);
  // will be redirected to
  // http://localhost:5000/auth/google/callback?code=4%2F0AQlEd8xMAdRKckM4rWUB-cywwazinq77ThSeeFtVKcbpJ3DrACnj78sSBcsfFd-gjDr12w&scope=email+profile+openid+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.profile+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fuserinfo.email&authuser=0&prompt=consent
  // need to extract query param code
};
const generateGithubAuthLink = async (req, res) => {
  const rootUrl = 'https://github.com/login/oauth/authorize';

  const options = {
    redirect_uri: process.env.GITHUB_REDIRECT_URI,
    client_id: process.env.GITHUB_CLIENT_ID,
    scope: ['read:user', 'user:email'].join(' '), // Scopes to get user profile and email
    allow_signup: 'true', // Allows users to sign up if they don't have a GitHub account
    response_type: 'code',
    prompt: 'consent',
  };

  const queryParams = new URLSearchParams(options);

  return res.redirect(`${rootUrl}?${queryParams.toString()}`);
  // will be redirected to
  // ttp://localhost:5000/auth/github/callback?code=01b23935b3da29fb9f15
  // need to extract query param code
};

const login = async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    throw new CustomError(
      'Please enter valid credentials',
      StatusCodes.BAD_REQUEST
    );
  }
  const user = await User.findOne({ email });
  if (!user) {
    throw new CustomError(
      'No user found with the entered mail, please register',
      StatusCodes.NOT_FOUND
    );
  }
  if (user.isDeleted) {
    throw new CustomError('This account has been deleted.', StatusCodes.FORBIDDEN);
  }

  if (!user?.emailVerified) {
    const id = crypto.randomBytes(24).toString('hex');
    const user = await User.findOneAndUpdate(
      {
        email,
      },
      { emailVerificationString: id },
      {
        new: true,
        upsert: true,
      }
    ); // this one goes to pre save hook
    await sendEmailVerificationLink({ email, id });
    throw new CustomError(
      'Email not verified, Verification link has been sent, please verify your email',
      StatusCodes.NOT_FOUND
    );
  }

  if (!user?.password) {
    throw new CustomError(
      `Login with ${user.SocialMedia}`,
      StatusCodes.BAD_REQUEST
    );
  }

  const isPwdCorrect = await user.comparePassword(password);
  if (!isPwdCorrect) {
    throw new CustomError(
      'Please enter correct password',
      StatusCodes.UNAUTHORIZED
    );
  }

  const { token, jwtPayload } = createJwtToken({ user });
  attachCookieToResponse({ token, res });
  res.status(StatusCodes.OK).json({
    msg: 'successfully logged in',
    user: jwtPayload,
  });
};

const user = async (req, res) => {
  const user = req.user;
  res.status(StatusCodes.OK).json({
    msg: 'user verified',
    user,
  });
};

const register = async (req, res) => {
  const { email, name, password } = req.body;
  const emailAlreadyExists = await User.findOne({ email });
  if (emailAlreadyExists?.isDeleted) {
    throw new CustomError('This email belongs to a deleted account.', 400);
  }
  if (emailAlreadyExists) {
    throw new CustomError('User with this Email already exists', 400);
  }
  const id = crypto.randomBytes(24).toString('hex');
  const user = await User.create({
    email,
    name,
    password,
    emailVerificationString: id,
  });
  await sendEmailVerificationLink({ email, id });

  res.status(StatusCodes.CREATED).json({
    msg: 'user registered, please verify your email to continue',
  });
};

const verify = async (req, res) => {
  const { email_token, email } = req.body;
  const user = await User.findOne({ email });
  if (!user || user?.emailVerificationString !== email_token) {
    throw new CustomError('Invalid_request', 400);
  }

  if (user?.emailVerified) {
    throw new CustomError('Email already verified', 400);
  }

  user.emailVerified = true;
  await user.save();

  res.status(StatusCodes.OK).json({
    msg: 'Email verified please login',
  });
};

// Set a password (Google-only accounts have none) or change an existing one.
// Afterwards the user can log in with email + password as well as Google.
const updatePassword = async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};

  if (
    typeof newPassword !== 'string' ||
    newPassword.length < 8 ||
    newPassword.length > 128
  ) {
    throw new CustomError(
      'New password must be 8 to 128 characters long.',
      StatusCodes.BAD_REQUEST
    );
  }

  const user = await User.findById(req.user.userId);
  if (!user) {
    throw new CustomError('User not found', StatusCodes.NOT_FOUND);
  }

  const hadPassword = Boolean(user.password);
  if (hadPassword) {
    if (typeof currentPassword !== 'string' || !currentPassword) {
      throw new CustomError(
        'Enter your current password.',
        StatusCodes.BAD_REQUEST
      );
    }
    // 400, not 401: a wrong password here must not look like "logged out".
    if (!(await user.comparePassword(currentPassword))) {
      throw new CustomError(
        'Current password is incorrect.',
        StatusCodes.BAD_REQUEST
      );
    }
    if (await user.comparePassword(newPassword)) {
      throw new CustomError(
        'New password must be different from the current one.',
        StatusCodes.BAD_REQUEST
      );
    }
  }

  user.password = newPassword; // hashed by the pre-save hook
  // Validate only the password, so an old record (e.g. a short Google name)
  // can't block the change.
  await user.save({ validateModifiedOnly: true });

  // Re-issue the login cookie so the session knows a password now exists.
  const { token, jwtPayload } = createJwtToken({ user });
  attachCookieToResponse({ token, res });
  res.status(StatusCodes.OK).json({
    msg: hadPassword
      ? 'Password changed.'
      : 'Password set. You can now also log in with your email and password.',
    user: jwtPayload,
  });
};

const RESET_TOKEN_MINUTES = 30;
const hashToken = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// Forgot password: email a one-time link. The reply is the same whether or
// not the email has an account, so it can't be used to find accounts.
const forgotPassword = async (req, res) => {
  const email = String(req.body?.email || '').trim();
  if (!email) {
    throw new CustomError('Enter your email address.', StatusCodes.BAD_REQUEST);
  }

  const user = await User.findOne({ email });
  if (user && !user.isDeleted) {
    const token = crypto.randomBytes(32).toString('hex');
    user.passwordResetTokenHash = hashToken(token); // only the hash is stored
    user.passwordResetExpires = new Date(Date.now() + RESET_TOKEN_MINUTES * 60 * 1000);
    await user.save({ validateModifiedOnly: true });
    try {
      await sendPasswordResetLink({ email: user.email, token });
    } catch (error) {
      console.error('Password reset email failed', error?.message || error);
    }
  }

  res.status(StatusCodes.OK).json({
    msg: 'If an account exists for this email, a password reset link has been sent. It expires in 30 minutes.',
  });
};

// Reset password with the emailed token (works once, expires).
const resetPassword = async (req, res) => {
  const { email, token, newPassword } = req.body || {};
  if (typeof newPassword !== 'string' || newPassword.length < 8 || newPassword.length > 128) {
    throw new CustomError('New password must be 8 to 128 characters long.', StatusCodes.BAD_REQUEST);
  }

  const invalid = () =>
    new CustomError('This reset link is invalid or has expired. Request a new one.', StatusCodes.BAD_REQUEST);
  if (typeof email !== 'string' || typeof token !== 'string' || !token) throw invalid();

  const user = await User.findOne({ email: email.trim() });
  if (!user || user.isDeleted || !user.passwordResetTokenHash || !user.passwordResetExpires) throw invalid();
  if (user.passwordResetExpires.getTime() < Date.now()) throw invalid();
  const expected = Buffer.from(user.passwordResetTokenHash, 'hex');
  const given = Buffer.from(hashToken(token), 'hex');
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) throw invalid();

  user.password = newPassword; // hashed by the pre-save hook
  user.passwordResetTokenHash = undefined; // one use only
  user.passwordResetExpires = undefined;
  user.emailVerified = true; // they proved they own the email
  await user.save({ validateModifiedOnly: true });

  res.status(StatusCodes.OK).json({ msg: 'Password reset. You can now log in with your new password.' });
};

// Delete account (soft): flag it as deleted, keep the data, log out.
const deleteAccount = async (req, res) => {
  const { password, confirm } = req.body || {};
  const user = await User.findById(req.user.userId);
  if (!user || user.isDeleted) {
    throw new CustomError('Account not found.', StatusCodes.NOT_FOUND);
  }

  if (user.password) {
    if (typeof password !== 'string' || !password) {
      throw new CustomError('Enter your password to delete your account.', StatusCodes.BAD_REQUEST);
    }
    if (!(await user.comparePassword(password))) {
      throw new CustomError('Password is incorrect.', StatusCodes.BAD_REQUEST);
    }
  } else if (confirm !== 'DELETE') {
    // Google-only accounts have no password: type DELETE to confirm.
    throw new CustomError('Type DELETE to confirm.', StatusCodes.BAD_REQUEST);
  }

  user.isDeleted = true;
  user.deletedAt = new Date();
  user.passwordResetTokenHash = undefined;
  user.passwordResetExpires = undefined;
  await user.save({ validateModifiedOnly: true });

  clearAuthCookie(res);
  res.status(StatusCodes.OK).json({ msg: 'Your account has been deleted.' });
};

const logout = async (req, res) => {
  clearAuthCookie(res);
  res.json({ message: 'logged out' });
};

module.exports = {
  login,
  logout,
  register,
  verify,
  generateGoogleAuthLink,
  generateGithubAuthLink,
  user,
  updatePassword,
  forgotPassword,
  resetPassword,
  deleteAccount,
};
