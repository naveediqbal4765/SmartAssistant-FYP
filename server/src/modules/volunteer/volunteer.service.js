// Module: Volunteer | Help Seniors & Impact Stats service
const Task = require('../../shared/models/Task');
const User = require('../../shared/models/User');
const EmergencyIncident = require('../emergency/emergencyIncident.model');
const AccessibilityProfile = require('../adaptive-assistance/accessibilityProfile.model');
const { buildNeedsSummary } = require('../adaptive-assistance/adaptive.service');
const { calculateDistanceMeters } = require('../emergency/emergencyGuide.service');

const COMPLETED_STATUSES = ['completed_pending_verification', 'verified_completed', 'completed', 'verified', 'closed'];
const ACTIVE_STATUSES = ['accepted', 'in_progress'];

const getCoords = (loc) => {
  if (!loc) return null;
  if (Array.isArray(loc.coordinates)) {
    const [lng, lat] = loc.coordinates;
    if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng)) && !(Number(lat) === 0 && Number(lng) === 0)) {
      return { lat: Number(lat), lng: Number(lng) };
    }
  }
  const lat = Number(loc.lat ?? loc.coordinates?.lat);
  const lng = Number(loc.lng ?? loc.coordinates?.lng);
  if (Number.isFinite(lat) && Number.isFinite(lng) && !(lat === 0 && lng === 0)) {
    return { lat, lng };
  }
  return null;
};

exports.getHelpSeniorsData = async (volunteer) => {
  const volLoc = getCoords(volunteer.location);

  const [openTasks, activeEmergencies, pastTasks] = await Promise.all([
    Task.find({ status: 'pending', ignoredBy: { $ne: volunteer._id } })
      .sort({ priority: -1, createdAt: -1 })
      .limit(30)
      .populate('userId', 'name isOnline location')
      .lean(),
    EmergencyIncident.find({
      status: 'ACTIVE',
      'recipients.userId': volunteer._id
    })
      .sort({ createdAt: -1 })
      .limit(10)
      .lean(),
    Task.find({
      status: { $in: [...COMPLETED_STATUSES, ...ACTIVE_STATUSES] },
      $or: [{ volunteerId: volunteer._id }, { assignedVolunteerId: volunteer._id }]
    })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate('userId', 'name isOnline')
      .lean()
  ]);

  const seniorIds = [...new Set([
    ...openTasks.map((t) => String(t.userId?._id || t.userId)).filter(Boolean),
    ...activeEmergencies.map((e) => String(e.seniorId)).filter(Boolean)
  ])];

  const profiles = await AccessibilityProfile.find({ userId: { $in: seniorIds } }).lean();
  const profileMap = new Map(profiles.map((p) => [String(p.userId), p]));

  const requests = openTasks.map((task) => {
    const seniorId = String(task.userId?._id || task.userId || '');
    const taskLoc = getCoords(task.pickupLocation) || getCoords(task.location) || getCoords(task.userId?.location);
    const distanceMeters = calculateDistanceMeters(volLoc, taskLoc);
    const profile = profileMap.get(seniorId);

    return {
      taskId: String(task._id),
      title: task.title,
      description: task.description,
      category: task.category,
      priority: task.priority,
      mobilityPreference: task.mobilityPreference || 'No special assistance',
      scheduledTime: task.scheduledTime,
      address: task.pickupLocation?.address || task.location?.address || '',
      createdAt: task.createdAt,
      distanceMeters,
      senior: {
        id: seniorId,
        name: task.userId?.name || 'Senior',
        isOnline: Boolean(task.userId?.isOnline)
      },
      needs: buildNeedsSummary(profile),
      assistNotes: profile?.assistNotes || ''
    };
  }).sort((a, b) => {
    if (a.distanceMeters !== null && b.distanceMeters !== null) return a.distanceMeters - b.distanceMeters;
    if (a.distanceMeters !== null) return -1;
    if (b.distanceMeters !== null) return 1;
    return 0;
  });

  const emergencies = activeEmergencies.map((inc) => ({
    emergencyId: String(inc._id),
    seniorId: String(inc.seniorId),
    seniorName: inc.seniorName || 'Senior',
    category: inc.category || 'general',
    severity: inc.severity || 'high',
    message: inc.message,
    createdAt: inc.createdAt,
    distanceMeters: calculateDistanceMeters(volLoc, getCoords(inc.location))
  }));

  const helpedMap = new Map();
  pastTasks.forEach((task) => {
    const sid = String(task.userId?._id || task.userId || '');
    if (!sid) return;
    const prev = helpedMap.get(sid) || {
      seniorId: sid,
      name: task.userId?.name || 'Senior',
      isOnline: Boolean(task.userId?.isOnline),
      totalTasks: 0,
      lastAssistedAt: task.createdAt
    };
    prev.totalTasks += 1;
    if (new Date(task.createdAt) > new Date(prev.lastAssistedAt)) {
      prev.lastAssistedAt = task.createdAt;
    }
    helpedMap.set(sid, prev);
  });

  return {
    locationSet: Boolean(volLoc),
    openRequests: requests,
    activeEmergencies: emergencies,
    seniorsHelped: Array.from(helpedMap.values())
  };
};

exports.getImpactStats = async (volunteer) => {
  const [tasks, emergencies] = await Promise.all([
    Task.find({
      $or: [{ volunteerId: volunteer._id }, { assignedVolunteerId: volunteer._id }]
    })
      .populate('userId', 'name')
      .sort({ createdAt: -1 })
      .lean(),
    EmergencyIncident.find({
      'acceptedVolunteer.id': volunteer._id
    })
      .sort({ createdAt: -1 })
      .lean()
  ]);

  const completedTasks = tasks.filter((t) => COMPLETED_STATUSES.includes(t.status));
  const activeTasks = tasks.filter((t) => ACTIVE_STATUSES.includes(t.status));

  const seniorSet = new Set();
  completedTasks.forEach((t) => seniorSet.add(String(t.userId?._id || t.userId)));
  emergencies.forEach((e) => seniorSet.add(String(e.seniorId)));

  const ratings = completedTasks
    .map((t) => t.verification?.rating)
    .filter((r) => Number.isFinite(Number(r)));
  const averageRating = ratings.length
    ? Math.round((ratings.reduce((sum, r) => sum + Number(r), 0) / ratings.length) * 10) / 10
    : null;

  const categoryCounts = {};
  completedTasks.forEach((t) => {
    const key = t.category || 'other';
    categoryCounts[key] = (categoryCounts[key] || 0) + 1;
  });

  // Last 6 months trend
  const months = [];
  const now = new Date();
  for (let i = 5; i >= 0; i -= 1) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString([], { month: 'short', year: '2-digit' });
    months.push({ key, label, tasks: 0, emergencies: 0 });
  }
  const monthMap = new Map(months.map((m) => [m.key, m]));

  completedTasks.forEach((t) => {
    const d = new Date(t.stateTimestamps?.completedAt || t.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (monthMap.has(key)) monthMap.get(key).tasks += 1;
  });
  emergencies.forEach((e) => {
    const d = new Date(e.acceptedVolunteer?.acceptedAt || e.createdAt);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    if (monthMap.has(key)) monthMap.get(key).emergencies += 1;
  });

  const recentFeedback = completedTasks
    .filter((t) => t.verification?.rating || t.verification?.feedback)
    .slice(0, 6)
    .map((t) => ({
      taskId: String(t._id),
      title: t.title,
      seniorName: t.userId?.name || 'Senior',
      rating: t.verification?.rating || null,
      feedback: t.verification?.feedback || '',
      date: t.verification?.verifiedAt || t.createdAt
    }));

  const totalActions = completedTasks.length + emergencies.length;
  const milestones = [
    { id: 'first-help', title: 'First Helping Hand', description: 'Completed your first senior task or emergency response.', unlocked: totalActions >= 1 },
    { id: 'five-tasks', title: 'Trusted Neighbor', description: 'Completed 5 or more senior tasks.', unlocked: completedTasks.length >= 5 },
    { id: 'emergency-hero', title: 'Rapid Responder', description: 'Accepted and responded to an emergency SOS alert.', unlocked: emergencies.length >= 1 },
    { id: 'top-rated', title: '5-Star Care', description: 'Maintained a 4.5+ average rating from seniors.', unlocked: averageRating !== null && averageRating >= 4.5 },
    { id: 'community-pillar', title: 'Community Pillar', description: 'Assisted 3 or more unique seniors.', unlocked: seniorSet.size >= 3 }
  ];

  return {
    summary: {
      tasksCompleted: completedTasks.length,
      tasksInProgress: activeTasks.length,
      emergenciesAssisted: emergencies.length,
      uniqueSeniorsHelped: seniorSet.size,
      averageRating,
      totalRatings: ratings.length,
      estimatedHours: Math.round((completedTasks.length * 1.25 + emergencies.length * 0.75) * 10) / 10
    },
    categoryBreakdown: Object.entries(categoryCounts).map(([category, count]) => ({ category, count })),
    monthlyActivity: months,
    recentFeedback,
    milestones
  };
};
