// Module: Emergency Guide | Tactical Checklist, Context-Aware Handling, Proximity-Gated Alerts, Audio Guidance & Post-Incident Reporting
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CheckCircle,
  Clipboard,
  MapPin,
  MessageSquare,
  Play,
  Radio,
  RefreshCw,
  ShieldAlert,
  Square,
  Star,
  Volume2
} from 'lucide-react';
import FeaturePage from '../../components/ui/FeaturePage';
import FeatureCard from '../../components/ui/FeatureCard';
import Button from '../../components/ui/Button';
import StatusAlert from '../../components/ui/StatusAlert';
import LoadingState from '../../components/ui/LoadingState';
import EmptyState from '../../components/ui/EmptyState';
import { getChatSocket } from '../communication/chat/services/socket';
import { cancelSpeech, isSpeechSynthesisSupported, speak } from '../adaptive-assistance/core/speech';
import {
  acceptEmergency,
  fetchGuideIncidents,
  fetchGuideProtocols,
  fetchGuideProximity,
  getEmergencyErrorMessage,
  resolveGuideIncident,
  submitGuideFeedback,
  toggleGuideChecklistStep,
  triggerEmergency
} from './emergencyApi';

const CATEGORY_LABELS = {
  fall: 'Fall',
  cardiac: 'Cardiac / Heart',
  breathing: 'Breathing / SpO2',
  dizziness: 'Dizziness',
  general: 'General SOS'
};

const OUTCOME_OPTIONS = [
  { value: 'resolved_safely', label: 'Resolved safely' },
  { value: 'medical_attention_provided', label: 'Medical attention provided' },
  { value: 'hospitalized', label: 'Transported to hospital' },
  { value: 'false_alarm', label: 'False alarm' }
];

const SEVERITY_STYLES = {
  critical: 'bg-red-100 text-red-800 border-red-200',
  high: 'bg-amber-100 text-amber-800 border-amber-200',
  moderate: 'bg-blue-100 text-blue-800 border-blue-200'
};

const STATUS_STYLES = {
  ACTIVE: 'bg-red-600 text-white',
  ACCEPTED: 'bg-amber-500 text-white',
  RESOLVED: 'bg-emerald-700 text-white'
};

const readUser = () => {
  try {
    return JSON.parse(localStorage.getItem('user') || '{}');
  } catch {
    return {};
  }
};

const formatDistance = (meters) => {
  if (meters === null || meters === undefined) return 'Location unavailable';
  if (meters < 1000) return `${meters} m away`;
  return `${(meters / 1000).toFixed(1)} km away`;
};

export default function EmergencyGuidePage() {
  const navigate = useNavigate();
  const user = useMemo(() => readUser(), []);
  const role = user.role === 'senior' ? 'elder' : user.role;
  const isSenior = role === 'elder';
  const isVolunteer = role === 'volunteer';

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [protocols, setProtocols] = useState([]);
  const [incidents, setIncidents] = useState([]);
  const [proximity, setProximity] = useState(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState('');
  const [practiceCategory, setPracticeCategory] = useState('fall');
  const [gateRadius, setGateRadius] = useState(5000);

  // Audio guidance state
  const [audioPlaying, setAudioPlaying] = useState(false);
  const [activeAudioStepId, setActiveAudioStepId] = useState('');
  const [speechRate, setSpeechRate] = useState(0.95);
  const audioRunRef = useRef(0);

  // Context-aware SOS trigger state (senior/caregiver)
  const [sosCategory, setSosCategory] = useState('fall');
  const [sosMessage, setSosMessage] = useState('');

  // Post-incident report & feedback forms
  const [outcome, setOutcome] = useState('resolved_safely');
  const [reportNotes, setReportNotes] = useState('');
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [rating, setRating] = useState(5);
  const [checklistHelpful, setChecklistHelpful] = useState(true);
  const [audioGuidanceHelpful, setAudioGuidanceHelpful] = useState(true);
  const [feedbackComments, setFeedbackComments] = useState('');

  const loadAll = useCallback(async (radius = gateRadius) => {
    setError('');
    try {
      const [protocolList, incidentList, prox] = await Promise.all([
        fetchGuideProtocols(),
        fetchGuideIncidents(),
        fetchGuideProximity(radius)
      ]);
      setProtocols(protocolList);
      setIncidents(incidentList);
      setProximity(prox);
      setSelectedIncidentId((prev) => {
        if (prev && incidentList.some((i) => String(i._id) === prev)) return prev;
        const active = incidentList.find((i) => i.status !== 'RESOLVED');
        return active ? String(active._id) : incidentList[0] ? String(incidentList[0]._id) : '';
      });
    } catch (err) {
      setError(getEmergencyErrorMessage(err, 'Could not load Emergency Guide'));
    } finally {
      setLoading(false);
    }
  }, [gateRadius]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadAll(), 0);
    return () => window.clearTimeout(timer);
  }, [loadAll]);

  useEffect(() => {
    const socket = getChatSocket();
    const refresh = () => loadAll();
    const handleNotification = (n = {}) => {
      if (n.emergencyId) loadAll();
    };
    socket.on('EMERGENCY_GUIDE_UPDATED', refresh);
    socket.on('newNotification', handleNotification);
    return () => {
      socket.off('EMERGENCY_GUIDE_UPDATED', refresh);
      socket.off('newNotification', handleNotification);
    };
  }, [loadAll]);

  useEffect(() => () => {
    audioRunRef.current += 1;
    cancelSpeech();
  }, []);

  const selectedIncident = useMemo(
    () => incidents.find((i) => String(i._id) === selectedIncidentId) || null,
    [incidents, selectedIncidentId]
  );

  const activeProtocol = useMemo(() => {
    if (selectedIncident?.protocol) {
      return {
        category: selectedIncident.category,
        title: selectedIncident.protocol.title,
        audioIntro: selectedIncident.protocol.audioIntro,
        steps: selectedIncident.protocol.checklist || []
      };
    }
    const found = protocols.find((p) => p.category === practiceCategory) || protocols[0];
    return found || { category: 'general', title: 'Emergency Protocol', audioIntro: '', steps: [] };
  }, [selectedIncident, protocols, practiceCategory]);

  // ---------- Incident-Specific Audio Guidance ----------
  const stopAudio = useCallback(() => {
    audioRunRef.current += 1;
    cancelSpeech();
    setAudioPlaying(false);
    setActiveAudioStepId('');
  }, []);

  const playAudioGuide = async () => {
    if (!isSpeechSynthesisSupported()) {
      setError('Audio guidance is not supported in this browser.');
      return;
    }
    const runId = ++audioRunRef.current;
    setAudioPlaying(true);

    if (activeProtocol.audioIntro) {
      setActiveAudioStepId('intro');
      await speak(activeProtocol.audioIntro, { rate: speechRate });
    }

    for (const step of activeProtocol.steps) {
      if (audioRunRef.current !== runId) return;
      if (step.completed) continue;
      setActiveAudioStepId(step.id);
      await speak(step.audio || `${step.title}. ${step.detail}`, { rate: speechRate });
    }

    if (audioRunRef.current === runId) {
      setAudioPlaying(false);
      setActiveAudioStepId('');
    }
  };

  const speakSingleStep = async (step) => {
    if (!isSpeechSynthesisSupported()) return;
    const runId = ++audioRunRef.current;
    setAudioPlaying(true);
    setActiveAudioStepId(step.id);
    await speak(step.audio || `${step.title}. ${step.detail}`, { rate: speechRate });
    if (audioRunRef.current === runId) {
      setAudioPlaying(false);
      setActiveAudioStepId('');
    }
  };

  // ---------- Actions ----------
  const handleToggleStep = async (step) => {
    if (!selectedIncident) return;
    setBusy(true);
    setError('');
    try {
      const updated = await toggleGuideChecklistStep(selectedIncident._id, step.id, !step.completed);
      setIncidents((prev) => prev.map((i) => (String(i._id) === String(updated._id) ? updated : i)));
    } catch (err) {
      setError(getEmergencyErrorMessage(err, 'Could not update checklist step'));
    } finally {
      setBusy(false);
    }
  };

  const handleContextSos = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const msg = sosMessage.trim() || `${CATEGORY_LABELS[sosCategory] || 'Emergency'} assistance needed`;
      const res = await triggerEmergency({ category: sosCategory, message: msg });
      setSosMessage('');
      setNotice(
        `Context-aware ${CATEGORY_LABELS[sosCategory]} alert sent to ${res.routing?.caregiverCount || 0} caregiver(s) and ${res.routing?.volunteerCount || 0} proximity-checked volunteer(s).`
      );
      await loadAll();
    } catch (err) {
      setError(getEmergencyErrorMessage(err, 'Could not send context-aware alert'));
    } finally {
      setBusy(false);
    }
  };

  const handleAccept = async (emergencyId) => {
    setBusy(true);
    setError('');
    try {
      await acceptEmergency(emergencyId);
      setNotice('Emergency accepted. Follow the tactical checklist and audio guide.');
      await loadAll();
    } catch (err) {
      setError(getEmergencyErrorMessage(err, 'Could not accept emergency'));
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (e) => {
    e.preventDefault();
    if (!selectedIncident) return;
    setBusy(true);
    setError('');
    try {
      const updated = await resolveGuideIncident(selectedIncident._id, {
        outcome,
        notes: reportNotes,
        followUpRequired
      });
      setIncidents((prev) => prev.map((i) => (String(i._id) === String(updated._id) ? updated : i)));
      setNotice('Post-incident report saved and incident marked RESOLVED.');
    } catch (err) {
      setError(getEmergencyErrorMessage(err, 'Could not save post-incident report'));
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!selectedIncident) return;
    setBusy(true);
    setError('');
    try {
      const updated = await submitGuideFeedback(selectedIncident._id, {
        rating,
        checklistHelpful,
        audioGuidanceHelpful,
        comments: feedbackComments
      });
      setIncidents((prev) => prev.map((i) => (String(i._id) === String(updated._id) ? updated : i)));
      setFeedbackComments('');
      setNotice('Thank you! Your post-incident feedback was recorded.');
    } catch (err) {
      setError(getEmergencyErrorMessage(err, 'Could not submit feedback'));
    } finally {
      setBusy(false);
    }
  };

  const completedCount = activeProtocol.steps.filter((s) => s.completed).length;
  const totalSteps = activeProtocol.steps.length;

  return (
    <FeaturePage
      title="Emergency Guide"
      description="Context-aware incident handling, tactical checklists, proximity-gated alerts, audio guidance, and post-incident reporting."
      backLabel="Dashboard"
      onBack={() => navigate('/dashboard')}
      actions={(
        <div className="flex flex-wrap gap-2">
          {audioPlaying ? (
            <Button variant="danger" size="sm" onClick={stopAudio}>
              <Square size={16} /> Stop Audio Guide
            </Button>
          ) : (
            <Button variant="primary" size="sm" onClick={playAudioGuide}>
              <Volume2 size={16} /> Play Audio Guidance
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => loadAll()}>
            <RefreshCw size={16} /> Refresh
          </Button>
        </div>
      )}
    >
      {error && <StatusAlert variant="error">{error}</StatusAlert>}
      {notice && <StatusAlert variant="success">{notice}</StatusAlert>}

      {loading ? (
        <LoadingState label="Loading Emergency Guide" />
      ) : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left / Main Column: Incident Context + Tactical Checklist + Post-Incident Report */}
          <div className="space-y-6 lg:col-span-2">
            {/* Active / Recent Incidents Selector */}
            <FeatureCard>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldAlert size={20} className="text-brand-primary" />
                  <h2 className="text-lg font-bold text-brand-primary">Context-Aware Incident Handling</h2>
                </div>
                {selectedIncident && (
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${STATUS_STYLES[selectedIncident.status] || 'bg-gray-200 text-gray-800'}`}>
                    {selectedIncident.status}
                  </span>
                )}
              </div>

              {incidents.length === 0 ? (
                <EmptyState
                  title="No emergency incidents yet"
                  description="You can still review any tactical protocol and audio guidance below, or trigger a context-aware alert."
                />
              ) : (
                <div className="space-y-3">
                  <label htmlFor="incident-select" className="block text-sm font-semibold text-gray-700">
                    Select Incident
                  </label>
                  <select
                    id="incident-select"
                    value={selectedIncidentId}
                    onChange={(e) => setSelectedIncidentId(e.target.value)}
                    className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm"
                  >
                    {incidents.map((inc) => (
                      <option key={inc._id} value={inc._id}>
                        [{inc.status}] {inc.seniorName} — {CATEGORY_LABELS[inc.category] || inc.category} ({new Date(inc.createdAt).toLocaleString()})
                      </option>
                    ))}
                  </select>

                  {selectedIncident && (
                    <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-bold text-gray-900">{selectedIncident.contextSummary || selectedIncident.message}</p>
                        <span className={`rounded-full border px-2.5 py-0.5 text-xs font-bold uppercase ${SEVERITY_STYLES[selectedIncident.severity] || SEVERITY_STYLES.high}`}>
                          {selectedIncident.severity || 'high'} severity
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-gray-700">{selectedIncident.message}</p>
                      <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-gray-600">
                        <span>Source: <strong>{selectedIncident.source}</strong></span>
                        <span>Category: <strong>{CATEGORY_LABELS[selectedIncident.category] || selectedIncident.category}</strong></span>
                        {selectedIncident.acceptedVolunteer?.name && (
                          <span>Responder: <strong>{selectedIncident.acceptedVolunteer.name}</strong></span>
                        )}
                        {selectedIncident.location?.lat && (
                          <a
                            href={`https://www.google.com/maps?q=${selectedIncident.location.lat},${selectedIncident.location.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-brand-primary underline"
                          >
                            <MapPin size={14} /> Open Location
                          </a>
                        )}
                      </div>

                      {isVolunteer && selectedIncident.status === 'ACTIVE' && (
                        <div className="mt-3">
                          <Button
                            size="sm"
                            variant="danger"
                            disabled={busy}
                            onClick={() => handleAccept(selectedIncident._id)}
                          >
                            Accept &amp; Respond Now
                          </Button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Protocol Practice Selector when no incident is selected */}
              {!selectedIncident && (
                <div className="mt-4">
                  <p className="mb-2 text-sm font-semibold text-gray-700">Preview Protocol by Incident Context</p>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                      <Button
                        key={key}
                        size="sm"
                        variant={practiceCategory === key ? 'primary' : 'secondary'}
                        onClick={() => setPracticeCategory(key)}
                      >
                        {label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </FeatureCard>

            {/* Tactical Emergency Checklist + Audio Controls */}
            <FeatureCard>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Clipboard size={20} className="text-brand-primary" />
                    <h2 className="text-lg font-bold text-brand-primary">
                      Tactical Emergency Checklist — {activeProtocol.title}
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-gray-600">
                    Tailored for your role ({isSenior ? 'Senior' : isVolunteer ? 'Volunteer' : 'Caregiver'}).
                    {selectedIncident ? ` ${completedCount} of ${totalSteps} completed.` : ' Select or trigger an incident to track live progress.'}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <label htmlFor="audio-speed" className="text-xs font-semibold text-gray-600">
                    Audio Speed {speechRate.toFixed(2)}x
                  </label>
                  <input
                    id="audio-speed"
                    type="range"
                    min="0.7"
                    max="1.4"
                    step="0.05"
                    value={speechRate}
                    onChange={(e) => setSpeechRate(Number(e.target.value))}
                    className="w-24"
                  />
                </div>
              </div>

              {activeProtocol.audioIntro && (
                <div className={`mb-4 rounded-xl border p-3 text-sm ${activeAudioStepId === 'intro' ? 'border-brand-primary bg-brand-card/50 font-semibold text-brand-primary' : 'border-gray-200 bg-gray-50 text-gray-700'}`}>
                  <span className="font-bold">Audio Briefing: </span>{activeProtocol.audioIntro}
                </div>
              )}

              <div className="space-y-3">
                {activeProtocol.steps.map((step, index) => {
                  const isAudioActive = activeAudioStepId === step.id;
                  return (
                    <div
                      key={step.id}
                      className={`flex items-start justify-between gap-3 rounded-xl border p-4 transition ${
                        step.completed
                          ? 'border-green-200 bg-green-50'
                          : isAudioActive
                            ? 'border-brand-primary bg-brand-card/40'
                            : 'border-gray-200 bg-white'
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <button
                          type="button"
                          disabled={!selectedIncident || busy}
                          onClick={() => handleToggleStep(step)}
                          aria-label={`Mark step ${index + 1} ${step.completed ? 'incomplete' : 'complete'}`}
                          className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 transition disabled:opacity-50 ${
                            step.completed
                              ? 'border-emerald-700 bg-emerald-700 text-white'
                              : 'border-gray-300 bg-white text-transparent hover:border-brand-primary'
                          }`}
                        >
                          <CheckCircle size={16} />
                        </button>
                        <div>
                          <p className={`font-semibold ${step.completed ? 'text-emerald-900 line-through' : 'text-gray-900'}`}>
                            {index + 1}. {step.title}
                          </p>
                          <p className="mt-0.5 text-sm text-gray-600">{step.detail}</p>
                          {step.completed && step.completedByName && (
                            <p className="mt-1 text-xs text-emerald-700">
                              Completed by {step.completedByName} ({step.completedByRole})
                            </p>
                          )}
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => speakSingleStep(step)}
                        aria-label={`Listen to step ${index + 1}`}
                      >
                        <Play size={15} /> Listen
                      </Button>
                    </div>
                  );
                })}
              </div>
            </FeatureCard>

            {/* Post-Incident Reporting & Feedback */}
            {selectedIncident && (
              <FeatureCard>
                <div className="mb-4 flex items-center gap-2">
                  <MessageSquare size={20} className="text-brand-primary" />
                  <h2 className="text-lg font-bold text-brand-primary">Post-Incident Reporting &amp; Feedback</h2>
                </div>

                {selectedIncident.status !== 'RESOLVED' ? (
                  <form onSubmit={handleResolve} className="space-y-4 border-b border-gray-200 pb-6">
                    <p className="text-sm text-gray-600">
                      Once the senior is safe or handed over to medical care, close the incident and record the outcome.
                    </p>
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      <div>
                        <label htmlFor="incident-outcome" className="block text-sm font-semibold text-gray-900">
                          Outcome
                        </label>
                        <select
                          id="incident-outcome"
                          value={outcome}
                          onChange={(e) => setOutcome(e.target.value)}
                          className="mt-1 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
                        >
                          {OUTCOME_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-end">
                        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-sm font-medium text-gray-800">
                          <input
                            type="checkbox"
                            checked={followUpRequired}
                            onChange={(e) => setFollowUpRequired(e.target.checked)}
                            className="h-4 w-4"
                          />
                          Medical follow-up required
                        </label>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="report-notes" className="block text-sm font-semibold text-gray-900">
                        Incident Summary Notes
                      </label>
                      <textarea
                        id="report-notes"
                        rows={3}
                        maxLength={1000}
                        value={reportNotes}
                        onChange={(e) => setReportNotes(e.target.value)}
                        placeholder="Describe what happened, actions taken, and current status..."
                        className="mt-1 rounded-xl border border-gray-300 px-3 py-2 text-sm"
                      />
                    </div>
                    <Button type="submit" variant="success" disabled={busy}>
                      <CheckCircle size={16} /> Resolve &amp; Save Report
                    </Button>
                  </form>
                ) : (
                  <div className="mb-6 rounded-xl border border-green-200 bg-green-50 p-4 text-sm text-green-900">
                    <p className="font-bold">
                      Resolved ({OUTCOME_OPTIONS.find((o) => o.value === selectedIncident.postIncidentReport?.outcome)?.label || selectedIncident.postIncidentReport?.outcome})
                    </p>
                    {selectedIncident.postIncidentReport?.notes && (
                      <p className="mt-1">{selectedIncident.postIncidentReport.notes}</p>
                    )}
                    <p className="mt-2 text-xs text-green-800">
                      Closed by {selectedIncident.postIncidentReport?.resolvedByName || 'Responder'} · Follow-up required: {selectedIncident.postIncidentReport?.followUpRequired ? 'Yes' : 'No'}
                    </p>
                  </div>
                )}

                {/* Feedback Form */}
                <form onSubmit={handleSubmitFeedback} className="mt-5 space-y-4">
                  <h3 className="text-base font-bold text-gray-900">Submit Response Feedback</h3>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-gray-700">Response Rating:</span>
                    {[1, 2, 3, 4, 5].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setRating(num)}
                        aria-label={`Rate ${num} out of 5`}
                        className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm font-bold ${
                          rating >= num
                            ? 'border-brand-primary bg-brand-primary text-white'
                            : 'border-gray-200 bg-white text-gray-600'
                        }`}
                      >
                        <Star size={14} /> {num}
                      </button>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-4 text-sm">
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={checklistHelpful}
                        onChange={(e) => setChecklistHelpful(e.target.checked)}
                        className="h-4 w-4"
                      />
                      Tactical checklist was helpful
                    </label>
                    <label className="flex cursor-pointer items-center gap-2">
                      <input
                        type="checkbox"
                        checked={audioGuidanceHelpful}
                        onChange={(e) => setAudioGuidanceHelpful(e.target.checked)}
                        className="h-4 w-4"
                      />
                      Audio guidance was clear
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={feedbackComments}
                    onChange={(e) => setFeedbackComments(e.target.value)}
                    placeholder="Optional feedback on response speed, clarity, or improvements..."
                    className="rounded-xl border border-gray-300 px-3 py-2 text-sm"
                  />
                  <Button type="submit" variant="primary" size="sm" disabled={busy}>
                    Submit Feedback
                  </Button>
                </form>

                {selectedIncident.feedback?.length > 0 && (
                  <div className="mt-5 space-y-2 border-t border-gray-200 pt-4">
                    <p className="text-xs font-bold uppercase tracking-wide text-gray-600">Recorded Feedback</p>
                    {selectedIncident.feedback.map((item, idx) => (
                      <div key={idx} className="rounded-xl bg-gray-50 p-3 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-gray-900">{item.userName || 'Participant'} ({item.role})</span>
                          <span className="font-bold text-brand-primary">{item.rating} / 5</span>
                        </div>
                        {item.comments && <p className="mt-1 text-gray-700">{item.comments}</p>}
                      </div>
                    ))}
                  </div>
                )}
              </FeatureCard>
            )}
          </div>

          {/* Right Column: Proximity-Gated Responder Alerts + Context-Aware Trigger */}
          <div className="space-y-6">
            {/* Proximity-Gated Responder Alerts */}
            <FeatureCard variant="info">
              <div className="mb-3 flex items-center gap-2">
                <Radio size={20} className="text-brand-primary" />
                <h2 className="text-lg font-bold text-brand-primary">Proximity-Gated Responder Alerts</h2>
              </div>
              <p className="text-sm text-gray-700">
                Automatic and biometric alerts are gated to responders within the proximity radius so the nearest help is dispatched first.
              </p>

              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-semibold text-gray-700">
                  <label htmlFor="prox-radius">Gate Radius</label>
                  <span>{(gateRadius / 1000).toFixed(1)} km</span>
                </div>
                <input
                  id="prox-radius"
                  type="range"
                  min="1000"
                  max="15000"
                  step="500"
                  value={gateRadius}
                  onChange={(e) => setGateRadius(Number(e.target.value))}
                  onMouseUp={(e) => loadAll(Number(e.target.value))}
                  onTouchEnd={(e) => loadAll(Number(e.target.value))}
                  className="mt-1 w-full"
                />
              </div>

              {isVolunteer ? (
                <div className="mt-4 space-y-2">
                  {!proximity?.volunteerLocationSet && (
                    <StatusAlert variant="warning">
                      Your location is not saved yet — update it on your Dashboard to pass proximity gates.
                    </StatusAlert>
                  )}
                  {(proximity?.alerts || []).length === 0 ? (
                    <p className="text-sm text-gray-600">No proximity-gated alerts assigned to you right now.</p>
                  ) : (
                    proximity.alerts.map((a) => (
                      <div key={a.emergencyId} className="rounded-xl border border-gray-200 bg-white p-3 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-gray-900">{a.seniorName}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${a.withinProximityGate ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-700'}`}>
                            {a.withinProximityGate ? 'Inside Gate' : 'Outside Gate'}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-gray-600">
                          {CATEGORY_LABELS[a.category] || a.category} · {formatDistance(a.distanceMeters)}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              ) : (
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wide text-gray-600">
                    Responders within {(gateRadius / 1000).toFixed(1)} km: {proximity?.withinGateCount ?? 0}
                  </p>
                  {(proximity?.responders || []).length === 0 ? (
                    <p className="text-sm text-gray-600">No located volunteers found nearby yet.</p>
                  ) : (
                    proximity.responders.slice(0, 6).map((r) => (
                      <div key={r.id} className="flex items-center justify-between rounded-xl border border-gray-200 bg-white px-3 py-2 text-sm">
                        <span className="font-semibold text-gray-900">{r.name}</span>
                        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${r.withinProximityGate ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                          {formatDistance(r.distanceMeters)}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </FeatureCard>

            {/* Context-Aware SOS Trigger (Seniors & Caregivers) */}
            {!isVolunteer && (
              <FeatureCard variant="danger">
                <div className="mb-3 flex items-center gap-2">
                  <AlertTriangle size={20} className="text-red-700" />
                  <h2 className="text-lg font-bold text-red-800">Send Context-Aware Alert</h2>
                </div>
                <p className="text-sm text-gray-700">
                  Choose the emergency context so responders immediately receive the right tactical checklist and audio instructions.
                </p>
                <div className="mt-3 space-y-3">
                  <div>
                    <label htmlFor="sos-category" className="block text-xs font-bold uppercase text-gray-700">
                      Incident Type
                    </label>
                    <select
                      id="sos-category"
                      value={sosCategory}
                      onChange={(e) => setSosCategory(e.target.value)}
                      className="mt-1 rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
                    >
                      {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                        <option key={key} value={key}>{label}</option>
                      ))}
                    </select>
                  </div>
                  <input
                    type="text"
                    value={sosMessage}
                    onChange={(e) => setSosMessage(e.target.value)}
                    placeholder="Optional short note (e.g. Slipped in kitchen)"
                    className="rounded-xl border border-gray-300 bg-white px-3 py-2 text-sm"
                  />
                  <Button variant="danger" className="w-full" disabled={busy} onClick={handleContextSos}>
                    <Activity size={16} /> Trigger Context-Aware SOS
                  </Button>
                </div>
              </FeatureCard>
            )}
          </div>
        </div>
      )}
    </FeaturePage>
  );
}
