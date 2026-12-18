const deviceService = require('./device.service');

/**
 * Device Controller — ESP32 Device Provisioning, Authentication & Revocation
 *
 * Thin controller that translates HTTP req/res and delegates to the service.
 */

/**
 * POST /api/health/devices/provision
 * Provision a new ESP32 device for the authenticated senior.
 */
const provisionDevice = async (req, res) => {
  try {
    const result = await deviceService.provisionDevice(req.user);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Device Provision Error:', err);
    return res.status(500).json({
      success: false,
      msg: 'Server error during device provisioning'
    });
  }
};

/**
 * POST /api/health/devices/authenticate
 * Authenticate an ESP32 device and establish a session.
 */
const authenticateDevice = async (req, res) => {
  try {
    const result = await deviceService.authenticateDevice(req.body);
    if (result.status === 200 && req.get('Accept') === 'text/plain') {
      return res.type('text/plain').send(result.body.session.sessionId);
    }
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Device Authentication Error:', err);
    return res.status(500).json({
      success: false,
      msg: 'Server error during device authentication'
    });
  }
};

/**
 * POST /api/health/devices/:deviceId/revoke
 * Revoke an ESP32 device, freeing the senior's ownership slot.
 */
const revokeDevice = async (req, res) => {
  try {
    const { deviceId } = req.params;
    const result = await deviceService.revokeDevice(deviceId, req.user);
    return res.status(result.status).json(result.body);
  } catch (err) {
    console.error('Device Revocation Error:', err);
    return res.status(500).json({
      success: false,
      msg: 'Server error during device revocation'
    });
  }
};

module.exports = {
  provisionDevice,
  authenticateDevice,
  revokeDevice
};
