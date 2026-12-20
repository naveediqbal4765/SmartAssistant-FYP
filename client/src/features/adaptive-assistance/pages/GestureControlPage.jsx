// Module: Adaptive Assistance | IMU-Based Gesture Control (/adaptive/gestures)
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Crosshair, Gauge, Play, Smartphone, Vibrate } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import SettingToggle from '../components/SettingToggle';
import { useAdaptive } from '../core/adaptiveContext';
import { GESTURE_ACTION_OPTIONS, GESTURE_LABELS } from '../core/defaults';
import {
  createGestureRecognizer,
  isImuSupported,
  needsImuPermission,
  requestImuPermission
} from '../gestures/gestureEngine';

const GESTURE_KEYS = ['shake', 'tiltLeft', 'tiltRight', 'tiltForward', 'tiltBack', 'doubleTap'];

export default function GestureControlPage() {
  const navigate = useNavigate();
  const { isSenior, profile, updateProfile, runAction, logEvent, announce } = useAdaptive();
  const { gestures } = profile;

  const [permissionState, setPermissionState] = useState(() => (needsImuPermission() ? 'prompt' : 'granted'));
  const [sensorStatus, setSensorStatus] = useState('waiting'); // waiting | active
  const [readings, setReadings] = useState({ magnitude: 0, beta: 0, gamma: 0, dBeta: 0, dGamma: 0 });
  const [lastGesture, setLastGesture] = useState(null);
  const monitorRef = useRef(null);

  const imuSupported = isImuSupported();

  // Live sensor monitor on this page (does not execute actions; global dock executes when enabled).
  useEffect(() => {
    if (!imuSupported) return undefined;
    const monitor = createGestureRecognizer({
      sensitivity: gestures.sensitivity,
      onReading: (reading) => {
        setSensorStatus('active');
        setReadings((prev) => (
          reading.type === 'motion'
            ? { ...prev, magnitude: reading.magnitude }
            : { ...prev, beta: reading.beta, gamma: reading.gamma, dBeta: reading.dBeta, dGamma: reading.dGamma }
        ));
      },
      onGesture: (gesture) => {
        setLastGesture({ gesture, at: new Date().toLocaleTimeString() });
      }
    });
    monitor.start();
    monitorRef.current = monitor;
    return () => {
      monitor.stop();
      monitorRef.current = null;
    };
  }, [gestures.sensitivity, imuSupported]);

  const handleToggleEnabled = async (next) => {
    if (next && needsImuPermission() && permissionState !== 'granted') {
      const granted = await requestImuPermission();
      setPermissionState(granted ? 'granted' : 'denied');
      if (!granted) {
        announce('Motion sensor permission was denied on this device.', { tone: 'warning' });
        return;
      }
    }
    updateProfile({ gestures: { enabled: next } });
  };

  const handleRequestPermission = async () => {
    const granted = await requestImuPermission();
    setPermissionState(granted ? 'granted' : 'denied');
    announce(granted ? 'Motion sensors enabled.' : 'Motion sensor permission denied.', {
      tone: granted ? 'success' : 'warning'
    });
  };

  const handleCalibrate = () => {
    monitorRef.current?.calibrate();
    announce('Neutral phone angle calibrated.', { tone: 'success' });
  };

  const setMapping = (gestureKey, action) => {
    updateProfile({ gestures: { mappings: { [gestureKey]: action } } });
  };

  const simulateGesture = (gestureKey) => {
    const action = gestures.mappings?.[gestureKey] || 'none';
    setLastGesture({ gesture: gestureKey, at: new Date().toLocaleTimeString(), simulated: true });
    if (action === 'none') {
      announce(`${GESTURE_LABELS[gestureKey]} is currently set to Do nothing.`, { tone: 'info' });
      return;
    }
    logEvent('gesture', gestureKey, `${action} (simulated)`);
    runAction(action, null, 'gesture');
  };

  const actionOptions = isSenior
    ? GESTURE_ACTION_OPTIONS
    : GESTURE_ACTION_OPTIONS.filter((opt) => opt.value !== 'sos');

  return (
    <FeaturePage
      title="IMU-Based Gesture Control"
      description="Use your device's accelerometer and gyroscope to trigger navigation, reading, or SOS with simple movements."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <Button variant="secondary" size="sm" onClick={handleCalibrate}>
          <Crosshair size={16} /> Calibrate Neutral Angle
        </Button>
      )}
    >
      {!imuSupported && (
        <StatusAlert variant="info">
          No hardware motion sensor was detected in this browser (typical on desktop computers). You can still configure all mappings and use the Gesture Simulator below to test them.
        </StatusAlert>
      )}

      {permissionState === 'denied' && (
        <StatusAlert variant="warning">
          Motion sensor access was blocked. Allow Motion &amp; Orientation access in your browser settings to use physical gestures.
        </StatusAlert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <FeatureCard>
            <h2 className="mb-4 text-lg font-bold text-brand-primary">Gesture Recognition</h2>
            <div className="space-y-4">
              <SettingToggle
                id="gestures-enabled"
                label="Enable IMU Gesture Control"
                description="Listen for shake, tilt, and double-knock gestures while using the app."
                checked={gestures.enabled}
                onChange={handleToggleEnabled}
              />

              {needsImuPermission() && permissionState !== 'granted' && (
                <Button variant="primary" onClick={handleRequestPermission}>
                  <Smartphone size={18} /> Grant Motion Sensor Permission
                </Button>
              )}

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <div className="flex items-center justify-between">
                  <label htmlFor="gesture-sensitivity" className="text-sm font-semibold text-gray-900">
                    Sensitivity Level
                  </label>
                  <span className="rounded-full bg-brand-card px-3 py-0.5 text-sm font-bold text-brand-primary">
                    {gestures.sensitivity} / 5
                  </span>
                </div>
                <p className="mt-1 text-xs text-gray-600">
                  Lower values prevent accidental triggers; higher values respond to gentler tilts and shakes.
                </p>
                <input
                  id="gesture-sensitivity"
                  type="range"
                  min="1"
                  max="5"
                  step="1"
                  value={gestures.sensitivity}
                  onChange={(e) => updateProfile({ gestures: { sensitivity: Number(e.target.value) } })}
                  className="aa-range mt-2"
                />
              </div>
            </div>
          </FeatureCard>

          {/* Gesture Action Mappings */}
          <FeatureCard>
            <h2 className="mb-1 text-lg font-bold text-brand-primary">Gesture-to-Action Mappings</h2>
            <p className="mb-4 text-sm text-gray-600">
              Choose what each physical movement does. Press &ldquo;Test&rdquo; next to any gesture to simulate it right now.
            </p>
            <div className="space-y-3">
              {GESTURE_KEYS.map((key) => (
                <div
                  key={key}
                  className="flex flex-col gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0 flex-1">
                    <label htmlFor={`map-${key}`} className="block text-sm font-bold text-gray-900">
                      {GESTURE_LABELS[key]}
                    </label>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 sm:w-80">
                    <select
                      id={`map-${key}`}
                      value={gestures.mappings?.[key] || 'none'}
                      onChange={(e) => setMapping(key, e.target.value)}
                      className="min-w-0 flex-1 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
                    >
                      {actionOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>{opt.label}</option>
                      ))}
                    </select>
                    <Button size="sm" variant="secondary" onClick={() => simulateGesture(key)}>
                      <Play size={14} /> Test
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </FeatureCard>
        </div>

        {/* Live IMU Telemetry */}
        <div className="space-y-4">
          <FeatureCard variant="info">
            <div className="mb-3 flex items-center gap-2">
              <Gauge size={20} className="text-brand-primary" />
              <h2 className="text-lg font-bold text-brand-primary">Live Sensor Readout</h2>
            </div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-600">
              Status: {sensorStatus === 'active' ? 'Receiving IMU data' : 'Waiting for phone motion'}
            </p>

            <div className="mt-4 space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm">
              <div className="flex justify-between">
                <span className="text-gray-600">Linear Acceleration</span>
                <span className="font-mono font-bold text-brand-primary">{readings.magnitude.toFixed(1)} m/s²</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Pitch Offset (Front/Back)</span>
                <span className="font-mono font-bold text-brand-primary">{Math.round(readings.dBeta)}°</span>
              </div>
              <div className="flex justify-between">
                <span className="text-gray-600">Roll Offset (Left/Right)</span>
                <span className="font-mono font-bold text-brand-primary">{Math.round(readings.dGamma)}°</span>
              </div>
            </div>

            {lastGesture && (
              <div className="mt-4 flex items-center gap-2 rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-800">
                <Vibrate size={18} className="shrink-0" />
                <span>
                  Last detected: <strong>{GESTURE_LABELS[lastGesture.gesture] || lastGesture.gesture}</strong>{' '}
                  ({lastGesture.at}{lastGesture.simulated ? ', simulated' : ''})
                </span>
              </div>
            )}
          </FeatureCard>
        </div>
      </div>
    </FeaturePage>
  );
}
