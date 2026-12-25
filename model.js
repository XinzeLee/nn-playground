// All computation runs locally in the browser. No machine-learning service is used.
// Spiral generator adapted from TensorFlow Playground, Copyright 2016 Google Inc.,
// licensed under Apache 2.0; see THIRD_PARTY_APACHE_LICENSE.txt. Modified for
// this application's binary labels, native JavaScript, and data management.
export const TRUE_SPIRAL = { rate: 0.7 * Math.PI, phase: 0 };
export const FEATURE_NAMES = ['x₁', 'x₂', 'x₁²', 'x₂²', 'x₁x₂', 'sin(x₁)', 'sin(x₂)'];
export const sigmoid = x => 1 / (1 + Math.exp(-Math.max(-40, Math.min(40, x))));
const rand = (a, b) => a + Math.random() * (b - a);
export const features = (x, y) => [x / 5, y / 5, x*x / 25, y*y / 25, x*y / 25, Math.sin(x), Math.sin(y)];

export function makeData(kind, noise = 0, count = 400) {
  const points = [], n = Math.floor(count / 2);
  if (kind === 'spiral') {
    // Matches the upstream Playground's spiral formula, including Cartesian noise.
    for (const [offset, label] of [[0, 1], [Math.PI, 0]]) {
      for (let i = 0; i < n; i++) {
        const radius = i / n * 5, t = 1.75 * i / n * 2 * Math.PI + offset;
        points.push({x: radius * Math.sin(t) + rand(-1, 1) * noise,
          y: radius * Math.cos(t) + rand(-1, 1) * noise, label});
      }
    }
  } else {
    for (let i = 0; i < n; i++) {
      const t = rand(0, 2 * Math.PI), r = Math.sqrt(Math.random());
      // Jitter is bounded so the two ellipses retain a visible gap.
      const jitter = () => rand(-1, 1) * Math.min(noise, 1) * 0.12;
      points.push({x: 2.65 * r * Math.cos(t) + jitter(), y: 1.55 * r * Math.sin(t) + jitter(), label: 1});
      const a = rand(0, 2 * Math.PI), outer = rand(1.35, 1.65);
      points.push({x: 2.65 * outer * Math.cos(a) + jitter(), y: 1.55 * outer * Math.sin(a) + jitter(), label: 0});
    }
  }
  // Generated samples keep fixed Cartesian coordinates across epochs.
  if (kind === 'spiral') {
    for (const p of points) {
      p.radius = Math.hypot(p.x, p.y);
      p.theta = Math.atan2(p.x, p.y);
    }
  }
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1)); [points[i], points[j]] = [points[j], points[i]];
  }
  return points;
}

export function activation(z, type) {
  if (type === 'relu') return Math.max(0, z);
  if (type === 'sigmoid') return sigmoid(z);
  return z;
}
function derivative(value, type) {
  if (type === 'relu') return value > 0 ? 1 : 0;
  if (type === 'sigmoid') return value * (1 - value);
  return 1;
}
const regGrad = (w, type, rate) => type === 'l1' ? rate * Math.sign(w) : type === 'l2' ? rate * w : 0;

export class Network {
  constructor(inputIndices, shape, activationType) {
    this.indices = inputIndices; this.shape = shape; this.activation = activationType;
    const sizes = [inputIndices.length, ...shape, 1];
    this.layers = sizes.slice(1).map((size, i) => ({
      weights: Array.from({length:size}, () => Array.from({length:sizes[i]}, () => rand(-1, 1) * Math.sqrt(2 / (sizes[i] + size)))),
      biases: Array(size).fill(0)
    }));
    this.rawInputs = inputIndices.length === 2 && inputIndices[0] === 0 && inputIndices[1] === 1;
    this.buffers = sizes.map(n => new Float64Array(n));
    this.deltas = sizes.map(n => new Float64Array(n));
    this.gradients = this.layers.map(layer => ({
      weights: layer.weights.map(row => new Float64Array(row.length)),
      biases: new Float64Array(layer.biases.length)
    }));
  }

  // Use the same arithmetic for training and inspection. Only forward() needs
  // independent activation snapshots and pre-activation values.
  evaluate(x, y, acts, zs) {
    const input = acts[0];
    if (this.rawInputs) {
      input[0] = x / 5;
      input[1] = y / 5;
    } else {
      const values = features(x, y);
      for (let i = 0; i < input.length; i++) input[i] = values[this.indices[i]];
    }
    for (let l = 0; l < this.layers.length; l++) {
      const layer = this.layers[l], prev = acts[l], next = acts[l + 1];
      for (let j = 0; j < next.length; j++) {
        const weights = layer.weights[j];
        let sum = 0;
        for (let i = 0; i < weights.length; i++) sum += weights[i] * prev[i];
        const z = layer.biases[j] + sum;
        if (zs) zs[l][j] = z;
        next[j] = l === this.layers.length - 1 ? sigmoid(z) : activation(z, this.activation);
      }
    }
    return acts[this.layers.length][0];
  }

  forward(x, y) {
    const acts = this.buffers.map(buf => new Array(buf.length)), zs = acts.slice(1).map(a => new Array(a.length));
    return {p:this.evaluate(x, y, acts, zs), acts, zs};
  }

  predict(x, y) { return this.evaluate(x, y, this.buffers); }

  train(batch, lr, regularization, rate, start = 0, end = batch.length) {
    const grads = this.gradients, acts = this.buffers, depth = this.layers.length;
    const count = end - start;
    if (!count) return;
    for (let k = start; k < end; k++) {
      const p = batch[k];
      this.deltas[depth][0] = this.predict(p.x, p.y) - p.label;
      for (let l = depth - 1; l >= 0; l--) {
        const layer = this.layers[l], grad = grads[l];
        const delta = this.deltas[l+1], prev = this.deltas[l];
        if (l) for (let i = 0; i < prev.length; i++) prev[i] = 0;
        for (let j = 0; j < delta.length; j++) {
          const d = delta[j], row = grad.weights[j], weights = layer.weights[j];
          grad.biases[j] += d;
          for (let i = 0; i < weights.length; i++) {
            row[i] += d * acts[l][i];
            if (l) prev[i] += weights[i] * d;
          }
        }
        if (l) for (let i = 0; i < prev.length; i++) prev[i] *= derivative(acts[l][i], this.activation);
      }
    }
    for (let l = 0; l < depth; l++) {
      const layer = this.layers[l], grad = grads[l];
      for (let j = 0; j < layer.weights.length; j++) {
        const weights = layer.weights[j], row = grad.weights[j];
        layer.biases[j] -= lr * grad.biases[j] / count;
        grad.biases[j] = 0;
        for (let i = 0; i < weights.length; i++) {
          weights[i] -= lr * (row[i] / count + regGrad(weights[i], regularization, rate));
          row[i] = 0;
        }
      }
    }
  }
}

// x=r sin(theta), y=r cos(theta). The angular residual of a spiral is
// theta - k*r - phi. Its cosine separates the two arms, even across the angle wrap.
export class PhysicsSpiral {
  constructor() { this.rate = 3.2; this.phase = -2.4; this.phaseUnwrapped = this.phase; this.scale = 2; this.bias = 0; }
  predict(x, y) { return this.predictPolar(Math.hypot(x, y), Math.atan2(x, y)); }
  predictPolar(r, theta) {
    return sigmoid(this.scale * Math.cos(theta - this.rate * r - this.phase) + this.bias);
  }
  train(batch, lr, regularization, regRate, start = 0, end = batch.length) {
    if (start === end) return;
    let dk = 0, dp = 0, ds = 0, db = 0;
    for (let i = start; i < end; i++) {
      const p = batch[i];
      const r = p.radius ?? Math.hypot(p.x, p.y), theta = p.theta ?? Math.atan2(p.x, p.y);
      const residual = theta - this.rate * r - this.phase;
      const c = Math.cos(residual), s = Math.sin(residual);
      const error = sigmoid(this.scale * c + this.bias) - p.label;
      dk += error * this.scale * s * r; dp += error * this.scale * s;
      ds += error * c; db += error;
    }
    const n = end - start;
    this.rate -= lr * dk / n; this.phaseUnwrapped -= lr * dp / n;
    this.scale -= lr * (ds / n + regGrad(this.scale, regularization, regRate));
    this.bias -= lr * db / n;
    this.phase = Math.atan2(Math.sin(this.phaseUnwrapped), Math.cos(this.phaseUnwrapped));
  }
}

export function binaryLoss(label, prediction) {
  const q = Math.max(1e-9, Math.min(1-1e-9, prediction));
  return -Math.log(label ? q : 1-q);
}

export function loss(model, data) {
  if (!data.length) return 0;
  let sum = 0;
  const polar = model instanceof PhysicsSpiral;
  for (const p of data) {
    const prediction = polar && p.radius !== undefined && p.theta !== undefined
      ? model.predictPolar(p.radius, p.theta) : model.predict(p.x, p.y);
    sum += binaryLoss(p.label, prediction);
  }
  return sum / data.length;
}
