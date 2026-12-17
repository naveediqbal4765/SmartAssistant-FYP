const { performance } = require('node:perf_hooks');
const model = require('./fall-model.json');
const { createFallPredictor } = require('./predict');
const { createSafetyCheck, isStill, COUNTDOWN_MS } = require('./safety-check');

const predict = createFallPredictor(model);
const STALE_AFTER_MS = 1000;

function createLiveFallTest(now = () => performance.now()) {
  let check = createSafetyCheck(predict, model);
  let lastSample;
  let checking = false;
  let incidentNumber = 0;
  let pending;
  let lastResult = null;
  let waitForMovement = false;

  function resetStream() {
    check = createSafetyCheck(predict, model);
    lastSample = undefined;
    checking = false;
  }

  function update(at) {
    if (lastSample && at - lastSample.receivedAt > STALE_AFTER_MS) resetStream();
    if (pending && at >= pending.deadline) {
      pending = undefined;
      lastResult = 'test-alert';
    }
  }

  function receiveLine(line) {
    // Boot messages and optional thumb pulse reports are plain text.
    if (!line.startsWith('[') || line.length > 200) return;
    let sample;
    try {
      sample = JSON.parse(line);
    } catch {
      return;
    }
    if (!Array.isArray(sample) || sample.length !== 7 || !sample.every(Number.isFinite)) return;
    const [timestampMs, ...axes] = sample;
    if (!Number.isSafeInteger(timestampMs) || timestampMs < 0) return;

    const receivedAt = now();
    update(receivedAt);
    if (timestampMs === lastSample?.timestampMs) return;
    if (lastSample && timestampMs < lastSample.timestampMs) resetStream();

    const previous = lastSample;
    lastSample = { timestampMs, receivedAt, axes };
    if (pending) return;
    if (waitForMovement) {
      if (!previous || isStill(previous.axes, axes)) return;
      waitForMovement = false;
      check = createSafetyCheck(predict, model);
    }

    const event = check(timestampMs, axes);
    if (event?.type === 'possible-fall') {
      checking = true;
      lastResult = null;
    } else if (event?.type === 'check-ended') {
      checking = false;
    } else if (event?.type === 'inactivity-confirmed') {
      checking = false;
      waitForMovement = true;
      pending = { id: ++incidentNumber, deadline: receivedAt + COUNTDOWN_MS };
    }
  }

  function status() {
    const at = now();
    update(at);
    return {
      enabled: true,
      receiving: Boolean(lastSample),
      checking,
      incidentId: pending?.id ?? null,
      secondsLeft: pending ? Math.ceil((pending.deadline - at) / 1000) : null,
      lastResult
    };
  }

  function cancel(incidentId) {
    update(now());
    if (pending && pending.id === incidentId) {
      pending = undefined;
      lastResult = 'cancelled';
    }
    return status();
  }

  return { receiveLine, resetStream, status, cancel };
}

module.exports = { createLiveFallTest };
