// Optional browser benchmark. Only the two reference pages access the network.
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');

const demos = [
  ['TensorFlow Playground', 'https://playground.tensorflow.org/', '#heatmap canvas', 'putImageData', '#play-pause-button'],
  ['ConvNetJS', 'https://cs.stanford.edu/people/karpathy/convnetjs/demo/classify2d.html', '#NPGcanvas', 'clearRect'],
  ['NN Playground', pathToFileURL('index.html').href, '#output', 'drawImage', '#play'],
  ['NN Playground PANN', pathToFileURL('index.html').href, '#output', 'drawImage', '#play']
];

async function measure(browser, [name,url,selector,method,play]) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  try {
    const origin = new URL(url).origin;
    if (origin !== 'null') {
      // Skip analytics and third-party resources. Keep each demo's own scripts.
      await page.route('**/*', route => new URL(route.request().url()).origin === origin ?
        route.continue() : route.abort());
    }
    await page.goto(url, {waitUntil:'load',timeout:30000});
    if (name.endsWith('PANN')) {
      await page.click('[data-dataset="spiral"]');
      await page.click('.switch-label');
    }
    await page.waitForSelector(selector,{timeout:8000});
    if (play) await page.click(play);
    await page.waitForTimeout(1000);
    const results = await page.evaluate(async ({selector,method}) => {
      const canvas = document.querySelector(selector);
      const ctx = canvas.getContext('2d'), original = ctx[method];
      const writes = [], frames = [];
      // Count the main map once per redraw, without reading pixels or timing the network.
      ctx[method] = function(...args) {
        writes.push(performance.now());
        return original.apply(this,args);
      };
      const start = performance.now();
      while (performance.now()-start < 5000) {
        frames.push(await new Promise(resolve => requestAnimationFrame(resolve)));
      }
      const duration = performance.now()-start;
      delete ctx[method];
      const intervals = frames.slice(1).map((t,i)=>t-frames[i]).sort((a,b)=>a-b);
      if (writes.length < 2) throw new Error('No live map updates observed');
      return {updatesPerSecond:+(writes.length*1000/duration).toFixed(1),
        p95FrameMs:+intervals[Math.floor(intervals.length*.95)].toFixed(1),
        canvas:[canvas.width,canvas.height]};
    },{selector,method});
    console.log(name,results);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({channel:process.env.CHANNEL || undefined});
  try {
    console.log('Browser',browser.version());
    for (const demo of demos) {
      try { await measure(browser,demo); }
      catch (e) { console.error(demo[0],e.message); process.exitCode=1; }
    }
  } finally { await browser.close(); }
})();
