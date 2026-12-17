const mongoose = require('mongoose');
const Ride = require('./ride.model');
const TravelJourney = require('../travel/models/TravelJourney');
const User = require('../../shared/models/User');
const notifications = require('../communication/notifications/notification.service');

const configNumber = (key, fallback, min, max) => {
  const value = process.env[key];
  const number = value?.trim() ? Number(value) : fallback;
  return Number.isFinite(number) && number >= min && number <= max ? number : fallback;
};

const failure = (status, message) => Object.assign(new Error(message), { status });
const asId = (value) => String(value || '');
const trim = (value) => typeof value === 'string' ? value.trim() : '';
const validPoint = (coords) => Array.isArray(coords) && coords.length === 2
  && Number.isFinite(coords[0]) && Math.abs(coords[0]) <= 180
  && Number.isFinite(coords[1]) && Math.abs(coords[1]) <= 90;
const hasLocation = (user) => validPoint(user.location?.coordinates)
  && user.location.coordinates.some((coordinate) => coordinate !== 0);

const requireRole = (user, role) => {
  if (user.role !== role) throw failure(403, 'You do not have access to this ride action');
};

const requireId = (id) => {
  if (!mongoose.isObjectIdOrHexString(id)) throw failure(400, 'Invalid ride or offer ID');
};

const formatPoint = (location) => {
  const address = trim(location?.address);
  if (!address || address.length > 300 || !validPoint(location?.coordinates)) {
    throw failure(400, 'Select a pickup and destination from the address suggestions');
  }
  return { address, coordinates: { type: 'Point', coordinates: location.coordinates } };
};

const buildQuote = async (user, payload) => {
  requireRole(user, 'elder');
  const pickup = formatPoint(payload.pickup);
  const destination = formatPoint(payload.destination);
  const from = pickup.coordinates.coordinates.join(',');
  const to = destination.coordinates.coordinates.join(',');
  if (from === to) throw failure(400, 'Pickup and destination must be different');

  let route;
  try {
    const response = await fetch(
      `https://router.project-osrm.org/route/v1/driving/${from};${to}?overview=full&geometries=geojson`,
      { signal: AbortSignal.timeout(8000) }
    );
    if (!response.ok) throw new Error('Route lookup failed');
    const data = await response.json();
    route = data.routes?.[0];
  } catch {
    throw failure(502, 'Could not find a driving route. Please try again.');
  }

  if (!Number.isFinite(route?.distance) || route.distance <= 0
    || !Number.isFinite(route.duration) || route.duration < 0
    || route.geometry?.type !== 'LineString' || !Array.isArray(route.geometry.coordinates)
    || route.geometry.coordinates.length < 2 || !route.geometry.coordinates.every(validPoint)) {
    throw failure(422, 'No driving route was found for these locations');
  }

  const baseFare = configNumber('COMMUNITY_RIDE_BASE_FARE', 100, 0, 100000);
  const perKilometre = configNumber('COMMUNITY_RIDE_PER_KM', 35, 0, 100000);
  return {
    pickup,
    destination,
    route: {
      geometry: route.geometry,
      distanceMeters: route.distance,
      estimatedDurationSeconds: route.duration
    },
    estimatedFare: Math.round(baseFare + route.distance / 1000 * perKilometre),
    currency: 'PKR'
  };
};

const loadVolunteer = async (user) => {
  requireRole(user, 'volunteer');
  const volunteer = await User.findById(user._id).select('name avatar profilePicture location +communityTransport');
  if (!volunteer) throw failure(404, 'Volunteer profile not found');
  return volunteer;
};

const serializeTransport = (volunteer) => ({
  ...volunteer.communityTransport?.toObject(),
  hasLocation: hasLocation(volunteer)
});

const getTransportSettings = async (user) => serializeTransport(await loadVolunteer(user));

const updateTransportSettings = async (user, payload) => {
  const volunteer = await loadVolunteer(user);
  if (typeof payload.optedIn !== 'boolean') throw failure(400, 'Select whether to offer community rides');
  const vehicleType = trim(payload.vehicleType);
  const vehicleColor = trim(payload.vehicleColor);
  const plateNumber = trim(payload.plateNumber).toUpperCase();
  if (vehicleType.length > 60 || vehicleColor.length > 40 || plateNumber.length > 24) {
    throw failure(400, 'Vehicle details are too long');
  }
  if (payload.optedIn && (!vehicleType || !vehicleColor || !plateNumber || !hasLocation(volunteer))) {
    throw failure(400, 'Save your location and enter the vehicle type, color, and plate number');
  }
  volunteer.communityTransport = { optedIn: payload.optedIn, vehicleType, vehicleColor, plateNumber };
  await volunteer.save();
  return serializeTransport(volunteer);
};

const eligibleVolunteers = (pickup) => User.find({
  role: 'volunteer',
  'communityTransport.optedIn': true,
  'communityTransport.vehicleType': { $type: 'string', $ne: '' },
  'communityTransport.vehicleColor': { $type: 'string', $ne: '' },
  'communityTransport.plateNumber': { $type: 'string', $ne: '' },
  'location.coordinates': { $ne: [0, 0] },
  location: {
    $near: {
      $geometry: { type: 'Point', coordinates: pickup.coordinates.coordinates },
      $maxDistance: configNumber('COMMUNITY_RIDE_RADIUS_KM', 10, 1, 100) * 1000
    }
  }
}).select('_id');

const notify = (userId, rideId, title, message, notificationId) => notifications.createNotification({
  ...(notificationId ? { _id: notificationId } : {}),
  userId,
  type: 'system',
  entityType: 'community_ride',
  entityId: rideId,
  title,
  message
});

const notifySafely = async (...args) => {
  try {
    await notify(...args);
  } catch (err) {
    console.error('Community ride notification failed:', err.message);
  }
};

const inviteVolunteers = (ride, volunteerIds) => Promise.all(volunteerIds.map((volunteerId) => (
  notifySafely(volunteerId, ride._id, 'Community ride request', 'A senior nearby is looking for a ride.')
)));

const serializeRide = (ride, user) => {
  const ownsRide = user.role === 'elder' && asId(ride.seniorId) === asId(user._id);
  const ownsOffer = ride.offer && asId(ride.offer.volunteerId) === asId(user._id);
  return {
    _id: ride._id,
    pickup: ride.pickup,
    destination: ride.destination,
    distanceMeters: ride.route.distanceMeters,
    estimatedFare: ride.estimatedFare,
    currency: ride.currency,
    expiresAt: ride.expiresAt,
    status: ride.status,
    offer: ownsRide || ownsOffer ? ride.offer : undefined,
    journeyId: ownsRide ? ride.journeyId : undefined
  };
};

const createRide = async (user, payload) => {
  const quote = await buildQuote(user, payload);
  const volunteers = await eligibleVolunteers(quote.pickup);
  await Ride.init();
  let ride;
  try {
    ride = await Ride.create({
      ...quote,
      seniorId: user._id,
      expiresAt: new Date(Date.now() + configNumber('COMMUNITY_RIDE_RESPONSE_SECONDS', 180, 1, 3600) * 1000),
      invitedVolunteerIds: volunteers.map((volunteer) => volunteer._id)
    });
  } catch (err) {
    if (err.code !== 11000) throw err;
    throw failure(409, 'You already have an open community ride request');
  }
  await inviteVolunteers(ride, ride.invitedVolunteerIds);
  return serializeRide(ride, user);
};

const ensureJourney = async (ride) => {
  if (ride.journeyId) return ride;
  try {
    await TravelJourney.updateOne({ _id: ride._id }, { $setOnInsert: {
      seniorId: ride.seniorId,
      pickup: ride.pickup.toObject(),
      destination: ride.destination.toObject(),
      route: ride.route,
      status: 'planned'
    } }, { upsert: true, runValidators: true });
  } catch (err) {
    if (err.code !== 11000 || !await TravelJourney.exists({ _id: ride._id, seniorId: ride.seniorId })) throw err;
  }
  return Ride.findByIdAndUpdate(ride._id, { $set: { journeyId: ride._id } }, { new: true });
};

const listRides = async (user) => {
  if (user.role === 'elder') {
    const rides = await Ride.find({
      seniorId: user._id,
      status: { $in: ['searching', 'offered', 'confirmed'] }
    }).sort({ createdAt: -1 }).limit(20);
    const ready = await Promise.all(rides.map((ride) => ride.status === 'confirmed' ? ensureJourney(ride) : ride));
    return ready.map((ride) => serializeRide(ride, user));
  }
  const volunteer = await loadVolunteer(user);
  const statusFilters = [{ 'offer.volunteerId': user._id, status: { $in: ['offered', 'confirmed'] } }];
  if (volunteer.communityTransport?.optedIn && hasLocation(volunteer)) {
    statusFilters.push({
      invitedVolunteerIds: user._id,
      declinedVolunteerIds: { $ne: user._id },
      status: 'searching',
      expiresAt: { $gt: new Date() }
    });
  }
  const rides = await Ride.find({ $or: statusFilters }).sort({ createdAt: -1 }).limit(20);
  return rides.map((ride) => serializeRide(ride, user));
};

const offerRide = async (user, rideId, price) => {
  const volunteer = await loadVolunteer(user);
  requireId(rideId);
  const transport = volunteer.communityTransport;
  if (!transport?.optedIn || !hasLocation(volunteer) || !transport.vehicleType || !transport.vehicleColor || !transport.plateNumber) {
    throw failure(403, 'Enable community transport and complete your vehicle details first');
  }
  if (!Number.isSafeInteger(price) || price < 1 || price > 1000000) {
    throw failure(400, 'Enter a valid offered price in whole rupees');
  }
  const ride = await Ride.findOneAndUpdate({
    _id: rideId,
    status: 'searching',
    expiresAt: { $gt: new Date() },
    invitedVolunteerIds: user._id,
    declinedVolunteerIds: { $ne: user._id }
  }, { $set: { status: 'offered', offer: {
    volunteerId: user._id,
    price,
    name: volunteer.name,
    avatar: volunteer.avatar || volunteer.profilePicture,
    vehicleType: transport.vehicleType,
    vehicleColor: transport.vehicleColor,
    plateNumber: transport.plateNumber
  } } }, { new: true, runValidators: true });
  if (!ride) throw failure(409, 'This request is no longer available for an offer');
  await notifySafely(ride.seniorId, ride._id, 'Community ride offer', 'A volunteer sent you a ride offer to review.');
  return serializeRide(ride, user);
};

const decideOffer = async (user, rideId, { offerId, decision }) => {
  requireRole(user, 'elder');
  requireId(rideId);
  requireId(offerId);
  if (!['accept', 'reject'].includes(decision)) throw failure(400, 'Choose whether to accept or reject the offer');
  const filter = { _id: rideId, seniorId: user._id, status: 'offered', 'offer._id': offerId };
  if (decision === 'accept') {
    const accepted = await Ride.findOneAndUpdate(filter, { $set: { status: 'confirmed', open: false } }, { new: true });
    const confirmed = accepted || await Ride.findOne({ ...filter, status: 'confirmed' });
    if (!confirmed) throw failure(409, 'This offer is no longer available');
    if (accepted) {
      await notifySafely(confirmed.offer.volunteerId, confirmed._id, 'Community ride confirmed', 'The senior accepted your offered price.');
    }
    return serializeRide(await ensureJourney(confirmed), user);
  }

  const current = await Ride.findOne(filter);
  if (!current) throw failure(409, 'This offer is no longer available');
  const volunteerId = current.offer.volunteerId;
  const stillSearching = current.expiresAt > new Date();
  const ride = await Ride.findOneAndUpdate(filter, {
    $set: { status: stillSearching ? 'searching' : 'unavailable', open: stillSearching },
    $unset: { offer: '' },
    $addToSet: { declinedVolunteerIds: volunteerId }
  }, { new: true });
  if (!ride) throw failure(409, 'This offer is no longer available');
  await notifySafely(volunteerId, ride._id, 'Community ride offer declined', 'The senior declined your offered price.');
  if (stillSearching && ride.expiresAt > new Date()) {
    try {
      const remaining = new Set(ride.invitedVolunteerIds.map(asId));
      ride.declinedVolunteerIds.forEach((id) => remaining.delete(asId(id)));
      const eligible = await eligibleVolunteers(ride.pickup);
      if (ride.expiresAt > new Date()) {
        await inviteVolunteers(ride, eligible.map((volunteer) => volunteer._id).filter((id) => remaining.has(asId(id))));
      }
    } catch (err) {
      console.error('Could not refresh community ride invitations:', err.message);
    }
  }
  return serializeRide(ride, user);
};

const expireRides = async () => {
  await Ride.updateMany({ status: 'searching', expiresAt: { $lte: new Date() } }, {
    $set: { status: 'unavailable', open: false }
  });
  const rides = await Ride.find({ status: 'unavailable', unavailableNotifiedAt: null }).limit(25);
  for (const ride of rides) {
    try {
      await notify(ride.seniorId, ride._id, 'No community ride available', 'No volunteer ride was confirmed within the response window.', ride._id);
    } catch (err) {
      if (err.code !== 11000) {
        console.error('Community ride timeout notification failed:', err.message);
        continue;
      }
    }
    await Ride.updateOne({ _id: ride._id }, { $set: { unavailableNotifiedAt: new Date() } });
  }
};

module.exports = {
  buildQuote, createRide, listRides, offerRide, decideOffer,
  getTransportSettings, updateTransportSettings, expireRides
};
