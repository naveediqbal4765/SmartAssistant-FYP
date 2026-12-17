const sigmoid = (value) => 1 / (1 + Math.exp(-value));

const dot = (weights, values) => {
  let sum = 0;
  for (let index = 0; index < weights.length; index++) {
    sum += weights[index] * values[index];
  }
  return sum;
};

function createFallPredictor(model) {
  const { version, architecture, windowSamples, channels, mean, scale, weights, threshold } = model;
  if (version !== 1 || architecture !== 'lstm') {
    throw new Error('Unsupported fall model format');
  }

  const {
    'lstm.weight_ih_l0': inputWeights,
    'lstm.weight_hh_l0': hiddenWeights,
    'lstm.bias_ih_l0': inputBias,
    'lstm.bias_hh_l0': hiddenBias,
    'output.weight': outputWeights,
    'output.bias': outputBias
  } = weights;
  const hiddenSize = outputWeights[0].length;
  const gateBias = inputBias.map((bias, index) => bias + hiddenBias[index]);

  return (samples) => {
    if (samples.length !== windowSamples) {
      throw new RangeError(`Expected ${windowSamples} motion samples`);
    }

    let hidden = new Float64Array(hiddenSize);
    const cell = new Float64Array(hiddenSize);
    let next = new Float64Array(hiddenSize);
    const gates = new Float64Array(gateBias.length);

    for (const sample of samples) {
      if (sample.length !== channels.length || !sample.every(Number.isFinite)) {
        throw new TypeError('Each motion sample must contain six finite wrist axes');
      }

      const scaled = sample.map((value, index) => (value - mean[index]) / scale[index]);
      for (let gate = 0; gate < gates.length; gate++) {
        gates[gate] = dot(inputWeights[gate], scaled) + dot(hiddenWeights[gate], hidden) + gateBias[gate];
      }
      // PyTorch serializes rows in input, forget, cell candidate, output order.
      for (let i = 0; i < hiddenSize; i++) {
        const input = sigmoid(gates[i]);
        const forget = sigmoid(gates[hiddenSize + i]);
        const candidate = Math.tanh(gates[2 * hiddenSize + i]);
        const output = sigmoid(gates[3 * hiddenSize + i]);
        cell[i] = forget * cell[i] + input * candidate;
        next[i] = output * Math.tanh(cell[i]);
      }
      [hidden, next] = [next, hidden];
    }

    const score = sigmoid(dot(outputWeights[0], hidden) + outputBias[0]);
    return { score, possibleFall: score >= threshold };
  };
}

module.exports = { createFallPredictor };
