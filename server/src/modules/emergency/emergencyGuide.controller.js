// Module: Emergency Guide | HTTP controllers for tactical checklist, context handling, proximity gating & post-incident reporting
const guideService = require('./emergencyGuide.service');

const handleError = (res, err, label) => {
  if (!err.status || err.status >= 500) {
    console.error(`[emergency-guide] ${label}:`, err);
  }
  return res.status(err.status || 500).json({
    success: false,
    msg: err.status ? err.message : 'Something went wrong. Please try again.'
  });
};

exports.getProtocols = async (req, res) => {
  try {
    const protocols = guideService.getAllProtocolsForRole(req.user.role);
    return res.json({ success: true, protocols });
  } catch (err) {
    return handleError(res, err, 'getProtocols');
  }
};

exports.getIncidents = async (req, res) => {
  try {
    const incidents = await guideService.listIncidentsForUser(req.user);
    return res.json({ success: true, incidents });
  } catch (err) {
    return handleError(res, err, 'getIncidents');
  }
};

exports.getProximity = async (req, res) => {
  try {
    const proximity = await guideService.getProximitySummary(req.user, req.query.radiusMeters);
    return res.json({ success: true, proximity });
  } catch (err) {
    return handleError(res, err, 'getProximity');
  }
};

exports.toggleChecklistStep = async (req, res) => {
  try {
    const { stepId, completed } = req.body || {};
    if (!stepId) {
      return res.status(400).json({ success: false, msg: 'stepId is required' });
    }
    const incident = await guideService.toggleChecklistStep({
      emergencyId: req.params.id,
      stepId,
      completed,
      user: req.user
    });
    return res.json({ success: true, incident });
  } catch (err) {
    return handleError(res, err, 'toggleChecklistStep');
  }
};

exports.resolveIncident = async (req, res) => {
  try {
    const { outcome, notes, followUpRequired } = req.body || {};
    const incident = await guideService.resolveIncident({
      emergencyId: req.params.id,
      outcome,
      notes,
      followUpRequired,
      user: req.user
    });
    return res.json({ success: true, incident });
  } catch (err) {
    return handleError(res, err, 'resolveIncident');
  }
};

exports.submitFeedback = async (req, res) => {
  try {
    const { rating, checklistHelpful, audioGuidanceHelpful, comments } = req.body || {};
    const incident = await guideService.submitFeedback({
      emergencyId: req.params.id,
      rating,
      checklistHelpful,
      audioGuidanceHelpful,
      comments,
      user: req.user
    });
    return res.json({ success: true, incident });
  } catch (err) {
    return handleError(res, err, 'submitFeedback');
  }
};
