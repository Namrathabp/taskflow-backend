const express = require('express');
const router = express.Router();
const authController = require('../controllers/auth.controller');
const authenticate = require('../middleware/auth');

router.use(authenticate);
router.get('/me', authController.getProfile);
router.patch('/me', authController.updateProfile);

module.exports = router;