// Module: Adaptive Assistance | Shared context + hooks (kept separate from the provider for fast-refresh)
import { createContext, useContext, useSyncExternalStore } from 'react';
import { readerStore } from '../reader/screenReaderEngine';

export const AdaptiveContext = createContext(null);

export const useAdaptive = () => {
  const value = useContext(AdaptiveContext);
  if (!value) {
    throw new Error('useAdaptive must be used inside <AdaptiveAssistanceProvider>');
  }
  return value;
};

/** Same as useAdaptive but returns null outside the provider (for optional consumers). */
export const useOptionalAdaptive = () => useContext(AdaptiveContext);

export const useReaderState = () => useSyncExternalStore(readerStore.subscribe, readerStore.getSnapshot);
