import { useEffect, useState } from 'react';
import axios from 'axios';

// Match the IPv4 backend that receives wristband motion in local development.
const TELEMETRY_URL = 'http://127.0.0.1:5000/api/health/telemetry/wristband';

export default function useWristbandTelemetry(targetSeniorId = '') {
  const [latest, setLatest] = useState(null);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) return undefined;

    const controller = new AbortController();
    let nextPoll;

    async function refresh() {
      try {
        const { data } = await axios.get(TELEMETRY_URL, {
          params: targetSeniorId ? { seniorId: targetSeniorId } : undefined,
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
          timeout: 3000
        });
        if (controller.signal.aborted) return;
        setLatest({ targetSeniorId, readings: data });
      } catch (error) {
        if (controller.signal.aborted) return;
        setLatest(null);
        if (error.response?.status === 401 || error.response?.status === 403) return;
      }
      nextPoll = window.setTimeout(refresh, 1000);
    }

    refresh();
    return () => {
      controller.abort();
      window.clearTimeout(nextPoll);
    };
  }, [targetSeniorId]);

  const readings = latest?.targetSeniorId === targetSeniorId ? latest.readings : null;
  const connected = readings?.connected === true;
  return {
    readings,
    connected,
    statusLabel: connected ? 'Receiving wristband data' : 'Waiting for wristband data'
  };
}
