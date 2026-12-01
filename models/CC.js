const mongoose = require('mongoose');

const CCSchema = new mongoose.Schema({
  userId: {
    type: mongoose.Types.ObjectId,
    ref: 'users-collection',
    required: true,
  },
  cardName: { type: String, required: true },
  cardholderName: { type: String, default: '' },
  bankName: {
    type: String,
    required: true,
    enum: [
      'Axis Bank',
      'ICICI Bank',
      'IDFC First Bank',
      'IndusInd Bank',
      'HDFC Bank',
      'SBI Bank',
      'Kotak Mahindra Bank',
      'CSB Bank',
      'RBL Bank',
      'HSBC Bank',
      'Bank Of Baroda',
      'Yes Bank',
    ], // extend as needed
  },
  cardVariant: {
    type: String,
    required: true,
    enum: ['Visa', 'Mastercard', 'Rupay', 'Amex', 'Diners', 'Discover', 'JCB'],
  },
  encryptedNumber: { type: String, required: true },
  annualCharges: { type: Number, required: true },
  lastFourDigits: { type: Number, required: true },
  // Optional: without an image the app shows the bank's colours.
  cardImageUrl: { type: String, default: '' },
  // Colour shown when there's no image: '' (or 'bank') = the bank's colours,
  // otherwise one of the presets in CARD_COLORS (utils/ccUtils.js).
  cardColor: { type: String, default: '' },
  // 'credit' or 'debit'. Cards saved before this field are credit cards.
  cardType: {
    type: String,
    enum: ['credit', 'debit'],
    default: 'credit',
  },
  // Credit cards only: debit cards have no bill.
  billGenDate: {
    type: Number,
    required: [function () { return this.cardType !== 'debit'; }, 'Bill generation day is required'],
    min: [1, 'min 1 only'],
    max: [28, 'max 28 only'],
  },
  // Required for credit cards; optional for debit cards (no credit limit).
  limit: {
    type: Number,
    required: [function () { return this.cardType !== 'debit'; }, 'Limit is required'],
    min: [0, 'Limit cannot be negative'],
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  orderIndex: {
    type: Number,
    required: true,
  },
});

// Enforce unique card per user based on last 4 digits
CCSchema.index({ userId: 1, lastFourDigits: 1 }, { unique: true });

const CCCollection = mongoose.model('cc-collection', CCSchema);
module.exports = CCCollection;
