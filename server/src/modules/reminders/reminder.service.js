const mongoose = require('mongoose');
const Reminder = require('./reminder.model');
const TravelJourney = require('../travel/models/TravelJourney');
const Task = require('../tasks/task.model');

const scheduleReminderWorker = () => {
  const { scheduleNextReminderRun } = require('./reminder.worker');
  scheduleNextReminderRun();
};

const createError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

const assertSenior = (user) => {
  if (!user?._id) throw createError(401, 'Unauthorized request');
  if (user.role !== 'elder') throw createError(403, 'Only seniors can access reminders');
};

const getTravelTarget = async (userId, { journeyId, companionRequestId }) => {
  if (journeyId === undefined && companionRequestId === undefined) return {};
  if (journeyId !== undefined && companionRequestId !== undefined) {
    throw createError(400, 'Select one journey for this reminder');
  }

  if (journeyId !== undefined) {
    if (!mongoose.isObjectIdOrHexString(journeyId)) throw createError(400, 'Valid journey id is required');
    const journey = await TravelJourney.exists({ _id: journeyId, seniorId: userId, status: { $in: ['planned', 'active'] } });
    if (!journey) throw createError(404, 'Upcoming journey not found');
    return { journeyId };
  }

  if (!mongoose.isObjectIdOrHexString(companionRequestId)) throw createError(400, 'Valid companion request id is required');
  const request = await Task.exists({
    _id: companionRequestId,
    userId,
    status: { $in: ['pending', 'accepted', 'in_progress'] },
    $or: [
      { mobilityPreference: { $type: 'string' } },
      { category: 'companionship', title: 'Travel companion request' }
    ]
  });
  if (!request) throw createError(404, 'Upcoming companion request not found');
  return { companionRequestId };
};

const createReminder = async (user, payload) => {
  assertSenior(user);

  const title = payload.title?.trim() || payload.reminderText?.trim();
  if (!title) throw createError(400, 'Reminder title is required');
  if (!payload.scheduledAt && !payload.scheduledTime) throw createError(400, 'Scheduled time is required');

  const scheduledAt = new Date(payload.scheduledAt || payload.scheduledTime);
  if (Number.isNaN(scheduledAt.getTime())) {
    throw createError(400, 'Valid scheduled time is required');
  }

  const travelTarget = await getTravelTarget(user._id, payload);
  const isTravelReminder = Boolean(travelTarget.journeyId || travelTarget.companionRequestId);
  const targetUserName = payload.targetUserName?.trim();
  if (!isTravelReminder && !targetUserName) throw createError(400, 'Target user name is required');
  if (isTravelReminder && scheduledAt <= new Date()) {
    throw createError(400, 'Travel reminder must be set in the future');
  }

  const reminder = await Reminder.create({
    userId: user._id,
    seniorId: user._id,
    ...travelTarget,
    targetUserName,
    title,
    reminderText: title,
    scheduledAt,
    scheduledTime: scheduledAt,
    status: 'active',
    updatedAt: new Date()
  });

  scheduleReminderWorker();
  return reminder;
};

const getReminders = async (user, kind) => {
  assertSenior(user);

  const filter = {
    $or: [{ userId: user._id }, { seniorId: user._id }],
    status: 'active'
  };
  if (kind === 'call') {
    filter.journeyId = null;
    filter.companionRequestId = null;
  }
  if (kind === 'travel') {
    filter.$and = [{ $or: [{ journeyId: { $ne: null } }, { companionRequestId: { $ne: null } }] }];
  }

  return Reminder.find(filter)
    .sort({ scheduledAt: 1, scheduledTime: 1 })
    .limit(20);
};

const deleteReminder = async (user, reminderId) => {
  assertSenior(user);

  const reminder = await Reminder.findOneAndDelete({
    _id: reminderId,
    $or: [{ userId: user._id }, { seniorId: user._id }]
  });

  if (!reminder) throw createError(404, 'Reminder not found');
  scheduleReminderWorker();
  return reminder;
};

module.exports = {
  createReminder,
  getReminders,
  deleteReminder
};
