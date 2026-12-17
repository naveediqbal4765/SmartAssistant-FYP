const express = require('express');
const auth = require('../../../shared/jwt/authMiddleware');
const { provisionDevice, authenticateDevice, revokeDevice } = require('./device.controller');

const router = express.Router();

/**
 * POST /api/health/devices/provision
 *
 * Provision a new ESP32 device for the authenticated senior.
 * Requires: Bearer token in Authorization header.
 * Role restriction: Only 'elder' (senior) accounts can provision devices.
 *
 * Response (201):
 * {
 *   success: true,
 *   msg: 'Device provisioned successfully...',
 *   device: {
 *     deviceId: 'uuid-string',
 *     deviceSecret: 'hex-string',  // ONLY returned once
 *     status: 'provisioned',
 *     assignedSeniorId: 'ObjectId',
 *     ownershipVersion: 0,
 *     provisionedAt: 'ISO timestamp'
 *   }
 * }
 */
router.post('/provision', auth, provisionDevice);

/**
 * POST /api/health/devices/authenticate
 *
 * Authenticate an ESP32 device and establish a session.
 * No user JWT required — this endpoint is for hardware devices.
 *
 * Request body:
 * {
 *   deviceId: string,        // Required — UUID from provisioning
 *   deviceSecret: string,    // Required — plaintext secret from provisioning
 *   firmwareVersion: string  // Optional — ESP32 firmware version
 * }
 *
 * Response (200):
 * {
 *   success: true,
 *   msg: 'Device authenticated successfully',
 *   session: {
 *     sessionId: 'uuid-string',
 *     deviceId: 'uuid-string',
 *     ownershipVersion: number,
 *     status: 'active'
 *   }
 * }
 */
router.post('/authenticate', authenticateDevice);

/**
 * POST /api/health/devices/:deviceId/revoke
 *
 * Revoke an ESP32 device, invalidating all sessions and freeing the
 * senior's ownership reservation slot so a replacement can be provisioned.
 * Requires: Bearer token in Authorization header.
 * Role restriction: Only 'elder' (senior) accounts can revoke devices.
 * Ownership restriction: Only the device's assigned senior can revoke it.
 *
 * Response (200):
 * {
 *   success: true,
 *   msg: 'Device revoked successfully',
 *   device: {
 *     deviceId: 'uuid-string',
 *     status: 'revoked',
 *     revokedAt: 'ISO timestamp',
 *     assignedSeniorId: 'ObjectId'
 *   }
 * }
 */
router.post('/:deviceId/revoke', auth, revokeDevice);

module.exports = router;
