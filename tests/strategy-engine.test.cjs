const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
global.document = {addEventListener(){},getElementById(){return null;}};
require('../wave-engine.js');
require('../harmonic-engine.js');
require('../strategy-engine.js');
const strategies = global.window.WavePilotStrategies;

function flatBars(count=260) {
  return Array.from({length:count},(_,i)=>({
    time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000
  }));
}

function waveFixture(direction='bullish', extra={}) {
  const bullish=direction==='bullish';
  return {
    candidate:{
      direction,fresh:true,fibQuality:{grade:'A'},qualityScore:84,
      points:[
        {index:20,price:bullish?90:110},
        {index:35,price:bullish?110:90},
        {index:50,price:bullish?100:100},
        {index:70,price:bullish?120:80},
        {index:90,price:bullish?112:88},
        {index:110,price:bullish?125:75}
      ],
      ...extra
    },
    correction:{status:'candidate',pattern:'zigzag',note:'ABC zigzag candidate.'},
    fibonacciTargets:{
      wave3ExtensionFromWave2:[{ratio:1.618,price:120}],
      wave4RetracementFromWave3:[{ratio:0.382,price:118}],
      wave5ProjectionFromWave4:[{ratio:1,price:130}]
    }
  };
}

test('selector returns WAIT when neither Elliott nor Harmonic confirms a setup', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.equal(report.selector.decision,'WAIT');
  assert.equal(report.selector.selected,null);
  assert.equal(report.directionalEvidence.bullish,0);
  assert.equal(report.directionalEvidence.bearish,0);
  assert.equal(report.counts.total,0);
});

test('zero confirmed methods reports a clear no-trade reason', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.equal(report.counts.total,0);
  assert.equal(report.selector.decision,'WAIT');
  assert.match(report.selector.reason,/Neither Elliott Wave nor Harmonic Pattern/);
});

test('diagnostics expose exactly the two supported analysis methods', () => {
  const report=strategies.analyze(flatBars(),null);
  assert.deepEqual(report.strategyDiagnostics.map(x=>x.id),['elliott-wave','harmonic']);
  assert.ok(report.strategyDiagnostics.every(x=>typeof x.status==='string'&&typeof x.reason==='string'));
  assert.equal(report.strategyDiagnostics.find(x=>x.id==='elliott-wave').status,'NO SETUP');
  assert.equal(report.strategyDiagnostics.find(x=>x.id==='harmonic').status,'NO SETUP');
  assert.equal('smc' in report,false);
});

test('selector accepts the documented minimum of 100 valid closed candles', () => {
  assert.doesNotThrow(()=>strategies.analyze(flatBars(100),null));
  assert.throws(()=>strategies.analyze(flatBars(99),null),/At least 100 closed candles/);
});

test('selector exposes only Elliott and Harmonic evidence families', () => {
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

test('Elliott confirmation is one independent family and retains higher-timeframe diagnostics', () => {
  const wave=waveFixture('bullish',{
    higherTimeframe:{trend:'bearish',aligned:false,conflict:true}
  });
  const report=strategies.analyze(flatBars(),wave);
  const item=report.strategies.find(x=>x.id==='elliott-wave');
  assert.ok(item,'a valid Grade A Elliott plan should be eligible');
  assert.equal(item.score,84);
  assert.equal(report.selector.decision,'BUY');
  assert.equal(report.waveDiagnostics.higherTimeframe.trend,'bearish');
  assert.equal(report.waveDiagnostics.correction.pattern,'zigzag');
  assert.equal(report.waveDiagnostics.fibonacciTargets.wave3ExtensionFromWave2[0].ratio,1.618);
  assert.deepEqual(report.directionalEvidence.bullishFamilies,['elliott-wave']);
});

test('aligned higher-timeframe context is retained without creating another strategy family', () => {
  const wave=waveFixture('bearish',{
    fibQuality:{grade:'B'},
    higherTimeframe:{trend:'bearish',aligned:true,conflict:false}
  });
  const report=strategies.analyze(flatBars(),wave);
  const item=report.strategies.find(x=>x.id==='elliott-wave');
  assert.ok(item,'a valid Grade B Elliott plan should be eligible');
  assert.equal(item.score,84);
  assert.equal(report.strategyDiagnostics.length,2);
  assert.equal(report.waveDiagnostics.higherTimeframe.aligned,true);
  assert.deepEqual(report.directionalEvidence.bearishFamilies,['elliott-wave']);
});

test('stale or Grade C Elliott candidates do not enter the selector', () => {
  const stale=waveFixture('bullish');
  stale.candidate.fresh=false;
  const gradeC=waveFixture('bullish');
  gradeC.candidate.fibQuality.grade='C';
  assert.equal(strategies.analyze(flatBars(),stale).strategies.some(x=>x.id==='elliott-wave'),false);
  assert.equal(strategies.analyze(flatBars(),gradeC).strategies.some(x=>x.id==='elliott-wave'),false);
});

test('legacy SMC and liquidity-sweep modules are not invoked or exposed as strategies', () => {
  global.window.WavePilotSMC={analyze(){throw new Error('Legacy SMC must not run.');}};
  const report=strategies.analyze(flatBars(),null);
  assert.deepEqual(report.strategyDiagnostics.map(x=>x.id),['elliott-wave','harmonic']);
  assert.equal(report.strategies.some(x=>/smc|liquidity/i.test(x.id)),false);
  delete global.window.WavePilotSMC;
});

test('confirmed Harmonic pattern requires valid entry, stop and three targets',()=>{
  const harmonic=global.window.WavePilotHarmonic;
  const original=harmonic.analyze;
  harmonic.analyze=()=>({status:'CONFIRMED REVERSAL',best:{
    pattern:'Gartley',direction:'bullish',score:91,entry:101,stop:98,
    targets:{target1:104,target2:107,target3:110},
    ratios:{bOfXA:.618,cOfAB:.5,dOfXA:.786,cdOfBC:1.3},
    potentialReversalZone:{price:100},note:'Confirmed test fixture.'
  }});
  try{
    const report=strategies.analyze(flatBars(),null);
    assert.ok(report.strategies.some(x=>x.id==='harmonic'&&x.direction==='bullish'));
    assert.deepEqual(report.directionalEvidence.bullishFamilies,['harmonic']);
    assert.equal(report.strategyDiagnostics.find(x=>x.id==='harmonic').status,'CONFIRMED');
    assert.equal(report.selector.decision,'BUY');
  }finally{harmonic.analyze=original;}
});
