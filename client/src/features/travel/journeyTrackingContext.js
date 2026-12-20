import { createContext, useContext } from 'react';

const idleTracking = {
  activeJourney: null,
  status: 'idle',
  location: null,
  error: null,
  lastUpdate: null
};

export const JourneyTrackingContext = createContext(idleTracking);
export const useJourneyTrackingState = () => useContext(JourneyTrackingContext);
