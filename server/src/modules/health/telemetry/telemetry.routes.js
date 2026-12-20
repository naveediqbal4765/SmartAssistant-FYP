const express = require('express');
const { getTelemetryStatus } = require('./telemetry.controller');
const auth = require('../../../middleware/auth');
const { getWristbandTelemetry } = require('../../emergency/fall-detection/wristband');

const router = express.Router();

router.get('/', getTelemetryStatus);
router.get('/wristband', auth, getWristbandTelemetry);

module.exports = router;
