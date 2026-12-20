const express = require('express');
const auth = require('../../middleware/auth');
const rides = require('./ride.service');

const router = express.Router();
router.use(auth);

const respond = (handler, status = 200) => async (req, res, next) => {
  try {
    res.status(status).json(await handler(req));
  } catch (err) {
    if (!err.status) return next(err);
    return res.status(err.status).json({ success: false, msg: err.message });
  }
};

router.get('/transport', respond((req) => rides.getTransportSettings(req.user)));
router.put('/transport', respond((req) => rides.updateTransportSettings(req.user, req.body || {})));
router.get('/', respond((req) => rides.listRides(req.user)));
router.post('/quote', respond(async (req) => {
  const quote = await rides.buildQuote(req.user, req.body || {});
  return { estimatedFare: quote.estimatedFare, currency: quote.currency, distanceMeters: quote.route.distanceMeters };
}));
router.post('/', respond((req) => rides.createRide(req.user, req.body || {}), 201));
router.post('/:id/offer', respond((req) => rides.offerRide(req.user, req.params.id, req.body?.price)));
router.post('/:id/decision', respond((req) => rides.decideOffer(req.user, req.params.id, req.body || {})));

module.exports = router;
