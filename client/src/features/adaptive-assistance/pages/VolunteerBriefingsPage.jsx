// Module: Adaptive Assistance | Volunteer Senior Assist Briefings (/adaptive/briefings)
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { HeartHandshake, RefreshCw, Volume2 } from 'lucide-react';
import FeaturePage from '../../../components/ui/FeaturePage';
import FeatureCard from '../../../components/ui/FeatureCard';
import Button from '../../../components/ui/Button';
import StatusAlert from '../../../components/ui/StatusAlert';
import LoadingState from '../../../components/ui/LoadingState';
import EmptyState from '../../../components/ui/EmptyState';
import { fetchVolunteerBriefings } from '../services/adaptiveApi';
import { readText } from '../reader/screenReaderEngine';

export default function VolunteerBriefingsPage() {
  const navigate = useNavigate();
  const [briefings, setBriefings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadBriefings = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchVolunteerBriefings();
      setBriefings(data);
    } catch (err) {
      setError(err.message || 'Could not load assist briefings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadBriefings(), 0);
    return () => window.clearTimeout(timer);
  }, [loadBriefings]);

  const speakBriefing = (item) => {
    const needsText = item.needs.length
      ? item.needs.map((n) => n.label).join('. ')
      : 'No special accessibility preferences recorded.';
    const notesText = item.assistNotes ? `Caregiver note: ${item.assistNotes}` : '';
    readText(`Assist briefing for ${item.senior.name}, task ${item.title}. ${needsText}. ${notesText}`);
  };

  return (
    <FeaturePage
      title="Senior Assist Briefings"
      description="Plain-language accessibility summaries and caregiver notes for seniors on your active tasks."
      backLabel="Adaptive Assistance"
      onBack={() => navigate('/adaptive')}
      actions={(
        <Button variant="secondary" size="sm" onClick={loadBriefings}>
          <RefreshCw size={16} /> Refresh
        </Button>
      )}
    >
      {error && <StatusAlert variant="error">{error}</StatusAlert>}

      {loading ? (
        <LoadingState label="Loading senior assist briefings" />
      ) : briefings.length === 0 ? (
        <EmptyState
          title="No active task briefings right now"
          description="Once you accept a senior's help request, their accessibility preferences and caregiver notes will appear here."
        >
          <Button variant="primary" onClick={() => navigate('/task-requests?view=available')}>
            Browse Available Tasks
          </Button>
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {briefings.map((item) => (
            <FeatureCard key={item.taskId}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-card text-brand-primary">
                    <HeartHandshake size={22} />
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-brand-primary">{item.senior.name}</h2>
                    <p className="text-sm font-medium text-gray-700">{item.title}</p>
                    <p className="mt-0.5 text-xs uppercase tracking-wide text-gray-500">
                      {item.category} · {item.status.replace('_', ' ')}
                    </p>
                  </div>
                </div>
                <Button size="sm" variant="secondary" onClick={() => speakBriefing(item)}>
                  <Volume2 size={16} /> Read Aloud
                </Button>
              </div>

              <div className="mt-4">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-600">
                  Accessibility Needs
                </p>
                {item.needs.length === 0 ? (
                  <p className="text-sm text-gray-600">Standard display and interaction settings.</p>
                ) : (
                  <ul className="space-y-1.5">
                    {item.needs.map((need) => (
                      <li
                        key={need.key}
                        className="rounded-lg border border-brand-primary/15 bg-brand-card/40 px-3 py-2 text-sm font-medium text-brand-primary"
                      >
                        {need.label}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {item.assistNotes && (
                <div className="mt-4 rounded-xl border border-yellow-200 bg-yellow-50 p-3">
                  <p className="text-xs font-bold uppercase tracking-wide text-yellow-800">Caregiver Note</p>
                  <p className="mt-1 text-sm text-yellow-900">{item.assistNotes}</p>
                </div>
              )}
            </FeatureCard>
          ))}
        </div>
      )}
    </FeaturePage>
  );
}
