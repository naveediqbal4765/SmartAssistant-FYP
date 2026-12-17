const { expireRides } = require('./ride.service');

const startRideExpiryWorker = () => {
  let running = false;
  const check = async () => {
    if (running) return;
    running = true;
    try {
      await expireRides();
    } catch (err) {
      console.error('Community ride expiry check failed:', err.message);
    } finally {
      running = false;
    }
  };

  check();
  setInterval(check, 5000).unref();
};

module.exports = { startRideExpiryWorker };
