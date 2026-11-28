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
} = require('../controllers/authController');
const { authorizeUser } = require('../middlewares/authMiddleware');
const authRouter = express.Router();

authRouter.get('/user', authorizeUser, user);
authRouter.post('/login', login);
authRouter.patch('/password', authorizeUser, updatePassword);
authRouter.post('/verify', verify);
// Entry 1
authRouter.get('/google/login', generateGoogleAuthLink);
authRouter.get('/github/login', generateGithubAuthLink);
authRouter.post('/register', register);
// POST is what the app uses (never cached); GET kept for old clients.
authRouter.post('/logout', logout);
authRouter.get('/logout', logout);

module.exports = { authRouter };
