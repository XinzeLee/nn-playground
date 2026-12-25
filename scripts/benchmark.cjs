// Optional development dependency: Playwright. Run from the repo root after building.
const { chromium } = require('playwright');
const { execFileSync } = require('node:child_process');
const { readFileSync, writeFileSync, mkdtempSync } = require('node:fs');
const { tmpdir, cpus } = require('node:os');
const { join } = require('node:path');
const { pathToFileURL } = require('node:url');

async function measure(browser, revision, physics) {
  const folder = mkdtempSync(join(tmpdir(), 'nn-playground-'));
  for (const name of ['index.html', 'style.css', 'playground.bundle.js']) {
    let content = revision
      ? execFileSync('git', ['show', revision + ':' + name], { encoding: 'utf8' })
      : readFileSync(name, 'utf8');
    if (name.endsWith('.js')) {
      content = content.replace('// ---- community.js ----', 'window.bench = {state, trainEpoch};');
    }
    writeFileSync(join(folder, name), content);
  }
  const page = await browser.newPage({ viewport: {width: 1440, height: 900} });
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.addInitScript(() => {
    let seed = 4;
    Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  });
  await page.goto(pathToFileURL(join(folder, 'index.html')).href);
  if (physics) {
    await page.click('[data-dataset="spiral"]');
    await page.click('.switch-label');
  }
  const results = await page.evaluate(async () => {
    const { state, trainEpoch } = window.bench;
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const stats = times => {
      times.sort((a,b) => a-b);
      return [0.5, 0.95].map(p => +times[Math.floor(times.length*p)].toFixed(4));
    };
    const timings = async (fn, repeats, samples) => {
      const times = [];
      for (let i = -5; i < samples; ++i) {
        await frame();
        const start = performance.now();
        for (let j = 0; j < repeats; ++j) fn();
        const elapsed = performance.now() - start;
        if (i >= 0) times.push(elapsed / repeats);
      }
      return stats(times);
    };
    const play = document.getElementById('play'), fast = document.getElementById('fast');
    const runs = [];
    // Compare time to a 200-epoch result. The original animates every two
    // epochs. The optional shortcut yields between chunks and paints once.
    for (let i=0; i<3; i++) {
      const target = state.epoch+200;
      await frame();
      const start = performance.now();
      if (fast) {
        await new Promise(resolve => {
          const observer = new MutationObserver(() => {
            if (!fast.disabled) { observer.disconnect(); resolve(); }
          });
          observer.observe(fast,{attributes:true,attributeFilter:['disabled']});
          fast.click();
        });
      } else {
        play.click();
        while (state.epoch < target) await frame();
        play.click();
      }
      if (state.epoch!==target || state.running) throw new Error('Wrong stopping epoch');
      void document.body.offsetHeight;
      runs.push(+(performance.now()-start).toFixed(2));
    }
    const epoch = await timings(trainEpoch, 20, 25);
    // Change the model before every render. Include synchronous layout.
    const step = document.getElementById('step');
    const stepAndLayout = await timings(() => {
      step.click();
      void document.body.offsetHeight;
    }, 1, 55);
    const control = document.getElementById('show-test');
    const toggle = await timings(() => {
      control.click();
      void document.body.offsetHeight;
    }, 4, 25);
    const intervals = [];
    document.getElementById('play').click();
    let prev = await frame();
    for (let i = -10; i < 90; i++) {
      const now = await frame();
      if (i >= 0) intervals.push(now - prev);
      prev = now;
    }
    document.getElementById('play').click();
    return {runs, epoch, stepAndLayout, toggle, frameInterval:stats(intervals),
      epochCount:state.epoch, loss:[state.history.latest.train, state.history.latest.test]};
  });
  if (errors.length) throw new Error(errors[0]);
  console.log(revision || 'working tree', physics ? 'PANN' : 'MLP', JSON.stringify(results));
  if (process.env.SHOTS) await page.screenshot({path:join(process.env.SHOTS,
    (revision || 'current') + (physics ? '-pann.png' : '-mlp.png'))});
  await page.close();
  for (const name of ['index.html','style.css','playground.bundle.js']) require('node:fs').unlinkSync(join(folder,name));
  require('node:fs').rmdirSync(folder);
  return results;
}

(async () => {
  const browser = await chromium.launch({channel:process.env.CHANNEL || undefined});
  try {
    console.log(browser.version(), cpus()[0].model, 'milliseconds [median, p95]');
    for (const physics of [false, true]) {
      const before = await measure(browser, '0e66ad3', physics);
      const after = await measure(browser, null, physics);
      if (before.epochCount !== after.epochCount || before.loss.some((v,i) => v !== after.loss[i])) {
        throw new Error('Model results differ between builds');
      }
    }
  } finally { await browser.close(); }
})();
