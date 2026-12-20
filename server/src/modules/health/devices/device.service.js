const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Device = require('../../../../models/Device');
const { withDeviceLock } = require('./device.lock');

/**
 * Device Service — ESP32 Device Provisioning Business Logic
 *
 * Handles cryptographic generation, ownership validation, and device creation.
 * The plaintext device secret is returned ONLY once at provisioning time.
 */

/**
 * Generate a cryptographically secure UUID v4.
 * @returns {string} UUID string
 */
const generateDeviceId = () => {
  return crypto.randomUUID();
};

/**
 * Generate a cryptographically secure 32-byte device secret.
 * @returns {string} Hex-encoded 32-byte secret
 */
const generateDeviceSecret = () => {
  return crypto.randomBytes(32).toString('hex');
};

/**
 * Provision a new ESP32 device for an authenticated senior.
 *
 * @param {Object} user - The authenticated user from req.user
 * @returns {Object} Result object with status and body
 */
const provisionDevice = async (user) => {
  // ── Role Validation ──────────────────────────────────────────────
  if (!user || user.role !== 'elder') {
    return {
      status: 403,
      body: {
        success: false,
        msg: 'Only senior accounts can provision devices'
      }
    };
  }

  const seniorId = user._id;

  // ── Check Existing Reservation ───────────────────────────────────
  // Query for any device where this senior is in the ownershipReservationIds array.
  // This covers all statuses: provisioned, active, transferring.
  const existingDevice = await Device.findOne({
    ownershipReservationIds: seniorId
  });

  if (existingDevice) {
    return {
      status: 409,
      body: {
        success: false,
        msg: 'You already have a device provisioned. Only one device per senior is allowed.',
        existingDeviceId: existingDevice.deviceId,
        existingDeviceStatus: existingDevice.status
      }
    };
  }

  // ── Generate Credentials ─────────────────────────────────────────
  const deviceId = generateDeviceId();
  const deviceSecret = generateDeviceSecret();
  const deviceSecretHash = await bcrypt.hash(deviceSecret, 10);

  // ── Create Device Document ───────────────────────────────────────
  const device = new Device({
    deviceId,
    deviceSecretHash,
    assignedSeniorId: seniorId,
    provisionedBy: seniorId,
    ownershipReservationIds: [seniorId],
    ownershipVersion: 0,
    status: 'provisioned',
    activeSession: {
      sessionId: null,
      establishedAt: null,
      lastSequence: -1,
      lastActivityAt: null
    },
    pendingTransfer: {
      targetSeniorId: null,
      initiatedAt: null,
      expiresAt: null
    },
    ownershipHistory: [{
      action: 'provisioned',
      fromSeniorId: null,
      toSeniorId: seniorId,
      performedBy: seniorId,
      timestamp: new Date()
    }]
  });

  // ── Save with Duplicate Key Handling ─────────────────────────────
  try {
    await device.save();
  } catch (err) {
    // Handle unique index violation on ownershipReservationIds
    if (err.code === 11000) {
      // Determine which field caused the conflict
      const keyPattern = err.keyPattern || {};

      if (keyPattern.ownershipReservationIds) {
        return {
          status: 409,
          body: {
            success: false,
            msg: 'A device reservation already exists for this senior. Only one device per senior is allowed.'
          }
        };
      }

      if (keyPattern.deviceId) {
        // Extremely unlikely with UUID v4, but handle gracefully
        return {
          status: 409,
          body: {
            success: false,
            msg: 'Device ID collision. Please try again.'
          }
        };
      }

      return {
        status: 409,
        body: {
          success: false,
          msg: 'Device provisioning conflict. Please try again.'
        }
      };
    }

    // Re-throw unexpected errors
    throw err;
  }

  // ── Return Success with Plaintext Secret (ONE TIME ONLY) ─────────
  return {
    status: 201,
    body: {
      success: true,
      msg: 'Device provisioned successfully. Save the device secret securely — it will not be shown again.',
      device: {
        deviceId: device.deviceId,
        deviceSecret: deviceSecret, // Plaintext secret — returned ONLY once
        status: device.status,
        assignedSeniorId: device.assignedSeniorId,
        ownershipVersion: device.ownershipVersion,
        provisionedAt: device.createdAt
      }
    }
  };
};

/**
 * Authenticate an ESP32 device and establish a session.
 *
 * The entire find-verify-update-save sequence runs under a per-device
 * lock to prevent concurrent authentication races (e.g., two ESP32
 * requests arriving simultaneously for the same device).
 *
 * @param {Object} payload - Request body containing deviceId, deviceSecret, firmwareVersion
 * @returns {Object} Result object with status and body
 */
const authenticateDevice = async (payload) => {
  const { deviceId, deviceSecret, firmwareVersion } = payload || {};

  // ── Input Validation (outside lock — no DB access) ───────────────
  if (typeof deviceId !== 'string' || !/^[0-9a-f-]{36}$/.test(deviceId) ||
      typeof deviceSecret !== 'string' || !/^[0-9a-f]{64}$/.test(deviceSecret) ||
      (firmwareVersion !== undefined && (typeof firmwareVersion !== 'string' || firmwareVersion.length > 64))) {
    return {
      status: 400,
      body: {
        success: false,
        msg: 'Valid device credentials are required'
      }
    };
  }

  // ── All DB operations under per-device lock ──────────────────────
  return withDeviceLock(deviceId, async () => {

    // ── Find Device ────────────────────────────────────────────────
    const device = await Device.findOne({ deviceId });

    // Generic rejection — do not reveal whether device ID or secret was wrong
    const invalidCredentialsResponse = {
      status: 401,
      body: {
        success: false,
        msg: 'Invalid device credentials'
      }
    };

    if (!device) {
      return invalidCredentialsResponse;
    }

    // ── Verify Secret ──────────────────────────────────────────────
    const secretValid = await bcrypt.compare(deviceSecret, device.deviceSecretHash);

    if (!secretValid) {
      return invalidCredentialsResponse;
    }

    // ── Check Revoked Status ───────────────────────────────────────
    if (device.status === 'revoked') {
      return {
        status: 403,
        body: {
          success: false,
          msg: 'Device has been revoked'
        }
      };
    }

    // ── Check Assigned Senior ──────────────────────────────────────
    if (!device.assignedSeniorId) {
      return {
        status: 403,
        body: {
          success: false,
          msg: 'Device has no assigned owner'
        }
      };
    }

    // ── Generate New Session ───────────────────────────────────────
    // Replaces any previous session, invalidating old session IDs.
    const sessionId = crypto.randomUUID();
    const now = new Date();

    device.activeSession = {
      sessionId,
      establishedAt: now,
      lastSequence: -1,
      lastActivityAt: now
    };

    // ── Update Status ──────────────────────────────────────────────
    if (device.status === 'provisioned') {
      device.status = 'active';
    }

    // ── Update Metadata ────────────────────────────────────────────
    device.lastSeenAt = now;

    if (firmwareVersion) {
      device.firmwareVersion = firmwareVersion;
    }

    // ── Save ───────────────────────────────────────────────────────
    await device.save();

    // ── Return Session Info ────────────────────────────────────────
    return {
      status: 200,
      body: {
        success: true,
        msg: 'Device authenticated successfully',
        session: {
          sessionId: device.activeSession.sessionId,
          deviceId: device.deviceId,
          ownershipVersion: device.ownershipVersion,
          status: device.status
        }
      }
    };
  });
};

/**
 * Revoke an ESP32 device, invalidating all sessions and freeing the
 * senior's ownership reservation slot so a replacement can be provisioned.
 *
 * The entire read/check/mutation/save sequence runs under a per-device
 * lock to prevent concurrent revocation races.
 *
 * @param {string} deviceId - The UUID of the device to revoke
 * @param {Object} user - The authenticated user from req.user
 * @returns {Object} Result object with status and body
 */
const revokeDevice = async (deviceId, user) => {
  // ── Role Validation ──────────────────────────────────────────────
  if (!user || user.role !== 'elder') {
    return {
      status: 403,
      body: {
        success: false,
        msg: 'Only senior accounts can revoke devices'
      }
    };
  }

  const seniorId = user._id;

  // ── All DB operations under per-device lock ──────────────────────
  return withDeviceLock(deviceId, async () => {

    // ── Find Device ────────────────────────────────────────────────
    const device = await Device.findOne({ deviceId });

    if (!device) {
      return {
        status: 404,
        body: {
          success: false,
          msg: 'Device not found'
        }
      };
    }

    // ── Check Already Revoked ──────────────────────────────────────
    if (device.status === 'revoked') {
      return {
        status: 409,
        body: {
          success: false,
          msg: 'Device has already been revoked'
        }
      };
    }

    // ── Ownership Check ────────────────────────────────────────────
    // Only the assigned senior can revoke. A pending transfer target
    // is explicitly NOT allowed to revoke.
    if (!device.assignedSeniorId || String(device.assignedSeniorId) !== String(seniorId)) {
      return {
        status: 403,
        body: {
          success: false,
          msg: 'Only the device owner can revoke this device'
        }
      };
    }

    // ── Capture Former Owner for Audit ─────────────────────────────
    const formerSeniorId = device.assignedSeniorId;

    // ── Apply Revocation ───────────────────────────────────────────
    device.status = 'revoked';
    device.revokedAt = new Date();
    device.revokedBy = seniorId;
    device.ownershipReservationIds = [];
    device.activeSession = null;
    device.pendingTransfer = null;

    // ── Append Ownership History ───────────────────────────────────
    device.ownershipHistory.push({
      action: 'revoked',
      fromSeniorId: formerSeniorId,
      toSeniorId: null,
      performedBy: seniorId,
      timestamp: new Date()
    });

    // ── Save ───────────────────────────────────────────────────────
    await device.save();

    // ── Return Success ─────────────────────────────────────────────
    return {
      status: 200,
      body: {
        success: true,
        msg: 'Device revoked successfully',
        device: {
          deviceId: device.deviceId,
          status: device.status,
          revokedAt: device.revokedAt,
          assignedSeniorId: device.assignedSeniorId
        }
      }
    };
  });
};

module.exports = {
  provisionDevice,
  authenticateDevice,
  revokeDevice
};
