export function advanceReplay(run, now) {
  if (run.phase === 'countdown') {
    const secondsLeft = Math.ceil((run.deadline - now) / 1000);
    if (secondsLeft <= 0) return { phase: 'test-alert' };
    return secondsLeft === run.secondsLeft ? run : { ...run, secondsLeft };
  }
  if (run.phase !== 'replaying') return run;

  const elapsed = now - run.startedAt;
  const event = run.recording.events.findLast(({ timestampMs }) => timestampMs <= elapsed);
  if (event?.type === 'inactivity-confirmed') {
    const { countdownMs } = run.recording;
    return { phase: 'countdown', deadline: now + countdownMs, secondsLeft: Math.ceil(countdownMs / 1000) };
  }
  if (elapsed >= run.recording.durationMs) return { phase: 'no-alert' };

  const checking = event?.type === 'possible-fall';
  return checking === run.checking ? run : { ...run, checking };
}
