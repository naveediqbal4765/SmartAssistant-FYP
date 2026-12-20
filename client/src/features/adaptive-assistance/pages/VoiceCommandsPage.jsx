// Module: Adaptive Assistance | Voice Commands Navigation (/adaptive/voice)
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Mic, Play, Search } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import SettingToggle from '../components/SettingToggle';
import { useAdaptive } from '../core/adaptiveContext';
import { VOICE_LANGUAGES } from '../core/defaults';
import { isSpeechRecognitionSupported } from '../core/speech';
import { getCommandsForRole } from '../voice/voiceCommands';

export default function VoiceCommandsPage() {
  const navigate = useNavigate();
  const { role, profile, updateProfile, runAction, handleVoiceTranscript } = useAdaptive();
  const [testPhrase, setTestPhrase] = useState('');
  const [lastResult, setLastResult] = useState('');

  const supported = isSpeechRecognitionSupported();
  const { actions, navigation } = getCommandsForRole(role);

  const runPhrase = (phrase) => {
    const clean = String(phrase || '').trim();
    if (!clean) return;
    const outcome = handleVoiceTranscript(clean);
    setLastResult(outcome.ok ? `Executed: "${clean}"` : `Not recognized: "${clean}"`);
  };

  return (
    <FeaturePage
      title="Voice Commands Navigation"
      description="Control navigation, read screens aloud, adjust accessibility, or press buttons with your voice."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <Button variant="primary" onClick={() => runAction('startVoice')}>
          <Mic size={18} /> Start Listening
        </Button>
      )}
    >
      {!supported && (
        <StatusAlert variant="warning">
          Your browser does not support live microphone recognition (Web Speech API). You can still test and run commands by typing below, or open the app in Chrome or Edge.
        </StatusAlert>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Settings + Tester */}
        <div className="space-y-6 lg:col-span-1">
          <FeatureCard>
            <h2 className="mb-4 text-lg font-bold text-brand-primary">Voice Settings</h2>
            <div className="space-y-3">
              <SettingToggle
                id="voice-enabled"
                label="Show Voice Button"
                description="Keep the quick microphone button in the bottom-left dock."
                checked={profile.voice.enabled}
                onChange={(value) => updateProfile({ voice: { enabled: value } })}
              />
              <SettingToggle
                id="voice-feedback"
                label="Spoken Confirmations"
                description="Speak back what action was taken after each command."
                checked={profile.voice.speakFeedback}
                onChange={(value) => updateProfile({ voice: { speakFeedback: value } })}
              />
              <SettingToggle
                id="voice-continuous"
                label="Continuous Listening"
                description="Keep listening after a command finishes until you stop it."
                checked={profile.voice.continuous}
                onChange={(value) => updateProfile({ voice: { continuous: value } })}
              />
              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <label htmlFor="voice-lang" className="block text-sm font-semibold text-gray-900">
                  Recognition Language
                </label>
                <select
                  id="voice-lang"
                  value={profile.voice.language}
                  onChange={(e) => updateProfile({ voice: { language: e.target.value } })}
                  className="mt-2 rounded-xl border border-gray-300 px-3 py-2 text-base"
                >
                  {VOICE_LANGUAGES.map((lang) => (
                    <option key={lang.value} value={lang.value}>{lang.label}</option>
                  ))}
                </select>
              </div>
            </div>
          </FeatureCard>

          <FeatureCard>
            <h2 className="mb-2 text-lg font-bold text-brand-primary">Try a Command</h2>
            <p className="mb-3 text-sm text-gray-600">
              Speak using the button above, or type a phrase below to test how the voice parser responds.
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                runPhrase(testPhrase);
              }}
              className="space-y-3"
            >
              <div className="relative">
                <input
                  type="text"
                  value={testPhrase}
                  onChange={(e) => setTestPhrase(e.target.value)}
                  placeholder='e.g. "open medications" or "what time is it"'
                  aria-label="Test voice command phrase"
                  className="rounded-xl border border-gray-300 px-4 py-3 text-base"
                />
              </div>
              <Button type="submit" variant="primary" className="w-full">
                <Search size={16} /> Run Command
              </Button>
            </form>
            {lastResult && <p className="mt-3 text-sm font-medium text-brand-primary">{lastResult}</p>}
            <p className="mt-3 text-xs text-gray-500">
              Keyboard shortcut: <kbd className="rounded bg-gray-100 px-1.5 py-0.5 font-mono">Alt + Shift + V</kbd>
            </p>
          </FeatureCard>
        </div>

        {/* Role-aware command catalog */}
        <div className="space-y-6 lg:col-span-2">
          <FeatureCard>
            <h2 className="mb-1 text-lg font-bold text-brand-primary">Navigation Commands for Your Role</h2>
            <p className="mb-4 text-sm text-gray-600">
              Say &ldquo;open ...&rdquo; or &ldquo;go to ...&rdquo; followed by any destination below. Tap any item to try it now.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {navigation.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => runPhrase(cmd.examples[0] || `open ${cmd.label}`)}
                  className="motion-interactive flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-left hover:border-brand-primary hover:bg-white"
                >
                  <div>
                    <p className="font-semibold text-gray-900">{cmd.label}</p>
                    <p className="text-xs text-gray-600">&ldquo;{cmd.examples[0]}&rdquo;</p>
                  </div>
                  <Play size={16} className="shrink-0 text-brand-primary" />
                </button>
              ))}
            </div>
          </FeatureCard>

          <FeatureCard>
            <h2 className="mb-1 text-lg font-bold text-brand-primary">Action Commands</h2>
            <p className="mb-4 text-sm text-gray-600">
              Control scrolling, text size, reading aloud, or press any visible button by name.
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {actions.map((cmd) => (
                <button
                  key={cmd.id}
                  type="button"
                  onClick={() => runPhrase(cmd.examples[0])}
                  className="motion-interactive flex items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-3 text-left hover:border-brand-primary hover:bg-white"
                >
                  <div>
                    <p className="font-semibold text-gray-900">{cmd.label}</p>
                    <p className="text-xs text-gray-600">&ldquo;{cmd.examples.join('" or "')}&rdquo;</p>
                  </div>
                  <Play size={16} className="shrink-0 text-brand-primary" />
                </button>
              ))}
            </div>
          </FeatureCard>
        </div>
      </div>
    </FeaturePage>
  );
}
