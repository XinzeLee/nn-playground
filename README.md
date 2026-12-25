# Neural Network Playground

<!-- clone-stats:start -->
<p align="center">
  <a href="https://github.com/XinzeLee/nn-playground/graphs/traffic">
    <img src="https://img.shields.io/badge/Total_Clones-207-7c3aed?style=flat-square" alt="Total tracked repository clones: 207" />
  </a>
  <a href="https://github.com/XinzeLee/nn-playground/graphs/traffic">
    <img src="https://img.shields.io/badge/Unique_Clones-29-b45309?style=flat-square" alt="Unique repository cloners in the past 14 days: 29" />
  </a>
</p>

<p align="center"><sub>GitHub traffic (monitoring started on November 24, 2026) · cumulative tracked clones · Till 2026-12-22 UTC</sub></p>
<!-- clone-stats:end -->

[**Open the playground**](https://xinzelee.github.io/nn-playground/) and train a neural network in your browser. Change one input or weight at a time and watch how the boundary between the two classes moves.

## See what each neuron learns

Choose **Ellipse + ribbon** and click **+200**. Each square in the network shows where one neuron responds. Hover over a square for a closer look, then add **x₁²** and **x₂²** and train again. How does the boundary change?

[![Two hidden layers and their neuron maps alongside training loss, test loss and the learned boundary after 200 epochs](assets/nn-network.png)](https://xinzelee.github.io/nn-playground/)

## Give the model a spiral to work with

Choose **Two spirals**, turn on **Physics in architecture** and click **+200**. The model uses radius and angle to learn how quickly the spiral turns and where it starts. Compare the learned angular rate and phase with the dashed reference lines, then turn the switch off and train a regular network on the same task.

[![Spiral model after 200 epochs with learned angular rate and phase, reference lines and a two-color spiral prediction map](assets/nn-spiral.png)](https://xinzelee.github.io/nn-playground/)

## Run locally

Open `index.html` in a modern browser. Keep `index.html`, `style.css`, and `playground.bundle.js` together. Training works offline.

To develop or run tests, install Node.js 24.

```sh
npm run build  # regenerate the browser bundle after editing JavaScript
npm test       # check the bundle and run tests
```

The app and unit tests have no npm dependencies. See the [benchmark results and browser checks](docs/performance.md) for the optional performance tests.

## Attribution

Built by [Xinze Li](https://github.com/XinzeLee) and inspired by [TensorFlow Playground](https://playground.tensorflow.org/). The spiral dataset generator is adapted from the [TensorFlow Playground source](https://github.com/tensorflow/playground/blob/master/src/dataset.ts), Copyright 2016 Google Inc. See [THIRD_PARTY_APACHE_LICENSE.txt](THIRD_PARTY_APACHE_LICENSE.txt) for its Apache 2.0 license.
