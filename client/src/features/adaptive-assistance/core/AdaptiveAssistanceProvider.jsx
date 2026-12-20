// Module: Adaptive Assistance | Global provider
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import '../adaptive.css';
import { AdaptiveContext } from './adaptiveContext';
import {
  DEFAULT_PROFILE,
  SENIOR_STARTER_OVERRIDES,
  deepMerge,
  isSeniorRole,
  normalizeProfile
} from './defaults';
import { cancelSpeech, loadVoices, speak } from './speech';
import {
  SIGNAL_THRESHOLDS,
  SIGNAL_TO_SUGGESTION,
  SUGGESTIONS,
  attachSignalTracker
} from './adaptiveEngine';
import {
  configureReader,
  pauseReading,
  readElement,
  readPage,
  resumeReading,
  setReaderBlockListener,
  stopReading
} from '../reader/screenReaderEngine';
import { findClickableByText, matchVoiceCommand } from '../voice/voiceCommands';
import { fetchMyAdaptiveProfile, saveMyAdaptiveProfile, sendAssistanceEvents } from '../services/adaptiveApi';
import { getChatSocket } from '../../communication/chat/services/socket';

const CACHE_PREFIX = 'adaptiveProfile:';
const SAVE_DEBOUNCE_MS = 700;
const EVENT_FLUSH_MS = 8000;
const SUGGESTION_COOLDOWN_MS = 2 * 60 * 1000;
const TAP_TO_READ_SELECTOR = 'h1,h2,h3,h4,h5,h6,p,li,label,td,th,button,a[href],[role="button"],img[alt],[data-read],span,div';

const HTML_CLASS_MAP = {
  highContrast: 'aa-high-contrast',
  reduceMotion: 'aa-reduce-motion',
  largeTargets: 'aa-large-targets',
  readableSpacing: 'aa-readable-spacing',
  strongFocus: 'aa-strong-focus',
  grayscale: 'aa-grayscale'
};

const readStoredUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
};

const readCachedProfile = (userId) => {
  if (!userId) return null;
  try {
    return JSON.parse(localStorage.getItem(`${CACHE_PREFIX}${userId}`) || 'null');
  } catch {
    return null;
  }
};

const clampScale = (value) => Math.min(2, Math.max(0.9, Math.round(value * 100) / 100));

export default function AdaptiveAssistanceProvider({ enabled, role, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const user = useMemo(() => (enabled ? readStoredUser() : {}), [enabled]);
  const userId = String(user._id || user.id || '');
  const senior = isSeniorRole(role);

  const [profile, setProfile] = useState(() => normalizeProfile(readCachedProfile(userId)));
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [syncError, setSyncError] = useState('');
  const [notice, setNotice] = useState(null);
  const [voiceTrigger, setVoiceTrigger] = useState(0);
  const [activeSuggestion, setActiveSuggestion] = useState(null);

  const profileRef = useRef(profile);
  const pendingPatchRef = useRef(null);
  const saveTimerRef = useRef(null);
  const eventQueueRef = useRef([]);
  const signalCountsRef = useRef({});
  const lastSuggestionAtRef = useRef(0);
  const sessionDismissedRef = useRef(new Set());
  const pathRef = useRef(location.pathname);

  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    pathRef.current = location.pathname;
  }, [location.pathname]);

  // ---------- notices & feedback ----------
  const showNotice = useCallback((message, tone = 'info') => {
    setNotice({ id: Date.now() + Math.random(), message, tone });
  }, []);

  const announce = useCallback((message, { tone = 'info', force = false } = {}) => {
    if (!message) return;
    showNotice(message, tone);
    const current = profileRef.current;
    if (force || current.voice.speakFeedback) {
      speak(message, {
        rate: current.reader.rate,
        pitch: current.reader.pitch,
        voiceURI: current.reader.voiceURI,
        lang: current.voice.language
      });
    }
  }, [showNotice]);

  // ---------- event logging ----------
  const logEvent = useCallback((type, label = '', detail = '') => {
    if (!enabled) return;
    eventQueueRef.current.push({ type, label, detail, path: pathRef.current, at: new Date().toISOString() });
  }, [enabled]);

  const flushEvents = useCallback(async () => {
    if (!eventQueueRef.current.length) return;
    const batch = eventQueueRef.current.splice(0, 50);
    try {
      await sendAssistanceEvents(batch);
    } catch {
      // Telemetry is best-effort; drop on failure to avoid unbounded growth.
    }
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    const intervalId = window.setInterval(flushEvents, EVENT_FLUSH_MS);
    return () => {
      window.clearInterval(intervalId);
      flushEvents();
    };
  }, [enabled, flushEvents]);

  // ---------- persistence ----------
  const persistCache = useCallback((next) => {
    if (!userId) return;
    try {
      localStorage.setItem(`${CACHE_PREFIX}${userId}`, JSON.stringify(next));
    } catch {
      // Ignore quota errors.
    }
  }, [userId]);

  const flushSave = useCallback(async () => {
    const patch = pendingPatchRef.current;
    pendingPatchRef.current = null;
    if (!patch) return;
    setSaving(true);
    try {
      const saved = await saveMyAdaptiveProfile(patch);
      setSyncError('');
      // Server is the source of truth for validated values, but keep any newer local edits.
      if (!pendingPatchRef.current) {
        const next = normalizeProfile(saved);
        setProfile(next);
        persistCache(next);
      }
    } catch (err) {
      setSyncError(err.message);
    } finally {
      setSaving(false);
    }
  }, [persistCache]);

  const updateProfile = useCallback((patch, { log = true } = {}) => {
    const next = deepMerge(profileRef.current, patch);
    profileRef.current = next;
    setProfile(next);
    persistCache(next);
    pendingPatchRef.current = deepMerge(pendingPatchRef.current || {}, patch);
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    saveTimerRef.current = window.setTimeout(flushSave, SAVE_DEBOUNCE_MS);
    if (log) logEvent('settings_changed', Object.keys(patch).join(', '));
    return next;
  }, [flushSave, logEvent, persistCache]);

  const resetProfile = useCallback(() => {
    const starter = senior ? deepMerge(DEFAULT_PROFILE, SENIOR_STARTER_OVERRIDES) : DEFAULT_PROFILE;
    const { assistNotes, ...rest } = starter;
    void assistNotes;
    updateProfile(rest);
  }, [senior, updateProfile]);

  // Initial load from the server.
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    let cancelled = false;

    fetchMyAdaptiveProfile()
      .then((serverProfile) => {
        if (cancelled) return;
        const next = normalizeProfile(serverProfile);
        const isFresh = serverProfile?.createdAt && serverProfile.createdAt === serverProfile.updatedAt;
        setProfile(next);
        persistCache(next);
        setSyncError('');
        if (isFresh && senior) {
          updateProfile(SENIOR_STARTER_OVERRIDES, { log: false });
        }
      })
      .catch((err) => {
        if (!cancelled) setSyncError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });

    loadVoices();

    return () => {
      cancelled = true;
    };
    // updateProfile intentionally omitted: only run on login / user change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, userId, senior, persistCache]);

  // Flush unsaved edits when unmounting (e.g. logout).
  useEffect(() => () => {
    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    if (pendingPatchRef.current) flushSave();
  }, [flushSave]);

  // Live updates from caregivers (or the same senior on another device).
  useEffect(() => {
    if (!enabled || !userId) return undefined;
    const socket = getChatSocket();
    const handleUpdate = (payload) => {
      if (String(payload?.userId) !== userId || !payload.profile) return;
      if (String(payload.updatedBy) === userId) return;
      const next = normalizeProfile(payload.profile);
      setProfile(next);
      persistCache(next);
      announce(`${payload.updatedByName || 'Your caregiver'} updated your accessibility settings.`, { tone: 'success' });
    };
    socket.on('ADAPTIVE_PROFILE_UPDATED', handleUpdate);
    return () => socket.off('ADAPTIVE_PROFILE_UPDATED', handleUpdate);
  }, [announce, enabled, persistCache, userId]);

  // ---------- apply display adaptations to <html> ----------
  useEffect(() => {
    const root = document.documentElement;
    const display = profile.display;
    Object.entries(HTML_CLASS_MAP).forEach(([key, className]) => {
      root.classList.toggle(className, Boolean(enabled && display[key]));
    });
    root.style.fontSize = enabled && display.textScale !== 1 ? `${display.textScale * 100}%` : '';
  }, [enabled, profile.display]);

  useEffect(() => () => {
    const root = document.documentElement;
    Object.values(HTML_CLASS_MAP).forEach((className) => root.classList.remove(className));
    root.style.fontSize = '';
    stopReading();
  }, []);

  useEffect(() => {
    configureReader({
      rate: profile.reader.rate,
      pitch: profile.reader.pitch,
      voiceURI: profile.reader.voiceURI,
      lang: profile.voice.language,
      highlight: profile.reader.highlight,
      haptics: profile.reader.haptics,
      reduceMotion: profile.display.reduceMotion
    });
  }, [profile.reader, profile.voice.language, profile.display.reduceMotion]);

  useEffect(() => {
    if (!enabled) stopReading();
  }, [enabled]);

  // Stop reading when the route changes; the old page is gone.
  useEffect(() => {
    stopReading();
  }, [location.pathname]);

  // ---------- adaptive suggestions ----------
  const considerSuggestion = useCallback((suggestionId) => {
    const current = profileRef.current;
    const suggestion = SUGGESTIONS[suggestionId];
    if (!suggestion || !current.adaptive.autoAdapt) return;
    if (current.adaptive.dismissedSuggestions.includes(suggestionId)) return;
    if (sessionDismissedRef.current.has(suggestionId)) return;
    if (!suggestion.applies(current)) return;
    if (Date.now() - lastSuggestionAtRef.current < SUGGESTION_COOLDOWN_MS) return;
    lastSuggestionAtRef.current = Date.now();
    setActiveSuggestion(suggestion);
  }, []);

  const recordSignal = useCallback((signal) => {
    const counts = signalCountsRef.current;
    counts[signal] = (counts[signal] || 0) + 1;
    const threshold = SIGNAL_THRESHOLDS[signal] || 1;
    if (counts[signal] >= threshold) {
      counts[signal] = 0;
      considerSuggestion(SIGNAL_TO_SUGGESTION[signal]);
    }
  }, [considerSuggestion]);

  useEffect(() => {
    if (!enabled || !loaded) return undefined;
    return attachSignalTracker(recordSignal);
  }, [enabled, loaded, recordSignal]);

  const acceptSuggestion = useCallback(() => {
    const suggestion = activeSuggestion;
    if (!suggestion) return;
    setActiveSuggestion(null);
    if (suggestion.patch) {
      updateProfile(suggestion.patch(profileRef.current), { log: false });
      logEvent('adaptation_applied', suggestion.id, suggestion.title);
      announce('Done. You can change this any time in Accessibility settings.', { tone: 'success' });
    }
    if (suggestion.route) navigate(suggestion.route);
  }, [activeSuggestion, announce, logEvent, navigate, updateProfile]);

  const dismissSuggestion = useCallback((forever = false) => {
    const suggestion = activeSuggestion;
    setActiveSuggestion(null);
    if (!suggestion) return;
    sessionDismissedRef.current.add(suggestion.id);
    if (forever) {
      const list = Array.from(new Set([...profileRef.current.adaptive.dismissedSuggestions, suggestion.id]));
      updateProfile({ adaptive: { dismissedSuggestions: list } }, { log: false });
    }
  }, [activeSuggestion, updateProfile]);

  // Reader block callback -> count page reads for the tap-to-read suggestion.
  useEffect(() => {
    setReaderBlockListener(null);
  }, []);

  // ---------- actions ----------
  const resolveVaultRoute = useCallback(() => {
    if (senior && userId) return `/health/vault/${userId}`;
    if (user.linkedSeniorId) return `/health/vault/${user.linkedSeniorId}`;
    return '/health/vault';
  }, [senior, user.linkedSeniorId, userId]);

  const performAction = useCallback((action, args = null, source = 'ui') => {
    const current = profileRef.current;
    const scrollBehavior = current.display.reduceMotion ? 'auto' : 'smooth';

    switch (action) {
      case 'none':
        return { ok: true };
      case 'back':
        navigate(-1);
        return { ok: true, message: 'Going back' };
      case 'forward':
        navigate(1);
        return { ok: true, message: 'Going forward' };
      case 'home':
        navigate('/dashboard');
        return { ok: true, message: 'Opening dashboard' };
      case 'scrollDown':
        window.scrollBy({ top: window.innerHeight * 0.7, behavior: scrollBehavior });
        return { ok: true, message: 'Scrolling down' };
      case 'scrollUp':
        window.scrollBy({ top: -window.innerHeight * 0.7, behavior: scrollBehavior });
        return { ok: true, message: 'Scrolling up' };
      case 'scrollTop':
        window.scrollTo({ top: 0, behavior: scrollBehavior });
        return { ok: true, message: 'At the top' };
      case 'readPage': {
        const count = readPage();
        logEvent('screen_read', 'page', `${count} blocks`);
        recordSignal('pageRead');
        return { ok: count > 0, silent: true };
      }
      case 'stopReading':
        stopReading();
        cancelSpeech();
        return { ok: true, silent: true };
      case 'pauseReading':
        pauseReading();
        return { ok: true, silent: true };
      case 'resumeReading':
        resumeReading();
        return { ok: true, silent: true };
      case 'startVoice':
        setVoiceTrigger((value) => value + 1);
        return { ok: true, silent: true };
      case 'objectIdentifier':
        navigate('/adaptive/vision');
        return { ok: true, message: 'Opening the object identifier' };
      case 'sos':
        if (!senior) {
          return { ok: false, message: 'Emergency SOS is available on senior accounts.' };
        }
        window.dispatchEvent(new CustomEvent('adaptive:sos-request', { detail: { source } }));
        return { ok: true, message: 'Starting emergency countdown. Say stop or press cancel if you are okay.', tone: 'warning' };
      case 'textBigger': {
        const value = clampScale(current.display.textScale + 0.15);
        updateProfile({ display: { textScale: value } });
        return { ok: true, message: `Text size ${Math.round(value * 100)} percent` };
      }
      case 'textSmaller': {
        const value = clampScale(current.display.textScale - 0.15);
        updateProfile({ display: { textScale: value } });
        return { ok: true, message: `Text size ${Math.round(value * 100)} percent` };
      }
      case 'contrastOn':
        updateProfile({ display: { highContrast: true } });
        return { ok: true, message: 'High contrast on' };
      case 'contrastOff':
        updateProfile({ display: { highContrast: false } });
        return { ok: true, message: 'High contrast off' };
      case 'tellTime':
        return { ok: true, message: `It is ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` };
      case 'tellDate':
        return { ok: true, message: `Today is ${new Date().toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}` };
      case 'showHelp':
        navigate('/adaptive/voice');
        return { ok: true, message: 'Here is everything you can say.' };
      case 'clickByText': {
        const el = findClickableByText(args);
        if (!el) return { ok: false, message: `I could not find a button called ${args}.` };
        const label = (el.getAttribute('aria-label') || el.innerText || args).trim().split('\n')[0];
        el.classList.add('aa-voice-target');
        window.setTimeout(() => el.classList.remove('aa-voice-target'), 900);
        el.focus?.();
        el.click();
        return { ok: true, message: `Pressed ${label}` };
      }
      case 'navigate': {
        const route = args === '__vault__' ? resolveVaultRoute() : args;
        if (route) navigate(route);
        return { ok: Boolean(route) };
      }
      default:
        return { ok: false, message: 'That action is not available.' };
    }
  }, [logEvent, navigate, recordSignal, resolveVaultRoute, senior, updateProfile]);

  const runAction = useCallback((action, args, source = 'ui') => {
    const result = performAction(action, args, source);
    if (result?.message && !result.silent) {
      announce(result.message, { tone: result.tone || (result.ok ? 'info' : 'warning') });
    }
    return result;
  }, [announce, performAction]);

  const handleVoiceTranscript = useCallback((transcript) => {
    const match = matchVoiceCommand(transcript, role);
    if (!match) {
      logEvent('voice_unrecognized', String(transcript).slice(0, 120));
      recordSignal('voiceUnrecognized');
      announce(`Sorry, I did not understand "${transcript}". Say "what can I say" for help.`, { tone: 'warning' });
      return { ok: false };
    }

    const { command, args } = match;
    logEvent('voice_command', command.label, String(transcript).slice(0, 200));

    if (command.type === 'navigate') {
      performAction('navigate', command.route, 'voice');
      announce(`Opening ${command.label}`);
      return { ok: true, command };
    }

    const result = runAction(command.action, args, 'voice');
    return { ...result, command };
  }, [announce, logEvent, performAction, recordSignal, role, runAction]);

  // ---------- tap-to-read ----------
  useEffect(() => {
    if (!enabled || !profile.reader.enabled || !profile.reader.tapToRead) return undefined;
    const handleClick = (event) => {
      const target = event.target;
      if (!(target instanceof Element) || target.closest('[data-reader-ignore]')) return;
      const el = target.closest(TAP_TO_READ_SELECTOR);
      if (!el || !(el.innerText || el.getAttribute('aria-label') || el.getAttribute('alt'))) return;
      readElement(el);
      logEvent('screen_read', 'tap', el.tagName.toLowerCase());
    };
    document.addEventListener('click', handleClick, true);
    return () => document.removeEventListener('click', handleClick, true);
  }, [enabled, logEvent, profile.reader.enabled, profile.reader.tapToRead]);

  // ---------- keyboard shortcuts (Alt + Shift + key) ----------
  useEffect(() => {
    if (!enabled) return undefined;
    const handleKeyDown = (event) => {
      if (!event.altKey || !event.shiftKey) return;
      const map = { KeyV: 'startVoice', KeyR: 'readPage', KeyS: 'stopReading', Equal: 'textBigger', Minus: 'textSmaller', KeyH: 'home' };
      const action = map[event.code];
      if (!action) return;
      event.preventDefault();
      runAction(action, null, 'keyboard');
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enabled, runAction]);

  const value = useMemo(() => ({
    enabled,
    role,
    isSenior: senior,
    userId,
    profile,
    loaded,
    saving,
    syncError,
    notice,
    clearNotice: () => setNotice(null),
    updateProfile,
    resetProfile,
    announce,
    logEvent,
    runAction,
    handleVoiceTranscript,
    voiceTrigger,
    activeSuggestion,
    acceptSuggestion,
    dismissSuggestion
  }), [
    enabled, role, senior, userId, profile, loaded, saving, syncError, notice,
    updateProfile, resetProfile, announce, logEvent, runAction, handleVoiceTranscript,
    voiceTrigger, activeSuggestion, acceptSuggestion, dismissSuggestion
  ]);

  return <AdaptiveContext.Provider value={value}>{children}</AdaptiveContext.Provider>;
}
