// Module: Volunteer | REST client for Help Seniors & Impact Stats
import axios from 'axios';

const API_BASE_URL = 'http://localhost:5000/api/volunteer';

const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token') || ''}`
});

export const fetchHelpSeniorsData = async () => {
  const response = await axios.get(`${API_BASE_URL}/help-seniors`, { headers: authHeaders() });
  return response.data;
};

export const fetchVolunteerImpact = async () => {
  const response = await axios.get(`${API_BASE_URL}/impact`, { headers: authHeaders() });
  return response.data.impact;
};

export const acceptVolunteerTask = async (taskId) => {
  const response = await axios.patch(`http://localhost:5000/api/tasks/${taskId}/accept`, {}, { headers: authHeaders() });
  return response.data;
};
