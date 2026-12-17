const metresPerDegree = 111195;
const radians = Math.PI / 180;

const positiveSetting = (name, fallback) => {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
};

const safetySettings = () => ({
  routeDistance: positiveSetting('TRAVEL_DEVIATION_METERS', 200),
  deviationTime: positiveSetting('TRAVEL_DEVIATION_SECONDS', 60) * 1000,
  stopRadius: positiveSetting('TRAVEL_STOP_RADIUS_METERS', 50),
  stopTime: positiveSetting('TRAVEL_STOP_SECONDS', 300) * 1000,
  maxSampleGap: 75_000,
  maxAccuracy: 50
});

// Project each nearby segment into metres around the phone's position.
const localOffset = (point, origin) => {
  const longitudeDelta = ((point[0] - origin[0] + 540) % 360) - 180;
  return [
    longitudeDelta * metresPerDegree * Math.cos(origin[1] * radians),
    (point[1] - origin[1]) * metresPerDegree
  ];
};

const distanceToRoute = (location, route) => {
  if (!Array.isArray(route) || route.length < 2) return null;
  let distance = Infinity;
  for (let index = 1; index < route.length; index += 1) {
    const start = route[index - 1];
    const end = route[index];
    const [startX, startY] = localOffset(start, location);
    const [dx] = localOffset(end, [start[0], location[1]]);
    const dy = (end[1] - start[1]) * metresPerDegree;
    const lengthSquared = dx * dx + dy * dy;
    const projection = lengthSquared ? -(startX * dx + startY * dy) / lengthSquared : 0;
    const fraction = Math.max(0, Math.min(1, projection));
    distance = Math.min(distance, Math.hypot(startX + fraction * dx, startY + fraction * dy));
  }
  return Number.isFinite(distance) ? distance : null;
};

const evaluateTravelSafety = (previous, route, sample, settings = safetySettings()) => {
  const { coordinates, accuracy, observedAt, now } = sample;
  const state = { ...previous, lastObservedAt: observedAt };
  const alerts = [];
  if (accuracy > settings.maxAccuracy) return { state, alerts };

  const interrupted = !state.lastGoodAt || now - state.lastGoodAt > settings.maxSampleGap;
  if (interrupted) {
    state.offRouteSince = null;
    state.stoppedSince = null;
  }
  state.lastGoodAt = now;

  const distance = distanceToRoute(coordinates, route);
  if (distance !== null && distance - accuracy > settings.routeDistance) {
    state.offRouteSince ??= now;
    if (!state.offRouteAlerted && now - state.offRouteSince >= settings.deviationTime) {
      state.offRouteAlerted = true;
      alerts.push('route_deviation');
    }
  } else {
    state.offRouteSince = null;
    if (distance !== null && distance + accuracy <= settings.routeDistance) state.offRouteAlerted = false;
  }

  const moved = state.stopAnchor?.length === 2 &&
    Math.hypot(...localOffset(coordinates, state.stopAnchor)) > settings.stopRadius;
  if (!state.stopAnchor?.length || moved) {
    state.stopAnchor = coordinates;
    state.stoppedSince = now;
    state.stopAlerted = false;
  }

  state.stoppedSince ??= now;
  if (!state.stopAlerted && now - state.stoppedSince >= settings.stopTime) {
    state.stopAlerted = true;
    alerts.push('prolonged_stop');
  }

  return { state, alerts };
};

module.exports = { distanceToRoute, evaluateTravelSafety, safetySettings };
