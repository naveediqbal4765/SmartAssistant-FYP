const User = require('../../shared/models/User');
const EmergencyIncident = require('../emergency/emergencyIncident.model');
const locationService = require('../location/location.service');
const { dispatchNotificationSafely } = require('./notification.dispatcher');
const {
  PROXIMITY_GATE_METERS,
  calculateDistanceMeters,
  resolveIncidentContext
} = require('../emergency/emergencyGuide.service');

const VALID_ALERT_TYPES = ['EMERGENCY', 'TASK'];

const toId = (value) => String(value?._id || value || '');

const toNumber = (value) => Number(value);

const normalizeAlertLocation = (location = {}) => {
  const lat = toNumber(location.latitude ?? location.lat);
  const lng = toNumber(location.longitude ?? location.lng);

  if (!Number.isFinite(lat) || lat < -90 || lat > 90) {
    return null;
  }

  if (!Number.isFinite(lng) || lng < -180 || lng > 180) {
    return null;
  }

  return { lat, lng };
};

const getSeniorCaregivers = async (seniorId) => {
  const senior = await User.findById(seniorId).select('linkedCaregivers');
  if (!senior?.linkedCaregivers?.length) {
    return [];
  }

  return User.find({
    _id: { $in: senior.linkedCaregivers },
    role: 'caregiver'
  }).select('name email phone role linkedSeniorId');
};

const getSeniorSummary = async (seniorId) => {
  const senior = await User.findById(seniorId).select('name role');
  if (!senior) {
    return { id: seniorId, name: 'Senior' };
  }

  return {
    id: senior._id,
    name: senior.name
  };
};

const findAllLocatedVolunteers = () =>
  User.find({
    role: 'volunteer',
    'location.coordinates': { $ne: [0, 0] }
  }).select('name email phone role location');

const getNearbyVolunteerTargets = async (location, withinFiveKmOnly) => {
  if (!location) {
    return { radiusMeters: null, volunteers: withinFiveKmOnly ? [] : await findAllLocatedVolunteers() };
  }

  if (withinFiveKmOnly) {
    const radiusMeters = locationService.FIVE_KM_METERS;
    try {
      const volunteers = await locationService.findNearbyVolunteers(location.lat, location.lng, radiusMeters);
      return { radiusMeters, volunteers };
    } catch (error) {
      console.error('[Emergency] Automatic SOS volunteer lookup failed:', error.message);
      return { radiusMeters, volunteers: [] };
    }
  }

  const nearby = await locationService.findNearbyVolunteersWithFallback(location.lat, location.lng);
  if (nearby.volunteers.length) {
    return nearby;
  }

  return {
    radiusMeters: null,
    volunteers: await findAllLocatedVolunteers()
  };
};

const buildNotificationMessage = ({ type, message, location, metadata, timestamp }) => {
  if (type === 'TASK' && metadata?.task) {
    const task = metadata.task;
    return [
      `${metadata.senior?.name || 'Senior'} requested a task`,
      `Task: ${task.title}`,
      `Pickup: ${task.pickupLocation?.address || task.location?.address || 'Not specified'}`,
      `Drop: ${task.dropLocation?.address || 'Not specified'}`,
      `Priority: ${task.priority}`,
      `Scheduled: ${task.scheduledTime ? new Date(task.scheduledTime).toLocaleString() : 'Not scheduled'}`
    ].join('\n');
  }

  const details = [
    message,
    `Alert type: ${type}`,
    `Timestamp: ${timestamp.toISOString()}`
  ];

  if (location) {
    details.push(`Location: ${location.lat}, ${location.lng}`);
  }

  if (metadata && Object.keys(metadata).length) {
    details.push(`Metadata: ${JSON.stringify(metadata)}`);
  }

  return details.join('\n');
};

const createIncidentIfNeeded = async ({
  type,
  senior,
  seniorId,
  source,
  category,
  severity,
  contextSummary,
  message,
  location,
  recipients,
  proximityGate
}) => {
  if (type !== 'EMERGENCY') {
    return null;
  }

  return EmergencyIncident.create({
    seniorId,
    seniorName: senior.name,
    source,
    category,
    severity,
    contextSummary,
    message,
    location: location || undefined,
    proximityGate,
    recipients: recipients.map((recipient) => {
      const [lng, lat] = recipient.location?.coordinates || [];
      const recLoc = Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && !(Number(lat) === 0 && Number(lng) === 0)
        ? { lat: Number(lat), lng: Number(lng) }
        : null;
      const distanceMeters = calculateDistanceMeters(location, recLoc);
      const gateRadius = proximityGate?.radiusMeters || PROXIMITY_GATE_METERS;
      return {
        userId: recipient._id,
        role: recipient.role,
        distanceMeters,
        withinProximityGate: distanceMeters !== null ? distanceMeters <= gateRadius : false
      };
    })
  });
};

const createEmergencyNotification = async (payload = {}) => {
  const { type, seniorId, source = 'manual', category, message, metadata = {} } = payload;

  if (!VALID_ALERT_TYPES.includes(type)) {
    return { ok: false, msg: 'Alert type must be EMERGENCY or TASK' };
  }

  if (!seniorId || !message) {
    return { ok: false, msg: 'seniorId and message are required' };
  }

  const location = normalizeAlertLocation(payload.location || {});
  const withinFiveKmOnly = type === 'EMERGENCY' && (source === 'motion' || source === 'biometric');
  const [nearbyResult, caregivers, senior] = await Promise.all([
    getNearbyVolunteerTargets(location, withinFiveKmOnly),
    getSeniorCaregivers(seniorId),
    getSeniorSummary(seniorId)
  ]);

  const recipientMap = new Map();
  nearbyResult.volunteers.forEach((volunteer) => {
    recipientMap.set(toId(volunteer), volunteer);
  });
  caregivers.forEach((caregiver) => {
    recipientMap.set(toId(caregiver), caregiver);
  });

  const timestamp = new Date();
  const notificationType = type === 'TASK' ? 'task' : 'system';
  const title = type === 'TASK' ? `${senior.name} requested a task` : 'Emergency alert';
  const recipients = Array.from(recipientMap.values());
  const context = type === 'EMERGENCY'
    ? resolveIncidentContext({ source, category, message, metadata })
    : { category: 'general', severity: 'high', contextSummary: '' };
  const gateRadius = nearbyResult.radiusMeters || PROXIMITY_GATE_METERS;
  const nearbyVolunteerCount = nearbyResult.volunteers.filter((vol) => {
    const [lng, lat] = vol.location?.coordinates || [];
    const dist = calculateDistanceMeters(location, { lat: Number(lat), lng: Number(lng) });
    return dist !== null && dist <= gateRadius;
  }).length;
  const proximityGate = {
    gated: Boolean(withinFiveKmOnly || nearbyResult.radiusMeters),
    radiusMeters: gateRadius,
    nearbyVolunteerCount,
    fallbackUsed: Boolean(!withinFiveKmOnly && !nearbyResult.radiusMeters && nearbyResult.volunteers.length > 0)
  };
  const incident = await createIncidentIfNeeded({
    type,
    senior,
    seniorId,
    source,
    category: context.category,
    severity: context.severity,
    contextSummary: context.contextSummary,
    message,
    location,
    recipients,
    proximityGate
  });
  const fullMetadata = {
    ...metadata,
    senior,
    category: context.category,
    severity: context.severity,
    emergencyId: incident?._id || metadata.emergencyId || null,
    incidentStatus: incident?.status || undefined
  };
  const notificationMessage = buildNotificationMessage({
    type,
    message,
    location,
    metadata: fullMetadata,
    timestamp
  });

  const notifications = [];
  for (const recipientId of recipientMap.keys()) {
    const dispatchResult = await dispatchNotificationSafely({
      userId: recipientId,
      type: notificationType,
      title,
      message: notificationMessage,
      senior,
      taskId: metadata.taskId || null,
      emergencyId: incident?._id || null,
      entityType: incident?._id ? 'emergency' : notificationType,
      entityId: incident?._id || metadata.taskId || null,
      taskAction: type === 'TASK' ? 'created' : undefined,
      task: metadata.task || null,
      senior,
      location,
      alertType: type,
      alertMessage: message,
      timestamp,
      metadata: fullMetadata
    });

    if (dispatchResult.ok) {
      notifications.push(dispatchResult.notification);
    }
  }

  return {
    ok: true,
    type,
    radiusMeters: nearbyResult.radiusMeters,
    volunteerCount: nearbyResult.volunteers.length,
    caregiverCount: caregivers.length,
    recipientCount: recipientMap.size,
    notifications
  };
};

module.exports = {
  createEmergencyNotification
};
