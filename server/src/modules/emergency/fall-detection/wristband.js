const Device = require('../../../../models/Device');
const User = require('../../../shared/models/User');
const { withDeviceLock } = require('../../health/devices/device.lock');
const { createEmergencyNotification } = require('../../notifications/emergencyRouting.service');
const { createLiveFallTest, isMotionSample } = require('./live-test');
const { getUsbDetector } = require('./wristband-usb');

let wifi;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function configuredSenior() {
  return process.env.WRISTBAND_SENIOR_ID?.trim();
}

function wifiEnabled() {
  return configuredSenior() && !process.env.WRISTBAND_SERIAL_PORT?.trim();
}

function activeDevice({ deviceId, sessionId, seniorId }) {
  return Device.exists({
    deviceId,
    assignedSeniorId: seniorId,
    status: 'active',
    'activeSession.sessionId': sessionId
  });
}

async function sendWristbandSos(senior, source, message, metadata = {}) {
  const [lng, lat] = senior.location?.coordinates ?? [];
  const location = Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)
    ? { lat, lng }
    : undefined;
  const result = await createEmergencyNotification({
    type: 'EMERGENCY',
    seniorId: senior._id,
    source,
    location,
    message,
    metadata: { sensor: 'wristband', ...metadata }
  });
  if (!result.ok) throw new Error(result.msg);
  return { sent: result.notifications.length, recipients: result.recipientCount };
}

async function sendAutomaticSos() {
  if (!wifi || !await activeDevice(wifi)) throw new Error('Wristband session is no longer active');
  const senior = await User.findOne({ _id: wifi.seniorId, role: 'elder' }).select('location');
  if (!senior) throw new Error('Wristband senior account is unavailable');
  return sendWristbandSos(senior, 'motion', 'Possible fall detected by the wristband. Please check on the senior.');
}

function getWifiDetector() {
  const seniorId = configuredSenior();
  if (!wifi || wifi.seniorId !== seniorId) {
    const delivering = process.env.WRISTBAND_AUTO_ALERTS === 'true';
    wifi = {
      seniorId,
      delivering,
      detector: createLiveFallTest(undefined, delivering ? sendAutomaticSos : undefined)
    };
  }
  return wifi;
}

async function ingestWristbandMotion(req, res, next) {
  if (!wifiEnabled()) return res.sendStatus(404);
  const { deviceId, sessionId, samples, thumbBpm, thumbSpO2, thumbMeasuredAtMs } = req.body || {};
  if (typeof deviceId !== 'string' || !uuid.test(deviceId) ||
      typeof sessionId !== 'string' || !uuid.test(sessionId) ||
      !Array.isArray(samples) || samples.length < 1 || samples.length > 6 ||
      !samples.every((sample, i) => isMotionSample(sample) && (!i || sample[0] > samples[i - 1][0]))) {
    return res.status(400).json({ msg: 'Device session and 1–6 ordered motion samples are required' });
  }

  try {
    return await withDeviceLock(deviceId, async () => {
      if (!await activeDevice({ deviceId, sessionId, seniorId: configuredSenior() })) {
        return res.sendStatus(401);
      }
      const stream = getWifiDetector();
      if (stream.sessionId !== sessionId) {
        stream.detector.resetStream();
        stream.deviceId = deviceId;
        stream.sessionId = sessionId;
        stream.lastTimestamp = -1;
      }
      if (samples[0][0] <= stream.lastTimestamp) return res.sendStatus(409);
      for (const sample of samples) stream.detector.receiveSample(sample);
      stream.lastTimestamp = samples[samples.length - 1][0];
      if (thumbBpm !== undefined || thumbSpO2 !== undefined) {
        stream.detector.updatePulse(thumbBpm, thumbSpO2, thumbMeasuredAtMs);
      }
      return res.sendStatus(204);
    });
  } catch (err) {
    return next(err);
  }
}

function configuredWristband() {
  if (wifiEnabled()) return { ...getWifiDetector(), transport: 'Wi-Fi' };
  const detector = getUsbDetector();
  return detector ? { detector, delivering: false, transport: 'USB' } : null;
}

function wristbandFor(user) {
  return user.role === 'elder' && String(user._id) === configuredSenior() ? configuredWristband() : null;
}

function wristbandStatus(wristband, snapshot = wristband.detector.status()) {
  return { ...snapshot, transport: wristband.transport, delivering: wristband.delivering };
}

function getWristbandTelemetry(req, res) {
  const user = req.user;
  const seniorId = user.role === 'elder' ? user._id : user.role === 'caregiver' ? user.linkedSeniorId : null;
  if (!seniorId || (req.query.seniorId !== undefined && req.query.seniorId !== String(seniorId))) {
    return res.sendStatus(403);
  }
  res.set('Cache-Control', 'no-store');
  const wristband = String(seniorId) === configuredSenior() ? configuredWristband() : null;
  return res.json(wristband?.detector.telemetry() ?? {
    connected: false,
    acceleration: null,
    heartRate: null,
    oxygenLevel: null,
    updatedAt: null
  });
}

function getWristbandStatus(req, res) {
  res.set('Cache-Control', 'no-store');
  const wristband = wristbandFor(req.user);
  return res.json(wristband ? wristbandStatus(wristband) : { enabled: false });
}

function cancelWristbandTest(req, res) {
  const wristband = wristbandFor(req.user);
  if (!wristband) return res.sendStatus(403);
  const incidentId = req.body?.incidentId;
  if (!Number.isSafeInteger(incidentId) || incidentId < 1) {
    return res.status(400).json({ msg: 'A valid incident ID is required' });
  }
  return res.json(wristbandStatus(wristband, wristband.detector.cancel(incidentId)));
}

async function respondToWristbandCheckIn(req, res) {
  const wristband = wristbandFor(req.user);
  if (!wristband) return res.sendStatus(403);
  const { id, action } = req.body || {};
  if (typeof id !== 'string' || !uuid.test(id) || !['send', 'recheck'].includes(action)) {
    return res.status(400).json({ msg: 'A valid check-in ID and action are required' });
  }

  const sendAlert = action === 'send' ? (prompt) => sendWristbandSos(
    req.user,
    'biometric',
    'The senior requested help after a wristband check-in.',
    { checkInKind: prompt.kind }
  ) : undefined;
  const handled = await wristband.detector.respondToCheckIn(id, sendAlert);
  if (!handled) return res.status(409).json({ msg: 'This check-in is no longer active.' });
  return res.json(wristbandStatus(wristband));
}

module.exports = {
  ingestWristbandMotion, getWristbandStatus, getWristbandTelemetry, cancelWristbandTest, respondToWristbandCheckIn
};
