// Module: Adaptive Assistance | Client-side defaults (mirror of the server schema)

export const DEFAULT_PROFILE = {
  display: {
    textScale: 1,
    highContrast: false,
    reduceMotion: false,
    largeTargets: false,
    readableSpacing: false,
    strongFocus: true,
    grayscale: false
  },
  voice: {
    enabled: true,
    language: 'en-US',
    speakFeedback: true,
    continuous: false
  },
  reader: {
    enabled: true,
    rate: 0.95,
    pitch: 1,
    voiceURI: '',
    highlight: true,
    captions: true,
    haptics: true,
    tapToRead: false
  },
  gestures: {
    enabled: false,
    sensitivity: 3,
    mappings: {
      shake: 'sos',
      tiltLeft: 'back',
      tiltRight: 'forward',
      tiltForward: 'scrollDown',
      tiltBack: 'scrollUp',
      doubleTap: 'readPage'
    }
  },
  vision: {
    minConfidence: 0.5,
    speakResults: true,
    announceIntervalSec: 4,
    maxResults: 5
  },
  adaptive: {
    autoAdapt: true,
    dismissedSuggestions: []
  },
  assistNotes: ''
};

// Senior accounts start with friendlier defaults.
export const SENIOR_STARTER_OVERRIDES = {
  display: { textScale: 1.15, largeTargets: true },
  reader: { rate: 0.9 }
};

export const GESTURE_ACTION_OPTIONS = [
  { value: 'none', label: 'Do nothing' },
  { value: 'back', label: 'Go back' },
  { value: 'forward', label: 'Go forward' },
  { value: 'home', label: 'Open dashboard' },
  { value: 'scrollUp', label: 'Scroll up' },
  { value: 'scrollDown', label: 'Scroll down' },
  { value: 'readPage', label: 'Read this page aloud' },
  { value: 'stopReading', label: 'Stop reading' },
  { value: 'startVoice', label: 'Start voice command' },
  { value: 'objectIdentifier', label: 'Open object identifier' },
  { value: 'sos', label: 'Start SOS countdown (seniors)' }
];

export const GESTURE_LABELS = {
  shake: 'Shake the phone',
  tiltLeft: 'Tilt left',
  tiltRight: 'Tilt right',
  tiltForward: 'Tilt forward (top away)',
  tiltBack: 'Tilt back (top towards you)',
  doubleTap: 'Double knock on the phone'
};

export const VOICE_LANGUAGES = [
  { value: 'en-US', label: 'English (US)' },
  { value: 'en-GB', label: 'English (UK)' },
  { value: 'en-PK', label: 'English (Pakistan)' },
  { value: 'ur-PK', label: 'Urdu (Pakistan)' }
];

const isPlainObject = (value) => value && typeof value === 'object' && !Array.isArray(value);

export const deepMerge = (base, patch) => {
  if (!isPlainObject(patch)) return base;
  const out = { ...base };
  Object.entries(patch).forEach(([key, value]) => {
    out[key] = isPlainObject(value) && isPlainObject(base?.[key])
      ? deepMerge(base[key], value)
      : value;
  });
  return out;
};

export const normalizeProfile = (profile) => deepMerge(DEFAULT_PROFILE, profile || {});

export const isSeniorRole = (role) => role === 'elder' || role === 'senior';
