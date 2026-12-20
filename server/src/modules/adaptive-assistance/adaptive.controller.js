// Module: Adaptive Assistance | HTTP controllers
const service = require('./adaptive.service');
const { emitToUser } = require('../communication/sockets/socket.manager');

const handleError = (res, err, label) => {
  if (!err.status || err.status >= 500) {
    console.error(`[adaptive-assistance] ${label}:`, err);
  }
  res.status(err.status || 500).json({
    success: false,
    msg: err.status ? err.message : 'Something went wrong. Please try again.'
  });
};

const serializeProfile = (profile) => {
  const plain = profile.toObject ? profile.toObject() : profile;
  return { ...plain, needs: service.buildNeedsSummary(plain) };
};

const notifyProfileChange = (senior, profile, updatedBy) => {
  const payload = {
    userId: String(senior._id),
    updatedBy: String(updatedBy._id),
    updatedByName: updatedBy.name || '',
    profile: serializeProfile(profile)
  };
  emitToUser(String(senior._id), 'ADAPTIVE_PROFILE_UPDATED', payload);
  (senior.linkedCaregivers || []).forEach((caregiverId) => {
    if (String(caregiverId) !== String(updatedBy._id)) {
      emitToUser(String(caregiverId), 'ADAPTIVE_PROFILE_UPDATED', payload);
    }
  });
};

exports.getMyProfile = async (req, res) => {
  try {
    const profile = await service.getOrCreateProfile(req.user._id);
    res.json({ success: true, profile: serializeProfile(profile) });
  } catch (err) {
    handleError(res, err, 'getMyProfile');
  }
};

exports.updateMyProfile = async (req, res) => {
  try {
    const { profile } = await service.updateProfile({
      userId: req.user._id,
      updates: req.body,
      updatedBy: req.user._id
    });

    if (service.isSeniorRole(req.user.role)) {
      notifyProfileChange(req.user, profile, req.user);
    }

    res.json({ success: true, profile: serializeProfile(profile) });
  } catch (err) {
    handleError(res, err, 'updateMyProfile');
  }
};

exports.getSeniorProfile = async (req, res) => {
  try {
    const senior = await service.resolveManagedSenior(req.user, req.params.seniorId);
    const profile = await service.getOrCreateProfile(senior._id);
    res.json({
      success: true,
      senior: { id: String(senior._id), name: senior.name },
      profile: serializeProfile(profile)
    });
  } catch (err) {
    handleError(res, err, 'getSeniorProfile');
  }
};

exports.updateSeniorProfile = async (req, res) => {
  try {
    const senior = await service.resolveManagedSenior(req.user, req.params.seniorId);
    const { profile, changed } = await service.updateProfile({
      userId: senior._id,
      updates: req.body,
      updatedBy: req.user._id
    });

    if (changed.length > 0) {
      notifyProfileChange(senior, profile, req.user);
      await service.recordEvents(senior._id, [{
        type: 'settings_changed',
        label: 'Caregiver update',
        detail: `${req.user.name || 'Caregiver'} changed ${changed.length} setting(s)`
      }]);
    }

    res.json({ success: true, profile: serializeProfile(profile) });
  } catch (err) {
    handleError(res, err, 'updateSeniorProfile');
  }
};

exports.recordEvents = async (req, res) => {
  try {
    const saved = await service.recordEvents(req.user._id, req.body?.events);
    res.json({ success: true, saved });
  } catch (err) {
    handleError(res, err, 'recordEvents');
  }
};

exports.getMyInsights = async (req, res) => {
  try {
    const insights = await service.getInsights(req.user._id, req.query.days);
    res.json({ success: true, insights });
  } catch (err) {
    handleError(res, err, 'getMyInsights');
  }
};

exports.getSeniorInsights = async (req, res) => {
  try {
    const senior = await service.resolveManagedSenior(req.user, req.params.seniorId);
    const insights = await service.getInsights(senior._id, req.query.days);
    res.json({ success: true, insights });
  } catch (err) {
    handleError(res, err, 'getSeniorInsights');
  }
};

exports.getVolunteerBriefings = async (req, res) => {
  try {
    if (req.user.role !== 'volunteer') {
      return res.status(403).json({ success: false, msg: 'Only volunteers can view assist briefings.' });
    }
    const briefings = await service.getVolunteerBriefings(req.user);
    res.json({ success: true, briefings });
  } catch (err) {
    handleError(res, err, 'getVolunteerBriefings');
  }
};
