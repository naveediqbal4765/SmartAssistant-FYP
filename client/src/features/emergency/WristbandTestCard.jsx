import { useEffect, useRef, useState } from 'react';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import { cancelWristbandTest, fetchWristbandStatus } from './emergencyApi';

export default function WristbandTestCard() {
  const [status, setStatus] = useState(null);
  const [pollError, setPollError] = useState(false);
  const [cancelError, setCancelError] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const statusVersion = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    let nextPoll;

    async function poll() {
      const version = statusVersion.current;
      try {
        const snapshot = await fetchWristbandStatus(controller.signal);
        if (controller.signal.aborted) return;
        if (version === statusVersion.current) setStatus(snapshot);
        setPollError(false);
        if (!snapshot.enabled) return;
      } catch {
        if (controller.signal.aborted) return;
        setPollError(true);
      }
      nextPoll = window.setTimeout(poll, 500);
    }

    poll();
    return () => {
      controller.abort();
      window.clearTimeout(nextPoll);
    };
  }, []);

  async function cancel() {
    setCancelling(true);
    setCancelError(false);
    try {
      const snapshot = await cancelWristbandTest(status.incidentId);
      statusVersion.current++;
      setStatus(snapshot);
    } catch {
      setCancelError(true);
    } finally {
      setCancelling(false);
    }
  }

  if (!status?.enabled) return null;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <h3 className="text-lg font-bold text-gray-900">Live wristband test</h3>
      <p role="status" className="mt-1 text-sm text-gray-600">
        {pollError ? 'Unable to refresh the wristband status.' : status.receiving ? 'Receiving USB motion.' : 'Waiting for USB motion…'}
      </p>
      {status.checking && <p className="mt-2 text-sm">Possible fall detected. Checking for continued stillness…</p>}
      {status.incidentId !== null && (
        <StatusAlert variant="warning" flush className="mt-4">
          <p className="font-semibold">Possible fall followed by stillness</p>
          <p className="mt-1 text-sm">Showing a test alert in {status.secondsLeft}s.</p>
          <Button className="mt-3" variant="secondary" disabled={cancelling} onClick={cancel}>I’m okay</Button>
          {cancelError && <p role="alert" className="mt-1 text-sm">Unable to cancel the test alert. Try again.</p>}
        </StatusAlert>
      )}
      {status.lastResult === 'test-alert' && <p role="status" className="mt-2 text-sm font-semibold">Test alert shown on this dashboard.</p>}
      {status.lastResult === 'cancelled' && <p role="status" className="mt-2 text-sm">Test alert cancelled.</p>}
    </section>
  );
}
