import test from 'node:test';
import assert from 'node:assert/strict';
import { Network, PhysicsSpiral, makeData, loss } from '../model.js';
import { PredictionBatch, PredictionGrid } from '../grid.js';
import { TrainingHistory } from '../history.js';

test('cached output and hidden maps match individual forward passes after updates', () => {
  const models = [new PhysicsSpiral()];
  for (const activation of ['linear','sigmoid','relu']) {
    for (const shape of [[], [4,2], [8,8,8]]) {
      models.push(new Network([0,1,2,3,4,5,6],shape,activation));
    }
  }
  const n=11, batch=makeData('spiral',0.2,20);
  for (const model of models) {
    const grid=new PredictionGrid(model,n);
    for (let round=0;round<2;round++) {
      const result=grid.update(model);
      for (let r=0;r<n;r++) for (let c=0;c<n;c++) {
        const x=c/(n-1)*12-6, y=6-r/(n-1)*12, k=r*n+c;
        assert.equal(result[k],model.predict(x,y));
        if (!model.layers) continue;
        const {acts}=model.forward(x,y);
        grid.layers.forEach((layer,l)=>layer.forEach((plane,j)=>assert.equal(plane[k],acts[l+1][j])));
      }
      model.train(batch,.03,'l2',.001);
    }
  }
});

test('batch offsets, uneven final batches and scratch space preserve updates', () => {
  const data=makeData('spiral',.2,38);
  const cases=[new Network([0,1],[4,2],'relu'),new Network([1,5],[3],'sigmoid'),new PhysicsSpiral()];
  for (const model of cases) {
    const copy=Object.assign(Object.create(Object.getPrototypeOf(model)),structuredClone(model));
    const snapshot=model.forward?.(.5,.25);
    const saved=structuredClone(snapshot);
    for (const reg of ['none','l1','l2']) {
      for(let start=0;start<data.length;start+=10) {
        const end=Math.min(data.length,start+10);
        model.train(data,.03,reg,.01,start,end);
        copy.train(data.slice(start,end).map(({x,y,label})=>({x,y,label})),.03,reg,.01);
      }
    }
    model.train([],.03,'none',0);
    assert.deepEqual(snapshot,saved);
    assert.deepEqual(model,copy);
    assert.equal(loss(model,data),loss(copy,data.map(({x,y,label})=>({x,y,label}))));
  }
});

test('the rolling chart retains every recent epoch during long runs', () => {
  const history=new TrainingHistory(16);
  for (let e=0;e<=9001;e++) history.add(e,e/10000,.4);
  assert.equal(history.recentPoints().length,201);
  history.reviseLatest(.1,.2);
  assert.equal(history.recentPoints().at(-1).train,.1);
  history.recentPoints().forEach((point,i)=>assert.equal(point.epoch,8801+i));
  assert.ok(history.points().length<=17);
  history.reset();
  assert.deepEqual(history.recentPoints(),[]);
});

test('batch evaluation keeps the exact model probabilities in sample order', () => {
  const data = makeData('spiral', .6, 400);
  for (const model of [new Network([0,1],[4,2],'relu'), new Network([2,4,6],[5],'sigmoid'), new PhysicsSpiral()]) {
    const batch = PredictionBatch.fromPoints(model, data);
    for (let i = 0; i < 5; i++) {
      model.train(data,.03,'none',0,i*10,i*10+10);
      assert.deepEqual([...batch.update(model)], data.map(p=>model.predict(p.x,p.y)));
    }
  }
});
