// Module: Adaptive Assistance | Multi-Modal Screen Reading (/adaptive/reader)
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { BookOpen, Pause, Play, Square, Volume2 } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import SettingToggle from '../components/SettingToggle';
import { useAdaptive, useReaderState } from '../core/adaptiveContext';
import { isSpeechSynthesisSupported, loadVoices } from '../core/speech';
import {
  pauseReading,
  readPage,
  readSelection,
  readText,
  resumeReading,
  stopReading
} from '../reader/screenReaderEngine';

const SAMPLE_TEXT = 'Good morning! You have one scheduled medication at 9 AM and a doctor appointment tomorrow at 11 AM. Use the controls below to pause, skip, or stop reading at any time.';

export default function ScreenReaderPage() {
  const navigate = useNavigate();
  const { profile, updateProfile, logEvent } = useAdaptive();
  const readerState = useReaderState();
  const [voices, setVoices] = useState([]);

  const supported = isSpeechSynthesisSupported();
  const { reader } = profile;

  useEffect(() => {
    loadVoices().then(setVoices);
  }, []);

  const setReader = (patch) => updateProfile({ reader: patch });

  const handleReadSample = () => {
    readText(SAMPLE_TEXT);
    logEvent('screen_read', 'sample', 'playground');
  };

  const handleReadSelection = () => {
    const count = readSelection();
    if (count > 0) logEvent('screen_read', 'selection');
  };

  const isReading = readerState.status === 'reading';
  const isPaused = readerState.status === 'paused';

  return (
    <FeaturePage
      title="Multi-Modal Screen Reading"
      description="Combines spoken narration, visual element highlighting, live captions, and haptic feedback."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={() => readPage()}>
            <Volume2 size={18} /> Read This Page
          </Button>
          {(isReading || isPaused) && (
            <Button variant="danger" onClick={stopReading}>
              <Square size={16} /> Stop
            </Button>
          )}
        </div>
      )}
    >
      {!supported && (
        <StatusAlert variant="warning">
          Speech synthesis is not supported in this browser. Live captions and visual highlighting will still work.
        </StatusAlert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <FeatureCard>
            <h2 className="mb-4 text-lg font-bold text-brand-primary">Multi-Modal Output Channels</h2>
            <div className="space-y-3">
              <SettingToggle
                id="reader-enabled"
                label="Show Quick Read-Aloud Button"
                description="Keep the Read Page button in the floating dock."
                checked={reader.enabled}
                onChange={(value) => setReader({ enabled: value })}
              />
              <SettingToggle
                id="reader-highlight"
                label="Visual Highlighting"
                description="Highlight and scroll to each paragraph or button as it is read."
                checked={reader.highlight}
                onChange={(value) => setReader({ highlight: value })}
              />
              <SettingToggle
                id="reader-captions"
                label="Live Captions Bar"
                description="Display large, high-contrast captions on screen while reading aloud."
                checked={reader.captions}
                onChange={(value) => setReader({ captions: value })}
              />
              <SettingToggle
                id="reader-haptics"
                label="Haptic Pulse Feedback"
                description="Gentle vibration cue on mobile devices when advancing to each new item."
                checked={reader.haptics}
                onChange={(value) => setReader({ haptics: value })}
              />
              <SettingToggle
                id="reader-tap"
                label="Tap-to-Read Mode"
                description="Tap any heading, paragraph, card, or button on any page to hear it immediately."
                checked={reader.tapToRead}
                onChange={(value) => setReader({ tapToRead: value })}
              />
            </div>
          </FeatureCard>

          <FeatureCard>
            <h2 className="mb-4 text-lg font-bold text-brand-primary">Voice &amp; Speed</h2>
            <div className="space-y-5">
              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="reader-rate" className="text-sm font-semibold text-gray-900">
                    Reading Speed
                  </label>
                  <span className="text-sm font-bold text-brand-primary">{reader.rate.toFixed(2)}x</span>
                </div>
                <input
                  id="reader-rate"
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.05"
                  value={reader.rate}
                  onChange={(e) => setReader({ rate: Number(e.target.value) })}
                  className="aa-range mt-1"
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label htmlFor="reader-pitch" className="text-sm font-semibold text-gray-900">
                    Voice Pitch
                  </label>
                  <span className="text-sm font-bold text-brand-primary">{reader.pitch.toFixed(2)}</span>
                </div>
                <input
                  id="reader-pitch"
                  type="range"
                  min="0.5"
                  max="2"
                  step="0.05"
                  value={reader.pitch}
                  onChange={(e) => setReader({ pitch: Number(e.target.value) })}
                  className="aa-range mt-1"
                />
              </div>

              <div>
                <label htmlFor="reader-voice" className="block text-sm font-semibold text-gray-900">
                  Preferred System Voice
                </label>
                <select
                  id="reader-voice"
                  value={reader.voiceURI}
                  onChange={(e) => setReader({ voiceURI: e.target.value })}
                  className="mt-2 rounded-xl border border-gray-300 px-3 py-2 text-base"
                >
                  <option value="">System Default</option>
                  {voices.map((voice) => (
                    <option key={voice.voiceURI} value={voice.voiceURI}>
                      {voice.name} ({voice.lang})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </FeatureCard>
        </div>

        {/* Reading Playground */}
        <div className="space-y-4">
          <FeatureCard variant="info">
            <div className="mb-3 flex items-center gap-2">
              <BookOpen size={20} className="text-brand-primary" />
              <h2 className="text-lg font-bold text-brand-primary">Reading Playground</h2>
            </div>
            <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm leading-relaxed text-gray-800">
              {SAMPLE_TEXT}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button size="sm" variant="primary" onClick={handleReadSample}>
                <Play size={16} /> Read Sample
              </Button>
              {isReading && (
                <Button size="sm" variant="secondary" onClick={pauseReading}>
                  <Pause size={16} /> Pause
                </Button>
              )}
              {isPaused && (
                <Button size="sm" variant="secondary" onClick={resumeReading}>
                  <Play size={16} /> Resume
                </Button>
              )}
              <Button size="sm" variant="secondary" onClick={handleReadSelection}>
                Read Highlighted Text
              </Button>
            </div>
            <p className="mt-4 text-xs text-gray-600">
              Shortcuts: <kbd className="rounded bg-white px-1.5 py-0.5 font-mono">Alt+Shift+R</kbd> Read page,{' '}
              <kbd className="rounded bg-white px-1.5 py-0.5 font-mono">Alt+Shift+S</kbd> Stop.
            </p>
          </FeatureCard>
        </div>
      </div>
    </FeaturePage>
  );
}
