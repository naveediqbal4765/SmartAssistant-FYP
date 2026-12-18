const MAX_SAMPLE_GAP_MS = 250;
const REQUIRED_STILLNESS_MS = 7000;
const CHECK_TIMEOUT_MS = 10000;
const COUNTDOWN_MS = 15000;

function isStill(previous, current) {
  const [ax, ay, az, gx, gy, gz] = current;
  return Math.abs(Math.hypot(ax, ay, az) - 1) <= 0.25 &&
    Math.hypot(ax - previous[0], ay - previous[1], az - previous[2]) <= 0.15 &&
    Math.hypot(gx, gy, gz) <= 35;
}

// Timestamps must follow the sample clock and the model's sampling rate.
function createSafetyCheck(predict, { windowSamples, hopSamples }) {
  const window = [];
  let lastTimestamp;
  let previousAxes;
  let samplesSincePrediction = 0;
  let candidateAt;
  let stillSince;
  let confirmed = false;

  return (timestampMs, axes) => {
    if (!Number.isFinite(timestampMs) || !Array.isArray(axes) || axes.length !== 6 || !axes.every(Number.isFinite)) {
      throw new TypeError('A timestamp and six finite wrist axes are required');
    }
    if (lastTimestamp !== undefined && timestampMs <= lastTimestamp) {
      throw new RangeError('Wrist timestamps must increase');
    }
    if (confirmed) return null;

    const gap = lastTimestamp !== undefined && timestampMs - lastTimestamp > MAX_SAMPLE_GAP_MS;
    const priorAxes = previousAxes;
    lastTimestamp = timestampMs;
    previousAxes = axes;

    if (gap) {
      window.length = 0;
      samplesSincePrediction = 0;
    }

    window.push(axes);
    if (window.length > windowSamples) window.shift();
    samplesSincePrediction++;

    if (candidateAt !== undefined) {
      if (gap || timestampMs - candidateAt > CHECK_TIMEOUT_MS) {
        candidateAt = undefined;
        stillSince = undefined;
        return { type: 'check-ended', timestampMs };
      }

      if (isStill(priorAxes, axes)) {
        stillSince ??= timestampMs;
        if (timestampMs - stillSince >= REQUIRED_STILLNESS_MS) {
          confirmed = true;
          return { type: 'inactivity-confirmed', timestampMs };
        }
      } else {
        stillSince = undefined;
      }
    } else if (window.length === windowSamples && samplesSincePrediction >= hopSamples) {
      samplesSincePrediction = 0;
      if (predict(window).possibleFall) {
        candidateAt = timestampMs;
        return { type: 'possible-fall', timestampMs };
      }
    }

    return null;
  };
}

module.exports = { createSafetyCheck, isStill, MAX_SAMPLE_GAP_MS, COUNTDOWN_MS };
