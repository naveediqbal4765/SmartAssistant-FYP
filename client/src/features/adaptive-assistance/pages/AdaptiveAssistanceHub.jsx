// Module: Adaptive Assistance | Role-aware hub page (/adaptive)
import { useNavigate } from 'react-router-dom';
import {
  Accessibility,
  ChevronRight,
  ClipboardList,
  Eye,
  HeartHandshake,
  Mic,
  ScanEye,
  Settings2,
  Smartphone,
  Sparkles,
  Volume2
} from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import { useAdaptive } from '../core/adaptiveContext';

const CORE_TOOLS = [
  {
    title: 'Voice Commands Navigation',
    description: 'Navigate screens, press buttons, read pages, or trigger SOS hands-free using your voice.',
    route: '/adaptive/voice',
    icon: Mic,
    badgeKey: 'voice'
  },
  {
    title: 'Adaptive Accessibility UI',
    description: 'Adjust text size, high contrast, button sizes, spacing, motion, and smart auto-adaptation.',
    route: '/adaptive/accessibility',
    icon: Accessibility,
    badgeKey: 'display'
  },
  {
    title: 'Computer Vision Object Identifier',
    description: 'Point your camera or upload a photo to identify everyday objects and hear them described aloud.',
    route: '/adaptive/vision',
    icon: ScanEye,
    badgeKey: 'vision'
  },
  {
    title: 'IMU-Based Gesture Control',
    description: 'Use phone tilt, double-knock, or shake gestures to navigate, scroll, read aloud, or trigger SOS.',
    route: '/adaptive/gestures',
    icon: Smartphone,
    badgeKey: 'gestures'
  },
  {
    title: 'Multi-Modal Screen Reading',
    description: 'Listen to any page with synchronized visual highlights, live captions, haptics, and tap-to-read.',
    route: '/adaptive/reader',
    icon: Volume2,
    badgeKey: 'reader'
  }
];

export default function AdaptiveAssistanceHub() {
  const navigate = useNavigate();
  const { role, isSenior, profile, saving, syncError, updateProfile, runAction } = useAdaptive();
  const isCaregiver = role === 'caregiver';
  const isVolunteer = role === 'volunteer';

  const getStatusLabel = (badgeKey) => {
    if (badgeKey === 'voice') return profile.voice.enabled ? 'Enabled' : 'Off';
    if (badgeKey === 'display') return `Text ${Math.round(profile.display.textScale * 100)}%`;
    if (badgeKey === 'vision') return profile.vision.speakResults ? 'Audio On' : 'Visual Only';
    if (badgeKey === 'gestures') return profile.gestures.enabled ? 'Active' : 'Off';
    if (badgeKey === 'reader') return profile.reader.tapToRead ? 'Tap-to-Read' : profile.reader.enabled ? 'Ready' : 'Off';
    return '';
  };

  const subtitle = isCaregiver
    ? 'Configure your linked senior\'s accessibility settings remotely, review assistive usage insights, and customize your own view.'
    : isVolunteer
      ? 'Review accessibility briefings for seniors you are assisting, and use hands-free voice, vision, and gesture tools.'
      : 'Personalize how you see, hear, and control the app with voice, gestures, object recognition, and adaptive display.';

  return (
    <FeaturePage
      title="Adaptive Assistance"
      description={subtitle}
      backLabel="Dashboard"
      onBack={() => navigate('/dashboard')}
      actions={(
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => runAction('readPage')}>
            <Volume2 size={16} /> Read Page
          </Button>
          <Button variant="primary" size="sm" onClick={() => runAction('startVoice')}>
            <Mic size={16} /> Speak Command
          </Button>
        </div>
      )}
    >
      {syncError && <StatusAlert variant="warning">{syncError}</StatusAlert>}

      {/* Role-specific priority banner */}
      {isCaregiver && (
        <FeatureCard variant="info" className="mb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-primary text-white">
                <Settings2 size={24} />
              </span>
              <div>
                <h2 className="text-xl font-bold text-brand-primary">Remote Senior Accessibility &amp; Insights</h2>
                <p className="mt-1 text-sm text-gray-700">
                  Update your linked senior&apos;s display, voice, screen reader, and gesture settings in real time, write assist notes for volunteers, and view 7-day usage insights.
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={() => navigate('/adaptive/caregiver')} className="shrink-0">
              Manage Senior Settings <ChevronRight size={18} />
            </Button>
          </div>
        </FeatureCard>
      )}

      {isVolunteer && (
        <FeatureCard variant="success" className="mb-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-brand-primary text-white">
                <HeartHandshake size={24} />
              </span>
              <div>
                <h2 className="text-xl font-bold text-brand-primary">Senior Assist Briefings</h2>
                <p className="mt-1 text-sm text-gray-700">
                  Check the accessibility needs and caregiver notes for seniors on your active tasks before you arrive.
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={() => navigate('/adaptive/briefings')} className="shrink-0">
              View Briefings <ChevronRight size={18} />
            </Button>
          </div>
        </FeatureCard>
      )}

      {/* Quick one-tap controls for Seniors (and handy for everyone) */}
      <FeatureCard className="mb-6">
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles size={20} className="text-brand-primary" />
            <h2 className="text-lg font-bold text-brand-primary">Quick Controls</h2>
          </div>
          {saving && <span className="text-xs font-medium text-gray-500">Saving...</span>}
        </div>
        <div className="flex flex-wrap gap-3">
          <Button
            size={isSenior ? 'lg' : 'md'}
            variant="secondary"
            onClick={() => runAction('textBigger')}
          >
            A+ Larger Text ({Math.round(profile.display.textScale * 100)}%)
          </Button>
          <Button
            size={isSenior ? 'lg' : 'md'}
            variant="secondary"
            onClick={() => runAction('textSmaller')}
          >
            A- Smaller Text
          </Button>
          <Button
            size={isSenior ? 'lg' : 'md'}
            variant={profile.display.highContrast ? 'primary' : 'secondary'}
            onClick={() => updateProfile({ display: { highContrast: !profile.display.highContrast } })}
          >
            <Eye size={18} /> High Contrast: {profile.display.highContrast ? 'On' : 'Off'}
          </Button>
          <Button
            size={isSenior ? 'lg' : 'md'}
            variant={profile.reader.tapToRead ? 'primary' : 'secondary'}
            onClick={() => updateProfile({ reader: { tapToRead: !profile.reader.tapToRead } })}
          >
            <Volume2 size={18} /> Tap-to-Read: {profile.reader.tapToRead ? 'On' : 'Off'}
          </Button>
          {isVolunteer && (
            <Button variant="secondary" onClick={() => navigate('/adaptive/briefings')}>
              <ClipboardList size={18} /> Assist Briefings
            </Button>
          )}
        </div>
      </FeatureCard>

      {/* Core 5 Adaptive Assistance Modules */}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {CORE_TOOLS.map((tool) => {
          const Icon = tool.icon;
          return (
            <button
              key={tool.route}
              type="button"
              onClick={() => navigate(tool.route)}
              className="group motion-card motion-interactive flex flex-col justify-between rounded-2xl border border-gray-200 bg-white p-6 text-left hover:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary"
            >
              <div>
                <div className="mb-4 flex items-center justify-between gap-2">
                  <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-card text-brand-primary">
                    <Icon size={24} />
                  </span>
                  <span className="rounded-full bg-gray-100 px-3 py-1 text-xs font-semibold text-gray-700">
                    {getStatusLabel(tool.badgeKey)}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-brand-primary">{tool.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-gray-600">{tool.description}</p>
              </div>
              <div className="mt-5 flex items-center gap-1 text-sm font-semibold text-brand-primary">
                Open tool <ChevronRight size={16} className="transition group-hover:translate-x-1" />
              </div>
            </button>
          );
        })}
      </div>
    </FeaturePage>
  );
}
