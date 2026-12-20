// Module: Adaptive Assistance | Adaptive Accessibility UI settings (/adaptive/accessibility)
import { useNavigate } from 'react-router-dom';
import { RotateCcw, Sparkles, Type } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import SettingToggle from '../components/SettingToggle';
import { useAdaptive } from '../core/adaptiveContext';

const TEXT_PRESETS = [
  { label: 'Compact (95%)', value: 0.95 },
  { label: 'Normal (100%)', value: 1 },
  { label: 'Large (125%)', value: 1.25 },
  { label: 'Extra Large (150%)', value: 1.5 },
  { label: 'Maximum (180%)', value: 1.8 }
];

export default function AccessibilitySettingsPage() {
  const navigate = useNavigate();
  const { profile, saving, syncError, updateProfile, resetProfile } = useAdaptive();
  const { display, adaptive } = profile;

  const setDisplay = (patch) => updateProfile({ display: patch });

  return (
    <FeaturePage
      title="Adaptive Accessibility UI"
      description="Customize text size, contrast, touch targets, spacing, and automatic adaptation."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <Button variant="secondary" size="sm" onClick={resetProfile}>
          <RotateCcw size={16} /> Reset Defaults
        </Button>
      )}
    >
      {syncError && <StatusAlert variant="warning">{syncError}</StatusAlert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Text scaling */}
          <FeatureCard>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Type size={20} className="text-brand-primary" />
                <h2 className="text-lg font-bold text-brand-primary">Text Size</h2>
              </div>
              <span className="rounded-full bg-brand-card px-3 py-1 text-sm font-bold text-brand-primary">
                {Math.round(display.textScale * 100)}%
              </span>
            </div>

            <label htmlFor="text-scale-range" className="sr-only">Text scale percentage</label>
            <input
              id="text-scale-range"
              type="range"
              min="0.9"
              max="2"
              step="0.05"
              value={display.textScale}
              onChange={(e) => setDisplay({ textScale: Number(e.target.value) })}
              className="aa-range"
            />

            <div className="mt-3 flex flex-wrap gap-2">
              {TEXT_PRESETS.map((preset) => (
                <Button
                  key={preset.value}
                  size="sm"
                  variant={Math.abs(display.textScale - preset.value) < 0.03 ? 'primary' : 'secondary'}
                  onClick={() => setDisplay({ textScale: preset.value })}
                >
                  {preset.label}
                </Button>
              ))}
            </div>
          </FeatureCard>

          {/* Visual & Motor toggles */}
          <FeatureCard>
            <h2 className="mb-4 text-lg font-bold text-brand-primary">Visual &amp; Motor Adaptations</h2>
            <div className="space-y-3">
              <SettingToggle
                id="toggle-high-contrast"
                label="High Contrast Mode"
                description="Boosts text contrast and strengthens card borders for easier reading."
                checked={display.highContrast}
                onChange={(value) => setDisplay({ highContrast: value })}
              />
              <SettingToggle
                id="toggle-large-targets"
                label="Large Touch Targets"
                description="Makes buttons, links, and controls taller and easier to tap accurately."
                checked={display.largeTargets}
                onChange={(value) => setDisplay({ largeTargets: value })}
              />
              <SettingToggle
                id="toggle-readable-spacing"
                label="Readable Text Spacing"
                description="Adds extra letter, word, and line spacing to reduce visual crowding."
                checked={display.readableSpacing}
                onChange={(value) => setDisplay({ readableSpacing: value })}
              />
              <SettingToggle
                id="toggle-strong-focus"
                label="Strong Focus Outlines"
                description="Draws a clear high-visibility outline around the active control."
                checked={display.strongFocus}
                onChange={(value) => setDisplay({ strongFocus: value })}
              />
              <SettingToggle
                id="toggle-reduce-motion"
                label="Reduce Motion"
                description="Turns off animations and smooth scrolling transitions."
                checked={display.reduceMotion}
                onChange={(value) => setDisplay({ reduceMotion: value })}
              />
              <SettingToggle
                id="toggle-grayscale"
                label="Grayscale Display"
                description="Removes color distractions for color sensitivity or glare reduction."
                checked={display.grayscale}
                onChange={(value) => setDisplay({ grayscale: value })}
              />
            </div>
          </FeatureCard>

          {/* Smart auto-adaptation */}
          <FeatureCard>
            <div className="mb-4 flex items-center gap-2">
              <Sparkles size={20} className="text-brand-primary" />
              <h2 className="text-lg font-bold text-brand-primary">Smart Adaptive Suggestions</h2>
            </div>
            <SettingToggle
              id="toggle-auto-adapt"
              label="Auto-suggest helpful adjustments"
              description="Notices missed taps, zooming, or repeated read-aloud use and offers one-tap improvements."
              checked={adaptive.autoAdapt}
              onChange={(value) => updateProfile({ adaptive: { autoAdapt: value } })}
            />
            {adaptive.dismissedSuggestions?.length > 0 && (
              <div className="mt-3">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updateProfile({ adaptive: { dismissedSuggestions: [] } })}
                >
                  Restore {adaptive.dismissedSuggestions.length} dismissed suggestion(s)
                </Button>
              </div>
            )}
          </FeatureCard>
        </div>

        {/* Live Preview */}
        <div className="space-y-4">
          <FeatureCard variant="info">
            <h2 className="text-lg font-bold text-brand-primary">Live Preview</h2>
            <p className="mt-2 text-sm text-gray-700">
              All changes apply immediately across the entire app and sync to your account{saving ? ' (saving...)' : ''}.
            </p>
            <div className="mt-4 rounded-xl border border-gray-200 bg-white p-4">
              <p className="font-bold text-gray-900">Morning Medication Reminder</p>
              <p className="mt-1 text-sm text-gray-700">
                Take 1 tablet of Vitamin D with breakfast at 8:30 AM.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                <Button size="sm" variant="primary">Mark Taken</Button>
                <Button size="sm" variant="secondary">Remind Later</Button>
              </div>
            </div>
          </FeatureCard>
        </div>
      </div>
    </FeaturePage>
  );
}
