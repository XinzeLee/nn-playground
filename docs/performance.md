# NN Playground performance

**Use Play to see each update. Use +200 to compare results quickly.** Both train the same model and record losses at every epoch. Play draws every two epochs. The shortcut yields to the browser between chunks, draws the final result once and pauses. The recent chart retains every epoch in the last 200 intervals, even on long runs.

## Before and after

The reference is [commit 0e66ad3](https://github.com/XinzeLee/nn-playground/commit/0e66ad383f47f6d5fcfa4847205047d0d12b5018). All times below are medians in milliseconds. Speedup is the original time divided by the new time.

| Task | Default network before → after | Speedup | Spiral PANN before → after | Speedup |
| --- | ---: | ---: | ---: | ---: |
| Reach 200 more epochs, animated Play vs +200 | 1,859.2 → 17.3 | 107.5× | 1,694.3 → 6.7 | 252.9× |
| One epoch including loss evaluation, no drawing | 0.305 → 0.070 | 4.4× | 0.090 → 0.025 | 3.6× |
| Step one epoch, update graphics and calculate layout | 12.5 → 1.3 | 9.6× | 3.0 → 0.9 | 3.3× |
| Toggle test samples and calculate layout | 12.1 → 0.075 | 161.3× | 3.15 → 0.075 | 42× |

The shortcut saves time mainly by skipping animation. Its speedup depends on the display refresh rate. In normal Play mode the default network's 95th-percentile frame interval improved from 33.5 to 17.0 ms. The spiral model held at 16.8 ms. Browser timings include synchronous work and layout where indicated. They exclude the final screen presentation, network loading and counter service.

### Correctness and sampling

The comparison ran in headless Edge 159.0.4402.72 on Windows, Intel Core 7 240H, 1440 × 900, Node 24.18.0 and Playwright 1.62.1. Both builds used seed 4, 400 samples split equally, batch size 10, learning rate 0.03, zero noise and no regularization. The ellipse model used two inputs and hidden layers of four and two ReLU neurons. The other model used the two-spiral dataset with physics in architecture enabled.

Both builds reached epoch 1,462 with exactly matching unrounded training and test losses in each comparison. Rounded to six decimal places, the default network reached 0.003523 and 0.004857. The PANN reached 0.001129 and 0.001131. This single seed checks reproducibility, not accuracy across different datasets.

- The three consecutive 200-epoch timings were 1859.2, 1817.8, 2008.4 ms before and 20.8, 17.3, 16.9 ms after for the default network. The PANN took 1761.4, 1629.1, 1694.3 ms before and 9.1, 6.7, 6.3 ms after.
- After five warm-up groups per task, the script measured 25 groups of 20 epochs, 55 individual steps and 25 groups of four toggles. Short timings are group averages subject to browser timer resolution. Frame intervals cover 90 samples after ten warm-ups.
- Typed buffers reuse activations and gradients. The model evaluates loss over a fixed batch of sample coordinates. Live neuron previews and the output share one prediction grid. Test samples have their own layer, so showing them requires no inference.

## Educational comparison

Each demo ran separately in the same browser at its default settings, with one second to warm up and five seconds of sampling. Only the reference sites' own resources were allowed. The test counted updates to the main decision canvas and measured animation-frame intervals. Models, data, update schedules and rendering methods differ. These measurements describe visual feedback and cannot rank training throughput.

| Demo | Decision grid | Map updates/s | 95th-percentile frame interval | Learning interaction |
| --- | ---: | ---: | ---: | --- |
| [TensorFlow Playground](https://playground.tensorflow.org/) | [100 × 100](https://github.com/tensorflow/playground/blob/master/src/playground.ts#L49) | 60.2 | 16.9 ms | Inspect neuron outputs and compare connection strengths |
| [ConvNetJS 2D classifier](https://cs.stanford.edu/people/karpathy/convnetjs/demo/classify2d.html) | [81 × 81](https://github.com/karpathy/convnetjs/blob/master/demo/js/classify2d.js#L140-L157) | 20.1 | 16.9 ms | Cycle through pairs of neurons to see how a layer transforms space |
| NN Playground | 100 × 100 | 59.8 | 16.8 ms | Inspect all hidden maps and probe a prediction at the pointer |
| NN Playground spiral PANN | 100 × 100 | 60.1 | 16.9 ms | Compare learned angular rate and phase with dashed reference lines |

ConvNetJS samples both edges of a [400 × 400 canvas](https://github.com/karpathy/convnetjs/blob/master/demo/classify2d.html#L53) at five-pixel intervals. NN Playground now uses 10,000 predictions per map instead of 6,400, an increase of 56.25%. The 640 × 640 display canvas scales those predictions for sharper overlays.

## Reproduce

The app and unit tests have no runtime package dependencies. The optional browser checks require Playwright and Edge or Chromium. From a checkout containing the baseline commit, run the following in PowerShell.

```powershell
npm run build
npm test
npm install --no-save --package-lock=false playwright@1.62.1
$env:CHANNEL = "msedge"
node scripts/check-ui.cjs
node scripts/benchmark.cjs
node scripts/compare-demos.cjs
```

Only the final script opens the two public demos. To use bundled Chromium instead, leave CHANNEL unset and run `npx playwright install chromium`. Set SHOTS to an existing directory to save local screenshots during the other browser checks.

The browser checks exercise reset during a shortcut, stepping, play and pause, neuron inspection, weight and bias edits, layer changes, test data, discrete output, chart ranges and both datasets. The layout checks span 320 to 1440 CSS pixels. On phones the panels stack vertically. At the tested desktop sizes, including 1280 × 720, both spiral plots and the decision map fit in the first viewport.
