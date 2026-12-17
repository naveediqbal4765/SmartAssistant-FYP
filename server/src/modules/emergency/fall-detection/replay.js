const model = require('./fall-model.json');
const recordings = require('./replay-recordings.json');
const { createFallPredictor } = require('./predict');
const { createSafetyCheck } = require('./safety-check');

const predict = createFallPredictor(model);
const COUNTDOWN_MS = 15000;

function replayRecording(scenario) {
  if (!Object.hasOwn(recordings, scenario)) return null;

  const samples = recordings[scenario].samples;
  const check = createSafetyCheck(predict, model);
  const events = [];

  for (const [timestampMs, ...axes] of samples) {
    const event = check(timestampMs, axes);
    if (!event) continue;
    events.push(event);
    if (event.type === 'inactivity-confirmed') break;
  }

  return {
    events,
    durationMs: samples.at(-1)[0],
    countdownMs: COUNTDOWN_MS
  };
}

function getEmergencyReplay(req, res) {
  if (req.user.role !== 'elder') {
    return res.status(403).json({ success: false, msg: 'Only seniors can run the Auto SOS replay' });
  }

  const replay = replayRecording(req.params.scenario);
  if (!replay) {
    return res.status(404).json({ success: false, msg: 'Replay recording not found' });
  }
  return res.json(replay);
}

module.exports = { getEmergencyReplay, replayRecording };
