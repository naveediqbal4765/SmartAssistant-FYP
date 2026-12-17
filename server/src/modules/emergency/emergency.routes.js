const express = require('express');
const auth = require('../../middleware/auth');
const { getEmergencyReplay } = require('./fall-detection/replay');
const { getWristbandStatus, cancelWristbandTest } = require('./fall-detection/wristband-usb');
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

module.exports = router;
