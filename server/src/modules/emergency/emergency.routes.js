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

module.exports = router;
