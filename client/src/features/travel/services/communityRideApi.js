import axios from 'axios';

const api = axios.create({ baseURL: 'http://localhost:5000/api/community-rides' });
api.interceptors.request.use((config) => {
  config.headers.Authorization = `Bearer ${localStorage.getItem('token') || ''}`;
  return config;
});

const data = (request) => request.then((response) => response.data);
export const listCommunityRides = () => data(api.get('/'));
export const quoteCommunityRide = (trip) => data(api.post('/quote', trip));
export const requestCommunityRide = (trip) => data(api.post('/', trip));
export const offerCommunityRide = (id, price) => data(api.post(`/${id}/offer`, { price }));
export const decideCommunityRide = (id, offerId, decision) => data(api.post(`/${id}/decision`, { offerId, decision }));
export const getTransportProfile = () => data(api.get('/transport'));
export const saveTransportProfile = (profile) => data(api.put('/transport', profile));
