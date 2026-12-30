// Module: Adaptive Assistance | Business logic
const mongoose = require('mongoose');
const AccessibilityProfile = require('./accessibilityProfile.model');
const AssistanceEvent = require('./assistanceEvent.model');
const User = require('../../shared/models/User');
const Task = require('../../shared/models/Task');

const PROTECTED_PATHS = new Set(['_id', '__v', 'userId', 'lastUpdatedBy', 'createdAt', 'updatedAt']);
const ACTIVE_TASK_STATUSES = ['accepted', 'in_progress'];

const isSeniorRole = (role) => role === 'elder' || role === 'senior';

const createHttpError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

// Every leaf path declared in the schema that clients may write.
const getWritablePaths = () => Object.keys(AccessibilityProfile.schema.paths)
  .filter((path) => !PROTECTED_PATHS.has(path));

const flatten = (value, prefix = '', out = {}) => {
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    Object.entries(value).forEach(([key, nested]) => {
      flatten(nested, prefix ? `${prefix}.${key}` : key, out);
    });
  } else if (prefix) {
    out[prefix] = value;
  }
  return out;
};

const getOrCreateProfile = async (userId) => {
  let profile = await AccessibilityProfile.findOne({ userId });
  if (!profile) {
    profile = await AccessibilityProfile.create({ userId });
  }
  return profile;
};

const updateProfile = async ({ userId, updates, updatedBy }) => {
  const profile = await getOrCreateProfile(userId);
  const writable = new Set(getWritablePaths());
  const flat = flatten(updates || {});
  const changed = [];

  Object.entries(flat).forEach(([path, value]) => {
    if (!writable.has(path)) return;
    profile.set(path, value);
    changed.push(path);
  });

  // Arrays (dismissedSuggestions) flatten to a single leaf, handle explicitly.
  if (Array.isArray(updates?.adaptive?.dismissedSuggestions)) {
    profile.set(
      'adaptive.dismissedSuggestions',
      updates.adaptive.dismissedSuggestions.map(String).slice(0, 50)
    );
    changed.push('adaptive.dismissedSuggestions');
  }

  if (changed.length === 0) return { profile, changed };

  profile.lastUpdatedBy = updatedBy || userId;

  try {
    await profile.save();
  } catch (err) {
    if (err.name === 'ValidationError') {
      throw createHttpError(400, Object.values(err.errors).map((e) => e.message).join(', '));
    }
    throw err;
  }

  return { profile, changed };
};

/**
 * Resolves which user's profile the requester may manage.
 * - seniors manage themselves
 * - caregivers manage their linked senior only
 */
const resolveManagedSenior = async (requester, seniorId) => {
  if (!mongoose.Types.ObjectId.isValid(String(seniorId || ''))) {
    throw createHttpError(400, 'Invalid senior id');
  }

  if (String(requester._id) === String(seniorId)) {
    return requester;
  }

  if (requester.role !== 'caregiver' || String(requester.linkedSeniorId || '') !== String(seniorId)) {
    throw createHttpError(403, 'You can only manage the senior linked to your account.');
  }

  const senior = await User.findById(seniorId).select('name email role linkedCaregivers');
  if (!senior || !isSeniorRole(senior.role)) {
    throw createHttpError(404, 'Linked senior not found');
  }

  return senior;
};

const recordEvents = async (userId, events = []) => {
  const allowed = new Set(AssistanceEvent.EVENT_TYPES);
  const docs = (Array.isArray(events) ? events : [])
    .slice(0, 50)
    .filter((event) => event && allowed.has(event.type))
    .map((event) => ({
      userId,
      type: event.type,
      label: String(event.label || '').slice(0, 120),
      detail: String(event.detail || '').slice(0, 300),
      path: String(event.path || '').slice(0, 160),
      createdAt: event.at && !Number.isNaN(Date.parse(event.at)) ? new Date(event.at) : new Date()
    }));

  if (docs.length === 0) return 0;
  await AssistanceEvent.insertMany(docs, { ordered: false });
  return docs.length;
};

const getInsights = async (userId, days = 7) => {
  const safeDays = Math.min(Math.max(Number(days) || 7, 1), 30);
  const since = new Date(Date.now() - safeDays * 24 * 60 * 60 * 1000);
  const match = { userId: new mongoose.Types.ObjectId(String(userId)), createdAt: { $gte: since } };

  const [byType, topLabels, daily, unrecognized, recent] = await Promise.all([
    AssistanceEvent.aggregate([
      { $match: match },
      { $group: { _id: '$type', count: { $sum: 1 } } }
    ]),
    AssistanceEvent.aggregate([
      { $match: { ...match, label: { $ne: '' } } },
      { $group: { _id: { type: '$type', label: '$label' }, count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 40 }
    ]),
    AssistanceEvent.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } },
          count: { $sum: 1 }
        }
      },
      { $sort: { _id: 1 } }
    ]),
    AssistanceEvent.find({ ...match, type: 'voice_unrecognized' })
      .sort({ createdAt: -1 })
      .limit(10)
      .select('label createdAt')
      .lean(),
    AssistanceEvent.find(match)
      .sort({ createdAt: -1 })
      .limit(15)
      .select('type label detail createdAt')
      .lean()
  ]);

  const totals = byType.reduce((acc, row) => ({ ...acc, [row._id]: row.count }), {});
  const top = {};
  topLabels.forEach((row) => {
    const { type, label } = row._id;
    top[type] = top[type] || [];
    if (top[type].length < 5) top[type].push({ label, count: row.count });
  });

  const voiceTotal = (totals.voice_command || 0) + (totals.voice_unrecognized || 0);

  return {
    days: safeDays,
    totals,
    top,
    daily: daily.map((row) => ({ date: row._id, count: row.count })),
    voiceSuccessRate: voiceTotal ? Math.round(((totals.voice_command || 0) / voiceTotal) * 100) : null,
    unrecognized,
    recent
  };
};

// Plain-language summary of a senior's needs, used by volunteers & caregivers.
const buildNeedsSummary = (profile) => {
  if (!profile) return [];
  const needs = [];
  const { display = {}, voice = {}, reader = {}, gestures = {} } = profile;

  if ((display.textScale || 1) >= 1.3) needs.push({ key: 'lowVision', label: 'Prefers large text - may have low vision' });
  if (display.highContrast) needs.push({ key: 'contrast', label: 'Uses high contrast - show screens and papers clearly' });
  if (display.largeTargets) needs.push({ key: 'dexterity', label: 'Uses large buttons - may have limited hand dexterity' });
  if (display.reduceMotion) needs.push({ key: 'motion', label: 'Sensitive to motion - avoid rushing or sudden movement' });
  if (display.readableSpacing) needs.push({ key: 'reading', label: 'Benefits from spaced-out text - keep instructions short' });
  if (reader.enabled && reader.tapToRead) needs.push({ key: 'reader', label: 'Relies on screen reading - read messages aloud' });
  if (voice.enabled && voice.continuous) needs.push({ key: 'voice', label: 'Prefers voice control - speak clearly and calmly' });
  if (gestures.enabled) needs.push({ key: 'gesture', label: 'Uses phone motion gestures (shake may trigger SOS)' });

  return needs;
};

const getVolunteerBriefings = async (volunteer) => {
  const tasks = await Task.find({
    status: { $in: ACTIVE_TASK_STATUSES },
    $or: [{ volunteerId: volunteer._id }, { assignedVolunteerId: volunteer._id }]
  })
    .sort({ scheduledTime: 1, createdAt: -1 })
    .limit(25)
    .populate('userId', 'name role')
    .lean();

  const seniorIds = [...new Set(tasks.map((task) => String(task.userId?._id || task.userId)).filter(Boolean))];
  const profiles = await AccessibilityProfile.find({ userId: { $in: seniorIds } }).lean();
  const profileBySenior = new Map(profiles.map((profile) => [String(profile.userId), profile]));

  return tasks.map((task) => {
    const seniorId = String(task.userId?._id || task.userId || '');
    const profile = profileBySenior.get(seniorId);
    return {
      taskId: String(task._id),
      title: task.title,
      category: task.category,
      status: task.status,
      priority: task.priority,
      scheduledTime: task.scheduledTime,
      senior: { id: seniorId, name: task.userId?.name || 'Senior' },
      needs: buildNeedsSummary(profile),
      assistNotes: profile?.assistNotes || '',
      hasProfile: Boolean(profile)
    };
  });
};

module.exports = {
  isSeniorRole,
  createHttpError,
  getOrCreateProfile,
  updateProfile,
  resolveManagedSenior,
  recordEvents,
  getInsights,
  buildNeedsSummary,
  getVolunteerBriefings
};
