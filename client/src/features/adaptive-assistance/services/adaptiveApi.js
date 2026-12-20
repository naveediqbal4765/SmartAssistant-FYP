// Module: Adaptive Assistance | REST client
import axios from 'axios';

const API_BASE_URL = 'http://localhost:5000/api/adaptive';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token') || ''}`
});

const getErrorMessage = (err, fallback) => (
  err?.response?.data?.msg || err?.response?.data?.message || err?.message || fallback
);

const request = async (fn, fallback) => {
  try {
    const response = await fn();
    return response.data;
  } catch (err) {
    throw new Error(getErrorMessage(err, fallback), { cause: err });
  }
};

export const fetchMyAdaptiveProfile = async () => (
  await request(() => axios.get(`${API_BASE_URL}/profile`, { headers: authHeaders() }), 'Could not load your accessibility settings')
).profile;

export const saveMyAdaptiveProfile = async (updates) => (
  await request(() => axios.put(`${API_BASE_URL}/profile`, updates, { headers: authHeaders() }), 'Could not save your accessibility settings')
).profile;

export const fetchSeniorAdaptiveProfile = async (seniorId) => request(
  () => axios.get(`${API_BASE_URL}/seniors/${seniorId}/profile`, { headers: authHeaders() }),
  'Could not load the senior\'s accessibility settings'
);

export const saveSeniorAdaptiveProfile = async (seniorId, updates) => (
  await request(
    () => axios.put(`${API_BASE_URL}/seniors/${seniorId}/profile`, updates, { headers: authHeaders() }),
    'Could not save the senior\'s accessibility settings'
  )
).profile;

export const sendAssistanceEvents = async (events) => request(
  () => axios.post(`${API_BASE_URL}/events`, { events }, { headers: authHeaders() }),
  'Could not record assistance activity'
);

export const fetchMyInsights = async (days = 7) => (
  await request(() => axios.get(`${API_BASE_URL}/insights`, { headers: authHeaders(), params: { days } }), 'Could not load activity insights')
).insights;

export const fetchSeniorInsights = async (seniorId, days = 7) => (
  await request(
    () => axios.get(`${API_BASE_URL}/seniors/${seniorId}/insights`, { headers: authHeaders(), params: { days } }),
    'Could not load the senior\'s activity insights'
  )
).insights;

export const fetchVolunteerBriefings = async () => (
  await request(() => axios.get(`${API_BASE_URL}/volunteer/briefings`, { headers: authHeaders() }), 'Could not load assist briefings')
).briefings || [];

export const fetchLinkedSenior = async () => {
  const data = await request(
    () => axios.get('http://localhost:5000/api/user/profile', { headers: authHeaders() }),
    'Could not load your linked senior'
  );
  return data?.user?.linkedSenior || null;
};
