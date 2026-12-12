const express = require('express');
const router = express.Router();
const teamController = require('../controllers/team.controller');
const authenticate = require('../middleware/auth');

router.use(authenticate);
router.post('/', teamController.createTeam);
router.post('/join', teamController.joinTeam);
router.get('/', teamController.getMyTeams);
router.get('/:teamId/members', teamController.getTeamMembers);

module.exports = router;