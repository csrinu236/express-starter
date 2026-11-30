const express = require('express');
const {
  addCard,
  deleteCard,
  getAllCards,
} = require('../controllers/cardsController');
const { authorizeActiveUser } = require('../middlewares/authMiddleware');
const cardsRouter = express.Router();

cardsRouter.post('/addcard', authorizeActiveUser, addCard);
cardsRouter.delete('/deletecard/:cardId', authorizeActiveUser, deleteCard);
cardsRouter.get('/getall', authorizeActiveUser, getAllCards);

module.exports = { cardsRouter };
