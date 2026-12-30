// Module: Volunteer | Impact Stats (/volunteer/impact)
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Award, CheckCircle, Clock, HeartHandshake, RefreshCw, ShieldAlert, Star, Users } from 'lucide-react';
import FeaturePage from '../../components/ui/FeaturePage';
import FeatureCard from '../../components/ui/FeatureCard';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import LoadingState from '../../components/ui/LoadingState';
import { fetchVolunteerImpact } from './volunteerApi';

export default function ImpactStatsPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [impact, setImpact] = useState(null);

  const loadImpact = useCallback(async () => {
    setError('');
    try {
      const data = await fetchVolunteerImpact();
      setImpact(data);
    } catch (err) {
      setError(err?.response?.data?.msg || err?.message || 'Could not load impact statistics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadImpact(), 0);
    return () => window.clearTimeout(timer);
  }, [loadImpact]);

  const summary = impact?.summary || {};
  const maxCategory = Math.max(1, ...(impact?.categoryBreakdown || []).map((c) => c.count));
  const maxMonth = Math.max(1, ...(impact?.monthlyActivity || []).map((m) => m.tasks + m.emergencies));

  return (
    <FeaturePage
      title="Impact Stats"
      description="Track the seniors you have supported, completed tasks, emergency responses, ratings, and milestones."
      backLabel="Dashboard"
      onBack={() => navigate('/dashboard')}
      actions={(
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" size="sm" onClick={() => navigate('/volunteer/help-seniors')}>
            <HeartHandshake size={16} /> Help More Seniors
          </Button>
          <Button variant="secondary" size="sm" onClick={loadImpact}>
            <RefreshCw size={16} /> Refresh
          </Button>
        </div>
      )}
    >
      {error && <StatusAlert variant="error">{error}</StatusAlert>}

      {loading ? (
        <LoadingState label="Loading your volunteer impact stats" />
      ) : (
        <div className="space-y-6">
          {/* Top KPI Grid */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
            <FeatureCard>
              <div className="flex items-center gap-2 text-brand-primary">
                <CheckCircle size={18} />
                <span className="text-xs font-bold uppercase">Completed</span>
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-900">{summary.tasksCompleted ?? 0}</p>
              <p className="text-xs text-gray-500">{summary.tasksInProgress ?? 0} active now</p>
            </FeatureCard>

            <FeatureCard>
              <div className="flex items-center gap-2 text-brand-primary">
                <Users size={18} />
                <span className="text-xs font-bold uppercase">Seniors Helped</span>
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-900">{summary.uniqueSeniorsHelped ?? 0}</p>
              <p className="text-xs text-gray-500">Unique elders</p>
            </FeatureCard>

            <FeatureCard>
              <div className="flex items-center gap-2 text-red-700">
                <ShieldAlert size={18} />
                <span className="text-xs font-bold uppercase">SOS Responses</span>
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-900">{summary.emergenciesAssisted ?? 0}</p>
              <p className="text-xs text-gray-500">Emergency assists</p>
            </FeatureCard>

            <FeatureCard>
              <div className="flex items-center gap-2 text-brand-primary">
                <Clock size={18} />
                <span className="text-xs font-bold uppercase">Est. Hours</span>
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-900">{summary.estimatedHours ?? 0}</p>
              <p className="text-xs text-gray-500">Community time</p>
            </FeatureCard>

            <FeatureCard>
              <div className="flex items-center gap-2 text-amber-600">
                <Star size={18} />
                <span className="text-xs font-bold uppercase">Avg Rating</span>
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-900">
                {summary.averageRating !== null && summary.averageRating !== undefined ? summary.averageRating : '--'}
              </p>
              <p className="text-xs text-gray-500">{summary.totalRatings ?? 0} review(s)</p>
            </FeatureCard>

            <FeatureCard>
              <div className="flex items-center gap-2 text-brand-primary">
                <Award size={18} />
                <span className="text-xs font-bold uppercase">Milestones</span>
              </div>
              <p className="mt-2 text-3xl font-bold text-gray-900">
                {(impact?.milestones || []).filter((m) => m.unlocked).length}/{(impact?.milestones || []).length}
              </p>
              <p className="text-xs text-gray-500">Badges unlocked</p>
            </FeatureCard>
          </div>

          {/* Charts: Category Breakdown + 6-Month Activity */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <FeatureCard>
              <h2 className="mb-4 text-lg font-bold text-brand-primary">Help by Category</h2>
              {(impact?.categoryBreakdown || []).length === 0 ? (
                <p className="text-sm text-gray-600">Complete your first task to see your category breakdown.</p>
              ) : (
                <div className="space-y-3">
                  {impact.categoryBreakdown.map((row) => (
                    <div key={row.category}>
                      <div className="mb-1 flex justify-between text-sm">
                        <span className="font-semibold capitalize text-gray-800">{row.category}</span>
                        <span className="font-bold text-brand-primary">{row.count}</span>
                      </div>
                      <div className="h-3 w-full overflow-hidden rounded-full bg-gray-100">
                        <div
                          className="h-full rounded-full bg-brand-primary"
                          style={{ width: `${Math.round((row.count / maxCategory) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </FeatureCard>

            <FeatureCard>
              <h2 className="mb-4 text-lg font-bold text-brand-primary">6-Month Activity</h2>
              <div className="grid grid-cols-6 items-end gap-3 pt-4">
                {(impact?.monthlyActivity || []).map((m) => {
                  const total = m.tasks + m.emergencies;
                  const pct = total ? Math.max(15, Math.round((total / maxMonth) * 100)) : 6;
                  return (
                    <div key={m.key} className="flex flex-col items-center gap-2">
                      <span className="text-xs font-bold text-brand-primary">{total}</span>
                      <div className="flex h-32 w-full items-end justify-center rounded-xl bg-gray-100 p-1">
                        <div
                          className={`w-full rounded-lg ${total ? 'bg-brand-primary' : 'bg-gray-300'}`}
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <span className="text-xs font-medium text-gray-600">{m.label}</span>
                    </div>
                  );
                })}
              </div>
            </FeatureCard>
          </div>

          {/* Milestones + Senior Feedback */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <FeatureCard>
              <h2 className="mb-4 text-lg font-bold text-brand-primary">Volunteer Milestones</h2>
              <div className="space-y-3">
                {(impact?.milestones || []).map((m) => (
                  <div
                    key={m.id}
                    className={`flex items-start justify-between gap-3 rounded-xl border p-4 ${
                      m.unlocked ? 'border-green-200 bg-green-50' : 'border-gray-200 bg-gray-50 opacity-75'
                    }`}
                  >
                    <div>
                      <p className="font-bold text-gray-900">{m.title}</p>
                      <p className="text-sm text-gray-600">{m.description}</p>
                    </div>
                    <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                      m.unlocked ? 'bg-emerald-700 text-white' : 'bg-gray-200 text-gray-600'
                    }`}>
                      {m.unlocked ? 'Unlocked' : 'Locked'}
                    </span>
                  </div>
                ))}
              </div>
            </FeatureCard>

            <FeatureCard>
              <h2 className="mb-4 text-lg font-bold text-brand-primary">Recent Senior Feedback</h2>
              {(impact?.recentFeedback || []).length === 0 ? (
                <p className="text-sm text-gray-600">Verified task ratings and feedback from seniors will appear here.</p>
              ) : (
                <div className="space-y-3">
                  {impact.recentFeedback.map((fb) => (
                    <div key={fb.taskId} className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-bold text-gray-900">{fb.title}</p>
                        {fb.rating && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-brand-card px-2.5 py-0.5 text-xs font-bold text-brand-primary">
                            <Star size={12} /> {fb.rating} / 5
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-500">
                        From {fb.seniorName} · {new Date(fb.date).toLocaleDateString()}
                      </p>
                      {fb.feedback && <p className="mt-2 text-sm text-gray-700">&ldquo;{fb.feedback}&rdquo;</p>}
                    </div>
                  ))}
                </div>
              )}
            </FeatureCard>
          </div>
        </div>
      )}
    </FeaturePage>
  );
}
