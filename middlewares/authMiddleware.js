const { StatusCodes } = require('http-status-codes');
const CustomError = require('../customError');
const { verifyToken } = require('../utils');
const User = require('../models/User');

const authorizeUser = (req, res, next) => {
  // console.log(req.signedCookies);
  // const { token } = req.signedCookies;
  const { token } = req.cookies;
  // // console.log({ token });
  if (!token) {
    throw new CustomError(
      'Please login, no token came with the request',
      StatusCodes.UNAUTHORIZED
    );
  }
  try {
    const isTokenValid = verifyToken({ token });
    // // console.log({ isTokenValid });
    const { userId, picture, name, hasPassword } = isTokenValid;
    // role === 'admin' check is done in authorizeAdmin middleware
    // so that this middleware can be used for single user specific routes
    // if (role !== 'admin') {
    //   throw new CustomError(
    //     'Only admins can access this route',
    //     StatusCodes.UNAUTHORIZED
    //   );
    // }
    // passing data to next middleware from decrypting token for example to get data associated with Id
    req.user = { userId, name, picture, hasPassword };
    next();
  } catch (error) {
    throw new CustomError(
      'You are not authorized to access this route',
      StatusCodes.UNAUTHORIZED
    );
  }
};

const authorizeAdmin = (...roles) => {
  return (req, res, next) => {
    const { role, userId, name } = req.user;
    if (!roles.includes(role)) {
      throw new CustomError('Only admins', StatusCodes.FORBIDDEN);
    }
    next();
  };
};

// Login cookies (JWTs) don't touch the database, so a deleted account would
// still reach its data from another device until its cookie expired. This
// one indexed lookup blocks that on the routes that serve data.
const rejectDeletedUser = async (req, res, next) => {
  const deleted = await User.exists({ _id: req.user.userId, isDeleted: true });
  if (deleted) {
    throw new CustomError('This account has been deleted.', StatusCodes.UNAUTHORIZED);
  }
  next();
};

// Logged in AND the account isn't deleted.
const authorizeActiveUser = [authorizeUser, rejectDeletedUser];

module.exports = { authorizeUser, authorizeActiveUser, authorizeAdmin };
