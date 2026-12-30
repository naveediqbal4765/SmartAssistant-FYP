// Module: Emergency Guide | Context-aware incident handling, tactical checklists, audio guidance, proximity gating & post-incident reporting
const mongoose = require('mongoose');
const EmergencyIncident = require('./emergencyIncident.model');
const User = require('../../shared/models/User');
const { emitToUser } = require('../communication/sockets/socket.manager');

const PROXIMITY_GATE_METERS = 5000;

const PROTOCOLS = {
  fall: {
    category: 'fall',
    title: 'Fall Response Protocol',
    defaultSeverity: 'critical',
    audioIntro: {
      elder: 'Stay calm and do not try to stand up quickly. Help has been alerted. Breathe slowly and wait for assistance.',
      volunteer: 'Possible fall incident. Check scene safety first, keep the senior still, and assess for head or hip injury before moving them.',
      caregiver: 'A fall alert was triggered. Stay reachable by phone, check the live location, and prepare medical history for responders.'
    },
    steps: {
      elder: [
        { id: 'fall-e-1', title: 'Stay still and take slow breaths', detail: 'Do not force yourself up if you feel pain in your hips, back, or head.', audio: 'Stay still on the floor and take slow, steady breaths. Do not try to stand up if anything hurts.' },
        { id: 'fall-e-2', title: 'Check for pain or bleeding', detail: 'Notice if you hit your head or feel sharp pain anywhere.', audio: 'Gently check if you hit your head or feel sharp pain in your arms, legs, or back.' },
        { id: 'fall-e-3', title: 'Keep your phone or wristband nearby', detail: 'A nearby volunteer or caregiver will contact or reach you shortly.', audio: 'Keep your phone or wristband within reach. A volunteer or caregiver is being notified now.' },
        { id: 'fall-e-4', title: 'Unlock or signal if safe', detail: 'Only if you can move safely without pain, keep the entrance accessible.', audio: 'Only if you are uninjured and able to move safely, make sure responders can reach you.' }
      ],
      volunteer: [
        { id: 'fall-v-1', title: 'Confirm proximity and scene safety', detail: 'Verify the senior location and check for hazards like wet floors or obstacles.', audio: 'Step one: Confirm the senior location and check the area for hazards before approaching.' },
        { id: 'fall-v-2', title: 'Speak calmly and assess responsiveness', detail: 'Ask their name and where it hurts before touching or moving them.', audio: 'Step two: Speak calmly, ask if they can hear you, and ask where they feel pain before moving them.' },
        { id: 'fall-v-3', title: 'Do not lift if head, neck, or hip pain exists', detail: 'Keep them warm and still; call emergency medical services if severe pain is present.', audio: 'Step three: Do not lift the senior if they have head, neck, or hip pain. Keep them warm and call emergency services if needed.' },
        { id: 'fall-v-4', title: 'Assist recovery or handover to medical care', detail: 'Help them to a seated position only if uninjured, and update the caregiver.', audio: 'Step four: Only assist them up if there is no injury, and confirm status with the caregiver.' }
      ],
      caregiver: [
        { id: 'fall-c-1', title: 'Check live location and responder status', detail: 'Confirm whether a nearby volunteer within the proximity gate has accepted.', audio: 'Check the senior live location and see if a nearby volunteer has accepted the alert.' },
        { id: 'fall-c-2', title: 'Call or message the senior directly', detail: 'Reassure them and ask if they are conscious and able to speak.', audio: 'Try calling or messaging the senior right away to confirm they are conscious and calm.' },
        { id: 'fall-c-3', title: 'Share key medical or access details', detail: 'Provide door codes, mobility notes, or blood-thinner medications to the volunteer.', audio: 'Share any door access codes or important medications like blood thinners with the responding volunteer.' },
        { id: 'fall-c-4', title: 'Log outcome once resolved', detail: 'Record whether medical attention was needed and submit post-incident feedback.', audio: 'Once everyone is safe, complete the post-incident report for future care tracking.' }
      ]
    }
  },
  cardiac: {
    category: 'cardiac',
    title: 'Cardiac & Biometric Alert Protocol',
    defaultSeverity: 'critical',
    audioIntro: {
      elder: 'Sit down and rest immediately. Loosen tight clothing and take calm breaths. Help is on the way.',
      volunteer: 'Biometric or heart-rate alert. Approach promptly, help the senior sit upright, and prepare to call emergency medical services.',
      caregiver: 'A cardiac or biometric alert was raised. Check the senior vitals, contact them, and alert emergency medical services if symptoms persist.'
    },
    steps: {
      elder: [
        { id: 'card-e-1', title: 'Sit down and rest immediately', detail: 'Avoid walking or climbing stairs; sit comfortably with back support.', audio: 'Stop moving and sit down in a comfortable chair right away.' },
        { id: 'card-e-2', title: 'Loosen tight collars or belts', detail: 'Make breathing as easy as possible.', audio: 'Loosen any tight collar, scarf, or belt so you can breathe easily.' },
        { id: 'card-e-3', title: 'Keep prescribed rescue medication ready', detail: 'Have nitroglycerin or prescribed emergency tablets within reach if prescribed.', audio: 'If your doctor prescribed emergency heart medication, keep it within reach.' },
        { id: 'card-e-4', title: 'Stay on the line with your responder', detail: 'Tell your caregiver or volunteer if you feel chest tightness or dizziness.', audio: 'Tell your caregiver or volunteer immediately if you feel chest pain, tightness, or dizziness.' }
      ],
      volunteer: [
        { id: 'card-v-1', title: 'Reach the senior and seat them upright', detail: 'Keep them calm and seated; avoid exertion.', audio: 'Step one: Help the senior sit upright in a calm, resting position.' },
        { id: 'card-v-2', title: 'Check pulse, oxygen, and chest symptoms', detail: 'Ask about chest pain, arm discomfort, sweating, or shortness of breath.', audio: 'Step two: Check if they have chest pain, sweating, or shortness of breath.' },
        { id: 'card-v-3', title: 'Call emergency medical services if severe', detail: 'Do not wait if chest pain or abnormal vitals persist.', audio: 'Step three: Call emergency medical services immediately if chest pain or severe symptoms are present.' },
        { id: 'card-v-4', title: 'Stay until caregiver or medics arrive', detail: 'Keep monitoring responsiveness and share vitals on handover.', audio: 'Step four: Stay with the senior until medical help or the caregiver arrives.' }
      ],
      caregiver: [
        { id: 'card-c-1', title: 'Review latest heart rate & SpO2 telemetry', detail: 'Open Health Telemetry to inspect recent readings.', audio: 'Check the latest heart rate and oxygen readings in Health Telemetry.' },
        { id: 'card-c-2', title: 'Contact the senior and local EMS', detail: 'Verify chest symptoms and call emergency services if unresponsive.', audio: 'Call the senior immediately. If unresponsive or in chest pain, contact emergency medical services.' },
        { id: 'card-c-3', title: 'Coordinate with the responding volunteer', detail: 'Share medication list and allergies in Care Connect chat.', audio: 'Share the senior medication list and allergies with the volunteer in chat.' },
        { id: 'card-c-4', title: 'Complete post-incident report', detail: 'Document medical follow-up required after stabilization.', audio: 'After the situation stabilizes, log the outcome in the post-incident report.' }
      ]
    }
  },
  breathing: {
    category: 'breathing',
    title: 'Breathing & Oxygen Protocol',
    defaultSeverity: 'critical',
    audioIntro: {
      elder: 'Sit upright and lean slightly forward. Breathe in slowly through your nose and out through pursed lips.',
      volunteer: 'Breathing distress alert. Help the senior sit upright, open fresh air, and check for an inhaler or oxygen support.',
      caregiver: 'Breathing or low-oxygen alert. Contact the senior, check their SpO2 level, and guide them to sit upright.'
    },
    steps: {
      elder: [
        { id: 'br-e-1', title: 'Sit upright and lean slightly forward', detail: 'Do not lie flat; rest forearms on your knees or a table.', audio: 'Sit upright and lean slightly forward. Do not lie flat.' },
        { id: 'br-e-2', title: 'Use pursed-lip breathing', detail: 'Inhale slowly for 2 seconds, exhale gently for 4 seconds.', audio: 'Breathe in slowly through your nose, then breathe out gently through pursed lips.' },
        { id: 'br-e-3', title: 'Use prescribed inhaler if needed', detail: 'Follow your doctor rescue inhaler plan.', audio: 'If you have a prescribed rescue inhaler nearby, use it as directed.' }
      ],
      volunteer: [
        { id: 'br-v-1', title: 'Keep senior upright and ensure fresh air', detail: 'Open a window or clear crowded space around them.', audio: 'Step one: Help the senior sit upright and ensure plenty of fresh air.' },
        { id: 'br-v-2', title: 'Ask about rescue inhaler or oxygen', detail: 'Help hand them their prescribed inhaler if they request it.', audio: 'Step two: Ask if they have a rescue inhaler or oxygen device nearby.' },
        { id: 'br-v-3', title: 'Call EMS if lips turn bluish or speech fails', detail: 'Severe breathlessness requires immediate medical dispatch.', audio: 'Step three: Call emergency medical services immediately if they cannot speak full sentences.' }
      ],
      caregiver: [
        { id: 'br-c-1', title: 'Check SpO2 reading and respiratory history', detail: 'Review recent oxygen levels and asthma/COPD notes.', audio: 'Check the latest oxygen saturation reading and respiratory medications.' },
        { id: 'br-c-2', title: 'Guide calm breathing by phone', detail: 'Talk slowly so they can pace their breathing.', audio: 'Speak calmly by phone to help pace their breathing while help arrives.' },
        { id: 'br-c-3', title: 'Record post-incident follow-up', detail: 'Note trigger and whether medical care was needed.', audio: 'Record what triggered the episode once they are breathing comfortably.' }
      ]
    }
  },
  dizziness: {
    category: 'dizziness',
    title: 'Dizziness & Weakness Protocol',
    defaultSeverity: 'high',
    audioIntro: {
      elder: 'Sit or lie down right where you are so you do not fall. Drink water slowly if nearby and wait for help.',
      volunteer: 'Dizziness or weakness alert. Prevent a fall by helping the senior sit or lie down safely and checking hydration.',
      caregiver: 'Dizziness alert. Ask the senior to stay seated, check recent medications, and monitor until a responder arrives.'
    },
    steps: {
      elder: [
        { id: 'diz-e-1', title: 'Sit or lie down immediately', detail: 'Prevent a fall by lowering yourself safely onto a chair or bed.', audio: 'Sit or lie down right away so you do not lose balance.' },
        { id: 'diz-e-2', title: 'Focus on a fixed point and breathe', detail: 'Avoid sudden head turns.', audio: 'Keep your head still, focus on one spot, and breathe slowly.' },
        { id: 'diz-e-3', title: 'Sip water if safe and alert', detail: 'Only sip water if you are fully awake and not nauseous.', audio: 'Take small sips of water if you feel steady enough.' }
      ],
      volunteer: [
        { id: 'diz-v-1', title: 'Prevent falling and seat the senior safely', detail: 'Support their shoulders gently if they are standing.', audio: 'Step one: Make sure the senior is seated or lying down safely.' },
        { id: 'diz-v-2', title: 'Check for slurred speech or weakness', detail: 'Check face symmetry and arm strength to rule out stroke.', audio: 'Step two: Check for slurred speech, facial droop, or one-sided weakness.' },
        { id: 'diz-v-3', title: 'Offer water and monitor until stable', detail: 'Call EMS immediately if neurological signs appear.', audio: 'Step three: Offer water if alert, or call emergency services if any stroke signs appear.' }
      ],
      caregiver: [
        { id: 'diz-c-1', title: 'Check recent medication doses', detail: 'Blood pressure or diabetes medications can trigger dizziness.', audio: 'Check if a recent blood pressure or diabetes medication could be causing dizziness.' },
        { id: 'diz-c-2', title: 'Confirm responder arrival', detail: 'Verify the volunteer reached the senior safely.', audio: 'Confirm with the volunteer once they reach the senior.' },
        { id: 'diz-c-3', title: 'Document outcome and follow-up', detail: 'Log whether a doctor visit should be scheduled.', audio: 'Log the outcome and schedule a checkup if dizziness recurs.' }
      ]
    }
  },
  general: {
    category: 'general',
    title: 'General SOS Response Protocol',
    defaultSeverity: 'high',
    audioIntro: {
      elder: 'Your SOS alert was sent to your caregiver and nearby volunteers. Stay where you are safe and keep your phone nearby.',
      volunteer: 'SOS alert received. Check the senior location, accept the alert if you are nearby, and message them right away.',
      caregiver: 'An emergency SOS was triggered. Check the senior live location and coordinate with responding volunteers.'
    },
    steps: {
      elder: [
        { id: 'gen-e-1', title: 'Stay in a safe, visible spot', detail: 'Sit somewhere comfortable and keep your phone unlocked or audible.', audio: 'Move to a safe seat and keep your phone close by.' },
        { id: 'gen-e-2', title: 'Answer caregiver or volunteer messages', detail: 'Let responders know what kind of help you need.', audio: 'Answer your caregiver or volunteer so they know how to help.' },
        { id: 'gen-e-3', title: 'Confirm once you are safe', detail: 'Mark the incident resolved or share feedback after help arrives.', audio: 'Once you are safe, confirm resolution in the Emergency Guide.' }
      ],
      volunteer: [
        { id: 'gen-v-1', title: 'Verify proximity and accept the alert', detail: 'Check distance and open navigation to the senior.', audio: 'Step one: Confirm your distance to the senior and head to their location.' },
        { id: 'gen-v-2', title: 'Message or call the senior en route', detail: 'Reassure them and ask what assistance is needed.', audio: 'Step two: Message the senior to reassure them you are on the way.' },
        { id: 'gen-v-3', title: 'Assess safety on arrival', detail: 'Escalate to emergency services if medical danger is found.', audio: 'Step three: On arrival, check their condition and call medical services if needed.' },
        { id: 'gen-v-4', title: 'Update caregiver and submit report', detail: 'Confirm safety and record the post-incident outcome.', audio: 'Step four: Update the caregiver and submit the post-incident report.' }
      ],
      caregiver: [
        { id: 'gen-c-1', title: 'Review senior location and alert context', detail: 'Check whether the alert was manual, motion, or biometric.', audio: 'Review the senior live location and how the alert was triggered.' },
        { id: 'gen-c-2', title: 'Call the senior or accepted volunteer', detail: 'Establish voice contact immediately.', audio: 'Call the senior or the responding volunteer to coordinate help.' },
        { id: 'gen-c-3', title: 'Close incident and record feedback', detail: 'Save the post-incident summary once resolved.', audio: 'Once resolved, record the outcome and feedback in the Emergency Guide.' }
      ]
    }
  }
};

const normalizeRole = (role) => {
  const value = String(role || '').trim().toLowerCase();
  return value === 'senior' ? 'elder' : value;
};

const toRadians = (deg) => (deg * Math.PI) / 180;

const calculateDistanceMeters = (locA, locB) => {
  if (!locA || !locB) return null;
  const lat1 = Number(locA.lat);
  const lng1 = Number(locA.lng);
  const lat2 = Number(locB.lat);
  const lng2 = Number(locB.lng);
  if (![lat1, lng1, lat2, lng2].every(Number.isFinite)) return null;
  if ((lat1 === 0 && lng1 === 0) || (lat2 === 0 && lng2 === 0)) return null;

  const R = 6371000;
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRadians(lat1)) * Math.cos(toRadians(lat2)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

const resolveIncidentContext = ({ source = 'manual', category, message = '', metadata = {} }) => {
  const text = `${message} ${metadata?.checkInKind || ''}`.toLowerCase();
  let resolvedCategory = category;

  if (!resolvedCategory || !PROTOCOLS[resolvedCategory]) {
    if (source === 'motion' || /\bfall|fell|slipped|trip\b/.test(text)) {
      resolvedCategory = 'fall';
    } else if (source === 'biometric' || /\bheart|cardiac|chest|pulse|bpm\b/.test(text)) {
      resolvedCategory = 'cardiac';
    } else if (/\bbreath|oxygen|spo2|asthma|chok/.test(text)) {
      resolvedCategory = 'breathing';
    } else if (/\bdizz|faint|weak|vertigo\b/.test(text)) {
      resolvedCategory = 'dizziness';
    } else {
      resolvedCategory = 'general';
    }
  }

  const protocol = PROTOCOLS[resolvedCategory] || PROTOCOLS.general;
  const severity =
    resolvedCategory === 'fall' || resolvedCategory === 'cardiac' || resolvedCategory === 'breathing'
      ? 'critical'
      : source === 'manual'
        ? protocol.defaultSeverity
        : 'high';

  const contextSummary = `${protocol.title} · Triggered via ${source}${metadata?.thumbBpm ? ` (${metadata.thumbBpm} BPM)` : ''}`;
  return { category: resolvedCategory, severity, contextSummary };
};

const getProtocolFor = (category, role) => {
  const protocol = PROTOCOLS[category] || PROTOCOLS.general;
  const roleKey = ['elder', 'volunteer', 'caregiver'].includes(normalizeRole(role))
    ? normalizeRole(role)
    : 'elder';
  return {
    category: protocol.category,
    title: protocol.title,
    severity: protocol.defaultSeverity,
    audioIntro: protocol.audioIntro[roleKey] || protocol.audioIntro.elder,
    steps: protocol.steps[roleKey] || protocol.steps.elder
  };
};

const getAllProtocolsForRole = (role) => Object.keys(PROTOCOLS).map((key) => getProtocolFor(key, role));

const buildGuideView = (incident, user) => {
  const plain = incident.toObject ? incident.toObject() : incident;
  const role = normalizeRole(user.role);
  const protocol = getProtocolFor(plain.category, role);
  const progressMap = new Map((plain.checklistProgress || []).map((item) => [item.stepId, item]));

  const checklist = protocol.steps.map((step) => {
    const saved = progressMap.get(step.id);
    return {
      ...step,
      completed: Boolean(saved?.completed),
      completedByName: saved?.completedByName || '',
      completedByRole: saved?.completedByRole || '',
      completedAt: saved?.completedAt || null
    };
  });

  const userLoc = (() => {
    const [lng, lat] = user.location?.coordinates || [];
    return Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && !(Number(lat) === 0 && Number(lng) === 0)
      ? { lat: Number(lat), lng: Number(lng) }
      : null;
  })();

  const myRecipient = (plain.recipients || []).find((r) => String(r.userId) === String(user._id));
  const myDistanceMeters = myRecipient?.distanceMeters ?? calculateDistanceMeters(plain.location, userLoc);
  const gateRadius = plain.proximityGate?.radiusMeters || PROXIMITY_GATE_METERS;
  const withinMyGate = myRecipient?.withinProximityGate ?? (myDistanceMeters !== null ? myDistanceMeters <= gateRadius : false);

  return {
    ...plain,
    protocol: {
      title: protocol.title,
      audioIntro: protocol.audioIntro,
      checklist
    },
    viewerProximity: {
      distanceMeters: myDistanceMeters,
      withinProximityGate: withinMyGate,
      gateRadiusMeters: gateRadius
    }
  };
};

const canAccessIncident = (incident, user) => {
  const uid = String(user._id);
  if (String(incident.seniorId) === uid) return true;
  if (incident.acceptedVolunteer?.id && String(incident.acceptedVolunteer.id) === uid) return true;
  if ((incident.recipients || []).some((r) => String(r.userId) === uid)) return true;
  if (user.role === 'caregiver' && user.linkedSeniorId && String(user.linkedSeniorId) === String(incident.seniorId)) {
    return true;
  }
  return false;
};

const broadcastGuideUpdate = (incident, action, actor) => {
  const targets = new Set([String(incident.seniorId)]);
  if (incident.acceptedVolunteer?.id) targets.add(String(incident.acceptedVolunteer.id));
  (incident.recipients || []).forEach((r) => {
    if (r.userId) targets.add(String(r.userId));
  });

  const payload = {
    emergencyId: String(incident._id),
    status: incident.status,
    category: incident.category,
    action,
    actorName: actor?.name || '',
    updatedAt: new Date().toISOString()
  };

  targets.forEach((userId) => emitToUser(userId, 'EMERGENCY_GUIDE_UPDATED', payload));
};

const listIncidentsForUser = async (user) => {
  const query = user.role === 'elder'
    ? { seniorId: user._id }
    : user.role === 'caregiver' && user.linkedSeniorId
      ? { $or: [{ seniorId: user.linkedSeniorId }, { 'recipients.userId': user._id }] }
      : { $or: [{ 'acceptedVolunteer.id': user._id }, { 'recipients.userId': user._id }] };

  const incidents = await EmergencyIncident.find(query)
    .sort({ createdAt: -1 })
    .limit(20);

  return incidents.map((inc) => buildGuideView(inc, user));
};

const toggleChecklistStep = async ({ emergencyId, stepId, completed, user }) => {
  if (!mongoose.Types.ObjectId.isValid(String(emergencyId || ''))) {
    const err = new Error('Valid emergencyId is required');
    err.status = 400;
    throw err;
  }
  const incident = await EmergencyIncident.findById(emergencyId);
  if (!incident) {
    const err = new Error('Emergency incident not found');
    err.status = 404;
    throw err;
  }
  if (!canAccessIncident(incident, user)) {
    const err = new Error('Not authorized to update this incident checklist');
    err.status = 403;
    throw err;
  }

  const nextCompleted = Boolean(completed);
  const existingIndex = (incident.checklistProgress || []).findIndex((item) => item.stepId === stepId);
  const entry = {
    stepId: String(stepId),
    completed: nextCompleted,
    completedBy: nextCompleted ? user._id : null,
    completedByName: nextCompleted ? user.name : '',
    completedByRole: nextCompleted ? user.role : '',
    completedAt: nextCompleted ? new Date() : null
  };

  if (existingIndex >= 0) {
    incident.checklistProgress[existingIndex] = entry;
  } else {
    incident.checklistProgress.push(entry);
  }

  await incident.save();
  broadcastGuideUpdate(incident, 'checklist_updated', user);
  return buildGuideView(incident, user);
};

const resolveIncident = async ({ emergencyId, outcome, notes, followUpRequired, user }) => {
  if (!mongoose.Types.ObjectId.isValid(String(emergencyId || ''))) {
    const err = new Error('Valid emergencyId is required');
    err.status = 400;
    throw err;
  }
  const incident = await EmergencyIncident.findById(emergencyId);
  if (!incident) {
    const err = new Error('Emergency incident not found');
    err.status = 404;
    throw err;
  }
  if (!canAccessIncident(incident, user)) {
    const err = new Error('Not authorized to resolve this incident');
    err.status = 403;
    throw err;
  }

  const validOutcomes = ['resolved_safely', 'medical_attention_provided', 'hospitalized', 'false_alarm'];
  if (!validOutcomes.includes(outcome)) {
    const err = new Error('Please choose a valid incident outcome');
    err.status = 400;
    throw err;
  }

  incident.status = 'RESOLVED';
  incident.postIncidentReport = {
    outcome,
    notes: String(notes || '').slice(0, 1000),
    followUpRequired: Boolean(followUpRequired),
    resolvedBy: user._id,
    resolvedByName: user.name || '',
    resolvedByRole: user.role || '',
    resolvedAt: new Date()
  };

  await incident.save();
  broadcastGuideUpdate(incident, 'incident_resolved', user);
  return buildGuideView(incident, user);
};

const submitFeedback = async ({ emergencyId, rating, checklistHelpful, audioGuidanceHelpful, comments, user }) => {
  if (!mongoose.Types.ObjectId.isValid(String(emergencyId || ''))) {
    const err = new Error('Valid emergencyId is required');
    err.status = 400;
    throw err;
  }
  const numRating = Number(rating);
  if (!Number.isFinite(numRating) || numRating < 1 || numRating > 5) {
    const err = new Error('Rating must be between 1 and 5');
    err.status = 400;
    throw err;
  }

  const incident = await EmergencyIncident.findById(emergencyId);
  if (!incident) {
    const err = new Error('Emergency incident not found');
    err.status = 404;
    throw err;
  }
  if (!canAccessIncident(incident, user)) {
    const err = new Error('Not authorized to submit feedback for this incident');
    err.status = 403;
    throw err;
  }

  const entry = {
    userId: user._id,
    userName: user.name || '',
    role: user.role || '',
    rating: Math.round(numRating),
    checklistHelpful: checklistHelpful !== false,
    audioGuidanceHelpful: audioGuidanceHelpful !== false,
    comments: String(comments || '').slice(0, 600),
    submittedAt: new Date()
  };

  const existingIdx = (incident.feedback || []).findIndex((f) => String(f.userId) === String(user._id));
  if (existingIdx >= 0) {
    incident.feedback[existingIdx] = entry;
  } else {
    incident.feedback.push(entry);
  }

  await incident.save();
  broadcastGuideUpdate(incident, 'feedback_submitted', user);
  return buildGuideView(incident, user);
};

const getProximitySummary = async (user, radiusMeters = PROXIMITY_GATE_METERS) => {
  const safeRadius = Math.min(Math.max(Number(radiusMeters) || PROXIMITY_GATE_METERS, 500), 25000);
  const targetSeniorId = user.role === 'elder'
    ? user._id
    : user.role === 'caregiver'
      ? user.linkedSeniorId
      : null;

  const userLoc = (() => {
    const [lng, lat] = user.location?.coordinates || [];
    return Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && !(Number(lat) === 0 && Number(lng) === 0)
      ? { lat: Number(lat), lng: Number(lng) }
      : null;
  })();

  if (user.role === 'volunteer') {
    const active = await EmergencyIncident.find({
      status: { $in: ['ACTIVE', 'ACCEPTED'] },
      'recipients.userId': user._id
    }).sort({ createdAt: -1 }).limit(10);

    return {
      role: 'volunteer',
      gateRadiusMeters: safeRadius,
      volunteerLocationSet: Boolean(userLoc),
      alerts: active.map((inc) => {
        const dist = calculateDistanceMeters(inc.location, userLoc);
        return {
          emergencyId: String(inc._id),
          seniorName: inc.seniorName,
          category: inc.category,
          severity: inc.severity,
          status: inc.status,
          distanceMeters: dist,
          withinProximityGate: dist !== null ? dist <= (inc.proximityGate?.radiusMeters || safeRadius) : false
        };
      })
    };
  }

  if (!targetSeniorId) {
    return { role: user.role, gateRadiusMeters: safeRadius, responders: [] };
  }

  const senior = await User.findById(targetSeniorId).select('location name');
  const [sLng, sLat] = senior?.location?.coordinates || [];
  const seniorLoc = Number.isFinite(Number(sLat)) && Number.isFinite(Number(sLng)) && !(Number(sLat) === 0 && Number(sLng) === 0)
    ? { lat: Number(sLat), lng: Number(sLng) }
    : null;

  const volunteers = await User.find({
    role: 'volunteer',
    'location.coordinates': { $ne: [0, 0] }
  }).select('name location');

  const responders = volunteers
    .map((vol) => {
      const [vLng, vLat] = vol.location?.coordinates || [];
      const dist = calculateDistanceMeters(seniorLoc, { lat: Number(vLat), lng: Number(vLng) });
      return {
        id: String(vol._id),
        name: vol.name,
        distanceMeters: dist,
        withinProximityGate: dist !== null ? dist <= safeRadius : false
      };
    })
    .filter((r) => r.distanceMeters !== null)
    .sort((a, b) => a.distanceMeters - b.distanceMeters);

  return {
    role: user.role,
    seniorName: senior?.name || 'Senior',
    seniorLocationSet: Boolean(seniorLoc),
    gateRadiusMeters: safeRadius,
    withinGateCount: responders.filter((r) => r.withinProximityGate).length,
    responders: responders.slice(0, 15)
  };
};

module.exports = {
  PROXIMITY_GATE_METERS,
  calculateDistanceMeters,
  resolveIncidentContext,
  getProtocolFor,
  getAllProtocolsForRole,
  listIncidentsForUser,
  toggleChecklistStep,
  resolveIncident,
  submitFeedback,
  getProximitySummary
};
