const { randomUUID } = require('node:crypto');

const REQUIRED_READINGS = 3;
const FRESH_READING_MS = 3000;
const PROMPT_DURATION_MS = 20000;
const CHECK_IN_COOLDOWN_MS = 30000;

function getFlags({ heartRate, oxygenLevel }) {
  const bpm = Math.round(heartRate);
  return [
    bpm < 60 && 'pulse-low',
    bpm > 100 && 'pulse-high',
    oxygenLevel < 95 && 'oxygen-low'
  ].filter(Boolean);
}

function createBiometricCheck() {
  let lastMeasuredAt = 0;
  let lastReading;
  let consecutiveReadings = 0;
  let prompt;
  let quietUntil = 0;

  function resetReadings() {
    lastReading = undefined;
    consecutiveReadings = 0;
  }

  function reset() {
    lastMeasuredAt = 0;
    resetReadings();
    prompt = undefined;
  }

  function record({ measuredAt, receivedAt, heartRate, oxygenLevel, resting }) {
    if (measuredAt <= lastMeasuredAt) return;
    lastMeasuredAt = measuredAt;
    if (!resting || heartRate === null || oxygenLevel === null) {
      resetReadings();
      return;
    }

    const flags = getFlags({ heartRate, oxygenLevel });
    if (!flags.length) {
      resetReadings();
      return;
    }

    // Each firmware poll is one observation. A brief spike starts a new streak.
    const deviceGap = measuredAt - (lastReading?.measuredAt ?? measuredAt);
    const consistent = lastReading && deviceGap >= 700 && deviceGap <= 2200 &&
      receivedAt - lastReading.receivedAt <= FRESH_READING_MS &&
      flags.join() === lastReading.flags.join() &&
      Math.abs(heartRate - lastReading.heartRate) <= 10 &&
      Math.abs(oxygenLevel - lastReading.oxygenLevel) <= 2;
    consecutiveReadings = consistent ? consecutiveReadings + 1 : 1;
    lastReading = { measuredAt, receivedAt, heartRate, oxygenLevel, flags };
  }

  function clearPrompt(at) {
    quietUntil = at + CHECK_IN_COOLDOWN_MS;
    prompt = undefined;
    resetReadings();
  }

  function getPrompt(at, inconclusiveFall) {
    if (prompt && at >= prompt.expiresAt) clearPrompt(at);
    if (at < quietUntil || consecutiveReadings < REQUIRED_READINGS ||
        at - lastReading.receivedAt > FRESH_READING_MS) return prompt ?? null;

    if (!prompt) {
      prompt = {
        id: randomUUID(),
        kind: inconclusiveFall ? 'combined' : 'biometric',
        flags: lastReading.flags,
        expiresAt: at + PROMPT_DURATION_MS
      };
    } else if (inconclusiveFall) {
      prompt.kind = 'combined';
      prompt.flags = lastReading.flags;
    }
    return prompt;
  }

  function takePrompt(at, id, recheck) {
    if (!prompt || prompt.id !== id || at >= prompt.expiresAt) return null;
    const current = prompt;
    clearPrompt(at);
    if (recheck) quietUntil = at;
    return current;
  }

  return { record, resetReadings, reset, clearPrompt, getPrompt, takePrompt };
}

module.exports = { createBiometricCheck };
