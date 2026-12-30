// Module: Adaptive Assistance | Thin wrappers around the Web Speech API

export const isSpeechSynthesisSupported = () => typeof window !== 'undefined' && 'speechSynthesis' in window;

export const getSpeechRecognitionCtor = () => {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
};

export const isSpeechRecognitionSupported = () => Boolean(getSpeechRecognitionCtor());

let cachedVoices = [];

export const loadVoices = () => new Promise((resolve) => {
  if (!isSpeechSynthesisSupported()) {
    resolve([]);
    return;
  }

  const voices = window.speechSynthesis.getVoices();
  if (voices.length) {
    cachedVoices = voices;
    resolve(voices);
    return;
  }

  const handle = () => {
    cachedVoices = window.speechSynthesis.getVoices();
    window.speechSynthesis.removeEventListener('voiceschanged', handle);
    resolve(cachedVoices);
  };
  window.speechSynthesis.addEventListener('voiceschanged', handle);
  window.setTimeout(() => resolve(window.speechSynthesis.getVoices()), 1500);
});

/**
 * Speak text. Resolves when finished (or immediately if unsupported).
 * options: { rate, pitch, voiceURI, lang, interrupt, onBoundary }
 */
export const speak = (text, options = {}) => new Promise((resolve) => {
  const content = String(text || '').trim();
  if (!content || !isSpeechSynthesisSupported()) {
    resolve(false);
    return;
  }

  const synth = window.speechSynthesis;
  if (options.interrupt !== false) synth.cancel();

  const utterance = new SpeechSynthesisUtterance(content);
  utterance.rate = Number(options.rate) || 1;
  utterance.pitch = Number(options.pitch) || 1;
  if (options.lang) utterance.lang = options.lang;

  const voices = cachedVoices.length ? cachedVoices : synth.getVoices();
  const voice = options.voiceURI ? voices.find((item) => item.voiceURI === options.voiceURI) : null;
  if (voice) utterance.voice = voice;

  if (options.onBoundary) utterance.onboundary = options.onBoundary;
  utterance.onend = () => resolve(true);
  utterance.onerror = () => resolve(false);

  synth.speak(utterance);
});

export const cancelSpeech = () => {
  if (isSpeechSynthesisSupported()) window.speechSynthesis.cancel();
};

export const vibrate = (pattern = 30) => {
  try {
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // Vibration is best-effort only.
  }
};
