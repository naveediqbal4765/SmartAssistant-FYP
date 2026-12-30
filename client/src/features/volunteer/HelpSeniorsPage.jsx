// Module: Volunteer | Help Seniors (/volunteer/help-seniors)
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  CheckCircle,
  Clock,
  HeartHandshake,
  MapPin,
  MessageCircle,
  RefreshCw,
  ShieldAlert,
  Users
} from 'lucide-react';
import FeaturePage from '../../components/ui/FeaturePage';
import FeatureCard from '../../components/ui/FeatureCard';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import LoadingState from '../../components/ui/LoadingState';
import EmptyState from '../../components/ui/EmptyState';
import { acceptEmergency } from '../emergency/emergencyApi';
import { resolveConversation } from '../communication/chat/services/chatApi';
import { acceptVolunteerTask, fetchHelpSeniorsData } from './volunteerApi';

const CATEGORIES = ['all', 'medical', 'grocery', 'transport', 'household', 'companionship', 'emergency', 'other'];

const PRIORITY_BADGE = {
  emergency: 'bg-red-100 text-red-800',
  high: 'bg-amber-100 text-amber-800',
  medium: 'bg-blue-100 text-blue-800',
  low: 'bg-gray-100 text-gray-700'
};

const formatDistance = (meters) => {
  if (meters === null || meters === undefined) return 'Distance unknown';
  if (meters < 1000) return `${meters} m away`;
  return `${(meters / 1000).toFixed(1)} km away`;
};

export default function HelpSeniorsPage() {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [category, setCategory] = useState('all');
  const [data, setData] = useState({
    locationSet: true,
    openRequests: [],
    activeEmergencies: [],
    seniorsHelped: []
  });

  const loadData = useCallback(async () => {
    setError('');
    try {
      const res = await fetchHelpSeniorsData();
      setData({
        locationSet: Boolean(res.locationSet),
        openRequests: res.openRequests || [],
        activeEmergencies: res.activeEmergencies || [],
        seniorsHelped: res.seniorsHelped || []
      });
    } catch (err) {
      setError(err?.response?.data?.msg || err?.message || 'Could not load senior help requests');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const filteredRequests = useMemo(() => (
    category === 'all'
      ? data.openRequests
      : data.openRequests.filter((r) => r.category === category)
  ), [category, data.openRequests]);

  const handleAcceptTask = async (taskId) => {
    setBusyId(taskId);
    setError('');
    setNotice('');
    try {
      await acceptVolunteerTask(taskId);
      setNotice('Task accepted! Check My Tasks or Assist Briefings before heading out.');
      await loadData();
    } catch (err) {
      setError(err?.response?.data?.msg || err?.message || 'Could not accept task');
    } finally {
      setBusyId('');
    }
  };

  const handleAcceptEmergency = async (emergencyId) => {
    setBusyId(emergencyId);
    setError('');
    setNotice('');
    try {
      await acceptEmergency(emergencyId);
      navigate('/emergency/guide');
    } catch (err) {
      setError(err?.response?.data?.msg || err?.message || 'Could not accept emergency');
    } finally {
      setBusyId('');
    }
  };

  const handleMessageSenior = async (seniorId) => {
    try {
      const conv = await resolveConversation(seniorId);
      const cid = conv?._id || conv?.id;
      navigate(cid ? `/chat/${cid}` : '/chat');
    } catch {
      navigate('/chat');
    }
  };

  return (
    <FeaturePage
      title="Help Seniors"
      description="Find nearby seniors requesting assistance, see their mobility and accessibility needs, and step in to help."
      backLabel="Dashboard"
      onBack={() => navigate('/dashboard')}
      actions={(
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" size="sm" onClick={() => navigate('/adaptive/briefings')}>
            Assist Briefings
          </Button>
          <Button variant="secondary" size="sm" onClick={loadData}>
            <RefreshCw size={16} /> Refresh
          </Button>
        </div>
      )}
    >
      {error && <StatusAlert variant="error">{error}</StatusAlert>}
      {notice && <StatusAlert variant="success">{notice}</StatusAlert>}
      {!loading && !data.locationSet && (
        <StatusAlert variant="warning">
          Update your location on the Dashboard so nearby senior requests can be sorted by distance.
        </StatusAlert>
      )}

      {loading ? (
        <LoadingState label="Loading nearby seniors needing help" />
      ) : (
        <div className="space-y-6">
          {/* Active Emergency Alerts */}
          {data.activeEmergencies.length > 0 && (
            <FeatureCard variant="danger">
              <div className="mb-3 flex items-center gap-2">
                <ShieldAlert size={22} className="text-red-700" />
                <h2 className="text-lg font-bold text-red-800">Urgent Senior SOS Alerts</h2>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {data.activeEmergencies.map((em) => (
                  <div key={em.emergencyId} className="rounded-xl border border-red-200 bg-white p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-bold text-gray-900">{em.seniorName}</p>
                      <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold uppercase text-red-800">
                        {em.category} · {em.severity}
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-gray-700">{em.message}</p>
                    <p className="mt-2 text-xs font-medium text-gray-500">{formatDistance(em.distanceMeters)}</p>
                    <div className="mt-3 flex gap-2">
                      <Button
                        size="sm"
                        variant="danger"
                        disabled={busyId === em.emergencyId}
                        onClick={() => handleAcceptEmergency(em.emergencyId)}
                      >
                        Accept &amp; Open Emergency Guide
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </FeatureCard>
          )}

          {/* Open Help Requests */}
          <FeatureCard>
            <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <HeartHandshake size={20} className="text-brand-primary" />
                <h2 className="text-lg font-bold text-brand-primary">
                  Seniors Requesting Help ({filteredRequests.length})
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CATEGORIES.map((cat) => (
                  <Button
                    key={cat}
                    size="sm"
                    variant={category === cat ? 'primary' : 'secondary'}
                    onClick={() => setCategory(cat)}
                    className="capitalize"
                  >
                    {cat}
                  </Button>
                ))}
              </div>
            </div>

            {filteredRequests.length === 0 ? (
              <EmptyState
                title="No matching help requests right now"
                description="Try selecting a different category or check back shortly."
              />
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {filteredRequests.map((req) => (
                  <div key={req.taskId} className="flex flex-col justify-between rounded-2xl border border-gray-200 bg-gray-50 p-5">
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-bold text-brand-primary">{req.title}</h3>
                          <p className="text-sm font-semibold text-gray-800">
                            {req.senior.name} {req.senior.isOnline ? '· Online' : ''}
                          </p>
                        </div>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold uppercase ${PRIORITY_BADGE[req.priority] || PRIORITY_BADGE.medium}`}>
                          {req.priority}
                        </span>
                      </div>

                      <p className="mt-2 text-sm text-gray-700">{req.description}</p>

                      <div className="mt-3 flex flex-wrap gap-3 text-xs text-gray-600">
                        <span className="inline-flex items-center gap-1 font-semibold text-brand-primary">
                          <MapPin size={14} /> {formatDistance(req.distanceMeters)}
                        </span>
                        <span className="capitalize">Category: <strong>{req.category}</strong></span>
                        <span>Mobility: <strong>{req.mobilityPreference}</strong></span>
                        {req.scheduledTime && (
                          <span className="inline-flex items-center gap-1">
                            <Clock size={14} /> {new Date(req.scheduledTime).toLocaleString()}
                          </span>
                        )}
                      </div>

                      {(req.needs?.length > 0 || req.assistNotes) && (
                        <div className="mt-3 rounded-xl border border-brand-primary/15 bg-brand-card/40 p-3 text-xs text-brand-primary">
                          {req.needs?.length > 0 && (
                            <p className="font-semibold">
                              Accessibility: {req.needs.map((n) => n.label).join(' · ')}
                            </p>
                          )}
                          {req.assistNotes && <p className="mt-1">Note: {req.assistNotes}</p>}
                        </div>
                      )}
                    </div>

                    <div className="mt-4 flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        variant="primary"
                        disabled={busyId === req.taskId}
                        onClick={() => handleAcceptTask(req.taskId)}
                      >
                        <CheckCircle size={16} /> Accept &amp; Help
                      </Button>
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => handleMessageSenior(req.senior.id)}
                      >
                        <MessageCircle size={16} /> Message
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </FeatureCard>

          {/* Seniors You've Helped */}
          <FeatureCard>
            <div className="mb-3 flex items-center gap-2">
              <Users size={20} className="text-brand-primary" />
              <h2 className="text-lg font-bold text-brand-primary">
                Seniors You Have Assisted ({data.seniorsHelped.length})
              </h2>
            </div>
            {data.seniorsHelped.length === 0 ? (
              <p className="text-sm text-gray-600">Seniors you assist will appear here for quick follow-up.</p>
            ) : (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {data.seniorsHelped.map((s) => (
                  <div key={s.seniorId} className="flex items-center justify-between rounded-xl border border-gray-200 bg-white p-4">
                    <div>
                      <p className="font-bold text-gray-900">{s.name}</p>
                      <p className="text-xs text-gray-600">
                        {s.totalTasks} task{s.totalTasks === 1 ? '' : 's'} · Last: {new Date(s.lastAssistedAt).toLocaleDateString()}
                      </p>
                    </div>
                    <Button size="sm" variant="ghost" onClick={() => handleMessageSenior(s.seniorId)}>
                      <MessageCircle size={16} />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </FeatureCard>
        </div>
      )}
    </FeaturePage>
  );
}
