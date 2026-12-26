const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
global.document = {addEventListener(){},getElementById(){return null;}};
require('../smc-engine.js');
require('../harmonic-engine.js');
require('../strategy-engine.js');
const strategies = global.window.WavePilotStrategies;

function flatBars(count=260) {
  return Array.from({length:count},(_,i)=>({
    time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000
  }));
}

test('unified selector returns WAIT when no independent strategy has a setup', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.equal(report.selector.decision,'WAIT');
  assert.equal(report.selector.selected,null);
  assert.equal(report.directionalEvidence.bullish,0);
  assert.equal(report.directionalEvidence.bearish,0);
  assert.equal(report.smc.candidate,null);
});

test('zero triggered strategies reports no setup rather than a directional tie', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.equal(report.counts.total,0);
  assert.equal(report.selector.decision,'WAIT');
  assert.match(report.selector.reason,/No strategy triggered/);
  assert.doesNotMatch(report.selector.reason,/tied/);
});

test('strategy diagnostics report every strategy even when no setup triggers', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.deepEqual(report.strategyDiagnostics.map(x=>x.id),[
    'ema-trend','donchian','mean-reversion','vwap-pullback',
    'liquidity-sweep','macd-momentum','smc','harmonic','elliott-wave'
  ]);
  assert.ok(report.strategyDiagnostics.every(x=>typeof x.status==='string'&&typeof x.reason==='string'));
  assert.equal(report.strategyDiagnostics.find(x=>x.id==='smc').status,'NO SETUP');
  assert.equal(report.strategyDiagnostics.find(x=>x.id==='elliott-wave').status,'NO SETUP');
});

test('unified selector requires at least 220 valid closed candles', () => {
  assert.throws(()=>strategies.analyze(flatBars(100)),/220 closed candles/);
});

test('selector exposes independent evidence families rather than raw indicator count', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.deepEqual(report.directionalEvidence.bullishFamilies,[]);
  assert.deepEqual(report.directionalEvidence.bearishFamilies,[]);
  assert.deepEqual(report.selector.agreementFamilies,[]);
});

test('selector rejects malformed OHLC candles instead of scoring corrupt data', () => {
  const bars=flatBars();
  bars[240]={...bars[240],high:90};
  assert.throws(()=>strategies.analyze(bars,null),/Invalid OHLCV candle/);
});

test('selector rejects duplicate or out-of-order candle timestamps', () => {
  const bars=flatBars();
  bars[240]={...bars[240],time:bars[239].time};
  assert.throws(()=>strategies.analyze(bars,null),/strictly chronological/);
});

test('Elliott evidence uses higher-timeframe context as a weight, not a separate family', () => {
  const wave={candidate:{direction:'bullish',fresh:true,fibQuality:{grade:'A'},qualityScore:84,
    higherTimeframe:{trend:'bearish',aligned:false,conflict:true}},
    correction:{status:'candidate',pattern:'zigzag',note:'ABC zigzag candidate.'},
    fibonacciTargets:{wave3ExtensionFromWave2:[{ratio:1.618,price:120}],wave4RetracementFromWave3:[{ratio:0.382,price:118}],wave5ProjectionFromWave4:[{ratio:1,price:130}]}};
  const report=strategies.analyze(flatBars(),wave);
  const item=report.strategies.find(x=>x.id==='elliott-wave');
  assert.equal(item.score,1);
  assert.match(item.reason,/Higher timeframe conflicts/);
  assert.equal(report.waveDiagnostics.correction.pattern,'zigzag');
  assert.equal(report.waveDiagnostics.fibonacciTargets.wave3[0].ratio,1.618);
  assert.ok(report.directionalEvidence.bullishFamilies.includes('wave'));
});

test('aligned higher-timeframe Elliott structure receives a modest weight increase', () => {
  const wave={candidate:{direction:'bearish',fresh:true,fibQuality:{grade:'B'},
    higherTimeframe:{trend:'bearish',aligned:true,conflict:false}}};
  const report=strategies.analyze(flatBars(),wave);
  const item=report.strategies.find(x=>x.id==='elliott-wave');
  assert.equal(item.score,3);
  assert.match(item.reason,/Higher timeframe aligns/);
});

test('stale or Grade C Elliott candidates do not enter the unified selector', () => {
  const stale={candidate:{direction:'bullish',fresh:false,fibQuality:{grade:'A'}}};
  const gradeC={candidate:{direction:'bullish',fresh:true,fibQuality:{grade:'C'}}};
  assert.equal(strategies.analyze(flatBars(),stale).strategies.some(x=>x.id==='elliott-wave'),false);
  assert.equal(strategies.analyze(flatBars(),gradeC).strategies.some(x=>x.id==='elliott-wave'),false);
});

test('SMC and legacy liquidity sweep from the same candle count as one structure family', () => {
  const bars=flatBars();
  let previousClose=100;
  for(let i=235;i<259;i++){
    const close=100-(i-235)*0.4;
    bars[i]={time:bars[i].time,open:previousClose,high:previousClose+0.1,low:close-0.2,close,volume:1000};
    previousClose=close;
  }
  bars[259]={time:bars[259].time,open:previousClose,high:previousClose+0.6,low:previousClose-1.3,close:previousClose+0.2,volume:1000};
  const original=global.window.WavePilotSMC.analyze;
  global.window.WavePilotSMC.analyze=()=>({
    candidate:{direction:'bullish',score:4,liquiditySweep:true,reasons:['Sell-side sweep and reclaim.'],zone:'DISCOUNT'},
    signals:[{id:'sell-side-liquidity-sweep',direction:'bullish',weight:2,detail:'Sell-side sweep.'}],
    structure:'BULLISH',bos:null,choch:null,zone:'DISCOUNT',
    liquidity:{sweptSellSide:true,sweptBuySide:false}
  });
  try{
    const report=strategies.analyze(bars,null);
    assert.ok(report.strategies.some(x=>x.id==='liquidity-sweep'&&x.direction==='bullish'));
    assert.ok(report.strategies.some(x=>x.id==='smc'&&x.direction==='bullish'));
    assert.deepEqual(report.directionalEvidence.bullishFamilies,['structure']);
    assert.equal(report.directionalEvidence.bullish,3);
    assert.equal(report.selector.agreement,1);
  }finally{
    global.window.WavePilotSMC.analyze=original;
  }
});

test('confirmed harmonic pattern is exposed as an independent strategy family',()=>{
  const harmonic=global.window.WavePilotHarmonic;
  const original=harmonic.analyze;
  harmonic.analyze=()=>({status:'CONFIRMED REVERSAL',best:{pattern:'Gartley',direction:'bullish',score:91}});
  try{
    const report=strategies.analyze(flatBars(),null);
    assert.ok(report.strategies.some(x=>x.id==='harmonic'&&x.direction==='bullish'));
    assert.ok(report.directionalEvidence.bullishFamilies.includes('harmonic'));
    assert.equal(report.strategyDiagnostics.find(x=>x.id==='harmonic').status,'TRIGGERED');
  }finally{harmonic.analyze=original;}
});
