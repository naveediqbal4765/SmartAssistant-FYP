const express = require('express');
const auth = require('../../middleware/auth');
const { getEmergencyReplay } = require('./fall-detection/replay');
const {
  ingestWristbandMotion, getWristbandStatus, cancelWristbandTest, respondToWristbandCheckIn
} = require('./fall-detection/wristband');
const {
  triggerEmergency,
  acceptEmergency,
  getActiveEmergencies,
  getCaregiverEmergencies
} = require('./emergency.controller');
const guideController = require('./emergencyGuide.controller');

const router = express.Router();

router.post('/trigger', auth, triggerEmergency);
router.post('/accept', auth, acceptEmergency);
router.get('/active', auth, getActiveEmergencies);
router.get('/caregiver', auth, getCaregiverEmergencies);
router.get('/replay/:scenario', auth, getEmergencyReplay);
router.get('/wristband', auth, getWristbandStatus);
router.post('/wristband/cancel', auth, cancelWristbandTest);
router.post('/wristband/check-in', auth, respondToWristbandCheckIn);
router.post('/wristband/motion', ingestWristbandMotion);

// Emergency Guide (tactical checklist, context-aware protocols, proximity gating, post-incident report & feedback)
router.get('/guide/protocols', auth, guideController.getProtocols);
router.get('/guide/incidents', auth, guideController.getIncidents);
router.get('/guide/proximity', auth, guideController.getProximity);
router.patch('/guide/incidents/:id/checklist', auth, guideController.toggleChecklistStep);
router.post('/guide/incidents/:id/resolve', auth, guideController.resolveIncident);
router.post('/guide/incidents/:id/feedback', auth, guideController.submitFeedback);

module.exports = router;
