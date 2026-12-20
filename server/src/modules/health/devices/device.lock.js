/**
 * Per-Device Asynchronous Lock
 *
 * Serializes operations on the same device while allowing operations
 * on different devices to proceed independently.
 *
 * Usage:
 *   const { withDeviceLock } = require('./device.lock');
 *
 *   const result = await withDeviceLock(deviceId, async () => {
 *     // All operations here are serialized per deviceId
 *     return await doSomething();
 *   });
 *
 * Lock entries are automatically cleaned up when no operations are
 * waiting or running, preventing unbounded memory growth.
 */

/**
 * Map of deviceId → Promise chain tail.
 * Each entry represents the last queued promise for that device.
 * Entries are deleted when the chain completes and no waiters remain.
 */
const lockChains = new Map();

/**
 * Acquire the per-device lock, execute the operation, and release.
 *
 * @param {string} deviceId - The device identifier to lock on
 * @param {Function} operation - Async function to execute under the lock
 * @returns {Promise<*>} The result of the operation
 */
const withDeviceLock = async (deviceId, operation) => {
  // Get or initialize the chain for this device
  const previousTail = lockChains.get(deviceId) || Promise.resolve();

  // Create a new promise that represents this operation's turn
  let releaseLock;
  const currentTurn = new Promise((resolve) => {
    releaseLock = resolve;
  });

  // Set this turn as the new tail BEFORE awaiting anything
  lockChains.set(deviceId, currentTurn);

  try {
    // Wait for the previous operation to complete
    await previousTail;

    // Execute the actual operation
    return await operation();
  } finally {
    // Always release the lock, even if the operation threw
    releaseLock();

    // Clean up: if this is still the tail (no one queued behind us),
    // remove the entry to prevent memory leaks
    if (lockChains.get(deviceId) === currentTurn) {
      lockChains.delete(deviceId);
    }
  }
};

module.exports = {
  withDeviceLock
};