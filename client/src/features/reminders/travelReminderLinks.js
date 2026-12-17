const travelNotificationTargets = {
  travel_journey_reminder: 'journeyId',
  travel_companion_reminder: 'companionRequestId'
};

const getTravelLink = (field, id) => {
  if (!id) return null;
  const params = new URLSearchParams({ view: 'history', [field]: id });
  return `/travel?${params}`;
};

export const getTravelReminderLink = (reminder) => (
  reminder.journeyId
    ? getTravelLink('journeyId', reminder.journeyId)
    : getTravelLink('companionRequestId', reminder.companionRequestId)
);

export const getTravelNotificationLink = (notification) => {
  const field = travelNotificationTargets[notification?.entityType];
  return field ? getTravelLink(field, notification.entityId) : null;
};
