const TravelJourney = require('./models/TravelJourney');
const { evaluateTravelSafety } = require('./travelSafety');
const { deliverTravelSafetyAlerts } = require('./travelSafetyNotifications');

const recordTravelLocation = async (filter, sample) => {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const journey = await TravelJourney.findOne(filter).select('+safetyState').lean();
    if (!journey) return null;

    const { safetyState = {}, ...publicJourney } = journey;
    if (safetyState.lastObservedAt && sample.observedAt <= safetyState.lastObservedAt) return publicJourney;

    const update = { $set: {
      currentLocation: { type: 'Point', coordinates: sample.coordinates },
      lastLocationUpdateAt: new Date(sample.now)
    } };
    const updateFilter = { ...filter };

    if (journey.caregiverLocationConsent) {
      const { state, alerts } = evaluateTravelSafety(safetyState, journey.route?.geometry?.coordinates, sample);
      updateFilter['safetyState.revision'] = safetyState.revision ?? { $exists: false };
      update.$set.safetyState = { ...state, revision: (safetyState.revision || 0) + 1 };
      if (alerts.length) {
        update.$push = { safetyAlerts: { $each: alerts.map((type) => ({ type, detectedAt: new Date(sample.now) })) } };
      }
    }

    const updated = await TravelJourney.findOneAndUpdate(updateFilter, update, { new: true });
    if (!updated) continue;
    try {
      await deliverTravelSafetyAlerts(updated);
    } catch (err) {
      console.error('Travel safety notification delivery failed:', err.message);
    }
    return updated;
  }
  throw Object.assign(new Error('Location changed during this update. Please try again.'), { status: 409 });
};

module.exports = { recordTravelLocation };
