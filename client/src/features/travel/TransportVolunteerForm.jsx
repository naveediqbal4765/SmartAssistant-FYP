import ToastMessage from '../../components/ui/ToastMessage';
import { useEffect, useState } from 'react';
import Button from '../../components/ui/Button';
import useLocationUpdater from '../location/useLocationUpdater';
import { getTransportProfile, saveTransportProfile } from './services/communityRideApi';

export default function TransportVolunteerForm({ onSettingsChanged }) {
  const { updateLocation, updating, error: locationError } = useLocationUpdater();
  const [profile, setProfile] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    getTransportProfile()
      .then((result) => { if (active) setProfile(result); })
      .catch((err) => { if (active) setError(err.response?.data?.msg || 'Could not load transport settings.'); });
    return () => { active = false; };
  }, []);

  const change = (field, value) => {
    setSaved(false);
    setProfile((previous) => ({ ...previous, [field]: value }));
  };

  const submit = async (event) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      setProfile(await saveTransportProfile({ ...profile, optedIn: Boolean(profile.optedIn) }));
      setSaved(true);
      onSettingsChanged();
    } catch (err) {
      setError(err.response?.data?.msg || 'Could not save transport settings.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <h2 className="mb-3 text-lg font-bold text-gray-900">Offer Community Rides</h2>
      <ToastMessage variant="error">{error}</ToastMessage>
      {saved && <ToastMessage variant="success">Transport settings saved.</ToastMessage>}
      {!profile && !error && <p className="text-sm text-gray-600">Loading transport settings…</p>}
      {profile && (
        <form onSubmit={submit}>
          <fieldset disabled={saving || updating} className="space-y-4">
            <label className="flex w-fit items-center gap-2 text-sm font-semibold text-gray-800">
              <input
                type="checkbox"
                checked={Boolean(profile.optedIn)}
                onChange={(event) => change('optedIn', event.target.checked)}
                className="h-5 !w-5 shrink-0 !p-0 accent-brand-primary focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2"
              />
              <span>Receive community ride requests</span>
            </label>
            {profile.optedIn && (
              <>
                <div className="grid gap-3 sm:grid-cols-3">
                  {[
                    ['vehicleType', 'Vehicle type', 60],
                    ['vehicleColor', 'Vehicle color', 40],
                    ['plateNumber', 'Plate number', 24]
                  ].map(([field, label, maxLength]) => (
                    <label key={field} className="space-y-1 text-sm font-medium text-gray-700">
                      <span>{label}</span>
                      <input required maxLength={maxLength} value={profile[field] || ''} onChange={(event) => change(field, event.target.value)} className="w-full rounded-xl border border-gray-200 px-3 py-2" />
                    </label>
                  ))}
                </div>
                <div className="flex flex-wrap items-center gap-3 text-sm text-gray-700">
                  <p>{profile.hasLocation ? 'Pickup area uses your saved location.' : 'Save a location to receive nearby requests.'}</p>
                  <Button size="sm" variant="secondary" onClick={async () => {
                    if (await updateLocation()) change('hasLocation', true);
                  }}>
                    {updating ? 'Saving location…' : 'Save current location'}
                  </Button>
                </div>
                <ToastMessage variant="error">{locationError}</ToastMessage>
              </>
            )}
            <Button type="submit" disabled={profile.optedIn && !profile.hasLocation}>
              {saving ? 'Saving…' : 'Save transport settings'}
            </Button>
          </fieldset>
        </form>
      )}
    </section>
  );
}
