import ToastMessage from '../../components/ui/ToastMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  AlertTriangle,
  Calendar,
  CheckCircle,
  Clock,
  Loader2,
  MapPin,
  Navigation,
  Play,
  Route,
  Square,
  Wifi,
  WifiOff,
  XCircle
} from 'lucide-react';
import FeaturePage from '../../components/ui/FeaturePage';
import Button from '../../components/ui/Button';
import LoadingState from '../../components/ui/LoadingState';
import EmptyState from '../../components/ui/EmptyState';
import { useToast } from '../../components/ui/toastContext';
import AddressInput from './AddressInput';
import { makeAddressPopup } from './mapPopup';
import { useJourneyTrackingState } from './journeyTrackingContext';
import TravelReminderForm from './TravelReminderForm';
import { getChatSocket } from '../communication/chat/services/socket';
import { createTaskRequest, fetchTaskRequests, getTaskErrorMessage } from '../tasks/taskApi';
import {
  createJourney,
  getJourney,
  listJourneys,
  startJourney,
  completeJourney,
  cancelJourney,
  hideJourneyFromHistory,
  clearHistory
} from './services/travelApi';
import { useDialog } from '../../components/ui/GlobalDialogProvider';

// ── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_CONFIG = {
  planned: { label: 'Planned', color: 'bg-amber-100 text-amber-700', icon: Calendar },
  active: { label: 'Active', color: 'bg-green-100 text-green-700', icon: Play },
  completed: { label: 'Completed', color: 'bg-blue-100 text-blue-700', icon: CheckCircle },
  cancelled: { label: 'Cancelled', color: 'bg-gray-100 text-gray-600', icon: XCircle }
};

const TRACKING_STATUS = {
  idle: { label: 'Idle', color: 'text-gray-500', icon: Square },
  tracking: { label: 'Tracking', color: 'text-green-600', icon: Wifi },
  paused: { label: 'Paused', color: 'text-amber-600', icon: WifiOff },
  error: { label: 'Error', color: 'text-red-600', icon: AlertTriangle }
};

const formatDistance = (meters) => {
  if (meters < 1000) return `${Math.round(meters)} m`;
  return `${(meters / 1000).toFixed(1)} km`;
};

const formatDuration = (seconds) => {
  const mins = Math.round(seconds / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const remainMins = mins % 60;
  return `${hours}h ${remainMins}m`;
};

const formatDate = (dateStr) => {
  const date = new Date(dateStr);
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
};

// Reverse geocoding via Nominatim (same pattern as TaskRequests)
const reverseGeocode = async ({ lat, lng }) => {
  try {
    const response = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`
    );
    if (!response.ok) return '';
    const data = await response.json();
    return data.display_name || '';
  } catch {
    return '';
  }
};

// Browser geolocation (same pattern as TaskRequests)
const getBrowserLocation = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocation is not supported in this browser'));
      return;
    }
    navigator.geolocation.getCurrentPosition(resolve, reject, {
      enableHighAccuracy: true,
      timeout: 8000
    });
  });

// OSRM routing
const fetchRoute = async (pickup, destination) => {
  try {
    const url = `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${destination.lng},${destination.lat}?overview=full&geometries=geojson`;
    const response = await fetch(url);
    const data = await response.json();
    if (data.code !== 'Ok' || !data.routes?.length) return null;
    const route = data.routes[0];
    return {
      geometry: route.geometry,
      distanceMeters: route.distance,
      estimatedDurationSeconds: route.duration
    };
  } catch {
    return null;
  }
};

// ── Address Input Component ──────────────────────────────────────────────────

const mobilityPreferences = [
  'No special assistance',
  'Walking assistance',
  'Wheelchair assistance',
  'Assistance with stairs',
  'General mobility support'
];

const companionFieldClass = 'w-full rounded-xl border border-gray-200 bg-white px-4 py-3 text-sm text-gray-900 focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/20';
const companionRequestTitle = 'Travel companion request';

function CompanionRequestForm({ plannedPickup, plannedDestination, onClose, onSubmitted }) {
  const [pickup, setPickup] = useState(plannedPickup);
  const [destination, setDestination] = useState(plannedDestination);
  const [scheduledTime, setScheduledTime] = useState('');
  const [requirements, setRequirements] = useState('');
  const [mobilityPreference, setMobilityPreference] = useState(mobilityPreferences[0]);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');
  const submissionInProgress = useRef(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (submissionInProgress.current) return;

    const departure = new Date(scheduledTime);
    if (!pickup?.label.trim() || !destination?.label.trim() || !(departure.getTime() > Date.now())) {
      setError('Enter a pickup, destination, and a future date and time.');
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      await createTaskRequest({
        title: companionRequestTitle,
        description: requirements.trim() || 'A companion is requested for this journey.',
        category: 'companionship',
        pickupLocation: { address: pickup.label.trim(), lat: pickup.lat, lng: pickup.lng },
        dropLocation: { address: destination.label.trim(), lat: destination.lat, lng: destination.lng },
        scheduledTime: departure.toISOString(),
        mobilityPreference
      });
      onSubmitted();
    } catch (err) {
      setError(getTaskErrorMessage(err, 'Could not submit your companion request.'));
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <section className="motion-card rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="mb-4 text-lg font-bold text-gray-900">Companion Request</h2>
        <form onSubmit={handleSubmit}>
          <fieldset disabled={isSubmitting} className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <AddressInput label="Pickup location" value={pickup} onChange={setPickup} icon={MapPin} allowManualAddress />
              <AddressInput label="Destination" value={destination} onChange={setDestination} icon={MapPin} allowManualAddress />
              <label className="block space-y-1.5 text-sm font-semibold text-gray-700">
                <span>Date and time</span>
                <input className={companionFieldClass} type="datetime-local" required value={scheduledTime} onChange={(event) => setScheduledTime(event.target.value)} />
              </label>
              <label className="block space-y-1.5 text-sm font-semibold text-gray-700">
                <span>Mobility or assistance preference</span>
                <select className={companionFieldClass} value={mobilityPreference} onChange={(event) => setMobilityPreference(event.target.value)}>
                  {mobilityPreferences.map((preference) => <option key={preference}>{preference}</option>)}
                </select>
              </label>
            </div>
            <label className="block space-y-1.5 text-sm font-semibold text-gray-700">
              <span>Additional requirements (optional)</span>
              <textarea className={companionFieldClass} rows={3} value={requirements} onChange={(event) => setRequirements(event.target.value)} />
            </label>
            <ToastMessage variant="error">{error}</ToastMessage>
            <div className="flex flex-wrap gap-3">
              <Button type="submit">{isSubmitting ? 'Submitting…' : 'Request a Companion'}</Button>
              <Button variant="secondary" onClick={onClose}>Cancel</Button>
            </div>
          </fieldset>
        </form>
    </section>
  );
}

const currentCompanionStatusLabels = {
  pending: 'Pending',
  accepted: 'Accepted',
  in_progress: 'In progress'
};

function CurrentCompanionRequests({ submitted, linkedRequestId }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [loadAttempt, setLoadAttempt] = useState(0);
  const currentRequests = requests.filter((task) => Object.hasOwn(currentCompanionStatusLabels, task.status));
  const linkedCurrentRequestId = currentRequests.find((task) => task._id === linkedRequestId)?._id;
  const linkedRequest = requests.find((task) => task._id === linkedRequestId);

  useEffect(() => {
    const socket = getChatSocket();
    const refreshEvents = ['connect', 'task_created', 'task_updated', 'task_accepted', 'task_completed', 'task_verified', 'task_deleted'];
    let latestLoad = 0;
    const loadRequests = async () => {
      const load = ++latestLoad;
      try {
        const tasks = await fetchTaskRequests();
        if (load !== latestLoad) return;
        setRequests(tasks.filter((task) => (
          task.mobilityPreference || (task.category === 'companionship' && task.title === companionRequestTitle)
        )));
        setError('');
      } catch (err) {
        if (load === latestLoad) setError(err.response?.data?.msg || 'Could not load companion requests.');
      } finally {
        if (load === latestLoad) setLoading(false);
      }
    };

    refreshEvents.forEach((event) => socket.on(event, loadRequests));
    loadRequests();
    return () => {
      latestLoad += 1;
      refreshEvents.forEach((event) => socket.off(event, loadRequests));
    };
  }, [loadAttempt, submitted]);

  useEffect(() => {
    if (linkedCurrentRequestId) {
      document.getElementById(`companion-${linkedCurrentRequestId}`)?.scrollIntoView({ block: 'center' });
    }
  }, [linkedCurrentRequestId]);

  const retry = () => {
    setError('');
    setLoading(true);
    setLoadAttempt((attempt) => attempt + 1);
  };

  return (
    <section className="space-y-4" aria-label="Current companion requests">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-gray-900">Current Companion Requests</h2>
        <Link to="/task-requests" className="font-semibold text-brand-primary underline">View Task Requests</Link>
      </div>
      {submitted && <ToastMessage variant="success">Your companion request was submitted.</ToastMessage>}
      {loading && <LoadingState message="Loading companion requests..." />}
      {error && (
        <div className="flex flex-wrap items-center gap-3">
          <ToastMessage variant="error">{error}</ToastMessage>
          <Button variant="secondary" onClick={retry}>Try again</Button>
        </div>
      )}
      {!loading && !error && !linkedRequestId && currentRequests.length === 0 && (
        <p className="text-sm text-gray-600">No current companion requests.</p>
      )}
      {!loading && !error && linkedRequestId && !linkedCurrentRequestId && (
        <p role="status" className="text-sm text-gray-600">
          {linkedRequest ? 'Find the linked companion request in Task Requests.' : 'The linked companion request is unavailable.'}
        </p>
      )}
      {currentRequests.map((task) => (
        <article
          key={task._id}
          id={`companion-${task._id}`}
          className={`space-y-2 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700 ${task._id === linkedRequestId ? 'ring-2 ring-brand-primary' : ''}`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-gray-900">{task.title}</h3>
            <span className="rounded-full bg-gray-100 px-2 py-1 font-medium">
              {currentCompanionStatusLabels[task.status]}
            </span>
          </div>
          <p>Pickup: {task.pickupLocation?.address}</p>
          <p>Destination: {task.dropLocation?.address}</p>
          {task.scheduledTime && <p>Scheduled: {formatDate(task.scheduledTime)}</p>}
          {task.mobilityPreference && <p>Mobility preference: {task.mobilityPreference}</p>}
          <TravelReminderForm companionRequestId={task._id} destination={task.dropLocation?.address} />
        </article>
      ))}
    </section>
  );
}

// ── Route Map Component ──────────────────────────────────────────────────────

function RouteMap({ pickup, destination, routeGeometry, currentLocation }) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layersRef = useRef([]);
  const currentLocationMarkerRef = useRef(null);

  useEffect(() => {
    if (!mapContainerRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [33.6844, 73.0479], // Islamabad default
      zoom: 12,
      scrollWheelZoom: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    mapRef.current = map;
    window.setTimeout(() => map.invalidateSize(), 0);

    return () => {
      layersRef.current.forEach((layer) => layer.remove());
      layersRef.current = [];
      if (currentLocationMarkerRef.current) {
        currentLocationMarkerRef.current.remove();
        currentLocationMarkerRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update route markers when pickup/destination/route changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    layersRef.current.forEach((layer) => layer.remove());
    layersRef.current = [];

    if (!pickup || !destination) return;

    const pickupMarker = L.marker([pickup.lat, pickup.lng])
      .addTo(map)
      .bindPopup(makeAddressPopup('Pickup', pickup.label));

    const destMarker = L.marker([destination.lat, destination.lng])
      .addTo(map)
      .bindPopup(makeAddressPopup('Destination', destination.label));

    layersRef.current.push(pickupMarker, destMarker);

    const bounds = L.latLngBounds([
      [pickup.lat, pickup.lng],
      [destination.lat, destination.lng]
    ]);

    if (routeGeometry?.coordinates) {
      const latlngs = routeGeometry.coordinates.map(([lng, lat]) => [lat, lng]);
      const polyline = L.polyline(latlngs, {
        color: '#1C382A',
        weight: 4,
        opacity: 0.8
      }).addTo(map);
      layersRef.current.push(polyline);
      bounds.extend(polyline.getBounds());
    }

    map.fitBounds(bounds.pad(0.2), { animate: true });
  }, [pickup, destination, routeGeometry]);

  // Update current location marker
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!currentLocation) {
      if (currentLocationMarkerRef.current) {
        currentLocationMarkerRef.current.remove();
        currentLocationMarkerRef.current = null;
      }
      return;
    }

    const { lat, lng } = currentLocation;

    if (currentLocationMarkerRef.current) {
      // Update existing marker position
      currentLocationMarkerRef.current.setLatLng([lat, lng]);
    } else {
      // Create new marker with distinct styling
      const currentLocationIcon = L.divIcon({
        className: 'current-location-marker',
        html: `
          <div style="
            width: 20px;
            height: 20px;
            background-color: #3b82f6;
            border: 3px solid white;
            border-radius: 50%;
            box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.3), 0 2px 4px rgba(0,0,0,0.2);
          "></div>
        `,
        iconSize: [20, 20],
        iconAnchor: [10, 10]
      });

      currentLocationMarkerRef.current = L.marker([lat, lng], {
        icon: currentLocationIcon,
        zIndexOffset: 1000
      })
        .addTo(map)
        .bindPopup('<strong>Your Location</strong>');
    }
  }, [currentLocation]);

  return (
    <div
      ref={mapContainerRef}
      className="h-[300px] w-full overflow-hidden rounded-2xl border border-gray-200 sm:h-[360px]"
    />
  );
}

// ── Tracking Status Component ────────────────────────────────────────────────

function TrackingStatusIndicator({ status, error, lastUpdate }) {
  const config = TRACKING_STATUS[status] || TRACKING_STATUS.idle;
  const StatusIcon = config.icon;

  return (
    <div className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-3">
      <div className={`flex items-center gap-2 ${config.color}`}>
        {status === 'tracking' && <Loader2 size={16} className="animate-spin" />}
        {status !== 'tracking' && <StatusIcon size={16} />}
        <span className="text-sm font-semibold">{config.label}</span>
      </div>
      {lastUpdate && status === 'tracking' && (
        <span className="text-xs text-gray-500">
          Updated {new Date(lastUpdate).toLocaleTimeString()}
        </span>
      )}
      <ToastMessage variant="error">{error}</ToastMessage>
    </div>
  );
}

// ── Swipe Threshold ──────────────────────────────────────────────────────────

const SWIPE_THRESHOLD_PX = 48;

// ── Journey Card Component ───────────────────────────────────────────────────

function JourneyCard({ journey, onStart, onComplete, onCancel, onDelete, loading, isTracking, isDeleting, canSetReminder }) {
  const statusConfig = STATUS_CONFIG[journey.status] || STATUS_CONFIG.planned;
  const StatusIcon = statusConfig.icon;

  // Determine if this journey can be deleted (completed or cancelled only)
  const canDelete = journey.status === 'completed' || journey.status === 'cancelled';

  // Swipe state (matches CallHistoryItem pattern from CallsPage)
  const [actionOpen, setActionOpen] = useState(false);
  const [swipeStartX, setSwipeStartX] = useState(null);
  const swipedRef = useRef(false);

  const handlePointerDown = (event) => {
    if (!canDelete || isDeleting) return;
    setSwipeStartX(event.clientX);
    setActionOpen((current) => (current ? current : false));
  };

  const handlePointerUp = (event) => {
    if (!canDelete || isDeleting || swipeStartX === null) return;
    const deltaX = event.clientX - swipeStartX;
    if (deltaX <= -SWIPE_THRESHOLD_PX) {
      setActionOpen(true);
      swipedRef.current = true;
    } else if (deltaX >= SWIPE_THRESHOLD_PX / 2) {
      setActionOpen(false);
      swipedRef.current = false;
    }
    setSwipeStartX(null);
  };

  const handleSelect = () => {
    if (swipedRef.current) {
      swipedRef.current = false;
      return;
    }
    if (actionOpen) {
      setActionOpen(false);
    }
  };

  return (
    <div className={`motion-interactive group relative overflow-hidden rounded-2xl transition-all duration-200 ease-in-out ${
      isDeleting ? '-translate-x-8 opacity-0' : 'translate-x-0 opacity-100'
    }`}>
      {/* Delete button revealed behind card on swipe (matches CallHistoryItem) */}
      {canDelete && (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onDelete(journey._id);
          }}
          className="absolute inset-y-1 right-0 flex w-24 items-center justify-center rounded-2xl bg-red-600 text-sm font-semibold text-white"
        >
          {isDeleting ? 'Removing...' : 'Remove'}
        </button>
      )}

      {/* Card content */}
      <div
        role={canDelete ? 'button' : undefined}
        tabIndex={canDelete ? 0 : undefined}
        onPointerDown={canDelete ? handlePointerDown : undefined}
        onPointerUp={canDelete ? handlePointerUp : undefined}
        onPointerCancel={canDelete ? () => setSwipeStartX(null) : undefined}
        onClick={canDelete ? handleSelect : undefined}
        className={`relative z-10 rounded-2xl border bg-white p-5 shadow-sm ${
          isTracking ? 'border-green-300 ring-2 ring-green-100' : 'border-gray-200'
        } ${canDelete ? 'touch-pan-y cursor-pointer transition duration-150 ease-in-out hover:bg-gray-50' : ''} ${
          canDelete && actionOpen ? '-translate-x-24' : 'translate-x-0'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${statusConfig.color}`}>
                <StatusIcon size={12} />
                {statusConfig.label}
              </span>
              {isTracking && (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-700">
                  <Wifi size={10} />
                  Tracking
                </span>
              )}
              <span className="text-xs text-gray-500">{formatDate(journey.createdAt)}</span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-start gap-2 text-sm">
                <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-green-500" />
                <span className="text-gray-700 line-clamp-1">{journey.pickup?.address}</span>
              </div>
              <div className="flex items-start gap-2 text-sm">
                <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-red-500" />
                <span className="text-gray-700 line-clamp-1">{journey.destination?.address}</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs text-gray-500">
              {journey.route?.distanceMeters > 0 && (
                <span className="flex items-center gap-1">
                  <Route size={12} />
                  {formatDistance(journey.route.distanceMeters)}
                </span>
              )}
              {journey.route?.estimatedDurationSeconds > 0 && (
                <span className="flex items-center gap-1">
                  <Clock size={12} />
                  {formatDuration(journey.route.estimatedDurationSeconds)}
                </span>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            {journey.status === 'planned' && (
              <Button
                variant="primary"
                size="sm"
                onClick={() => onStart(journey._id)}
                disabled={loading}
              >
                <Play size={14} />
                Start
              </Button>
            )}
            {journey.status === 'active' && (
              <>
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => onComplete(journey._id)}
                  disabled={loading}
                >
                  <CheckCircle size={14} />
                  Complete
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onCancel(journey._id)}
                  disabled={loading}
                >
                  <XCircle size={14} />
                  Cancel
                </Button>
              </>
            )}
          </div>
        </div>

        {canSetReminder && ['planned', 'active'].includes(journey.status) && (
          <div className="mt-3">
            <TravelReminderForm journeyId={journey._id} destination={journey.destination?.address} />
          </div>
        )}

        {/* Swipe hint for deletable journeys */}
        {canDelete && !isDeleting && (
          <p className="mt-2 text-[10px] text-gray-400 sm:hidden">
            ← Swipe left to remove
          </p>
        )}
      </div>
    </div>
  );
}

// ── Main Component ───────────────────────────────────────────────────────────

// Helper for async delay (matches caregiver implementation)
const wait = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

export default function TravelAssistance({ canRequestCompanion }) {
  const navigate = useNavigate();
  const dialog = useDialog();
  const notify = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get('view');
  const activeTab = view === 'history' || (view === 'companion' && canRequestCompanion) ? view : 'plan';
  const linkedJourneyId = activeTab === 'history' ? searchParams.get('journeyId') : null;
  const linkedRequestId = activeTab === 'history' ? searchParams.get('companionRequestId') : null;
  const setActiveTab = (tab) => {
    const nextParams = new URLSearchParams(searchParams);
    if (tab !== 'history') {
      nextParams.delete('journeyId');
      nextParams.delete('companionRequestId');
    }
    if (tab === 'plan') nextParams.delete('view');
    else nextParams.set('view', tab);
    setSearchParams(nextParams, { replace: true, preventScrollReset: true });
  };

  // Route planning state
  const [pickup, setPickup] = useState(null);
  const [destination, setDestination] = useState(null);
  const [routeData, setRouteData] = useState(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');

  // Journey state
  const [journeys, setJourneys] = useState([]);
  const [journeysLoading, setJourneysLoading] = useState(true);
  const [journeysError, setJourneysError] = useState('');
  const [linkedJourneyResult, setLinkedJourneyResult] = useState(null);
  const [journeyActionLoading, setJourneyActionLoading] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [companionSubmitted, setCompanionSubmitted] = useState(false);

  // Pickup location (Use Current Location) state
  const [pickupLocationLoading, setPickupLocationLoading] = useState(false);
  const [pickupLocationError, setPickupLocationError] = useState('');

  const tracking = useJourneyTrackingState();
  const { location: currentLocation, status: trackingStatus, error: trackingError, lastUpdate: lastLocationUpdate } = tracking;
  const activeJourneyId = tracking.activeJourney?._id;

  // Deletion state (matches caregiver implementation)
  const [deletingIds, setDeletingIds] = useState(new Set());
  const [clearingHistory, setClearingHistory] = useState(false);

  const clearJourneyLink = useCallback((journeyId) => {
    setSearchParams((params) => {
      if (params.get('journeyId') !== journeyId) return params;
      const nextParams = new URLSearchParams(params);
      nextParams.delete('journeyId');
      return nextParams;
    }, { replace: true, preventScrollReset: true });
  }, [setSearchParams]);

  // Load journeys on mount
  const loadJourneys = useCallback(async () => {
    try {
      setJourneysLoading(true);
      setJourneysError('');
      const data = await listJourneys({ limit: 10 });
      setJourneys(data.journeys || []);
    } catch (error) {
      setJourneysError(error.response?.data?.msg || 'Could not load journeys.');
    } finally {
      setJourneysLoading(false);
    }
  }, []);

  useEffect(() => {
    loadJourneys();
  }, [loadJourneys]);

  useEffect(() => {
    if (!linkedJourneyId || journeysLoading || journeys.some((journey) => journey._id === linkedJourneyId)) {
      return undefined;
    }

    let active = true;
    getJourney(linkedJourneyId)
      .then(({ journey }) => {
        if (active) setLinkedJourneyResult({ id: linkedJourneyId, journey });
      })
      .catch(() => {
        if (active) setLinkedJourneyResult({ id: linkedJourneyId, journey: null });
      });
    return () => { active = false; };
  }, [journeys, journeysLoading, linkedJourneyId]);

  const linkedJourney = journeys.find((journey) => journey._id === linkedJourneyId)
    || (linkedJourneyResult?.id === linkedJourneyId ? linkedJourneyResult.journey : null);
  const historyJourneys = linkedJourney && !journeys.some((journey) => journey._id === linkedJourneyId)
    ? [linkedJourney, ...journeys]
    : journeys;

  useEffect(() => {
    if (linkedJourney && !journeysLoading) {
      document.getElementById(`journey-${linkedJourney._id}`)?.scrollIntoView({ block: 'center' });
    }
  }, [linkedJourney, journeysLoading]);

  // Fetch route when both pickup and destination are set
  useEffect(() => {
    if (!pickup || !destination) {
      setRouteData(null);
      return;
    }

    const loadRoute = async () => {
      setRouteLoading(true);
      setRouteError('');
      const route = await fetchRoute(pickup, destination);
      if (route) {
        setRouteData(route);
      } else {
        setRouteError('Could not calculate route. Please try different addresses.');
        setRouteData(null);
      }
      setRouteLoading(false);
    };

    loadRoute();
  }, [pickup, destination]);

  // Create journey handler
  const handleCreateJourney = async () => {
    if (!pickup || !destination || !routeData) return;

    try {
      setCreateLoading(true);
      const { journey } = await createJourney({
        pickup: {
          address: pickup.label,
          coordinates: [pickup.lng, pickup.lat]
        },
        destination: {
          address: destination.label,
          coordinates: [destination.lng, destination.lat]
        },
        route: {
          geometry: routeData.geometry,
          distanceMeters: routeData.distanceMeters,
          estimatedDurationSeconds: routeData.estimatedDurationSeconds
        }
      });

      if (journey) setJourneys((current) => [journey, ...current.filter((item) => item._id !== journey._id)]);
      setPickup(null);
      setDestination(null);
      setRouteData(null);
      setActiveTab('history');
      await loadJourneys();
    } catch (err) {
      setRouteError(err.response?.data?.msg || 'Failed to create journey');
    } finally {
      setCreateLoading(false);
    }
  };

  // Journey action handlers
  const handleStart = async (journeyId) => {
    try {
      setJourneyActionLoading(true);
      // Get initial location if available
      let initialLocation = null;
      if (navigator.geolocation) {
        try {
          const position = await new Promise((resolve, reject) => {
            navigator.geolocation.getCurrentPosition(resolve, reject, {
              enableHighAccuracy: true,
              timeout: 10000
            });
          });
          initialLocation = [position.coords.longitude, position.coords.latitude];
        } catch {
          // Continue without initial location
        }
      }
      await startJourney(journeyId, initialLocation);
      await loadJourneys();
    } catch (err) {
      notify({ variant: 'error', message: err.response?.data?.msg || 'Failed to start journey' });
    } finally {
      setJourneyActionLoading(false);
    }
  };

  const handleComplete = async (journeyId) => {
    try {
      setJourneyActionLoading(true);
      await completeJourney(journeyId);
      await loadJourneys();
    } catch (err) {
      notify({ variant: 'error', message: err.response?.data?.msg || 'Failed to complete journey' });
    } finally {
      setJourneyActionLoading(false);
    }
  };

  const handleCancel = async (journeyId) => {
    if (!confirm('Are you sure you want to cancel this journey?')) return;
    try {
      setJourneyActionLoading(true);
      await cancelJourney(journeyId);
      await loadJourneys();
    } catch (err) {
      notify({ variant: 'error', message: err.response?.data?.msg || 'Failed to cancel journey' });
    } finally {
      setJourneyActionLoading(false);
    }
  };

  // Use Current Location for pickup field (same pattern as TaskRequests)
  const useCurrentPickupLocation = async () => {
    setPickupLocationLoading(true);
    setPickupLocationError('');

    try {
      const position = await getBrowserLocation();
      const lat = position.coords.latitude;
      const lng = position.coords.longitude;

      const address = await reverseGeocode({ lat, lng });

      if (address) {
        setPickup({ label: address, lat, lng });
      } else {
        setPickupLocationError('Could not resolve current address. Please enter it manually.');
      }
    } catch (err) {
      if (err.code === 1) {
        setPickupLocationError('Location permission was denied. Please allow location access and try again.');
      } else {
        setPickupLocationError('Current location is not available. Please enter the address manually.');
      }
    } finally {
      setPickupLocationLoading(false);
    }
  };

  // Handle delete single journey (matches caregiver implementation)
  const handleDeleteJourney = useCallback(
    async (journeyId) => {
      const confirmed = await dialog.showConfirm({
        title: 'Remove from history?',
        message: 'This journey will be hidden from your history. This action cannot be undone.',
        confirmText: 'Remove',
        variant: 'danger'
      });
      if (!confirmed) return;

      setDeletingIds((prev) => new Set(prev).add(journeyId));
      try {
        await hideJourneyFromHistory(journeyId);
        await wait(280);
        setJourneys((prev) => prev.filter((j) => j._id !== journeyId));
        if (linkedJourneyId === journeyId) clearJourneyLink(journeyId);
        notify({
          title: 'Journey removed',
          message: 'The journey has been hidden from your history.',
          variant: 'success'
        });
      } catch (err) {
        notify({
          title: 'Could not remove journey',
          message: err?.response?.data?.msg || 'Please try again.',
          variant: 'error'
        });
      } finally {
        setDeletingIds((prev) => {
          const next = new Set(prev);
          next.delete(journeyId);
          return next;
        });
      }
    },
    [clearJourneyLink, dialog, linkedJourneyId]
  );

  // Handle clear all history (matches caregiver implementation)
  const handleClearHistory = useCallback(async () => {
    const confirmed = await dialog.showConfirm({
      title: 'Clear all history?',
      message: 'All completed and cancelled journeys will be hidden from your history. This action cannot be undone.',
      confirmText: 'Clear All',
      variant: 'danger'
    });
    if (!confirmed) return;

    setClearingHistory(true);
    try {
      const result = await clearHistory();
      await wait(280);
      // Remove completed and cancelled journeys from local state
      setJourneys((prev) => prev.filter((j) => j.status !== 'completed' && j.status !== 'cancelled'));
      if (['completed', 'cancelled'].includes(linkedJourney?.status)) clearJourneyLink(linkedJourney._id);
      notify({
        title: 'History cleared',
        message: result.msg || 'All journeys have been hidden from your history.',
        variant: 'success'
      });
    } catch (err) {
      notify({
        title: 'Could not clear history',
        message: err?.response?.data?.msg || 'Please try again.',
        variant: 'error'
      });
    } finally {
      setClearingHistory(false);
    }
  }, [clearJourneyLink, dialog, linkedJourney]);

  const canCreate = pickup && destination && routeData && !routeLoading && !createLoading;

  // Check if there are any deletable journeys (completed or cancelled)
  const hasDeletableJourneys = journeys.some((j) => j.status === 'completed' || j.status === 'cancelled');

  // Find active journey for map display
  const activeJourney = tracking.activeJourney || journeys.find((journey) => journey.status === 'active');

  // Determine map props based on active journey or planned route
  const mapPickup = activeJourney
    ? { lat: activeJourney.pickup?.coordinates?.coordinates?.[1], lng: activeJourney.pickup?.coordinates?.coordinates?.[0], label: activeJourney.pickup?.address }
    : pickup;
  const mapDestination = activeJourney
    ? { lat: activeJourney.destination?.coordinates?.coordinates?.[1], lng: activeJourney.destination?.coordinates?.coordinates?.[0], label: activeJourney.destination?.address }
    : destination;
  const mapRouteGeometry = activeJourney?.route?.geometry || routeData?.geometry;

  return (
    <FeaturePage
      title="Travel Assistance"
      description="Plan routes, get turn-by-turn guidance, and share your journey with caregivers."
      backLabel="Back to Dashboard"
      onBack={() => navigate('/dashboard')}
      actions={canRequestCompanion && (
        <Button onClick={() => navigate('/rides', { state: { pickup, destination } })}>Ride Options</Button>
      )}
    >
      {/* Active Journey Tracking Banner */}
      {activeJourney && (
        <div className="mb-6 rounded-2xl border border-green-200 bg-green-50 p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-green-100">
                <Navigation size={20} className="text-green-600" />
              </div>
              <div>
                <h3 className="font-semibold text-green-900">Journey in Progress</h3>
                <p className="text-sm text-green-700">
                  GPS tracking is {trackingStatus === 'tracking' ? 'active' : trackingStatus}
                </p>
              </div>
            </div>
            <TrackingStatusIndicator
              status={trackingStatus}
              error={trackingError}
              lastUpdate={lastLocationUpdate}
            />
          </div>
          {currentLocation && (
            <div className="mt-3 flex items-center gap-2 text-xs text-green-700">
              <MapPin size={12} />
              <span>
                Current: {currentLocation.lat.toFixed(6)}, {currentLocation.lng.toFixed(6)}
                {currentLocation.accuracy && ` (±${Math.round(currentLocation.accuracy)}m)`}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="mb-6 flex flex-wrap gap-2 rounded-xl bg-gray-100 p-1">
        <button
          type="button"
          onClick={() => setActiveTab('plan')}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === 'plan'
              ? 'bg-white text-brand-primary shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Navigation size={16} className="mr-2 inline" />
          Plan Route
        </button>
        {canRequestCompanion && (
          <button
            type="button"
            onClick={() => {
              setCompanionSubmitted(false);
              setActiveTab('companion');
            }}
            className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
              activeTab === 'companion'
                ? 'bg-white text-brand-primary shadow-sm'
                : 'text-gray-600 hover:bg-gray-50 hover:text-gray-900'
            }`}
          >
            Companion Request
          </button>
        )}
        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold transition-colors ${
            activeTab === 'history'
              ? 'bg-white text-brand-primary shadow-sm'
              : 'text-gray-600 hover:text-gray-900'
          }`}
        >
          <Calendar size={16} className="mr-2 inline" />
          Journey History
        </button>
      </div>

      {/* Plan Route Tab */}
      {activeTab === 'plan' && (
        <div className="space-y-6">
          {/* Route Guidance Section */}
          <section className="motion-card rounded-2xl border border-gray-200 bg-white p-6">
            <h2 className="mb-4 flex items-center gap-2 text-lg font-bold text-gray-900">
              <Route size={20} className="text-brand-primary" />
              Route Guidance
            </h2>

            <div className="grid gap-4 lg:grid-cols-2">
              {/* Address Inputs */}
              <div className="space-y-4">
                <div>
                  <AddressInput
                    label="Pickup Location"
                    value={pickup}
                    onChange={setPickup}
                    placeholder="Enter pickup address..."
                    icon={MapPin}
                    action={
                      <button
                        type="button"
                        onClick={useCurrentPickupLocation}
                        disabled={pickupLocationLoading}
                        className="text-sm font-semibold text-brand-primary hover:underline disabled:opacity-50"
                      >
                        {pickupLocationLoading ? 'Getting location...' : 'Use Current Location'}
                      </button>
                    }
                  />
                  <ToastMessage variant="error">{pickupLocationError}</ToastMessage>
                </div>
                <AddressInput
                  label="Destination"
                  value={destination}
                  onChange={setDestination}
                  placeholder="Enter destination address..."
                  icon={MapPin}
                />

                {/* Route Info */}
                {routeData && (
                  <div className="rounded-xl bg-brand-card/30 p-4">
                    <div className="flex flex-wrap items-center gap-4 text-sm">
                      <div className="flex items-center gap-2">
                        <Route size={16} className="text-brand-primary" />
                        <span className="font-semibold text-gray-900">
                          {formatDistance(routeData.distanceMeters)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock size={16} className="text-brand-primary" />
                        <span className="font-semibold text-gray-900">
                          {formatDuration(routeData.estimatedDurationSeconds)}
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {routeLoading && (
                  <div className="flex items-center gap-2 text-sm text-gray-600">
                    <div className="h-4 w-4 animate-spin rounded-full border-2 border-brand-primary border-t-transparent" />
                    Calculating route...
                  </div>
                )}

                <ToastMessage variant="error">{routeError}</ToastMessage>

                <p className="text-sm text-gray-600">
                  During an active journey, your linked caregiver can see your live location and receive travel safety alerts.
                </p>

                {/* Create Button */}
                <Button
                  variant="primary"
                  onClick={handleCreateJourney}
                  disabled={!canCreate}
                  className="w-full"
                >
                  {createLoading ? (
                    <>
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                      Creating Journey...
                    </>
                  ) : (
                    <>
                      <Navigation size={16} />
                      Create Journey
                    </>
                  )}
                </Button>
              </div>

              {/* Map */}
              <RouteMap
                pickup={mapPickup}
                destination={mapDestination}
                routeGeometry={mapRouteGeometry}
                currentLocation={activeJourney ? currentLocation : null}
              />
            </div>
          </section>
        </div>
      )}

      {activeTab === 'companion' && canRequestCompanion && (
        <CompanionRequestForm
          plannedPickup={pickup}
          plannedDestination={destination}
          onClose={() => setActiveTab('plan')}
          onSubmitted={() => {
            setCompanionSubmitted(true);
            setActiveTab('history');
          }}
        />
      )}

      {/* Journey History Tab */}
      {activeTab === 'history' && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="flex items-center gap-2 text-lg font-bold text-gray-900">
              <Calendar size={20} className="text-brand-primary" />
              Your Journeys
            </h2>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleClearHistory}
              disabled={clearingHistory || !hasDeletableJourneys}
              className="text-red-600 hover:bg-red-50 disabled:text-gray-400 disabled:cursor-not-allowed"
            >
              {clearingHistory ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <XCircle size={14} />
              )}
              Clear Journey History
            </Button>
          </div>

          {journeysError && (
            <div className="flex flex-wrap items-center gap-3">
              <ToastMessage variant="error">{journeysError}</ToastMessage>
              <Button variant="secondary" onClick={loadJourneys}>Try again</Button>
            </div>
          )}
          {journeysLoading && (
            <LoadingState message="Loading journeys..." />
          )}
          {linkedJourneyId && !linkedJourney && linkedJourneyResult?.id === linkedJourneyId && (
            <p role="status" className="text-sm text-gray-600">The linked journey is unavailable.</p>
          )}
          {!journeysLoading && linkedJourneyId && !linkedJourney && linkedJourneyResult?.id !== linkedJourneyId && (
            <LoadingState message="Loading linked journey..." />
          )}
          {!journeysLoading && !journeysError && historyJourneys.length === 0 && !linkedJourneyId && (
            <EmptyState
              title="No journeys yet"
              description="Plan your first route to get started."
            >
              <Button variant="primary" onClick={() => setActiveTab('plan')}>
                <Navigation size={16} />
                Plan a Route
              </Button>
            </EmptyState>
          )}
          {!journeysLoading && historyJourneys.length > 0 && (
            <div className="space-y-3">
              <p className="text-xs text-gray-500 sm:hidden">
                Tip: Swipe left on completed/cancelled journeys to remove them
              </p>
              {historyJourneys.map((journey) => (
                <div
                  id={`journey-${journey._id}`}
                  key={journey._id}
                  className={journey._id === linkedJourneyId ? 'rounded-2xl ring-2 ring-brand-primary' : undefined}
                >
                  <JourneyCard
                    journey={journey}
                    onStart={handleStart}
                    onComplete={handleComplete}
                    onCancel={handleCancel}
                    onDelete={handleDeleteJourney}
                    loading={journeyActionLoading}
                    isTracking={journey._id === activeJourneyId}
                    isDeleting={deletingIds.has(journey._id)}
                    canSetReminder={canRequestCompanion}
                  />
                </div>
              ))}
            </div>
          )}
          {canRequestCompanion && <CurrentCompanionRequests submitted={companionSubmitted} linkedRequestId={linkedRequestId} />}
        </section>
      )}
    </FeaturePage>
  );
}
