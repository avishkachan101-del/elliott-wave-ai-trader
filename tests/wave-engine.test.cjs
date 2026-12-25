const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../wave-engine.js');
const engine = global.window.WavePilotEngine;

function buildWave(points) {
  const bars = [];
  let time = 1700000000000;
  const add = close => {
    const open = bars.length ? bars[bars.length - 1].close : close;
    bars.push({time:time+=60000,open,high:Math.max(open,close)+0.03,low:Math.min(open,close)-0.03,close,volume:1000});
  };
  for (let i=0;i<25;i++) add(105-i*0.15);
  add(points[0]);
  for (let leg=0;leg<points.length-1;leg++) {
    const a=points[leg],b=points[leg+1];
    for (let j=1;j<=30;j++) {
      const t=j/30;
      add(a+(b-a)*t+Math.sin(t*Math.PI)*0.1);
    }
  }
  for (let i=0;i<30;i++) add(points.at(-1)+0.1*Math.sin(i/3));
  return bars;
}

test('detects a bullish impulse across selectable pivot profiles', () => {
  const bars=buildWave([100,110,104,125,116,132]);
  for (const style of ['conservative','balanced','aggressive']) {
    const report=engine.analyze(bars,{style});
    assert.equal(report.candidate?.direction,'bullish');
    assert.equal(report.candidate?.fibQuality?.grade,'A');
    assert.equal(report.analysisStyle,style);
  }
});

test('detects a bearish impulse with the corrected Wave 4 boundary', () => {
  const report=engine.analyze(buildWave([150,130,138,110,118,100]),{style:'balanced'});
  assert.equal(report.candidate?.direction,'bearish');
  assert.equal(report.candidate?.rules?.noWave4Overlap,true);
});

test('rejects bearish Wave 4 overlap into Wave 1 territory', () => {
  const bars=Array.from({length:260},(_,i)=>({time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000}));
  const points=[150,130,138,102,132,90].map((price,i)=>({index:10+i*10,price,type:['H','L','H','L','H','L'][i],time:1700000000000+(10+i*10)*60000}));
  assert.equal(engine.evaluateCandidate(points,'bearish',bars,3),null);
});

test('rejects a tiny fifth-wave extension relative to Wave 1', () => {
  const bars=Array.from({length:260},(_,i)=>({time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000}));
  const points=[150,130,138,110,110.1,109.9].map((price,i)=>({index:10+i*10,price,type:['H','L','H','L','H','L'][i],time:1700000000000+(10+i*10)*60000}));
  assert.equal(engine.evaluateCandidate(points,'bearish',bars,3),null);
});

test('uses impulse origin, not the Wave 5 endpoint, as bearish invalidation', () => {
  const bars=buildWave([150,130,138,110,118,100]).map(b=>({...b,open:120,close:120,high:120.2,low:119.8}));
  const candidate={direction:'bearish',points:[{price:150},{price:130},{price:138},{price:110},{price:118},{price:100}],fresh:true,fibQuality:{grade:'B'}};
  const plan=engine.buildTradePlan(bars,candidate);
  assert.equal(plan.valid,true);
  assert.equal(plan.invalidation,150);
  assert.ok(plan.stop>150);
});

test('blocks Grade C from becoming an eligible trade plan', () => {
  const bars=buildWave([150,130,138,110,118,100]);
  const candidate={direction:'bearish',points:[{price:150},{price:130},{price:138},{price:110},{price:118},{price:100}],fresh:true,fibQuality:{grade:'C'}};
  const plan=engine.buildTradePlan(bars,candidate);
  assert.equal(plan.valid,false);
  assert.equal(plan.reasonType,'quality');
});
