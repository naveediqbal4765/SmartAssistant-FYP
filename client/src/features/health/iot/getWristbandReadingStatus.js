export default function getWristbandReadingStatus(readings) {
  if (!readings) {
    return { label: 'Waiting', tone: 'amber', detail: 'Waiting for wristband data.' };
  }
  if (!readings.connected) {
    return { label: 'Offline', tone: 'amber', detail: 'No recent wristband readings.' };
  }

  const { heartRate, oxygenLevel } = readings;
  if (!Number.isFinite(heartRate) || !Number.isFinite(oxygenLevel)) {
    return { label: 'Waiting', tone: 'amber', detail: 'Waiting for both thumb readings.' };
  }

  const displayedHeartRate = Math.round(heartRate);
  // Adult resting pulse range: https://www.heart.org/en/health-topics/high-blood-pressure/the-facts-about-high-blood-pressure/all-about-heart-rate-pulse
  const pulseInRange = displayedHeartRate >= 60 && displayedHeartRate <= 100;
  // Typical SpO₂ range: https://www.fda.gov/consumers/consumer-updates/pulse-oximeter-basics
  const oxygenInRange = oxygenLevel >= 95 && oxygenLevel <= 100;
  const flagged = [
    !pulseInRange && 'Heart rate',
    !oxygenInRange && 'SpO₂'
  ].filter(Boolean).join(' and ');
  if (flagged) {
    return { label: 'Warning', tone: 'amber', detail: `${flagged} fell outside the resting reference range.` };
  }

  return { label: 'Normal', tone: 'green', detail: 'Readings are within the resting reference ranges.' };
}
