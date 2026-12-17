const assert = require('node:assert/strict');
const test = require('node:test');
const { distanceToRoute, evaluateTravelSafety } = require('./travelSafety');

const route = [[73, 33], [73.1, 33]];
const onRoute = [73.05, 33];
const offRoute = [73.05, 33.003];
const start = 1_800_000_000_000;
const settings = {
  routeDistance: 200,
  deviationTime: 60_000,
  stopRadius: 50,
  stopTime: 300_000,
  maxSampleGap: 75_000,
  maxAccuracy: 50
};

const sample = (state, elapsed, coordinates, accuracy = 10) => {
  const now = start + elapsed;
  return evaluateTravelSafety(state, route, { coordinates, accuracy, now, observedAt: now }, settings);
};

test('distance follows route segments and handles the antimeridian', () => {
  assert.ok(distanceToRoute(onRoute, route) < 0.001);
  assert.ok(distanceToRoute(offRoute, route) > 330);
  assert.ok(distanceToRoute([179.9, 0], [[179.8, 0], [-179.8, 0]]) < 0.001);
});

test('a sustained deviation alerts once and re-arms after returning to the route', () => {
  const outside = sample({}, 0, offRoute);
  assert.deepEqual(outside.alerts, []);
  const detected = sample(outside.state, 60_000, offRoute);
  assert.deepEqual(detected.alerts, ['route_deviation']);
  assert.deepEqual(sample(detected.state, 65_000, offRoute).alerts, []);

  const returned = sample(detected.state, 70_000, onRoute);
  const outsideAgain = sample(returned.state, 80_000, offRoute);
  assert.deepEqual(sample(outsideAgain.state, 140_000, offRoute).alerts, ['route_deviation']);
});

test('fresh stationary readings alert once and movement starts a new stop', () => {
  let state = {};
  for (let elapsed = 0; elapsed < 300_000; elapsed += 20_000) {
    const reading = sample(state, elapsed, onRoute);
    assert.deepEqual(reading.alerts, []);
    state = reading.state;
  }
  const stopped = sample(state, 300_000, onRoute);
  assert.deepEqual(stopped.alerts, ['prolonged_stop']);
  assert.deepEqual(sample(stopped.state, 320_000, onRoute).alerts, []);

  const nextLocation = [73.051, 33];
  state = sample(stopped.state, 340_000, nextLocation).state;
  assert.equal(state.stopAlerted, false);
  for (let elapsed = 360_000; elapsed < 640_000; elapsed += 20_000) {
    state = sample(state, elapsed, nextLocation).state;
  }
  assert.deepEqual(sample(state, 640_000, nextLocation).alerts, ['prolonged_stop']);
});

test('imprecise fixes and long GPS gaps cannot establish a travel alert', () => {
  const initial = sample({}, 0, offRoute);
  assert.deepEqual(sample(initial.state, 60_000, offRoute, 90).alerts, []);
  assert.deepEqual(sample(initial.state, 400_000, offRoute).alerts, []);

  // The uncertainty still overlaps the route corridor.
  const uncertain = [73.05, 33.002];
  const first = sample({}, 0, uncertain, 30);
  assert.deepEqual(sample(first.state, 60_000, uncertain, 30).alerts, []);
});
