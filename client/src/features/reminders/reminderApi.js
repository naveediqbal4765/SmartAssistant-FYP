import axios from 'axios';

const API_URL = 'http://localhost:5000/api/reminders';
const authHeaders = () => ({
  Authorization: `Bearer ${localStorage.getItem('token') || ''}`
});

export const fetchReminders = async (kind) => {
  const { data } = await axios.get(API_URL, { headers: authHeaders(), params: { kind } });
  return data.reminders || [];
};

export const createReminder = async (payload) => {
  const { data } = await axios.post(API_URL, payload, { headers: authHeaders() });
  return data.reminder;
};

export const deleteReminder = (id) => axios.delete(`${API_URL}/${id}`, { headers: authHeaders() });
