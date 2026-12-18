import { useEffect, useRef, useState } from 'react';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import { fetchEmergencyReplay, getEmergencyErrorMessage } from './emergencyApi';
import { advanceReplay } from './replayState';

export default function FallReplayCard() {
  const [run, setRun] = useState({ phase: 'idle' });
  const request = useRef(null);
  const timed = run.phase === 'replaying' || run.phase === 'countdown';
  const busy = timed || run.phase === 'loading';

  useEffect(() => () => request.current?.abort(), []);

  useEffect(() => {
    if (!timed) return undefined;
    const interval = window.setInterval(() => {
      const now = performance.now();
      setRun((current) => advanceReplay(current, now));
    }, 100);
    return () => window.clearInterval(interval);
  }, [timed]);

  async function startReplay(scenario) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setRun({ phase: 'loading' });
    try {
      const recording = await fetchEmergencyReplay(scenario, controller.signal);
      if (!controller.signal.aborted) {
        setRun({ phase: 'replaying', recording, startedAt: performance.now(), checking: false });
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setRun({ phase: 'error', message: getEmergencyErrorMessage(error, 'Could not load the recording') });
      }
    }
  }

  function cancelReplay() {
    request.current?.abort();
    setRun({ phase: 'cancelled' });
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <h3 className="text-lg font-bold text-gray-900">Auto SOS replay</h3>
      <p className="mt-1 text-sm text-gray-600">
        Test the fall and inactivity checks with recorded wrist motion. Test alerts stay on this page.
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="secondary" disabled={busy} onClick={() => startReplay('fall')}>
          Replay recorded fall
        </Button>
        <Button variant="secondary" disabled={busy} onClick={() => startReplay('daily-activity')}>
          Replay daily activity
        </Button>
        {busy && run.phase !== 'countdown' && (
          <Button variant="ghost" onClick={cancelReplay}>Stop replay</Button>
        )}
      </div>

      {run.phase === 'loading' && <p role="status" className="mt-3 text-sm">Loading recording…</p>}
      {run.phase === 'replaying' && (
        <p role="status" className="mt-3 text-sm">
          {run.checking ? 'Possible fall detected. Checking for continued stillness…' : 'Replaying wrist motion…'}
        </p>
      )}
      {run.phase === 'countdown' && (
        <StatusAlert variant="warning" flush className="mt-4">
          <p className="font-semibold">Possible fall followed by stillness</p>
          <p className="mt-1 text-sm" role="status">Showing a test alert in {run.secondsLeft}s.</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" onClick={cancelReplay}>I’m okay</Button>
            <Button variant="danger" onClick={() => setRun({ phase: 'test-alert' })}>Show test alert now</Button>
          </div>
        </StatusAlert>
      )}
      {run.phase === 'test-alert' && (
        <StatusAlert variant="info" flush className="mt-4">
          <p role="status" className="font-semibold">Test alert: possible fall detected.</p>
        </StatusAlert>
      )}
      {run.phase === 'no-alert' && (
        <p role="status" className="mt-3 text-sm">Replay complete. No test alert was triggered.</p>
      )}
      {run.phase === 'cancelled' && <p role="status" className="mt-3 text-sm">Replay cancelled.</p>}
      {run.phase === 'error' && (
        <StatusAlert variant="error" flush className="mt-4">
          <p role="alert">{run.message}</p>
        </StatusAlert>
      )}
    </section>
  );
}
