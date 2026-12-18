import getWristbandReadingStatus from '../getWristbandReadingStatus';
import useWristbandTelemetry from '../hooks/useWristbandTelemetry';
import VitalsCard from './VitalsCard';

const formatTimestamp = (timestamp) => {
  if (!timestamp) return 'Waiting for data';
  return new Date(timestamp).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  });
};

export default function IoTDashboard({ targetSeniorId = '' }) {
  const { readings, connected, statusLabel } = useWristbandTelemetry(targetSeniorId);
  const acceleration = readings?.acceleration;
  const heartRate = readings?.heartRate;
  const oxygenLevel = readings?.oxygenLevel;
  const status = getWristbandReadingStatus(readings);
  const thumbPrompt = connected ? 'Place your thumb on the sensor and hold still.' : '';
  const oxygenPrompt = heartRate == null ? thumbPrompt : 'Waiting for an oxygen reading';

  return (
    <div className="space-y-3">
      <div className="motion-card flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-white p-3">
        <div>
          <h2 className="text-lg font-bold text-brand-primary">Live Wristband Readings</h2>
          <p className="text-xs text-gray-600">Last update {formatTimestamp(readings?.updatedAt)}</p>
        </div>
        <div className={`rounded-full px-3 py-1 text-xs font-semibold ${
          connected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
        }`}>
          {statusLabel}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-4">
        <VitalsCard
          label="Heart Rate"
          value={heartRate == null ? '—' : Math.round(heartRate)}
          unit={heartRate == null ? '' : 'bpm'}
          helperText={heartRate == null ? thumbPrompt : 'Thumb pulse reading'}
          tone="rose"
        />
        <VitalsCard
          label="Oxygen Level (SpO₂)"
          value={oxygenLevel ?? '—'}
          unit={oxygenLevel == null ? '' : '%'}
          helperText={oxygenLevel == null ? oxygenPrompt : 'Thumb oxygen reading'}
          tone="green"
        />
        <VitalsCard
          label="Wrist Motion"
          value={acceleration?.magnitude.toFixed(2) ?? '—'}
          unit={acceleration ? 'g' : ''}
          helperText={acceleration
            ? `X ${acceleration.x.toFixed(2)} g · Y ${acceleration.y.toFixed(2)} g · Z ${acceleration.z.toFixed(2)} g`
            : ''}
          tone="blue"
        />
        <div role="status" className="grid">
          <VitalsCard label="Reading Status" value={status.label} helperText={status.detail} tone={status.tone} />
        </div>
      </div>
    </div>
  );
}
