// Module: Adaptive Assistance | Routes mounted at /api/adaptive
const express = require('express');
const auth = require('../../middleware/auth');
const controller = require('./adaptive.controller');

const router = express.Router();

// Self (any role)
router.get('/profile', auth, controller.getMyProfile);
router.put('/profile', auth, controller.updateMyProfile);
router.post('/events', auth, controller.recordEvents);
router.get('/insights', auth, controller.getMyInsights);

// Caregiver -> linked senior
router.get('/seniors/:seniorId/profile', auth, controller.getSeniorProfile);
router.put('/seniors/:seniorId/profile', auth, controller.updateSeniorProfile);
router.get('/seniors/:seniorId/insights', auth, controller.getSeniorInsights);

// Volunteer -> seniors on active tasks
router.get('/volunteer/briefings', auth, controller.getVolunteerBriefings);

module.exports = router;
