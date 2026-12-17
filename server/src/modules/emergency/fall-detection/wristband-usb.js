const { createLiveFallTest } = require('./live-test');

let liveTest;
let seniorId;

function startWristbandUsb() {
  const path = process.env.WRISTBAND_SERIAL_PORT?.trim();
  seniorId = process.env.WRISTBAND_SENIOR_ID?.trim();
  if (!path) return;
  if (!seniorId) {
    console.warn('[Wristband] Set WRISTBAND_SENIOR_ID to enable the USB demo');
    return;
  }

  const { SerialPort, ReadlineParser } = require('serialport');
  liveTest = createLiveFallTest();
  let lastError;

  function reportError(error) {
    if (error.message !== lastError) console.warn(`[Wristband] ${path}: ${error.message}`);
    lastError = error.message;
  }

  function connect() {
    const port = new SerialPort({ path, baudRate: 115200, autoOpen: false });
    const reader = port.pipe(new ReadlineParser());
    reader.on('data', liveTest.receiveLine);
    port.on('error', reportError);

    function retry() {
      port.unpipe(reader);
      reader.destroy();
      liveTest.resetStream();
      setTimeout(connect, 3000).unref();
    }

    port.once('close', retry);
    port.open((error) => {
      if (error) {
        port.removeListener('close', retry);
        reportError(error);
        retry();
        return;
      }
      lastError = undefined;
      console.log(`[Wristband] Reading USB motion on ${path}`);
    });
  }

  connect();
}

function canUseDemo(user) {
  return liveTest && user.role === 'elder' && String(user._id) === seniorId;
}

function getWristbandStatus(req, res) {
  res.set('Cache-Control', 'no-store');
  return res.json(canUseDemo(req.user) ? liveTest.status() : { enabled: false });
}

function cancelWristbandTest(req, res) {
  if (!canUseDemo(req.user)) return res.sendStatus(403);
  const incidentId = req.body?.incidentId;
  if (!Number.isSafeInteger(incidentId) || incidentId < 1) {
    return res.status(400).json({ msg: 'A valid incident ID is required' });
  }
  return res.json(liveTest.cancel(incidentId));
}

module.exports = { startWristbandUsb, getWristbandStatus, cancelWristbandTest };
