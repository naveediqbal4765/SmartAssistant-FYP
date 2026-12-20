// Module: Adaptive Assistance | Caregiver Remote Senior Configuration & Usage Insights (/adaptive/caregiver)
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Activity, Check, RefreshCw, Settings2 } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import LoadingState from '../../../components/ui/LoadingState';
import EmptyState from '../../../components/ui/EmptyState';
import SettingToggle from '../components/SettingToggle';
import { normalizeProfile } from '../core/defaults';
import {
  fetchLinkedSenior,
  fetchSeniorAdaptiveProfile,
  fetchSeniorInsights,
  saveSeniorAdaptiveProfile
} from '../services/adaptiveApi';

export default function CaregiverAdaptivePage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const [senior, setSenior] = useState(null);
  const [seniorProfile, setSeniorProfile] = useState(null);
  const [insights, setInsights] = useState(null);
  const [notesDraft, setNotesDraft] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const linked = await fetchLinkedSenior();
      setSenior(linked);
      if (!linked?._id && !linked?.id) {
        setSeniorProfile(null);
        setInsights(null);
        return;
      }
      const seniorId = linked._id || linked.id;
      const [profileRes, insightsRes] = await Promise.all([
        fetchSeniorAdaptiveProfile(seniorId),
        fetchSeniorInsights(seniorId, 7)
      ]);
      const normalized = normalizeProfile(profileRes.profile);
      setSeniorProfile(normalized);
      setNotesDraft(normalized.assistNotes || '');
      setInsights(insightsRes);
    } catch (err) {
      setError(err.message || 'Could not load senior adaptive settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const applyRemoteUpdate = async (patch) => {
    if (!senior) return;
    const seniorId = senior._id || senior.id;
    setSaving(true);
    setSavedNotice('');
    setError('');
    try {
      const updated = await saveSeniorAdaptiveProfile(seniorId, patch);
      const normalized = normalizeProfile(updated);
      setSeniorProfile(normalized);
      setNotesDraft(normalized.assistNotes || '');
      setSavedNotice(`Saved and pushed live to ${senior.name || 'your senior'}'s device.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <FeaturePage title="Manage Senior Assistance" backLabel="Adaptive Assistance" onBack={() => navigate('/adaptive')}>
        <LoadingState label="Loading linked senior settings" />
      </FeaturePage>
    );
  }

  if (!senior || !seniorProfile) {
    return (
      <FeaturePage
        title="Manage Senior Assistance"
        description="Configure your linked senior's accessibility settings and view assistive usage."
        backLabel="Adaptive Assistance"
        onBack={() => navigate('/adaptive')}
      >
        {error && <StatusAlert variant="error">{error}</StatusAlert>}
        <EmptyState
          title="No linked senior found"
          description="Link your caregiver account to a senior from your Profile page to configure their adaptive assistance remotely."
        >
          <Button variant="primary" onClick={() => navigate('/profile')}>Go to Profile</Button>
        </EmptyState>
      </FeaturePage>
    );
  }

  const seniorName = senior.name || 'Senior';
  const totals = insights?.totals || {};

  return (
    <FeaturePage
      title={`${seniorName}'s Adaptive Assistance`}
      description="Changes save immediately and sync live to the senior's screen."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <Button variant="secondary" size="sm" onClick={loadData}>
          <RefreshCw size={16} /> Refresh
        </Button>
      )}
    >
      {error && <StatusAlert variant="error">{error}</StatusAlert>}
      {savedNotice && <StatusAlert variant="success">{savedNotice}</StatusAlert>}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Remote Accessibility Controls */}
        <div className="space-y-6 lg:col-span-2">
          <FeatureCard>
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Settings2 size={20} className="text-brand-primary" />
                <h2 className="text-lg font-bold text-brand-primary">Remote Accessibility Controls</h2>
              </div>
              {saving && <span className="text-xs font-semibold text-gray-500">Syncing...</span>}
            </div>

            <div className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <div className="flex items-center justify-between">
                <label htmlFor="cg-text-scale" className="text-sm font-semibold text-gray-900">
                  Senior Text Size
                </label>
                <span className="rounded-full bg-brand-card px-3 py-0.5 text-sm font-bold text-brand-primary">
                  {Math.round(seniorProfile.display.textScale * 100)}%
                </span>
              </div>
              <input
                id="cg-text-scale"
                type="range"
                min="0.9"
                max="2"
                step="0.05"
                value={seniorProfile.display.textScale}
                onChange={(e) => setSeniorProfile((prev) => ({
                  ...prev,
                  display: { ...prev.display, textScale: Number(e.target.value) }
                }))}
                onMouseUp={(e) => applyRemoteUpdate({ display: { textScale: Number(e.target.value) } })}
                onTouchEnd={(e) => applyRemoteUpdate({ display: { textScale: Number(e.target.value) } })}
                className="aa-range mt-2"
              />
            </div>

            <div className="space-y-3">
              <SettingToggle
                id="cg-contrast"
                label="High Contrast Mode"
                description="Boost contrast and borders for low vision."
                checked={seniorProfile.display.highContrast}
                onChange={(value) => applyRemoteUpdate({ display: { highContrast: value } })}
              />
              <SettingToggle
                id="cg-targets"
                label="Large Touch Targets"
                description="Make buttons and links easier to tap."
                checked={seniorProfile.display.largeTargets}
                onChange={(value) => applyRemoteUpdate({ display: { largeTargets: value } })}
              />
              <SettingToggle
                id="cg-spacing"
                label="Readable Spacing"
                description="Extra letter and line spacing."
                checked={seniorProfile.display.readableSpacing}
                onChange={(value) => applyRemoteUpdate({ display: { readableSpacing: value } })}
              />
              <SettingToggle
                id="cg-tap-read"
                label="Tap-to-Read Screen Reader"
                description="Read any tapped text aloud automatically."
                checked={seniorProfile.reader.tapToRead}
                onChange={(value) => applyRemoteUpdate({ reader: { tapToRead: value } })}
              />
              <SettingToggle
                id="cg-voice"
                label="Voice Commands Dock"
                description="Keep the quick microphone button visible."
                checked={seniorProfile.voice.enabled}
                onChange={(value) => applyRemoteUpdate({ voice: { enabled: value } })}
              />
              <SettingToggle
                id="cg-gestures"
                label="IMU Gesture Control"
                description="Enable phone tilt, knock, and shake-to-SOS gestures."
                checked={seniorProfile.gestures.enabled}
                onChange={(value) => applyRemoteUpdate({ gestures: { enabled: value } })}
              />
            </div>
          </FeatureCard>

          {/* Caregiver Notes for Volunteers */}
          <FeatureCard>
            <h2 className="mb-1 text-lg font-bold text-brand-primary">Assist Notes for Volunteers</h2>
            <p className="mb-3 text-sm text-gray-600">
              Volunteers assigned to {seniorName}&apos;s active tasks will see this note in their Assist Briefing.
            </p>
            <textarea
              rows={3}
              maxLength={500}
              value={notesDraft}
              onChange={(e) => setNotesDraft(e.target.value)}
              placeholder='e.g. "Mild hearing loss in left ear — please speak clearly and face them when talking."'
              className="rounded-xl border border-gray-300 px-4 py-3 text-base"
            />
            <div className="mt-3 flex items-center justify-between">
              <span className="text-xs text-gray-500">{notesDraft.length} / 500 characters</span>
              <Button
                variant="primary"
                size="sm"
                disabled={saving}
                onClick={() => applyRemoteUpdate({ assistNotes: notesDraft })}
              >
                <Check size={16} /> Save Assist Note
              </Button>
            </div>
          </FeatureCard>
        </div>

        {/* 7-Day Usage Insights */}
        <div className="space-y-4">
          <FeatureCard variant="info">
            <div className="mb-3 flex items-center gap-2">
              <Activity size={20} className="text-brand-primary" />
              <h2 className="text-lg font-bold text-brand-primary">7-Day Usage Insights</h2>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-xl bg-white p-3">
                <p className="text-xs font-semibold uppercase text-gray-500">Voice Commands</p>
                <p className="mt-1 text-2xl font-bold text-brand-primary">{totals.voice_command || 0}</p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-xs font-semibold uppercase text-gray-500">Voice Accuracy</p>
                <p className="mt-1 text-2xl font-bold text-brand-primary">
                  {insights?.voiceSuccessRate != null ? `${insights.voiceSuccessRate}%` : '--'}
                </p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-xs font-semibold uppercase text-gray-500">Objects Identified</p>
                <p className="mt-1 text-2xl font-bold text-brand-primary">{totals.object_identified || 0}</p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-xs font-semibold uppercase text-gray-500">Screen Reads</p>
                <p className="mt-1 text-2xl font-bold text-brand-primary">{totals.screen_read || 0}</p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-xs font-semibold uppercase text-gray-500">Gestures Used</p>
                <p className="mt-1 text-2xl font-bold text-brand-primary">{totals.gesture || 0}</p>
              </div>
              <div className="rounded-xl bg-white p-3">
                <p className="text-xs font-semibold uppercase text-gray-500">Auto-Adaptations</p>
                <p className="mt-1 text-2xl font-bold text-brand-primary">{totals.adaptation_applied || 0}</p>
              </div>
            </div>

            {insights?.recent?.length > 0 && (
              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">Recent Activity</p>
                <ul className="space-y-1.5 text-xs">
                  {insights.recent.slice(0, 6).map((item, idx) => (
                    <li key={idx} className="flex items-center justify-between gap-2 rounded-lg bg-white px-3 py-2">
                      <span className="truncate font-semibold text-gray-800">{item.label || item.type}</span>
                      <span className="shrink-0 text-gray-500">{new Date(item.createdAt).toLocaleDateString()}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </FeatureCard>
        </div>
      </div>
    </FeaturePage>
  );
}
