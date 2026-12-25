import { features, sigmoid, activation } from './model.js';

// The samples and grid do not move during training. Compute its input planes once and
// stream each weight across a contiguous plane, including for hidden maps.
export class PredictionBatch {
  constructor(model, length) {
    const plane = () => new Float64Array(length);
    if (model.layers) {
      this.inputs = model.indices.map(plane);
      this.layers = model.layers.map(layer => layer.biases.map(plane));
      this.output = this.layers.at(-1)[0];
    } else {
      this.output = plane();
      this.radius = plane();
      this.angle = plane();
    }
  }

  setPoint(k, x, y, model) {
    if (model.layers) {
      const values = features(x, y);
      for (let i = 0; i < this.inputs.length; i++) this.inputs[i][k] = values[model.indices[i]];
    } else {
      this.radius[k] = Math.hypot(x, y);
      this.angle[k] = Math.atan2(x, y);
    }
  }

  static fromPoints(model, points) {
    const batch = new PredictionBatch(model, points.length);
    points.forEach(({x,y},i) => batch.setPoint(i,x,y,model));
    return batch;
  }

  update(model) {
    const n = this.output.length;
    if (!model.layers) {
      for (let k = 0; k < n; k++) {
        const residual = this.angle[k] - model.rate * this.radius[k] - model.phase;
        this.output[k] = sigmoid(model.scale * Math.cos(residual) + model.bias);
      }
      return this.output;
    }
    let prev = this.inputs;
    for (let l = 0; l < model.layers.length; l++) {
      const {weights, biases} = model.layers[l], current = this.layers[l];
      for (let j = 0; j < current.length; j++) {
        const result = current[j], row = weights[j], bias = biases[j];
        result.fill(0);
        for (let i = 0; i < row.length; i++) {
          const input = prev[i], weight = row[i];
          for (let k = 0; k < n; k++) result[k] += weight * input[k];
        }
        if (result === this.output) {
          for (let k = 0; k < n; k++) result[k] = sigmoid(bias + result[k]);
        } else {
          for (let k = 0; k < n; k++) result[k] = activation(bias + result[k], model.activation);
        }
      }
      prev = current;
    }
    return this.output;
  }
}

export class PredictionGrid extends PredictionBatch {
  constructor(model, size) {
    super(model, size * size);
    this.size = size;
    for (let row = 0; row < size; row++) {
      const y = 6 - row / (size - 1) * 12;
      for (let col = 0; col < size; col++) {
        const x = col / (size - 1) * 12 - 6, k = row * size + col;
        this.setPoint(k,x,y,model);
      }
    }
  }
}
