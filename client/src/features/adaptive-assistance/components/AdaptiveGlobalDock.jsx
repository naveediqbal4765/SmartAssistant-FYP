// Module: Adaptive Assistance | Global floating dock (Voice, Multi-Modal Captions, Gestures, Adaptive Suggestions)
import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Accessibility,
  Mic,
  MicOff,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  X
} from 'lucide-react';
import Button from '../../../components/ui/Button';
import { overlayLayers } from '../../../components/ui/overlayLayers';
import { useAdaptive, useReaderState } from '../core/adaptiveContext';
import { getSpeechRecognitionCtor, vibrate } from '../core/speech';
import { createGestureRecognizer } from '../gestures/gestureEngine';
import {
  nextBlock,
  pauseReading,
  previousBlock,
  resumeReading,
  stopReading
} from '../reader/screenReaderEngine';

const NOTICE_AUTO_HIDE_MS = 5500;

export default function AdaptiveGlobalDock() {
  const navigate = useNavigate();
  const {
    enabled,
    profile,
    notice,
    clearNotice,
    announce,
    logEvent,
    runAction,
    handleVoiceTranscript,
    voiceTrigger,
    activeSuggestion,
    acceptSuggestion,
    dismissSuggestion
  } = useAdaptive();
  const reader = useReaderState();

  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const recognitionRef = useRef(null);
  const listeningRef = useRef(false);
  const continuousRef = useRef(false);

  useEffect(() => {
    continuousRef.current = Boolean(profile.voice.continuous);
  }, [profile.voice.continuous]);

  // Auto-dismiss transient notices
  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(clearNotice, NOTICE_AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [notice, clearNotice]);

  // ---------- Voice Recognition ----------
  const stopListening = useCallback(() => {
    listeningRef.current = false;
    setListening(false);
    setInterimText('');
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore already-stopped errors.
    }
    recognitionRef.current = null;
  }, []);

  const startListening = useCallback(() => {
    const Recognition = getSpeechRecognitionCtor();
    if (!Recognition) {
      announce('Voice commands are not supported in this browser. Try Chrome or Edge.', { tone: 'warning' });
      return;
    }

    stopReading();
    stopListening();

    const recognition = new Recognition();
    recognition.lang = profile.voice.language || 'en-US';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = Boolean(profile.voice.continuous);

    recognition.onstart = () => {
      listeningRef.current = true;
      setListening(true);
      if (profile.reader.haptics) vibrate(35);
    };

    recognition.onresult = (event) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const result = event.results[i];
        const transcript = result[0]?.transcript || '';
        if (result.isFinal) {
          setInterimText('');
          handleVoiceTranscript(transcript);
          if (!continuousRef.current) {
            stopListening();
          }
        } else {
          interim += transcript;
        }
      }
      if (interim) setInterimText(interim);
    };

    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        announce('Microphone permission was denied. Please allow microphone access.', { tone: 'warning' });
        stopListening();
      } else if (event.error === 'no-speech' && !continuousRef.current) {
        announce('I did not hear anything. Tap the microphone to try again.', { tone: 'info' });
        stopListening();
      } else if (event.error !== 'aborted') {
        stopListening();
      }
    };

    recognition.onend = () => {
      if (listeningRef.current && continuousRef.current) {
        try {
          recognition.start();
          return;
        } catch {
          // Fall through to clean stop.
        }
      }
      listeningRef.current = false;
      setListening(false);
      setInterimText('');
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
    } catch {
      stopListening();
    }
  }, [
    announce,
    handleVoiceTranscript,
    profile.reader.haptics,
    profile.voice.continuous,
    profile.voice.language,
    stopListening
  ]);

  const toggleListening = useCallback(() => {
    if (listeningRef.current) {
      stopListening();
    } else {
      startListening();
    }
  }, [startListening, stopListening]);

  // Triggered by keyboard shortcut or IMU gesture
  useEffect(() => {
    if (!voiceTrigger || !enabled) return undefined;
    const timer = window.setTimeout(() => startListening(), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [voiceTrigger]);

  useEffect(() => () => stopListening(), [stopListening]);

  // ---------- Global IMU Gesture Recognizer ----------
  useEffect(() => {
    if (!enabled || !profile.gestures.enabled) return undefined;

    const recognizer = createGestureRecognizer({
      sensitivity: profile.gestures.sensitivity,
      onGesture: (gesture) => {
        const action = profile.gestures.mappings?.[gesture] || 'none';
        if (action === 'none') return;
        if (profile.reader.haptics) vibrate([40, 30, 40]);
        logEvent('gesture', gesture, action);
        runAction(action, null, 'gesture');
      }
    });

    recognizer.start();
    return () => recognizer.stop();
  }, [
    enabled,
    logEvent,
    profile.gestures.enabled,
    profile.gestures.mappings,
    profile.gestures.sensitivity,
    profile.reader.haptics,
    runAction
  ]);

  if (!enabled) return null;

  const isReading = reader.status === 'reading' || reader.status === 'paused';
  const showCaptions = isReading && profile.reader.captions;

  return (
    <div data-reader-ignore="true">
      {/* Adaptive UI Suggestion Banner */}
      {activeSuggestion && (
        <div
          role="dialog"
          aria-label="Accessibility suggestion"
          className={`fixed bottom-24 left-4 right-4 mx-auto max-w-lg rounded-2xl border border-brand-primary/20 bg-white p-4 shadow-xl sm:left-6 sm:right-auto ${overlayLayers.popover}`}
        >
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-card text-brand-primary">
              <Sparkles size={20} />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-bold text-brand-primary">{activeSuggestion.title}</p>
              <p className="mt-1 text-sm text-gray-700">{activeSuggestion.message}</p>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button size="sm" variant="primary" onClick={acceptSuggestion}>
                  Yes, apply
                </Button>
                <Button size="sm" variant="secondary" onClick={() => dismissSuggestion(false)}>
                  Not now
                </Button>
                <Button size="sm" variant="ghost" onClick={() => dismissSuggestion(true)}>
                  Don&apos;t ask again
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Multi-Modal Screen Reader Caption Bar */}
      {showCaptions && (
        <div
          role="region"
          aria-label="Screen reader captions"
          className={`fixed bottom-24 left-1/2 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 rounded-2xl border border-brand-primary bg-brand-primary p-4 text-white shadow-2xl ${overlayLayers.popover}`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-brand-card">
                Reading aloud {reader.total > 1 ? `(${reader.index + 1} of ${reader.total})` : ''}
              </p>
              <p className="mt-1 text-base font-medium leading-snug text-white" aria-live="polite">
                {reader.caption}
              </p>
            </div>
            <button
              type="button"
              onClick={stopReading}
              aria-label="Stop reading"
              className="rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
            >
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={previousBlock}
              disabled={reader.index <= 0}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-40"
            >
              <SkipBack size={14} /> Previous
            </button>
            {reader.status === 'reading' ? (
              <button
                type="button"
                onClick={pauseReading}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-brand-primary hover:bg-gray-100"
              >
                <Pause size={14} /> Pause
              </button>
            ) : (
              <button
                type="button"
                onClick={resumeReading}
                className="inline-flex items-center gap-1 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-brand-primary hover:bg-gray-100"
              >
                <Play size={14} /> Resume
              </button>
            )}
            <button
              type="button"
              onClick={nextBlock}
              disabled={reader.index >= reader.total - 1}
              className="inline-flex items-center gap-1 rounded-lg bg-white/15 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/25 disabled:opacity-40"
            >
              <SkipForward size={14} /> Next
            </button>
            <button
              type="button"
              onClick={stopReading}
              className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <Square size={14} /> Stop
            </button>
          </div>
        </div>
      )}

      {/* Live Voice Transcript / Transient Notice Pill */}
      {(listening || notice) && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 left-4 max-w-sm rounded-2xl border px-4 py-3 shadow-lg sm:left-6 ${overlayLayers.popover} ${
            listening
              ? 'border-red-300 bg-red-50 text-red-900'
              : notice?.tone === 'warning'
                ? 'border-yellow-300 bg-yellow-50 text-yellow-900'
                : notice?.tone === 'success'
                  ? 'border-green-300 bg-green-50 text-green-900'
                  : 'border-gray-200 bg-white text-gray-900'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <p className="text-sm font-medium">
              {listening
                ? interimText
                  ? `Hearing: "${interimText}"`
                  : 'Listening... say a command (e.g. "open medications" or "read this page")'
                : notice?.message}
            </p>
            {!listening && notice && (
              <button
                type="button"
                onClick={clearNotice}
                aria-label="Dismiss notice"
                className="rounded p-0.5 text-gray-500 hover:bg-gray-100"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Bottom-left Floating Assistive Controls (SOS stays bottom-right) */}
      <div
        className={`fixed bottom-6 left-4 flex items-center gap-2 rounded-full border border-brand-primary/20 bg-white/95 p-1.5 shadow-xl backdrop-blur sm:left-6 ${overlayLayers.popover}`}
        role="toolbar"
        aria-label="Adaptive assistance quick controls"
      >
        {profile.voice.enabled && (
          <button
            type="button"
            onClick={toggleListening}
            aria-label={listening ? 'Stop voice listening' : 'Start voice command'}
            title={listening ? 'Stop listening' : 'Voice command (Alt+Shift+V)'}
            className={`motion-interactive flex h-12 w-12 items-center justify-center rounded-full font-semibold transition focus:outline-none focus:ring-2 focus:ring-brand-primary focus:ring-offset-2 ${
              listening
                ? 'aa-listening bg-red-600 text-white hover:bg-red-700'
                : 'bg-brand-primary text-white hover:bg-brand-secondary'
            }`}
          >
            {listening ? <MicOff size={20} /> : <Mic size={20} />}
          </button>
        )}

        {profile.reader.enabled && (
          <button
            type="button"
            onClick={() => (isReading ? stopReading() : runAction('readPage', null, 'dock'))}
            aria-label={isReading ? 'Stop reading page' : 'Read this page aloud'}
            title={isReading ? 'Stop reading (Alt+Shift+S)' : 'Read page aloud (Alt+Shift+R)'}
            className={`motion-interactive flex h-12 w-12 items-center justify-center rounded-full transition focus:outline-none focus:ring-2 focus:ring-brand-primary focus:ring-offset-2 ${
              isReading
                ? 'bg-amber-500 text-white hover:bg-amber-600'
                : 'bg-gray-100 text-brand-primary hover:bg-brand-card'
            }`}
          >
            {isReading ? <Square size={18} /> : <Volume2 size={20} />}
          </button>
        )}

        <button
          type="button"
          onClick={() => navigate('/adaptive')}
          aria-label="Open Adaptive Assistance hub"
          title="Adaptive Assistance hub"
          className="motion-interactive flex h-12 w-12 items-center justify-center rounded-full bg-gray-100 text-brand-primary hover:bg-brand-card focus:outline-none focus:ring-2 focus:ring-brand-primary focus:ring-offset-2"
        >
          <Accessibility size={20} />
        </button>
      </div>
    </div>
  );
}
