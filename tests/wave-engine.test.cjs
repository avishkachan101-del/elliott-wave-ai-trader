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
    assert.equal(report.candidate?.trend,undefined,'Elliott scoring must not use an EMA trend field');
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


test('rejects Wave 4 intrabar overlap even when the Wave 4 pivot endpoint is outside Wave 1', () => {
  const bars=buildWave([100,110,104,125,116,132]);
  const candidate=engine.analyze(bars,{style:'balanced'}).candidate;
  assert.ok(candidate);
  const p3=candidate.points[3],p4=candidate.points[4],p1=candidate.points[1];
  const index=Math.floor((p3.index+p4.index)/2);
  bars[index]={...bars[index],low:p1.price-0.1};
  assert.equal(engine.evaluateCandidate(candidate.points,'bullish',bars,candidate.pivotDepth),null);
});

test('rejects Wave 2 intrabar breach of the impulse origin', () => {
  const bars=buildWave([100,110,104,125,116,132]);
  const candidate=engine.analyze(bars,{style:'balanced'}).candidate;
  assert.ok(candidate);
  const p1=candidate.points[1],p2=candidate.points[2],p0=candidate.points[0];
  const index=Math.floor((p1.index+p2.index)/2);
  bars[index]={...bars[index],low:p0.price-0.1};
  assert.equal(engine.evaluateCandidate(candidate.points,'bullish',bars,candidate.pivotDepth),null);
});

test('rejects malformed and non-chronological candle input', () => {
  const malformed=buildWave([100,110,104,125,116,132]);
  malformed[120]={...malformed[120],high:1};
  assert.throws(()=>engine.analyze(malformed),/Invalid OHLCV candle/);
  const duplicate=buildWave([100,110,104,125,116,132]);
  duplicate[120]={...duplicate[120],time:duplicate[119].time};
  assert.throws(()=>engine.analyze(duplicate),/strictly chronological/);
});

test('higher-timeframe confirmation uses an independent Elliott/Fibonacci structure, not moving averages', () => {
  const lower=buildWave([100,110,104,125,116,132]);
  const higher=buildWave([50,60,54,75,66,82]);
  const context=engine.higherTimeframeContext(higher,'bullish');
  assert.equal(context.trend,'bullish');
  assert.equal(context.aligned,true);
  assert.equal(context.conflict,false);
  assert.equal(context.source,'elliott-wave-structure');
  assert.equal(context.status,'confirmed');
  assert.equal(context.grade,'A');
  const opposing=engine.higherTimeframeContext(higher,'bearish');
  assert.equal(opposing.trend,'bullish');
  assert.equal(opposing.conflict,true);
  const report=engine.analyze(lower,{style:'balanced',higherTimeframeBars:higher});
  assert.equal(report.multiTimeframe.bullish.trend,'bullish');
  assert.equal(report.candidate.higherTimeframe.aligned,true);
});

test('higher-timeframe context is unavailable when history is too short', () => {
  assert.throws(()=>engine.higherTimeframeContext(buildWave([100,110,104,125,116,132]).slice(0,80),'bullish'),/At least 100 valid candles/);
});


test('provides Fibonacci projection levels from confirmed impulse pivots', () => {
  const report=engine.analyze(buildWave([100,110,104,125,116,132]),{style:'balanced'});
  const fib=report.fibonacciTargets;
  assert.ok(fib);
  assert.equal(fib.wave3ExtensionFromWave2.length,5);
  assert.equal(fib.wave4RetracementFromWave3.length,4);
  assert.equal(fib.wave5ProjectionFromWave4.length,4);
  assert.ok(fib.wave3ExtensionFromWave2.some(x=>Math.abs(x.ratio-1.618)<1e-9));
  assert.ok(fib.wave5ProjectionFromWave4.every(x=>Number.isFinite(x.price)));
});

test('classifies an ABC zigzag only when retracement and C-leg ratios fit guideline ranges', () => {
  const impulse={direction:'bullish',points:[{index:1,price:100},{index:2,price:110},{index:3,price:104},{index:4,price:125},{index:5,price:116},{index:6,price:132}]};
  const swings=[
    {index:7,price:124,type:'L'},{index:8,price:128,type:'H'},{index:9,price:121.8,type:'L'}
  ];
  const result=engine.findCorrections(swings,impulse);
  assert.equal(result.status,'candidate');
  assert.equal(result.pattern,'zigzag');
  assert.ok(result.measurements.bRetracementOfA>=0.382);
});

test('does not promote a weak three-swing correction to a confirmed pattern', () => {
  const impulse={direction:'bullish',points:[{index:1,price:100},{index:2,price:110},{index:3,price:104},{index:4,price:125},{index:5,price:116},{index:6,price:132}]};
  const swings=[
    {index:7,price:130,type:'L'},{index:8,price:131,type:'H'},{index:9,price:129.8,type:'L'}
  ];
  assert.notEqual(engine.findCorrections(swings,impulse).pattern,'zigzag');
  assert.notEqual(engine.findCorrections(swings,impulse).pattern,'flat');
});


test('historical audit rejects bullish intrabar Wave 4 overlap when the endpoint is clear', () => {
  const bars=Array.from({length:80},(_,i)=>({time:1700000000000+i*60000,open:115,high:120,low:112,close:115,volume:1000}));
  bars[20]={...bars[20],high:110}; bars[30]={...bars[30],low:104};
  bars[40]={...bars[40],high:125}; bars[50]={...bars[50],low:116};
  bars[60]={...bars[60],high:132}; bars[45]={...bars[45],low:109.5};
  const points=[100,110,104,125,116,132].map((price,i)=>({index:[10,20,30,40,50,60][i],price,type:['L','H','L','H','L','H'][i]}));
  const audit=engine.auditSequences([{points,depth:3}],bars);
  assert.equal(audit.wave4Isolated.bullish.failed,1);
  assert.equal(audit.wave4Overlap.bullish.count,1);
  assert.equal(audit.wave4Overlap.bullish.examples[0].wave4PivotPrice,116);
  assert.equal(audit.wave4Overlap.bullish.examples[0].wave4ExtremePrice,109.5);
});

test('historical audit rejects bearish intrabar Wave 4 overlap when the endpoint is clear', () => {
  const bars=Array.from({length:80},(_,i)=>({time:1700000000000+i*60000,open:120,high:125,low:105,close:120,volume:1000}));
  bars[20]={...bars[20],low:130}; bars[30]={...bars[30],high:138};
  bars[40]={...bars[40],low:110}; bars[50]={...bars[50],high:118};
  bars[60]={...bars[60],low:100}; bars[45]={...bars[45],high:131};
  const points=[150,130,138,110,118,100].map((price,i)=>({index:[10,20,30,40,50,60][i],price,type:['H','L','H','L','H','L'][i]}));
  const audit=engine.auditSequences([{points,depth:3}],bars);
  assert.equal(audit.wave4Isolated.bearish.failed,1);
  assert.equal(audit.wave4Overlap.bearish.count,1);
  assert.equal(audit.wave4Overlap.bearish.examples[0].wave4PivotPrice,118);
  assert.equal(audit.wave4Overlap.bearish.examples[0].wave4ExtremePrice,131);
  assert.deepEqual(audit.wave4Overlap.bearish.examples[0].pivotPrices,[150,130,138,110,118,100]);
  assert.equal(audit.wave4Overlap.bearish.examples[0].wave5ExtensionPct,100/20*100);
  assert.equal(audit.wave4Overlap.bearish.examples[0].minimumWave5ExtensionPassed,true);
});


test('historical audit reports cross-depth duplicate sequences separately from unique valid counts', () => {
  const bars=Array.from({length:80},(_,i)=>({time:1700000000000+i*60000,open:115,high:120,low:112,close:115,volume:1000}));
  bars[10]={...bars[10],low:100}; bars[20]={...bars[20],high:110};
  bars[30]={...bars[30],low:104}; bars[40]={...bars[40],high:125};
  bars[50]={...bars[50],low:116}; bars[60]={...bars[60],high:132};
  const points=[100,110,104,125,116,132].map((price,i)=>({index:[10,20,30,40,50,60][i],price,type:['L','H','L','H','L','H'][i]}));
  const audit=engine.auditSequences([{points,depth:2},{points,depth:3},{points,depth:5},{points,depth:8}],bars);
  assert.equal(audit.sequences,4);
  assert.equal(audit.uniqueSequences,1);
  assert.equal(audit.crossDepthDuplicateOccurrences,3);
  assert.equal(audit.fullyValid,4);
  assert.equal(audit.uniqueFullyValid,1);
  assert.equal(audit.uniqueGradeA+audit.uniqueGradeB+audit.uniqueGradeC,1);
});


test('live and historical audit use the same Wave 3 shortest-wave tolerance', () => {
  const bars=Array.from({length:80},(_,i)=>({time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000}));
  const points=[150,130,138,128.00000000005,129,119].map((price,i)=>({price,index:10+i*10,type:['H','L','H','L','H','L'][i]}));
  const live=engine.evaluateCandidate(points,'bearish',bars,3);
  const audit=engine.auditSequences([{points,depth:3}],bars);
  assert.ok(live,'live engine should accept a Wave 3 difference within its 1e-10 tolerance');
  assert.equal(live.rules.wave3NotShortest,true);
  assert.equal(audit.ruleChecks.wave3NotShortest.failed,0,'historical rule counter should use the same tolerance');
  assert.equal(audit.fullyValid,1);
});

test('Wave 4 overlap diagnostics are directionally symmetric for mirrored OHLC paths', () => {
  const makeBars = () => {
    const bars=Array.from({length:80},(_,i)=>({time:1700000000000+i*60000,open:115,high:120,low:112,close:115,volume:1000}));
    bars[10]={...bars[10],low:100}; bars[20]={...bars[20],high:110};
    bars[30]={...bars[30],low:104}; bars[40]={...bars[40],high:125};
    bars[50]={...bars[50],low:116}; bars[60]={...bars[60],high:132};
    bars[45]={...bars[45],low:109.5};
    return bars;
  };
  const bullishBars=makeBars();
  const bullishPoints=[100,110,104,125,116,132].map((price,i)=>({price,index:[10,20,30,40,50,60][i],type:['L','H','L','H','L','H'][i]}));
  const mirror=price=>250-price;
  const bearishBars=bullishBars.map(b=>({time:b.time,open:mirror(b.open),high:mirror(b.low),low:mirror(b.high),close:mirror(b.close),volume:b.volume}));
  const bearishPoints=bullishPoints.map(p=>({price:mirror(p.price),index:p.index,type:p.type==='H'?'L':'H'}));
  const bullish=engine.auditSequences([{points:bullishPoints,depth:3}],bullishBars);
  const bearish=engine.auditSequences([{points:bearishPoints,depth:3}],bearishBars);
  assert.equal(bullish.wave4Overlap.bullish.count,1);
  assert.equal(bearish.wave4Overlap.bearish.count,1);
  assert.ok(Math.abs(bullish.wave4Overlap.bullish.examples[0].overlapAmount-bearish.wave4Overlap.bearish.examples[0].overlapAmount)<1e-9);
  assert.ok(Math.abs(bullish.wave4Overlap.bullish.examples[0].overlapPct-bearish.wave4Overlap.bearish.examples[0].overlapPct)<1e-9);
  assert.equal(engine.evaluateCandidate(bullishPoints,'bullish',bullishBars,3),null);
  assert.equal(engine.evaluateCandidate(bearishPoints,'bearish',bearishBars,3),null);
});


test('Wave 4 isolated audit excludes overlaps that live engine rejects for minimum Wave 5 extension', () => {
  const bars=Array.from({length:80},(_,i)=>({time:1700000000000+i*60000,open:150,high:151,low:149,close:150,volume:1000}));
  const prices=[300,130,200,100,131,99];
  const types=['H','L','H','L','H','L'];
  const indices=[10,20,30,40,50,60];
  const points=prices.map((price,i)=>({price,index:indices[i],type:types[i]}));
  points.forEach((point,i)=>{
    const price=point.price;
    bars[point.index]=types[i]==='H'
      ? {...bars[point.index],open:price-0.5,close:price-0.5,high:price,low:price-1}
      : {...bars[point.index],open:price+0.5,close:price+0.5,high:price+1,low:price};
  });
  bars[45]={...bars[45],high:132};
  const audit=engine.auditSequences([{points,depth:3}],bars);
  const live=engine.evaluateCandidate(points,'bearish',bars,3);
  assert.equal(audit.wave4Isolated.bearish.failed,0,'isolated audit excludes the sequence below the live Wave 5 minimum');
  assert.equal(audit.wave4Overlap.bearish.count,0);
  assert.equal(live,null,'live engine rejects this sequence because Wave 5 extension is below 0.236 of Wave 1');
  assert.equal(audit.fullyValid,0);
});
