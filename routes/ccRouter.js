const express = require('express');
const {
  addCard,
  deleteCard,
  getAllCards,
  addCardsBulk,
  updateCard,
} = require('../controllers/creditCardController');
const { authorizeActiveUser } = require('../middlewares/authMiddleware');
const ccRouter = express.Router();

ccRouter.post('/addcard', authorizeActiveUser, addCard);
ccRouter.patch('/updatecard/:cardId', authorizeActiveUser, updateCard);
ccRouter.delete('/deletecard/:cardId', authorizeActiveUser, deleteCard);
ccRouter.get('/getall', authorizeActiveUser, getAllCards);
ccRouter.post('/addcardsbulk', authorizeActiveUser, addCardsBulk);

module.exports = { ccRouter };
