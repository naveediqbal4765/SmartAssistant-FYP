import ToastMessage from '../../components/ui/ToastMessage';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { CarFront, ExternalLink } from 'lucide-react';
import inDriveLogo from '../../assets/indrive-logo.png';
import yangoLogo from '../../assets/yango-logo.png';
import Button from '../../components/ui/Button';
import FeaturePage from '../../components/ui/FeaturePage';
import LoadingState from '../../components/ui/LoadingState';
import { getChatSocket } from '../communication/chat/services/socket';
import CommunityRideForm from './CommunityRideForm';
import TransportVolunteerForm from './TransportVolunteerForm';
import { formatRidePrice } from './formatRidePrice';
import { decideCommunityRide, listCommunityRides, offerCommunityRide } from './services/communityRideApi';
import { getJourney, startJourney } from './services/travelApi';

const providers = [
  {
    name: 'inDrive',
    logo: inDriveLogo,
    url: 'https://indriver.onelink.me/lhG6',
    fallback: [
      { label: 'App Store', url: 'https://apps.apple.com/pk/app/indrive-rides-at-your-price/id780125801' },
      { label: 'Google Play', url: 'https://play.google.com/store/apps/details?id=sinet.startup.inDriver&gl=PK' }
    ]
  },
  {
    name: 'Yango',
    logo: yangoLogo,
    url: 'https://yango.go.link/?adj_adgroup=text_links&adj_campaign=PK-EN-SITE&adj_creative=en_pk_rider&adj_t=1i6mrpjj_1il5syhp',
    fallback: [{ label: 'Yango website', url: 'https://yango.com/en_pk/rider/' }]
  }
];

const tripHistoryLink = (id) => `/travel?${new URLSearchParams({ view: 'history', journeyId: id })}`;
const errorMessage = (error, fallback) => error.response?.data?.msg || fallback;
const rideStatus = {
  searching: 'Waiting for a volunteer',
  offered: 'Offer awaiting approval',
  confirmed: 'Ride confirmed'
};

function RideOptions({ onCommunityRide, hasOpenRequest }) {
  return (
    <div className="grid gap-3 sm:grid-cols-3">
      {providers.map((provider) => (
        <section key={provider.name} className="rounded-2xl border border-gray-200 bg-white p-4">
          <h2 className="mb-3 flex items-center gap-3 font-bold text-gray-900">
            <img src={provider.logo} alt="" width={40} height={40} className="shrink-0 rounded-lg" />
            {provider.name}
          </h2>
          <a href={provider.url} className="inline-flex items-center gap-2 font-semibold text-brand-primary underline">
            Open {provider.name} <ExternalLink size={15} aria-hidden="true" />
          </a>
          <div className="mt-2 flex flex-wrap gap-3 text-sm text-gray-600">
            {provider.fallback.map((link) => (
              <a key={link.url} href={link.url} className="underline">{link.label}</a>
            ))}
          </div>
        </section>
      ))}
      <section className="rounded-2xl border border-gray-200 bg-white p-4">
        <h2 className="mb-3 font-bold text-gray-900">Community Ride</h2>
        <Button size="sm" onClick={onCommunityRide} disabled={hasOpenRequest}>
          <CarFront size={16} aria-hidden="true" /> Request a ride
        </Button>
        {hasOpenRequest && <p className="mt-2 text-sm text-gray-600">You have an open request below.</p>}
      </section>
    </div>
  );
}

function RideCard({ ride, isSenior, refresh, selected }) {
  const navigate = useNavigate();
  const [offeredPrice, setOfferedPrice] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef(false);
  const ref = useRef(null);

  useEffect(() => {
    if (selected) ref.current?.scrollIntoView({ block: 'center' });
  }, [selected]);

  const runAction = async (action) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(errorMessage(err, 'Could not update this ride. Please try again.'));
    } finally {
      pending.current = false;
      setBusy(false);
      refresh();
    }
  };

  const openTracking = async (journeyId) => {
    const { journey } = await getJourney(journeyId);
    if (journey.status === 'planned') await startJourney(journeyId);
    navigate(tripHistoryLink(journeyId));
  };

  const decide = (decision) => runAction(async () => {
    const updated = await decideCommunityRide(ride._id, ride.offer._id, decision);
    refresh();
    if (decision === 'accept') {
      try {
        await openTracking(updated.journeyId);
      } catch (err) {
        setError(`Ride confirmed. ${errorMessage(err, 'Open the saved journey to start phone tracking.')}`);
      }
    }
  });

  const submitOffer = (event) => {
    event.preventDefault();
    runAction(() => offerCommunityRide(ride._id, Number(offeredPrice)));
  };

  const price = (amount) => formatRidePrice(amount, ride.currency);
  const canDecide = isSenior && ride.status === 'offered' && ride.offer;

  return (
    <article ref={ref} className={`space-y-3 rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-700 ${selected ? 'ring-2 ring-brand-primary' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-base font-semibold text-gray-900">{ride.destination.address}</h3>
        <span className="rounded-full bg-green-50 px-2 py-1 font-medium text-green-900">{rideStatus[ride.status]}</span>
      </div>
      <p>Pickup: {ride.pickup.address}</p>
      <p>Estimated fare: {price(ride.estimatedFare)} · {(ride.distanceMeters / 1000).toFixed(1)} km</p>
      {ride.status === 'searching' && (
        <p>Offer deadline: {new Date(ride.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</p>
      )}
      {ride.offer && (
        <div className="space-y-2 rounded-xl bg-gray-50 p-3">
          {isSenior && (
            <div className="flex items-center gap-3">
              {ride.offer.avatar && <img src={ride.offer.avatar} alt="" className="h-10 w-10 rounded-full object-cover" />}
              <div>
                <p className="font-semibold text-gray-900">{ride.offer.name}</p>
                <p>{[ride.offer.vehicleType, ride.offer.vehicleColor, ride.offer.plateNumber].filter(Boolean).join(' · ')}</p>
              </div>
            </div>
          )}
          <p className="font-semibold text-gray-900">
            {ride.status === 'confirmed' ? 'Confirmed fare' : 'Offered price'}: {price(ride.offer.price)}
          </p>
        </div>
      )}
      <ToastMessage variant="error">{error}</ToastMessage>
      {canDecide && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => decide('accept')}>Accept {price(ride.offer.price)}</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => decide('reject')}>Reject offer</Button>
        </div>
      )}
      {!isSenior && ride.status === 'searching' && (
        <form onSubmit={submitOffer} className="flex flex-wrap items-end gap-3">
          <label className="space-y-1">
            <span className="block font-medium">Your offered price (PKR)</span>
            <input type="number" required min="1" max="1000000" step="1" value={offeredPrice} onChange={(event) => setOfferedPrice(event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2" />
          </label>
          <Button type="submit" size="sm" disabled={busy}>Send offer</Button>
        </form>
      )}
      {isSenior && ride.status === 'confirmed' && ride.journeyId && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" disabled={busy} onClick={() => runAction(() => openTracking(ride.journeyId))}>Open phone tracking</Button>
          <Link to={tripHistoryLink(ride.journeyId)} className="font-semibold text-brand-primary underline">Open saved journey</Link>
        </div>
      )}
    </article>
  );
}

export default function CommunityRidesPage({ role }) {
  const isSenior = role === 'elder';
  const navigate = useNavigate();
  const { search, state } = useLocation();
  const selectedRide = new URLSearchParams(search).get('rideId');
  const [rides, setRides] = useState([]);
  const [showForm, setShowForm] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const version = useRef(0);

  const refresh = useCallback(() => {
    const request = ++version.current;
    return listCommunityRides()
      .then((records) => {
        if (request === version.current) {
          setRides(records);
          setError('');
        }
      })
      .catch((err) => {
        if (request === version.current) setError(errorMessage(err, 'Could not load ride requests.'));
      })
      .finally(() => {
        if (request === version.current) setLoading(false);
      });
  }, []);

  useEffect(() => {
    if (!['elder', 'volunteer'].includes(role)) return undefined;
    refresh();
    const timer = window.setInterval(refresh, 5000);
    const socket = getChatSocket();
    const refreshRide = (notification) => {
      if (notification?.entityType === 'community_ride') refresh();
    };
    socket.on('newNotification', refreshRide);
    return () => {
      window.clearInterval(timer);
      socket.off('newNotification', refreshRide);
      version.current += 1;
    };
  }, [refresh, role]);

  const openRides = rides.filter((ride) => ride.status === 'searching' || ride.status === 'offered');
  const bookedRides = rides.filter((ride) => ride.status === 'confirmed');
  const hasOpenRequest = openRides.length > 0;
  const rideGroups = [
    { title: isSenior ? 'Current Ride Request' : 'Ride Requests', rides: openRides },
    { title: 'Booked Rides', rides: bookedRides }
  ];
  if (!['elder', 'volunteer'].includes(role)) return null;

  return (
    <FeaturePage
      title={isSenior ? 'Ride Options' : 'Community Rides'}
      backLabel={isSenior ? 'Back to Travel Assistance' : 'Back to Dashboard'}
      onBack={() => navigate(isSenior ? '/travel' : '/dashboard')}
      maxWidth="max-w-5xl"
    >
      <div className="space-y-6">
        {isSenior ? (
          <>
            <RideOptions onCommunityRide={() => setShowForm(true)} hasOpenRequest={hasOpenRequest} />
            {showForm && !hasOpenRequest && (
              <CommunityRideForm
                plannedPickup={state?.pickup}
                plannedDestination={state?.destination}
                onRequested={(ride) => {
                  version.current += 1;
                  setRides((records) => [ride, ...records.filter((record) => record._id !== ride._id)]);
                  setLoading(false);
                  setShowForm(false);
                  refresh();
                }}
              />
            )}
          </>
        ) : <TransportVolunteerForm onSettingsChanged={refresh} />}
        <ToastMessage variant="error">{error}</ToastMessage>
        {loading && <LoadingState message="Loading ride requests..." />}
        {(hasOpenRequest || bookedRides.length > 0) && (
          <div className="space-y-3">
            {rideGroups.flatMap(({ title, rides: groupRides }) => groupRides.length ? [
              <h2 key={title} className="text-lg font-bold text-gray-900">{title}</h2>,
              ...groupRides.map((ride) => (
                <RideCard key={ride._id} ride={ride} isSenior={isSenior} refresh={refresh} selected={selectedRide === ride._id} />
              ))
            ] : [])}
          </div>
        )}
      </div>
    </FeaturePage>
  );
}
