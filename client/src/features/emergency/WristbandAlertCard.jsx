import { useEffect, useRef, useState } from 'react';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import {
  cancelWristbandTest, fetchWristbandStatus, getEmergencyErrorMessage, respondToWristbandCheckIn
} from './emergencyApi';

const checkInFlags = {
  'pulse-low': 'Pulse below the resting reference range',
  'pulse-high': 'Pulse above the resting reference range',
  'oxygen-low': 'SpO₂ below the resting reference range'
};

export default function WristbandAlertCard() {
  const [status, setStatus] = useState(null);
  const [pollError, setPollError] = useState(false);
  const [actionError, setActionError] = useState('');
  const [acting, setActing] = useState(false);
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

  async function runAction(request, errorMessage) {
    setActing(true);
    setActionError('');
    try {
      const snapshot = await request();
      statusVersion.current++;
      setStatus(snapshot);
    } catch (error) {
      setActionError(getEmergencyErrorMessage(error, errorMessage));
    } finally {
      setActing(false);
    }
  }

  if (!status?.enabled) return null;

  const hasCountdown = status.delivering && status.incidentId != null;
  const isCheckingFall = status.delivering && status.checking;
  const checkIn = status.checkIn;
  const lastResult = status.lastResult === 'test-alert' ? null : status.lastResult;
  if (!hasCountdown && !isCheckingFall && !checkIn && !lastResult) return null;

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 sm:p-5">
      <h3 className="text-lg font-bold text-gray-900">{checkIn ? 'Wristband check-in' : 'Wristband alert'}</h3>
      {pollError && <p role="status" className="mt-1 text-sm text-gray-600">Unable to refresh the wristband status.</p>}
      {isCheckingFall && <p className="mt-2 text-sm">Possible fall detected. Checking for continued stillness…</p>}
      {hasCountdown && (
        <StatusAlert variant="warning" flush className="mt-4">
          <p className="font-semibold">Possible fall followed by stillness</p>
          <p className="mt-1 text-sm">Alerting linked caregivers and eligible volunteers within 5 km in {status.secondsLeft}s.</p>
          <Button className="mt-3" variant="secondary" disabled={acting} onClick={() => runAction(
            () => cancelWristbandTest(status.incidentId), 'Unable to cancel the alert.'
          )}>I’m okay</Button>
        </StatusAlert>
      )}
      {checkIn && (
        <StatusAlert variant="warning" flush className="mt-4">
          <p className="font-semibold">
            {checkIn.kind === 'combined'
              ? 'Possible fall and repeated out-of-range thumb readings'
              : 'Repeated out-of-range thumb readings'}
          </p>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {checkIn.flags.map(flag => <li key={flag}>{checkInFlags[flag]}</li>)}
          </ul>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button variant="secondary" disabled={acting} onClick={() => runAction(
              () => respondToWristbandCheckIn(checkIn.id, 'recheck'), 'Unable to restart the check-in.'
            )}>Recheck</Button>
            <Button variant="danger" disabled={acting} onClick={() => runAction(
              () => respondToWristbandCheckIn(checkIn.id, 'send'), 'Unable to send SOS.'
            )}>Send SOS</Button>
          </div>
        </StatusAlert>
      )}
      {actionError && <p role="alert" className="mt-2 text-sm">{actionError}</p>}
      {lastResult === 'sending' && <p role="status" className="mt-2 text-sm">Sending the emergency alert…</p>}
      {lastResult === 'alert-sent' && <p role="status" className="mt-2 text-sm font-semibold">Emergency alert sent.</p>}
      {lastResult === 'no-recipients' && <p role="status" className="mt-2 text-sm">No eligible caregivers or volunteers were available.</p>}
      {lastResult === 'alert-failed' && <p role="alert" className="mt-2 text-sm">The emergency alert could not be sent.</p>}
      {lastResult === 'cancelled' && <p role="status" className="mt-2 text-sm">Alert cancelled.</p>}
    </section>
  );
}
