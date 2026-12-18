const { performance } = require('node:perf_hooks');
const model = require('./fall-model.json');
const { createFallPredictor } = require('./predict');
const { createSafetyCheck, isStill, MAX_SAMPLE_GAP_MS, COUNTDOWN_MS } = require('./safety-check');
const { createBiometricCheck } = require('./biometric-check');

const predict = createFallPredictor(model);
const STALE_AFTER_MS = 1000;
const TELEMETRY_STALE_AFTER_MS = 3000;
const CHECK_IN_REST_MS = 1000;
const INCONCLUSIVE_FALL_CONTEXT_MS = 5000;

function isMotionSample(sample) {
  return Array.isArray(sample) && sample.length === 7 &&
    Number.isSafeInteger(sample[0]) && sample[0] >= 0 && sample.every(Number.isFinite);
}

function createLiveFallTest(now = () => performance.now(), deliverAlert) {
  const biometric = createBiometricCheck();
  let check = createSafetyCheck(predict, model);
  let lastSample;
  let checking = false;
  let incidentNumber = 0;
  let pending;
  let sending = false;
  let lastResult = null;
  let waitForMovement = false;
  let thumbPulse;
  let latestMotion;
  let restingSince;
  let inconclusiveFallAt;

  function resetCheck() {
    check = createSafetyCheck(predict, model);
    lastSample = undefined;
    checking = false;
    restingSince = undefined;
    biometric.resetReadings();
  }

  function resetStream() {
    resetCheck();
    thumbPulse = undefined;
    latestMotion = undefined;
    inconclusiveFallAt = undefined;
    biometric.reset();
  }

  function update(at) {
    if (lastSample && at - lastSample.receivedAt > STALE_AFTER_MS) resetCheck();
    if (pending && at >= pending.deadline) {
      const { timer } = pending;
      pending = undefined;
      clearTimeout(timer);
      lastResult = 'test-alert';
      if (deliverAlert) {
        sending = true;
        lastResult = 'sending';
        Promise.resolve().then(deliverAlert).then(({ sent, recipients }) => {
          lastResult = sent ? 'alert-sent' : recipients ? 'alert-failed' : 'no-recipients';
        }).catch((error) => {
          console.error('[Wristband] Automatic emergency failed:', error.message);
          lastResult = 'alert-failed';
        }).finally(() => { sending = false; });
      }
    }
  }

  function receiveLine(line) {
    const pulse = /^Thumb pulse: (\d+(?:\.\d+)?) BPM(?: \| SpO2: (\d+)%)?(?: \| t: (\d+))?\r?$/.exec(line);
    if (pulse) updatePulse(Number(pulse[1]), Number(pulse[2]), Number(pulse[3]));
    if (!line.startsWith('[') || line.length > 200) return;
    let sample;
    try {
      sample = JSON.parse(line);
    } catch {
      return;
    }
    receiveSample(sample);
  }

  function updatePulse(bpm, oxygen, measuredAt) {
    const receivedAt = now();
    const heartRate = Number.isFinite(bpm) && bpm > 0 && bpm <= 255 ? bpm : null;
    const oxygenLevel = heartRate !== null && Number.isInteger(oxygen) && oxygen > 0 && oxygen <= 100
      ? oxygen
      : null;
    thumbPulse = heartRate === null ? undefined : { heartRate, oxygenLevel, receivedAt, updatedAt: Date.now() };

    if (pending || sending || !Number.isSafeInteger(measuredAt) || measuredAt <= 0 || !lastSample) return;
    const measurementAge = lastSample.timestampMs - measuredAt;
    // USB may report a thumb reading just before the next motion sample.
    if (measurementAge < -MAX_SAMPLE_GAP_MS || measurementAge > 1500) return;
    const resting = restingSince !== undefined &&
      measuredAt - restingSince >= CHECK_IN_REST_MS && receivedAt - lastSample.receivedAt <= STALE_AFTER_MS;
    biometric.record({ measuredAt, receivedAt, heartRate, oxygenLevel, resting });
  }

  function receiveSample(sample) {
    if (!isMotionSample(sample)) return;
    const [timestampMs, ...axes] = sample;

    const receivedAt = now();
    update(receivedAt);
    if (timestampMs === lastSample?.timestampMs) return;
    if (lastSample && timestampMs < lastSample.timestampMs) resetStream();

    const previous = lastSample;
    lastSample = { timestampMs, receivedAt, axes };
    latestMotion = { axes, receivedAt, updatedAt: Date.now() };
    if (previous && timestampMs - previous.timestampMs <= MAX_SAMPLE_GAP_MS && isStill(previous.axes, axes)) {
      restingSince ??= previous.timestampMs;
    } else {
      restingSince = undefined;
      biometric.resetReadings();
    }

    if (pending || sending) return;
    if (waitForMovement) {
      if (!previous || isStill(previous.axes, axes)) return;
      waitForMovement = false;
      check = createSafetyCheck(predict, model);
    }

    const event = check(timestampMs, axes);
    if (event?.type === 'possible-fall') {
      checking = true;
      inconclusiveFallAt = undefined;
      lastResult = null;
    } else if (event?.type === 'check-ended') {
      checking = false;
      inconclusiveFallAt = receivedAt;
    } else if (event?.type === 'inactivity-confirmed') {
      checking = false;
      inconclusiveFallAt = undefined;
      biometric.clearPrompt(receivedAt);
      waitForMovement = true;
      pending = { id: ++incidentNumber, deadline: receivedAt + COUNTDOWN_MS };
      if (deliverAlert) {
        const deadline = pending.deadline;
        pending.timer = setTimeout(() => update(Math.max(deadline, now())), COUNTDOWN_MS);
        pending.timer.unref();
      }
    }
  }

  function status() {
    const at = now();
    update(at);
    const recentInconclusiveFall = inconclusiveFallAt !== undefined &&
      at - inconclusiveFallAt <= INCONCLUSIVE_FALL_CONTEXT_MS;
    const checkIn = pending || checking || sending ? null : biometric.getPrompt(at, recentInconclusiveFall);
    return {
      enabled: true,
      receiving: Boolean(lastSample),
      checking,
      incidentId: pending?.id ?? null,
      secondsLeft: pending ? Math.ceil((pending.deadline - at) / 1000) : null,
      thumbBpm: thumbPulse && at - thumbPulse.receivedAt <= TELEMETRY_STALE_AFTER_MS ? thumbPulse.heartRate : null,
      checkIn,
      lastResult
    };
  }

  function telemetry() {
    const at = now();
    const motion = latestMotion && at - latestMotion.receivedAt <= TELEMETRY_STALE_AFTER_MS ? latestMotion : null;
    const pulse = thumbPulse && at - thumbPulse.receivedAt <= TELEMETRY_STALE_AFTER_MS ? thumbPulse : null;
    const [x, y, z] = motion?.axes ?? [];
    const updatedAt = Math.max(motion?.updatedAt ?? 0, pulse?.updatedAt ?? 0);
    return {
      connected: Boolean(motion || pulse),
      acceleration: motion ? { x, y, z, magnitude: Math.hypot(x, y, z) } : null,
      heartRate: pulse?.heartRate ?? null,
      oxygenLevel: pulse?.oxygenLevel ?? null,
      updatedAt: updatedAt ? new Date(updatedAt).toISOString() : null
    };
  }

  function cancel(incidentId) {
    update(now());
    if (pending && pending.id === incidentId) {
      clearTimeout(pending.timer);
      pending = undefined;
      lastResult = 'cancelled';
    }
    return status();
  }

  async function respondToCheckIn(id, sendAlert) {
    const at = now();
    update(at);
    if (pending || checking || sending) return false;
    const prompt = biometric.takePrompt(at, id, !sendAlert);
    if (!prompt) return false;
    if (!sendAlert) {
      lastResult = null;
      return true;
    }

    sending = true;
    lastResult = 'sending';
    try {
      const { sent, recipients } = await sendAlert(prompt);
      lastResult = sent ? 'alert-sent' : recipients ? 'alert-failed' : 'no-recipients';
    } catch (error) {
      console.error('[Wristband] Check-in SOS failed:', error.message);
      lastResult = 'alert-failed';
    } finally {
      sending = false;
    }
    return true;
  }

  return { receiveLine, receiveSample, updatePulse, resetStream, status, telemetry, cancel, respondToCheckIn };
}

module.exports = { createLiveFallTest, isMotionSample };
