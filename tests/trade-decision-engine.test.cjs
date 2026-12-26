const test=require('node:test');
const assert=require('node:assert/strict');
global.window={};
require('../trade-decision-engine.js');
const engine=global.window.WavePilotTradeDecision;
const baseTime=1700000000000;
function bars(overrides=[]){
  const out=Array.from({length:20},(_,i)=>({time:baseTime+i*60000,open:100,high:101,low:99,close:100}));
  for(const [i,v] of overrides)out[i]={...out[i],...v};
  return out;
}
function trade(extra={}){return {id:'t1',symbol:'BTCUSDT',timeframe:'1m',direction:'bullish',entry:100,stop:95,tp1:105,tp2:110,tp3:115,createdAt:new Date(baseTime).toISOString(),...extra};}
test('holds a valid position when no stop or target is touched',()=>{
 const r=engine.analyze(trade(),bars(),100);
 assert.equal(r.decision,'HOLD');assert.equal(r.code,'SETUP_INTACT');
});
test('recommends close when stop is touched after entry',()=>{
 const r=engine.analyze(trade(),bars([[19,{low:94}]]),96);
 assert.equal(r.decision,'CLOSE');assert.equal(r.code,'STOP_TOUCHED');
});
test('uses conservative stop priority when stop and target are in the same candle',()=>{
 const r=engine.analyze(trade(),bars([[19,{low:94,high:106}]]),100);
 assert.equal(r.decision,'CLOSE');assert.equal(r.code,'STOP_TOUCHED');
});
test('recommends partial close at TP1 and records milestone to prevent repeat alert',()=>{
 const r=engine.analyze(trade(),bars([[19,{high:106}]]),104);
 assert.equal(r.decision,'PARTIAL CLOSE');assert.equal(r.code,'TP1_REACHED');assert.equal(r.milestones.tp1,true);
 const again=engine.analyze(trade({decisionMilestones:r.milestones}),bars([[19,{high:106}]]),104);
 assert.equal(again.decision,'HOLD');
});
test('recommends partial close at TP2 and full close at TP3',()=>{
 const r2=engine.analyze(trade({decisionMilestones:{tp1:true}}),bars([[19,{high:111}]]),110);
 assert.equal(r2.code,'TP2_REACHED');
 const r3=engine.analyze(trade(),bars([[19,{high:116}]]),115);
 assert.equal(r3.decision,'CLOSE');assert.equal(r3.code,'TP3_REACHED');
});
test('supports bearish positions and stop direction',()=>{
 const r=engine.analyze(trade({direction:'bearish',entry:100,stop:105,tp1:95,tp2:90,tp3:85}),bars([[19,{high:106}]]),104);
 assert.equal(r.code,'STOP_TOUCHED');
});
test('protects a position when price approaches stop within 0.25 ATR',()=>{
 const r=engine.analyze(trade(),bars(),95.2);
 assert.equal(r.decision,'PROTECT');assert.equal(r.code,'NEAR_STOP');
});
test('waits on invalid levels, malformed data and missing entry time',()=>{
 assert.equal(engine.analyze(trade({tp2:104}),bars(),100).decision,'WAIT');
 assert.equal(engine.analyze(trade(),bars(),0).decision,'WAIT');
 assert.equal(engine.analyze(trade({createdAt:null}),bars(),100).decision,'WAIT');
});
test('waits when actual fill price makes the original stop and target plan invalid',()=>{
 const r=engine.analyze(trade({actualEntry:106}),bars(),106);
 assert.equal(r.decision,'WAIT');assert.equal(r.code,'DATA_UNAVAILABLE');
 assert.match(r.reason,/Actual fill price is outside/);
});
test('ignores candles that occurred before the recorded entry time',()=>{
 const later=new Date(baseTime+19*60000).toISOString();
 const r=engine.analyze(trade({createdAt:later}),bars([[18,{low:90}]]),100);
 assert.equal(r.decision,'HOLD');
});
