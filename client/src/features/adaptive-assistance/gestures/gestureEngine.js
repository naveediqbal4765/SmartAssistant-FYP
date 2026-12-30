// Module: Adaptive Assistance | IMU (accelerometer + gyroscope/orientation) gesture recognizer
//
// Gestures:
//  - shake       : burst of >= 4 strong linear-acceleration spikes
//  - doubleTap   : exactly 2 short spikes ("knock knock") within ~450ms
//  - tiltLeft/Right/Forward/Back : orientation leaves the calibrated neutral pose by
//                  more than the tilt angle, held briefly; must return to neutral to re-arm.

export const isImuSupported = () => typeof window !== 'undefined'
  && ('DeviceMotionEvent' in window || 'DeviceOrientationEvent' in window);

export const needsImuPermission = () => typeof window !== 'undefined'
  && typeof window.DeviceMotionEvent?.requestPermission === 'function';

/** iOS 13+ requires an explicit user-gesture permission prompt. */
export const requestImuPermission = async () => {
  try {
    if (needsImuPermission()) {
      const motion = await window.DeviceMotionEvent.requestPermission();
      const orientation = typeof window.DeviceOrientationEvent?.requestPermission === 'function'
        ? await window.DeviceOrientationEvent.requestPermission()
        : 'granted';
      return motion === 'granted' && orientation === 'granted';
    }
    return isImuSupported();
  } catch {
    return false;
  }
};

export const thresholdsFor = (sensitivity = 3) => {
  const s = Math.min(Math.max(Number(sensitivity) || 3, 1), 5);
  return {
    spike: 15 - s * 1.5,        // m/s^2 linear accel to count as a spike (13.5 .. 7.5)
    shakePeak: 24 - s * 2.5,    // at least one spike in a shake must exceed this (21.5 .. 11.5)
    tiltAngle: 42 - s * 4,      // degrees away from neutral (38 .. 22)
    holdMs: 260,
    cooldownMs: 1400
  };
};

const SPIKE_GAP_MS = 110;
const BURST_GAP_MS = 450;

export const createGestureRecognizer = ({ sensitivity = 3, onGesture, onReading } = {}) => {
  let config = thresholdsFor(sensitivity);
  let running = false;
  let lastGestureAt = 0;

  // Motion state
  let gravity = { x: 0, y: 0, z: 0 };
  let spikes = [];
  let burstTimer = null;
  let lastSpikeAt = 0;

  // Orientation state
  let baseline = null;
  let latestOrientation = null;
  let tiltCandidate = null;
  let tiltArmed = true;

  const emit = (gesture, meta = {}) => {
    const now = Date.now();
    if (now - lastGestureAt < config.cooldownMs) return;
    lastGestureAt = now;
    onGesture?.(gesture, meta);
  };

  const evaluateBurst = () => {
    burstTimer = null;
    const burst = spikes;
    spikes = [];
    if (!burst.length) return;
    const peak = Math.max(...burst.map((spike) => spike.magnitude));
    if (burst.length >= 4 && peak >= config.shakePeak) {
      emit('shake', { spikes: burst.length, peak });
    } else if (burst.length === 2 && burst[1].at - burst[0].at <= BURST_GAP_MS) {
      emit('doubleTap', { peak });
    }
  };

  const handleMotion = (event) => {
    let linear = event.acceleration;
    if (!linear || linear.x === null) {
      // High-pass filter accelerationIncludingGravity when pure linear accel is unavailable.
      const raw = event.accelerationIncludingGravity;
      if (!raw || raw.x === null) return;
      const alpha = 0.8;
      gravity = {
        x: alpha * gravity.x + (1 - alpha) * raw.x,
        y: alpha * gravity.y + (1 - alpha) * raw.y,
        z: alpha * gravity.z + (1 - alpha) * raw.z
      };
      linear = { x: raw.x - gravity.x, y: raw.y - gravity.y, z: raw.z - gravity.z };
    }

    const magnitude = Math.sqrt((linear.x || 0) ** 2 + (linear.y || 0) ** 2 + (linear.z || 0) ** 2);
    onReading?.({ type: 'motion', magnitude, x: linear.x || 0, y: linear.y || 0, z: linear.z || 0 });

    const now = Date.now();
    if (magnitude >= config.spike && now - lastSpikeAt >= SPIKE_GAP_MS) {
      lastSpikeAt = now;
      spikes.push({ at: now, magnitude });
      if (burstTimer) window.clearTimeout(burstTimer);
      burstTimer = window.setTimeout(evaluateBurst, BURST_GAP_MS);
    }
  };

  const handleOrientation = (event) => {
    if (event.beta === null || event.gamma === null) return;
    latestOrientation = { beta: event.beta, gamma: event.gamma };
    if (!baseline) baseline = { ...latestOrientation };

    const dBeta = latestOrientation.beta - baseline.beta;
    const dGamma = latestOrientation.gamma - baseline.gamma;
    onReading?.({ type: 'orientation', beta: event.beta, gamma: event.gamma, dBeta, dGamma });

    const angle = config.tiltAngle;
    const neutral = Math.abs(dBeta) < angle * 0.4 && Math.abs(dGamma) < angle * 0.4;
    if (neutral) {
      tiltArmed = true;
      tiltCandidate = null;
      return;
    }
    if (!tiltArmed) return;

    let direction = null;
    if (Math.abs(dGamma) >= angle && Math.abs(dGamma) > Math.abs(dBeta)) {
      direction = dGamma < 0 ? 'tiltLeft' : 'tiltRight';
    } else if (Math.abs(dBeta) >= angle) {
      direction = dBeta > 0 ? 'tiltBack' : 'tiltForward';
    }

    const now = Date.now();
    if (!direction) {
      tiltCandidate = null;
      return;
    }
    if (!tiltCandidate || tiltCandidate.direction !== direction) {
      tiltCandidate = { direction, since: now };
      return;
    }
    if (now - tiltCandidate.since >= config.holdMs) {
      tiltArmed = false;
      tiltCandidate = null;
      emit(direction, { dBeta, dGamma });
    }
  };

  return {
    start() {
      if (running) return;
      running = true;
      window.addEventListener('devicemotion', handleMotion);
      window.addEventListener('deviceorientation', handleOrientation);
    },
    stop() {
      running = false;
      window.removeEventListener('devicemotion', handleMotion);
      window.removeEventListener('deviceorientation', handleOrientation);
      if (burstTimer) window.clearTimeout(burstTimer);
      burstTimer = null;
      spikes = [];
    },
    calibrate() {
      baseline = latestOrientation ? { ...latestOrientation } : null;
      tiltArmed = true;
      tiltCandidate = null;
      return baseline;
    },
    setSensitivity(next) {
      config = thresholdsFor(next);
    },
    isRunning: () => running
  };
};
