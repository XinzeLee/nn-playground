import { Network, PhysicsSpiral, TRUE_SPIRAL, FEATURE_NAMES, makeData, binaryLoss } from './model.js';
import { PredictionBatch, PredictionGrid } from './grid.js';
import { TrainingHistory } from './history.js';
import { RECENT_EPOCHS, chartWindow, chartHasOutOfRange } from './chart.js';

const $ = id => document.getElementById(id);
const state = { dataset:'ellipse', shape:[4,2], selected:[true,true,false,false,false,false,false], physics:false, points:[], train:[], test:[], model:null, epoch:0, running:false, history:new TrainingHistory(), runId:0 };
const teal = '#008575', violet = '#8050bf';

function setRunning(running, fast=false) {
  state.running=running;
  state.runId++;
  $('fast').disabled=fast;
  $('play').classList.toggle('playing', running);
  $('play').title=running ? 'Pause training' : 'Start training';
  $('play').setAttribute('aria-label',$('play').title);
  return state.runId;
}
function stop() { setRunning(false); }
function splitData() {
  const n = Math.round(state.points.length * Number($('split').value) / 100);
  state.train = state.points.slice(0, n); state.test = state.points.slice(n);
  state.shuffle = new Array(n);
}
function newData() { state.points = makeData(state.dataset, Number($('noise').value)); splitData(); reset(); }
function reset() {
  stop(); state.epoch = 0; state.history.reset();
  state.model = state.physics ? new PhysicsSpiral() : new Network(state.selected.flatMap((on, i) => on ? [i] : []), state.shape, $('activation').value);
  state.evaluation = PredictionBatch.fromPoints(state.model, state.points);
  recordLoss();
  buildView();
  render();
}
function recordLoss(revise = false) {
  // Train and test are contiguous slices in the original, unshuffled order.
  const predictions = state.evaluation.update(state.model);
  let train = 0, test = 0;
  const split = state.train.length;
  for (let i=0; i<predictions.length; i++) {
    const error = binaryLoss(state.points[i].label, predictions[i]);
    if (i < split) train += error;
    else test += error;
  }
  train /= split;
  test /= state.test.length;
  if (revise) state.history.reviseLatest(train,test);
  else state.history.add(state.epoch,train,test,state.physics ? state.model : null);
}

function trainingSettings() {
  return {
    batch:Number($('batch').value), lr:Number($('learning-rate').value),
    reg:$('regularization').value, rate:Number($('regularization-rate').value)
  };
}
function trainEpoch({batch,lr,reg,rate}=trainingSettings()) {
  const data = state.shuffle;
  for (let i=0;i<data.length;i++) data[i]=state.train[i];
  for (let i=data.length-1;i>0;i--) { const j=Math.floor(Math.random()*(i+1)); [data[i],data[j]]=[data[j],data[i]]; }
  for (let i=0;i<data.length;i+=batch) state.model.train(data,lr,reg,rate,i,Math.min(i+batch,data.length));
  state.epoch++;
  recordLoss();
}
// Keep the animation readable at two epochs per frame. A bounded run
// records every epoch but yields to input and only paints the final state.
function trainWindow() {
  const id=setRunning(true,true), end=state.epoch+RECENT_EPOCHS;
  function chunk() {
    if (id!==state.runId) return;
    const deadline=performance.now()+8;
    const settings=trainingSettings();
    do { trainEpoch(settings); } while (state.epoch<end && performance.now()<deadline);
    if (state.epoch===end) {
      stop();
      render();
    } else {
      setTimeout(chunk,0);
    }
  }
  chunk();
}
function tick(runId) {
  if (!state.running || runId !== state.runId) return;
  const settings=trainingSettings();
  for (let i=0;i<2;i++) trainEpoch(settings);
  render();
  if (state.running && runId === state.runId) requestAnimationFrame(() => tick(runId));
}
const resizeObserver = new ResizeObserver(entries => {
  for (const entry of entries) {
    const canvas = entry.target;
    const scale = Math.max(2, window.devicePixelRatio);
    const {width, height} = entry.contentRect;
    if (!width || !height) continue;
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    canvas.getContext('2d').setTransform(scale,0,0,scale,0,0);
    redrawChart(canvas.id);
  }
});
function thumbnail(canvas, kind) {
  const ctx = canvas.getContext('2d'), data = makeData(kind, 0, 180);
  for (const p of data) {
    ctx.beginPath();
    ctx.arc((p.x+6)*15, (6-p.y)*15, 3, 0, 2*Math.PI);
    ctx.fillStyle = p.label ? teal : violet;
    ctx.fill();
  }
}

function drawPoints(id, points, test) {
  const canvas = $(id), ctx = canvas.getContext('2d'), size = canvas.width;
  ctx.clearRect(0,0,size,size);
  if (!test) {
    ctx.strokeStyle = 'rgba(25,53,80,.11)';
    for (let i=1;i<6;i++) {
      const k = i * size / 6;
      ctx.beginPath(); ctx.moveTo(k,0); ctx.lineTo(k,size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0,k); ctx.lineTo(size,k); ctx.stroke();
    }
  }
  for (const p of points) {
    const color = p.label ? teal : violet;
    ctx.beginPath();
    ctx.arc((p.x+6)/12*size, (6-p.y)/12*size, test ? 5 : 6, 0, 2*Math.PI);
    ctx.fillStyle = test ? '#fff' : color;
    ctx.fill();
    ctx.lineWidth = test ? 3 : 1.5;
    ctx.strokeStyle = test ? color : '#ffffffcc';
    ctx.stroke();
  }
}

// Both the palette and ImageData use the platform's byte order.
const palette = new Uint32Array(4097);
const colors = new Uint8ClampedArray(palette.buffer);
for (let i = 0; i < palette.length; i++) {
  const z = i / 2048 - 1, strength = Math.abs(z);
  const base = z < 0 ? [163,129,223] : [51,188,172];
  for (let c=0;c<3;c++) colors[i*4+c] = 249 + (base[c]-249)*strength;
  colors[i*4+3] = 255;
}
function surface(n) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(n,n);
  return {canvas, ctx, image, pixels:new Uint32Array(image.data.buffer)};
}
const map = surface(100);
let grid, paintNetwork, cursor;
function drawOutput() {
  const discrete = $('discretize').checked, values = grid.output;
  for (let i=0;i<values.length;i++) {
    const p = values[i];
    map.pixels[i] = palette[discrete ? (p >= .5 ? 4096 : 0) : Math.round(4096*p)];
  }
  map.ctx.putImageData(map.image,0,0);
  const canvas = $('output'), ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = !discrete;
  ctx.drawImage(map.canvas,0,0,canvas.width,canvas.height);
  if (cursor) showPrediction();
}

function showPrediction() {
  const {x,y} = cursor;
  const prob = state.model.predict(x*12-6,6-y*12);
  const probe = $('probe');
  probe.textContent = 'P(+) ' + (prob*100).toFixed(1) + '%';
  probe.hidden = false;
}
$('plot').onpointermove = event => {
  const rect = $('plot').getBoundingClientRect();
  cursor = {x:(event.clientX-rect.left)/rect.width, y:(event.clientY-rect.top)/rect.height};
  $('probe').style.left = cursor.x > .5 ? '8px' : 'auto';
  showPrediction();
};
$('plot').onpointerleave = () => { cursor = null; $('probe').hidden = true; };

function redrawChart(id) {
  const {start,end} = chartWindow(state.epoch,$('timeline').value);
  const points = $('timeline').value === 'recent' ? state.history.recentPoints() : state.history.points();
  let first = points.length-1;
  while (first > 0 && points[first].epoch > start) first--;
  const visible = points.slice(first);
  const canvas = $(id), ctx = canvas.getContext('2d'), scale = ctx.getTransform().a;
  const w = canvas.width/scale, h = canvas.height/scale;
  const type = id.split('-')[0];
  const series = type === 'loss' ? [['train',teal],['test',violet]] : [[type,teal]];
  const [min,max] = $(type+'-range').value.split(',').map(Number);
  const left=32,right=w-6,top=9,bottom=h-20;
  const x=e=>left+(right-left)*(e-start)/(end-start), y=v=>bottom-(v-min)/(max-min)*(bottom-top);
  Object.assign(canvas.dataset, {xStart:start,xEnd:end,yMin:min,yMax:max});
  $(type+'-warning').hidden=!chartHasOutOfRange(visible,series.map(s=>s[0]),start,end,min,max);
  ctx.clearRect(0,0,w,h);
  ctx.font='11px "Segoe UI", sans-serif';
  ctx.fillStyle='#566b78'; ctx.textAlign='right'; ctx.textBaseline='middle';
  const ticks = h < 95 ? 2 : 4;
  for (let i=0;i<=ticks;i++) {
    const value=min+(max-min)*i/ticks, py=y(value);
    ctx.strokeStyle='#dce6ec'; ctx.lineWidth=1;
    ctx.beginPath(); ctx.moveTo(left,py); ctx.lineTo(right,py); ctx.stroke();
    ctx.fillText(String(+value.toFixed(2)),left-5,py);
  }
  ctx.textBaseline='top';
  ctx.textAlign='left'; ctx.fillText(start,left,bottom+4);
  ctx.textAlign='center'; ctx.fillText('Epoch',(left+right)/2,bottom+4);
  ctx.textAlign='right'; ctx.fillText(end,right,bottom+4);
  ctx.save(); ctx.beginPath(); ctx.rect(left-3,top-3,right-left+6,bottom-top+6); ctx.clip();
  for (const [key,color] of series) {
    ctx.beginPath(); ctx.strokeStyle=color; ctx.lineWidth=2; ctx.lineJoin='round';
    for (const p of visible) if (Number.isFinite(p[key])) ctx.lineTo(x(p.epoch),y(p[key]));
    ctx.stroke();
    const latest = state.history.latest;
    if (Number.isFinite(latest[key])) {
      ctx.beginPath(); ctx.arc(x(latest.epoch),y(latest[key]),3,0,Math.PI*2);
      ctx.fillStyle=color; ctx.fill();
    }
  }
  if (type !== 'loss') {
    ctx.setLineDash([4,4]); ctx.lineWidth=1.5; ctx.strokeStyle='#475466';
    const period = type === 'phase' ? 2*Math.PI : Infinity;
    const firstTruth = type === 'phase' ? TRUE_SPIRAL.phase + Math.ceil((min-TRUE_SPIRAL.phase)/period)*period : TRUE_SPIRAL.rate;
    for (let t=firstTruth;t<=max;t+=period) {
      ctx.beginPath(); ctx.moveTo(left,y(t)); ctx.lineTo(right,y(t)); ctx.stroke();
    }
  }
  ctx.restore();
}
function editParameter(title, value, save) {
  if ($('fast').disabled) render();
  stop(); const dialog=$('parameter-dialog'), input=$('parameter-value');
  $('parameter-title').textContent=title; input.value=Number(value.toFixed(5));
  dialog.returnValue='';
  dialog.onclose=()=>{if(dialog.returnValue==='save' && Number.isFinite(input.valueAsNumber)){save(input.valueAsNumber);recordLoss(true);render();}};
  dialog.showModal();input.select();
}
const svgEl = (type,attrs) => {
  const e=document.createElementNS('http://www.w3.org/2000/svg',type);
  for(const [k,v] of Object.entries(attrs)) e.setAttribute(k,v);
  return e;
};
function makeInteractive(el,label,action) {
  el.setAttribute('role','button');
  el.setAttribute('aria-label',label);
  el.setAttribute('tabindex','0');
  el.style.cursor='pointer';
  el.onclick=action;
  el.onkeydown=event=>{
    if (event.key==='Enter' || event.key===' ') { event.preventDefault(); action(); }
  };
}
function buildNetwork() {
  const area = $('network-drawing'), model = state.model, updates = [];
  area.replaceChildren();
  area.classList.toggle('physics-network',state.physics);
  const svg = svgEl('svg',{viewBox:state.physics?'0 25 600 232':'0 0 600 290',
    preserveAspectRatio:'xMidYMid meet', role:'group',
    'aria-label':state.physics?'Physics-informed spiral network':'Neural network architecture'});
  area.append(svg);
  const text=(x,y,value,cls)=>{
    const t=svgEl('text',{x,y,'text-anchor':'middle',class:cls});
    t.textContent=value;
    svg.append(t);
    return t;
  };
  if (state.physics) {
    const edge=(x1,y1,x2,y2,trainable=false)=>svg.append(svgEl('line',{x1,y1,x2,y2,class:trainable?'trainable-edge':'physics-edge'}));
    const node=(x,y,label,caption)=>{
      svg.append(svgEl('circle',{cx:x,cy:y,r:21,class:'physics-node'}));
      text(x,y+5,label,'physics-node-text');
      if(caption) text(x,y-33,caption,'physics-caption');
    };
    const badge=(x,name,key,targetX,targetY)=>{
      edge(x,205,targetX,targetY,true);
      svg.append(svgEl('rect',{x:x-40,y:205,width:80,height:28,rx:7,class:'parameter-badge'}));
      const label=text(x,223,'','badge-value');
      updates.push(()=>{label.textContent=name+' '+model[key].toFixed(2);});
    };
    edge(51,86,111,86);edge(51,86,111,154);edge(51,154,111,86);edge(51,154,111,154);
    edge(153,86,216,86);edge(258,86,307,115);edge(153,154,307,135);edge(349,125,395,125);edge(437,125,527,125);
    node(30,86,'x₁','INPUT'); node(30,154,'x₂');
    node(132,86,'r','POLAR'); node(132,154,'θ');
    node(237,86,'×','MULTIPLY'); node(328,125,'−','RESIDUAL');
    node(416,125,'cos','COSINE'); node(548,125,'σ','OUTPUT');
    badge(237,'k','rate',237,107);badge(328,'φ','phase',328,146);
    badge(470,'s','scale',537,145);badge(556,'b','bias',559,145);
    text(110,206,'r = √(x₁² + x₂²)','physics-formula');
    text(110,224,'θ = atan2(x₁, x₂)','physics-formula');
    text(328,174,'θ − kr − φ','physics-formula');
    text(483,112,'s · cos Δ + b','physics-formula');
    return ()=>updates.forEach(update=>update());
  }

  const sizes = [model.indices.length,...state.shape,1];
  const columns = sizes.map((n,l)=>Array.from({length:n},(_,j)=>({
    x:35+l*530/(sizes.length-1), y:145+(j-(n-1)/2)*Math.min(62,250/Math.max(1,n-1))
  })));
  const controls = document.createElement('div');
  controls.className = 'neuron-controls';
  area.prepend(controls);
  for (let l=0;l<columns.length;l++) {
    const box=document.createElement('div');
    box.style.left=columns[l][0].x/6+'%';
    if (l===0 || l===columns.length-1) {
      box.textContent = l===0?'Input':'Output';
    } else {
      const n=sizes[l];
      for (const change of [-1,1]) {
        const btn=document.createElement('button');
        btn.textContent=change<0?'−':'+';
        btn.setAttribute('aria-label',(change<0?'Remove neuron from layer ':'Add neuron to layer ')+l);
        btn.disabled=change<0?n===1:n===8;
        btn.onclick=()=>{state.shape[l-1]+=change;reset();};
        box.append(btn);
        if(change<0) box.append(document.createTextNode(String(n)));
      }
      box.title='Layer '+l+' · '+n+' neurons';
    }
    controls.append(box);
  }
  for (const [l,layer] of model.layers.entries()) {
    layer.weights.forEach((row,j)=>row.forEach((_,i)=>{
      const a=columns[l][i], b=columns[l+1][j], mid=(a.x+b.x)/2;
      const d='M'+a.x+' '+a.y+' C'+mid+' '+a.y+' '+mid+' '+b.y+' '+b.x+' '+b.y;
      const link=svgEl('path',{d,fill:'none'}), hit=svgEl('path',{d,fill:'none',stroke:'transparent','stroke-width':10});
      const title=svgEl('title',{});
      hit.append(title);
      makeInteractive(hit,'Edit weight '+(i+1)+' to '+(j+1)+' in layer '+(l+1),
        ()=>editParameter('Edit weight',row[i],value=>{row[i]=value;}));
      hit.onpointerenter=()=>{title.textContent='Weight '+row[i].toFixed(4)+' · click to edit';};
      svg.append(link,hit);
      updates.push(()=>{
        const w=row[i];
        link.setAttribute('stroke',w>=0?teal:violet);
        link.setAttribute('stroke-opacity',Math.min(.9,.36+Math.abs(w)*.45));
        link.setAttribute('stroke-width',Math.min(5,1+Math.abs(w)*1.6));
      });
    }));
  }
  const preview = document.createElement('canvas');
  preview.className='neuron-preview';
  preview.hidden=true;
  const tileSize = Math.ceil(grid.size/3);
  const tileIndices = Uint32Array.from({length:tileSize*tileSize}, (_,i) =>
    3*(Math.floor(i/tileSize)*grid.size + i%tileSize));
  preview.width=preview.height=tileSize;
  area.append(preview);
  let hovered;
  columns.forEach((col,l)=>col.forEach(({x,y},j)=>{
    const size = Math.min(44,250/Math.max(1,col.length-1)-5);
    if (l===0 || l===columns.length-1) {
      const node=svgEl('circle',{cx:x,cy:y,r:Math.min(20,size/2+1),class:l?'prediction-node':'input-node'});
      svg.append(node);
      const label=text(x,y+4,l?'ŷ':FEATURE_NAMES[model.indices[j]],'node-text');
      if (label.textContent.length>4) label.style.fontSize='10px';
      if (l) makeInteractive(node,'Edit output bias',()=>editParameter('Edit output bias',model.layers.at(-1).biases[0],value=>{model.layers.at(-1).biases[0]=value;}));
      return;
    }
    const tile=surface(tileSize), plane=grid.layers[l-1][j], layer=model.layers[l-1];
    const attrs={x:x-size/2,y:y-size/2,width:size,height:size};
    const obj=svgEl('foreignObject',attrs);
    obj.append(tile.canvas);
    const rect=svgEl('rect',{...attrs,rx:5,class:'activation-node'});
    const title=svgEl('title',{});
    rect.append(title);
    makeInteractive(rect,'Edit layer '+l+' neuron '+(j+1)+' bias',
      ()=>editParameter('Edit neuron bias',layer.biases[j],value=>{layer.biases[j]=value;}));
    const show=()=>preview.getContext('2d').drawImage(tile.canvas,0,0);
    rect.onpointerenter=()=>{
      title.textContent='Bias '+layer.biases[j].toFixed(4)+' · click to edit';
      hovered=tile; show(); preview.hidden=false;
      preview.style.left=(x/6+(x>300?-25:6))+'%';
      preview.style.top=Math.min(50,y/2.9)+'%';
    };
    rect.onpointerleave=()=>{hovered=null;preview.hidden=true;};
    svg.append(obj,rect);
    updates.push(()=>{
      // Sample every third point on both axes, including the edges.
      for(let i=0;i<tile.pixels.length;i++){
        const value=plane[tileIndices[i]];
        const z=model.activation==='sigmoid'?(value-.5)*2:Math.tanh(value);
        tile.pixels[i]=palette[Math.round((1+z)*2048)];
      }
      tile.ctx.putImageData(tile.image,0,0);
      if (hovered===tile) show();
    });
  }));
  return ()=>updates.forEach(update=>update());
}
function drawFeatures(){const root=$('features');root.replaceChildren();FEATURE_NAMES.forEach((name,i)=>{const button=document.createElement('button');button.className='feature'+(state.selected[i]?' active':'');button.textContent=name;button.setAttribute('aria-pressed',String(state.selected[i]));button.disabled=state.physics;button.title=state.physics?'Physics mode uses x₁ and x₂':`Toggle ${name}`;button.onclick=()=>{if(state.selected[i]&&state.selected.filter(Boolean).length===1)return;state.selected[i]=!state.selected[i];reset();};root.append(button);});}
function buildView() {
  grid = new PredictionGrid(state.model, map.canvas.width);
  $('layer-count').textContent=state.shape.length;
  $('remove-layer').disabled=state.shape.length===0;
  $('add-layer').disabled=state.shape.length===3;
  for (const id of ['layer-controls','features','weight-key','experiment']) $(id).hidden=state.physics;
  $('physics-detail').hidden=!state.physics;
  $('activation').disabled=state.physics;
  $('network-subtitle').textContent=state.physics
    ? 'Spiral PANN · Purple badges show trainable parameters'
    : 'Hover over a neuron to inspect it. Click a neuron or weight to edit.';
  $('true-rate').textContent=TRUE_SPIRAL.rate.toFixed(3);
  $('true-phase').textContent=TRUE_SPIRAL.phase.toFixed(3);
  $('experiment').lastChild.textContent=state.dataset==='spiral'
    ? ' Enable physics in architecture. How quickly do the two arms separate?'
    : ' Train with and without x₁² and x₂². How does the boundary change?';
  drawFeatures();
  paintNetwork = buildNetwork();
  drawPoints('samples',state.train,false);
  drawPoints('test-samples',state.test,true);
}
function drawCharts() {
  redrawChart('loss-chart');
  if (state.physics) { redrawChart('rate-chart'); redrawChart('phase-chart'); }
}
function render() {
  const {latest} = state.history;
  $('epoch').textContent=String(state.epoch).padStart(6,'0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  $('train-loss').textContent=latest.train.toFixed(3);
  $('test-loss').textContent=latest.test.toFixed(3);
  if (state.physics) {
    $('learned-rate').textContent=latest.rate.toFixed(3);
    $('learned-phase').textContent=latest.phase.toFixed(3);
  }
  grid.update(state.model);
  paintNetwork();
  drawOutput();
  drawCharts();
}
$('reset').onclick=reset;
$('fast').onclick=trainWindow;
$('play').onclick=()=>{
  if (state.running) {
    const pending = $('fast').disabled;
    stop();
    if (pending) render();
    return;
  }
  const runId=setRunning(true);
  requestAnimationFrame(()=>tick(runId));
};
$('step').onclick=()=>{stop();trainEpoch();render();};
$('add-layer').onclick=()=>{if(state.shape.length<3){state.shape.push(3);reset();}};
$('remove-layer').onclick=()=>{if(state.shape.length>0){state.shape.pop();reset();}};
$('activation').onchange=reset;
$('physics').onchange=()=>{state.physics=$('physics').checked;reset();};
document.querySelectorAll('.dataset').forEach(button=>button.onclick=()=>{state.dataset=button.dataset.dataset;document.querySelectorAll('.dataset').forEach(b=>{const on=b===button;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});$('physics').disabled=state.dataset!=='spiral';if(state.dataset!=='spiral'){$('physics').checked=false;state.physics=false;}$('physics-help').textContent=state.dataset==='spiral'?'Switch modes to compare model architectures.':'Available for the two-spiral dataset.';newData();});
$('split').oninput=()=>{$('split-value').textContent=$('split').value+'%';splitData();reset();};
$('noise').oninput=()=>{$('noise-value').textContent=Number($('noise').value).toFixed(2);};$('noise').onchange=newData;
$('batch').oninput=()=>{$('batch-value').textContent=$('batch').value;};$('regenerate').onclick=newData;
$('show-test').onchange=()=>{ $('test-samples').hidden=!$('show-test').checked; };
$('discretize').onchange=drawOutput;
$('timeline').onchange=drawCharts;
for (const key of ['loss','rate','phase']) {
  $(key+'-range').onchange=()=>redrawChart(key+'-chart');
  resizeObserver.observe($(key+'-chart'));
}
thumbnail($('ellipse-thumb'),'ellipse');thumbnail($('spiral-thumb'),'spiral');newData();
