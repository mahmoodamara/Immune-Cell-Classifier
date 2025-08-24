const express = require('express');
const router = express.Router();
const predictionController = require('../controllers/prediction.controller');

router.post('/predict', predictionController.predict);
router.get('/', predictionController.getAllPredictions);

module.exports = router;
