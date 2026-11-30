const express = require('express');
const {
  login,
  register,
  logout,
  generateGoogleAuthLink,
  generateGithubAuthLink,
  user,
  verify,
  updatePassword,
  forgotPassword,
  resetPassword,
  deleteAccount,
} = require('../controllers/authController');
const { authorizeUser, authorizeActiveUser } = require('../middlewares/authMiddleware');
const { limits } = require('../middlewares/rateLimit');
const authRouter = express.Router();

authRouter.get('/user', authorizeUser, user);
authRouter.post('/login', limits.loginByIp, limits.loginByEmail, login);
authRouter.patch('/password', authorizeActiveUser, limits.passwordChange, updatePassword);
authRouter.post('/verify', limits.verify, verify);
authRouter.post('/forgot-password', limits.forgotByIp, limits.forgotByEmail, forgotPassword);
authRouter.post('/reset-password', limits.reset, resetPassword);
authRouter.delete('/account', authorizeActiveUser, limits.deleteAccount, deleteAccount);
// Entry 1
authRouter.get('/google/login', generateGoogleAuthLink);
authRouter.get('/github/login', generateGithubAuthLink);
authRouter.post('/register', limits.register, register);
// POST only: a GET could be cached (breaking logout) and could be triggered
// by any other site (e.g. an <img> tag) to log users out.
authRouter.post('/logout', logout);

module.exports = { authRouter };
