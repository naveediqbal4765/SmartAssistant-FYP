// Module: Volunteer | HTTP routes & controllers for Help Seniors & Impact Stats
const express = require('express');
const auth = require('../../middleware/auth');
const volunteerService = require('./volunteer.service');

const router = express.Router();

const requireVolunteer = (req, res, next) => {
  if (req.user?.role !== 'volunteer') {
    return res.status(403).json({ success: false, msg: 'Volunteer access only' });
  }
  return next();
};

router.get('/help-seniors', auth, requireVolunteer, async (req, res) => {
  try {
    const data = await volunteerService.getHelpSeniorsData(req.user);
    return res.json({ success: true, ...data });
  } catch (err) {
    console.error('[volunteer] help-seniors:', err);
    return res.status(500).json({ success: false, msg: 'Could not load senior help requests' });
  }
});

router.get('/impact', auth, requireVolunteer, async (req, res) => {
  try {
    const impact = await volunteerService.getImpactStats(req.user);
    return res.json({ success: true, impact });
  } catch (err) {
    console.error('[volunteer] impact:', err);
    return res.status(500).json({ success: false, msg: 'Could not load volunteer impact stats' });
  }
});

module.exports = router;
