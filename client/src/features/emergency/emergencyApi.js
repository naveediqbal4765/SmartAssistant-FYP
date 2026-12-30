import axios from 'axios';

const API_BASE_URL = 'http://localhost:5000/api/emergency';
// The local ESP32 and the wristband dashboard need the same IPv4 backend.
const WRISTBAND_API_URL = 'http://127.0.0.1:5000/api/emergency/wristband';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token') || ''}`
});

export const getEmergencyErrorMessage = (err, fallback = 'Could not send the emergency alert') => (
  err?.response?.data?.msg || err?.response?.data?.message || err?.message || fallback
);

export const fetchEmergencyReplay = async (scenario, signal) => {
  const response = await axios.get(`${API_BASE_URL}/replay/${scenario}`, {
    headers: authHeaders(),
    signal
  });
  return response.data;
};

export const fetchWristbandStatus = async (signal) => {
  const response = await axios.get(WRISTBAND_API_URL, { headers: authHeaders(), signal });
  return response.data;
};

export const cancelWristbandTest = async (incidentId) => {
  const response = await axios.post(`${WRISTBAND_API_URL}/cancel`, { incidentId }, { headers: authHeaders() });
  return response.data;
};

export const respondToWristbandCheckIn = async (id, action) => {
  const response = await axios.post(`${WRISTBAND_API_URL}/check-in`, { id, action }, { headers: authHeaders() });
  return response.data;
};

/**
 * Triggers an emergency alert for the logged-in senior.
 * `location` is optional: when omitted, the server falls back to the
 * location last saved on the senior's profile.
 */
export const triggerEmergency = async ({ location, message, category } = {}) => {
  const payload = {};

  if (location) payload.location = location;
  if (message) payload.message = message;
  if (category) payload.category = category;

  const response = await axios.post(`${API_BASE_URL}/trigger`, payload, { headers: authHeaders() });
  return response.data;
};

// Still-ACTIVE emergencies the logged-in user was alerted about.
export const fetchActiveEmergencies = async () => {
  const response = await axios.get(`${API_BASE_URL}/active`, { headers: authHeaders() });
  return response.data.incidents || [];
};

// Recent emergencies (waiting or accepted) a caregiver was alerted about.
export const fetchCaregiverEmergencies = async () => {
  const response = await axios.get(`${API_BASE_URL}/caregiver`, { headers: authHeaders() });
  return response.data.incidents || [];
};

export const acceptEmergency = async (emergencyId) => {
  const response = await axios.post(`${API_BASE_URL}/accept`, { emergencyId }, { headers: authHeaders() });
  return response.data;
};

export const fetchGuideProtocols = async () => {
  const response = await axios.get(`${API_BASE_URL}/guide/protocols`, { headers: authHeaders() });
  return response.data.protocols || [];
};

export const fetchGuideIncidents = async () => {
  const response = await axios.get(`${API_BASE_URL}/guide/incidents`, { headers: authHeaders() });
  return response.data.incidents || [];
};

export const fetchGuideProximity = async (radiusMeters = 5000) => {
  const response = await axios.get(`${API_BASE_URL}/guide/proximity`, {
    headers: authHeaders(),
    params: { radiusMeters }
  });
  return response.data.proximity || null;
};

export const toggleGuideChecklistStep = async (emergencyId, stepId, completed) => {
  const response = await axios.patch(
    `${API_BASE_URL}/guide/incidents/${emergencyId}/checklist`,
    { stepId, completed },
    { headers: authHeaders() }
  );
  return response.data.incident;
};

export const resolveGuideIncident = async (emergencyId, payload) => {
  const response = await axios.post(
    `${API_BASE_URL}/guide/incidents/${emergencyId}/resolve`,
    payload,
    { headers: authHeaders() }
  );
  return response.data.incident;
};

export const submitGuideFeedback = async (emergencyId, payload) => {
  const response = await axios.post(
    `${API_BASE_URL}/guide/incidents/${emergencyId}/feedback`,
    payload,
    { headers: authHeaders() }
  );
  return response.data.incident;
};
