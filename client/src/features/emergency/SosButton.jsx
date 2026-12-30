import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader, Siren } from 'lucide-react';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import ActionToastStack from '../../components/ui/ActionToastStack';
import { overlayLayers } from '../../components/ui/overlayLayers';
import { getEmergencyErrorMessage, triggerEmergency } from './emergencyApi';
import styles from './SosButton.module.css';

const COUNTDOWN_SECONDS = 5;
const TICK_MS = 250;
const LOCATION_TIMEOUT_MS = 8000;

const getBrowserPosition = () =>
  new Promise((resolve) => {
    if (!navigator.geolocation) {
      resolve(null);
      return;
    }

    const timeout = window.setTimeout(() => resolve(null), LOCATION_TIMEOUT_MS);
    const finish = (location) => {
      window.clearTimeout(timeout);
      resolve(location);
    };

    navigator.geolocation.getCurrentPosition(
      (position) => finish({
        latitude: position.coords.latitude,
        longitude: position.coords.longitude
      }),
      () => finish(null),
      { enableHighAccuracy: true, timeout: LOCATION_TIMEOUT_MS, maximumAge: 30000 }
    );
  });

const formatRadius = (radiusMeters) => (
  radiusMeters ? `${radiusMeters / 1000} km` : null
);

/**
 * Docked SOS button for seniors.
 * Tap -> 5 second countdown (cancellable) -> alert is routed to linked
 * caregivers and nearby volunteers by POST /api/emergency/trigger.
 */
export default function SosButton({ enabled = false }) {
  const [phase, setPhase] = useState('idle'); // idle | countdown | sending | sent | error
  const [secondsLeft, setSecondsLeft] = useState(COUNTDOWN_SECONDS);
  const [routing, setRouting] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  const phaseRef = useRef('idle');
  const deadlineRef = useRef(0);
  const triggerRef = useRef(null);
  const dialogRef = useRef(null);
  const cancelRef = useRef(null);
  const sendingTitleRef = useRef(null);
  const resultActionRef = useRef(null);
  const dialogOpen = enabled && (phase === 'countdown' || phase === 'sending');

  const updatePhase = useCallback((nextPhase) => {
    phaseRef.current = nextPhase;
    setPhase(nextPhase);
  }, []);

  const sendAlert = useCallback(async () => {
    // Guard against double submits (tap on "Send now" + timer finishing).
    if (phaseRef.current !== 'countdown' && phaseRef.current !== 'error') return;

    updatePhase('sending');
    setErrorMessage('');

    try {
      const sessionToken = localStorage.getItem('token');
      const location = await getBrowserPosition();
      if (!sessionToken || sessionToken !== localStorage.getItem('token')) {
        throw new Error('Your session changed before the alert could be sent.');
      }
      const result = await triggerEmergency({ location });
      setRouting(result.routing || null);
      updatePhase('sent');
    } catch (err) {
      setErrorMessage(getEmergencyErrorMessage(err));
      updatePhase('error');
    }
  }, [updatePhase]);

  const startCountdown = useCallback(() => {
    if (phaseRef.current !== 'idle') return;
    deadlineRef.current = Date.now() + COUNTDOWN_SECONDS * 1000;
    setSecondsLeft(COUNTDOWN_SECONDS);
    setRouting(null);
    setErrorMessage('');
    updatePhase('countdown');
  }, [updatePhase]);
  // Allow voice commands or IMU shake gestures to start the same cancellable SOS countdown.
  useEffect(() => {
    if (!enabled) return undefined;
    const handleAdaptiveSos = () => {
      if (phaseRef.current === 'idle') startCountdown();
    };
    window.addEventListener('adaptive:sos-request', handleAdaptiveSos);
    return () => window.removeEventListener('adaptive:sos-request', handleAdaptiveSos);
  }, [enabled, startCountdown]);

  const close = useCallback(() => {
    updatePhase('idle');
    window.requestAnimationFrame(() => triggerRef.current?.focus());
  }, [updatePhase]);

  // Drives the countdown from a fixed deadline so it stays accurate even if
  // the browser throttles timers in a background tab.
  useEffect(() => {
    if (!enabled || phase !== 'countdown') return undefined;

    const intervalId = setInterval(() => {
      const remainingMs = deadlineRef.current - Date.now();

      if (remainingMs <= 0) {
        clearInterval(intervalId);
        sendAlert();
        return;
      }

      setSecondsLeft(Math.ceil(remainingMs / 1000));
    }, TICK_MS);

    return () => clearInterval(intervalId);
  }, [enabled, phase, sendAlert]);

  useEffect(() => {
    if (!dialogOpen) return undefined;

    const dialog = dialogRef.current;
    dialog.showModal();
    cancelRef.current?.focus();
    return () => dialog.close();
  }, [dialogOpen]);

  useEffect(() => {
    if (phase === 'sending') sendingTitleRef.current?.focus();
    if (phase === 'sent' || phase === 'error') resultActionRef.current?.focus();
  }, [phase]);

  if (!enabled) return null;

  const radiusLabel = formatRadius(routing?.radiusMeters);
  const notificationCount = routing?.notificationCount ?? 0;
  const recipientCount = routing?.recipientCount ?? 0;
  const fullyRouted = notificationCount > 0 && notificationCount === recipientCount;

  return (
    <>
      <div className={`${styles.dock} fixed ${overlayLayers.popover}`}>
        <button
          ref={triggerRef}
          type="button"
          onClick={startCountdown}
          disabled={phase !== 'idle'}
          aria-haspopup="dialog"
          aria-expanded={dialogOpen}
          aria-label="SOS. Open emergency countdown"
          className={`${styles.trigger} inline-flex items-center justify-center gap-2.5 px-3 pr-4 disabled:cursor-default`}
        >
          <span className={`${styles.siren} grid size-9 shrink-0 place-items-center rounded-full`}>
            <Siren size={21} aria-hidden="true" />
          </span>
          <span className="text-xl font-extrabold leading-none">SOS</span>
        </button>
      </div>

      {dialogOpen && (
        <dialog
          ref={dialogRef}
          className={`${styles.dialog} overflow-y-auto rounded-2xl border border-red-100 bg-white p-6 text-center shadow-xl`}
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="sos-dialog-title"
          aria-describedby={phase === 'countdown' ? 'sos-dialog-description' : undefined}
          onCancel={(event) => {
            event.preventDefault();
            if (phase === 'countdown') close();
          }}
        >
          {phase === 'countdown' && (
            <>
              <h2 id="sos-dialog-title" className="text-2xl font-bold text-gray-900">
                Sending emergency alert
              </h2>
              <p id="sos-dialog-description" className="mt-2 text-gray-700">
                Your caregivers and nearby volunteers will be alerted in
              </p>
              <p className="my-4 text-5xl font-bold text-red-700" aria-live="assertive" aria-atomic="true">
                {secondsLeft}<span className="sr-only"> {secondsLeft === 1 ? 'second' : 'seconds'}</span>
              </p>
              <div className="flex flex-col gap-3">
                <Button ref={cancelRef} variant="secondary" size="lg" onClick={close}>
                  Cancel - I am okay
                </Button>
                <Button variant="danger" size="lg" onClick={sendAlert}>
                  Send now
                </Button>
              </div>
            </>
          )}

          {phase === 'sending' && (
            <>
              <h2 ref={sendingTitleRef} tabIndex={-1} id="sos-dialog-title" className="text-2xl font-bold text-gray-900">
                Sending alert...
              </h2>
              <div className="mt-4 flex justify-center text-red-700">
                <Loader size={36} className="motion-safe:animate-spin" aria-hidden="true" />
              </div>
            </>
          )}
        </dialog>
      )}
      {(phase === 'sent' || phase === 'error') && (
        <ActionToastStack>
          {phase === 'sent' ? (
            <StatusAlert variant={fullyRouted ? 'success' : 'warning'} flush className="shadow-xl">
              <div role="status">
                <p className="font-semibold">
                  {notificationCount > 0 ? 'Emergency alert sent' : 'Emergency recorded without notifications'}
                </p>
                <p className="mt-1 text-sm">
                  {recipientCount > 0
                    ? `In-app notifications created for ${notificationCount} of ${recipientCount} selected recipients.`
                    : 'No linked caregiver or eligible volunteer was found.'}
                  {radiusLabel && ` Volunteer search radius: ${radiusLabel}.`}
                </p>
              </div>
              <Button ref={resultActionRef} variant="secondary" size="sm" onClick={close} className="mt-3">Close</Button>
            </StatusAlert>
          ) : (
            <StatusAlert variant="error" flush className="shadow-xl">
              <div role="alert">
                <p className="font-semibold">Could not confirm the emergency alert</p>
                <p className="mt-1 text-sm">{errorMessage}</p>
              </div>
              <div className="mt-3 flex gap-2">
                <Button variant="danger" size="sm" onClick={sendAlert}>Try again</Button>
                <Button ref={resultActionRef} variant="secondary" size="sm" onClick={close}>Close</Button>
              </div>
            </StatusAlert>
          )}
        </ActionToastStack>
      )}
    </>
  );
}
