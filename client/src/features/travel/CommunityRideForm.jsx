import ToastMessage from '../../components/ui/ToastMessage';
import { useRef, useState } from 'react';
import { MapPin } from 'lucide-react';
import AddressInput from './AddressInput';
import Button from '../../components/ui/Button';
import { quoteCommunityRide, requestCommunityRide } from './services/communityRideApi';
import { formatRidePrice } from './formatRidePrice';

const toLocation = (point) => ({ address: point.label, coordinates: [point.lng, point.lat] });

export default function CommunityRideForm({ plannedPickup, plannedDestination, onRequested }) {
  const [pickup, setPickup] = useState(plannedPickup);
  const [destination, setDestination] = useState(plannedDestination);
  const [quote, setQuote] = useState(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const pendingRef = useRef(false);

  const changeAddress = (setter) => (point) => {
    setter(point);
    setQuote(null);
    setError('');
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!pickup || !destination || pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError('');

    const trip = { pickup: toLocation(pickup), destination: toLocation(destination) };
    try {
      if (quote) {
        onRequested(await requestCommunityRide(trip));
      } else {
        setQuote(await quoteCommunityRide(trip));
      }
    } catch (err) {
      setError(err.response?.data?.msg || 'Could not arrange the ride. Please try again.');
    } finally {
      pendingRef.current = false;
      setPending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="rounded-2xl border border-gray-200 bg-white p-5">
      <h2 className="mb-4 text-lg font-bold text-gray-900">Community Ride</h2>
      <fieldset disabled={pending} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <AddressInput icon={MapPin} label="Pickup" placeholder="Search for a pickup address" value={pickup} onChange={changeAddress(setPickup)} clearSelectionOnEdit />
          <AddressInput icon={MapPin} label="Destination" placeholder="Search for a destination" value={destination} onChange={changeAddress(setDestination)} clearSelectionOnEdit />
        </div>
        {quote && (
          <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-900">
            Estimated fare <strong>{formatRidePrice(quote.estimatedFare, quote.currency)}</strong> for {(quote.distanceMeters / 1000).toFixed(1)} km.
            {' '}You’ll review the volunteer’s offered price before confirming.
          </p>
        )}
        {quote && (
          <p className="text-sm text-gray-600">
            During an active ride, your linked caregiver can see your live location and receive travel safety alerts.
          </p>
        )}
        <ToastMessage variant="error">{error}</ToastMessage>
        <Button type="submit" disabled={!pickup || !destination}>
          {pending ? (quote ? 'Sending request…' : 'Calculating fare…') : (quote ? 'Request Community Ride' : 'Get Fare Estimate')}
        </Button>
        {(!pickup || !destination) && <p className="text-sm text-gray-600">Select both addresses from the search results.</p>}
      </fieldset>
    </form>
  );
}
