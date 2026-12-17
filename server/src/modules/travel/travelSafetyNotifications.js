const { createHash } = require('node:crypto');
const mongoose = require('mongoose');
const User = require('../../shared/models/User');
const TravelJourney = require('./models/TravelJourney');
const notifications = require('../communication/notifications/notification.service');

const alertCopy = {
  route_deviation: ['Travel alert: Route deviation', 'Your linked senior’s phone has moved away from the planned route.'],
  prolonged_stop: ['Travel alert: Prolonged stop', 'Your linked senior’s phone has remained in the same area during an active journey.']
};

const notificationId = (alertId, caregiverId) => new mongoose.Types.ObjectId(
  createHash('sha256').update(`${alertId}:${caregiverId}`).digest('hex').slice(0, 24)
);

const deliverTravelSafetyAlerts = async (journey) => {
  const pending = journey.safetyAlerts?.filter((alert) => !alert.deliveredAt);
  if (!journey.caregiverLocationConsent || !pending?.length) return;

  const caregivers = await User.find({ role: 'caregiver', linkedSeniorId: journey.seniorId }).select('_id').lean();
  for (const alert of pending) {
    const [title, message] = alertCopy[alert.type];
    await Promise.all(caregivers.map(async ({ _id }) => {
      try {
        await notifications.createNotification({
          _id: notificationId(alert._id, _id),
          userId: _id,
          type: 'system',
          entityType: 'travel_safety',
          entityId: journey._id,
          title,
          message
        });
      } catch (err) {
        if (err.code !== 11000) throw err;
      }
    }));
    await TravelJourney.updateOne({ _id: journey._id, 'safetyAlerts._id': alert._id }, {
      $set: { 'safetyAlerts.$.deliveredAt': new Date() }
    });
  }
};

module.exports = { deliverTravelSafetyAlerts };
