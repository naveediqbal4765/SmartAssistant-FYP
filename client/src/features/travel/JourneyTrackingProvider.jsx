import ToastMessage from '../../components/ui/ToastMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import Button from '../../components/ui/Button';
import ActionToastStack from '../../components/ui/ActionToastStack';
import { JourneyTrackingContext } from './journeyTrackingContext';
import { travelSafetyLabels } from './travelSafetyLabels';
import {
  acknowledgeTravelAlerts,
  ACTIVE_JOURNEY_CHANGED,
  listJourneys,
  updateJourneyLocation
} from './services/travelApi';

const minimumUpdateInterval = 10_000;
const freshPositionInterval = 20_000;
const locationOptions = { enableHighAccuracy: true, maximumAge: 0, timeout: 12_000 };

const mergeJourney = (current, updated) => {
  if (!updated || current?._id !== updated._id) return updated;
  const alerts = new Map((current.safetyAlerts || []).map((alert) => [alert._id, alert]));
  for (const alert of updated.safetyAlerts || []) {
    alerts.set(alert._id, { ...alert, acknowledgedAt: alert.acknowledgedAt || alerts.get(alert._id)?.acknowledgedAt });
  }
  const route = updated.route?.geometry?.coordinates?.length ? updated.route : current.route || updated.route;
  return { ...current, ...updated, route, safetyAlerts: [...alerts.values()] };
};

function usePhoneTracking(journeyId, receiveJourney) {
  const [reading, setReading] = useState(null);
  const geolocation = globalThis.navigator?.geolocation;

  useEffect(() => {
    if (!journeyId || !geolocation) return undefined;
    let mounted = true;
    let sending = false;
    let requestingPosition = false;
    let permissionDenied = false;
    let lastRecordedAt = 0;
    let lastAttemptAt = 0;

    const acceptPosition = ({ coords, timestamp }) => {
      const now = Date.now();
      if (!mounted || timestamp <= lastRecordedAt || now - timestamp > 30_000) return;
      lastRecordedAt = timestamp;
      permissionDenied = false;
      const location = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy };
      setReading((previous) => ({
        ...(previous?.journeyId === journeyId ? previous : undefined),
        journeyId,
        location,
        status: 'tracking',
        error: null
      }));

      if (sending || now - lastAttemptAt < minimumUpdateInterval) return;
      sending = true;
      lastAttemptAt = now;
      updateJourneyLocation(journeyId, [location.lng, location.lat], {
        accuracy: location.accuracy,
        recordedAt: timestamp
      }).then(({ journey }) => {
        if (!mounted) return;
        receiveJourney(journey);
        setReading((previous) => ({ ...previous, journeyId, lastUpdate: Date.now() }));
      }).catch(() => {
        if (mounted) {
          setReading((previous) => ({ ...previous, journeyId, status: 'paused', error: 'Could not share the latest GPS reading.' }));
        }
      }).finally(() => { sending = false; });
    };

    const reportError = (error) => {
      if (!mounted) return;
      permissionDenied = error.code === 1;
      const message = permissionDenied ? 'Location permission denied'
        : error.code === 2 ? 'Location information unavailable' : 'Location request timed out';
      setReading((previous) => ({
        ...(previous?.journeyId === journeyId ? previous : undefined),
        journeyId,
        status: 'error',
        error: message
      }));
    };

    const watcher = geolocation.watchPosition(acceptPosition, reportError, locationOptions);
    // A stationary phone can go quiet between watch callbacks. Only send fresh readings.
    const timer = window.setInterval(() => {
      if (permissionDenied || requestingPosition || Date.now() - lastRecordedAt < freshPositionInterval) return;
      requestingPosition = true;
      geolocation.getCurrentPosition(
        (position) => { requestingPosition = false; acceptPosition(position); },
        (error) => { requestingPosition = false; reportError(error); },
        locationOptions
      );
    }, freshPositionInterval);

    return () => {
      mounted = false;
      window.clearInterval(timer);
      geolocation.clearWatch(watcher);
    };
  }, [geolocation, journeyId, receiveJourney]);

  const current = reading?.journeyId === journeyId ? reading : null;
  return {
    status: current?.status || (!journeyId ? 'idle' : geolocation ? 'tracking' : 'error'),
    location: current?.location || null,
    error: current?.error || (journeyId && !geolocation ? 'Geolocation is not supported by your browser' : null),
    lastUpdate: current?.lastUpdate || null
  };
}

function TravelSafetyPrompt({ journey, onAcknowledged }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const pending = journey.safetyAlerts?.filter((alert) => !alert.acknowledgedAt) || [];
  if (!pending.length) return null;

  const acknowledge = async () => {
    if (saving) return;
    setSaving(true);
    setError('');
    try {
      const result = await acknowledgeTravelAlerts(journey._id, pending.map((alert) => alert._id));
      onAcknowledged(result.journey);
    } catch (err) {
      setError(err.response?.data?.msg || 'Could not confirm that you are okay. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ActionToastStack>
    <section className="motion-modal-in rounded-2xl border border-amber-200 bg-white p-5 shadow-xl">
      <div role="status" className="mb-4 flex gap-3">
        <AlertTriangle className="shrink-0 text-amber-700" size={20} aria-hidden="true" />
        <div>
          <h2 className="font-bold text-gray-900">Travel safety alert</h2>
          <p className="mt-1 text-sm text-gray-700">{[...new Set(pending.map((alert) => travelSafetyLabels[alert.type]))].join(' · ')}</p>
        </div>
      </div>
      <ToastMessage variant="error">{error}</ToastMessage>
      <Button disabled={saving} onClick={acknowledge}>{saving ? 'Saving…' : 'I’m Okay'}</Button>
    </section>
    </ActionToastStack>
  );
}

export default function JourneyTrackingProvider({ enabled, children }) {
  const [journey, setJourney] = useState(null);
  const requestVersion = useRef(0);
  const activeJourney = enabled ? journey : null;

  useEffect(() => {
    if (!enabled) return undefined;
    const refreshActive = () => {
      const version = ++requestVersion.current;
      listJourneys({ status: 'active', limit: 1 }).then(({ journeys }) => {
        if (requestVersion.current === version) setJourney((current) => mergeJourney(current, journeys?.[0] || null));
      }).catch((err) => {
        if (requestVersion.current === version) console.error('Could not resume journey tracking:', err);
      });
    };
    refreshActive();
    const timer = window.setInterval(refreshActive, 30_000);

    const handleChange = ({ detail }) => {
      if (!detail?._id) return;
      requestVersion.current += 1;
      setJourney((current) => detail.status === 'active' ? detail : current?._id === detail._id ? null : current);
    };
    window.addEventListener(ACTIVE_JOURNEY_CHANGED, handleChange);
    return () => {
      requestVersion.current += 1;
      window.clearInterval(timer);
      window.removeEventListener(ACTIVE_JOURNEY_CHANGED, handleChange);
    };
  }, [enabled]);

  const receiveJourney = useCallback((updated) => {
    setJourney((current) => updated && current?._id === updated._id ? mergeJourney(current, updated) : current);
  }, []);

  const tracking = usePhoneTracking(activeJourney?._id, receiveJourney);

  return (
    <JourneyTrackingContext.Provider value={{ activeJourney, ...tracking }}>
      {children}
      {activeJourney && (
        <TravelSafetyPrompt key={activeJourney._id} journey={activeJourney} onAcknowledged={receiveJourney} />
      )}
    </JourneyTrackingContext.Provider>
  );
}
