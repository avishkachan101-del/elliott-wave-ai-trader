const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../strategy-backtest-engine.js');
const {simulate}=global.window.WavePilotStrategyBacktest;

function bars(count=225){
  return Array.from({length:count},(_,i)=>({
    time:1700000000000+i*60000,open:100,high:101,low:99,close:100,volume:1000
  }));
}
function bullishReport(){
  return {selector:{decision:'BUY',selected:{direction:'bullish',id:'elliott-wave',label:'Elliott Wave'},
    entry:100,stop:98.5,target1:101.5,target2:103,target3:104.5,
    agreement:2,agreementFamilies:['elliott-wave','harmonic']}};
}

test('walk-forward simulation enters on the candle after a closed-candle decision',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:105,low:99,close:104};
  const seen=[];
  const result=simulate(data,0.1,{analyze:(sample,index)=>{seen.push({length:sample.length,index});return index===220?bullishReport():{selector:{decision:'WAIT'}};}});
  assert.equal(seen[0].length,221);
  assert.equal(seen[0].index,220);
  assert.equal(result.trades.length,1);
  assert.equal(result.trades[0].entryTime,data[221].time);
  assert.equal(result.trades[0].result,'tp3');
  assert.equal(result.trades[0].grossR,3);
  assert.ok(result.trades[0].netR<3);
});

test('same-candle stop and TP3 collision is counted as a stop loss',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:105,low:98,close:102};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?bullishReport():{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,1);
  assert.equal(result.trades[0].result,'sl');
  assert.equal(result.trades[0].grossR,-1);
});

test('bullish stop gap exits at the adverse candle open, not the stop price',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:101,low:99,close:100};
  data[222]={...data[222],open:97,high:99,low:96,close:98};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?bullishReport():{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,1);
  assert.equal(result.trades[0].result,'sl');
  assert.equal(result.trades[0].exit,97);
  assert.ok(result.trades[0].grossR<-1);
});

test('bearish stop gap exits at the adverse candle open, not the stop price',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:101,low:99,close:100};
  data[222]={...data[222],open:103,high:104,low:101,close:102};
  const report={selector:{decision:'SELL',selected:{direction:'bearish',id:'elliott-wave',label:'Elliott Wave'},
    entry:100,stop:101.5,target1:98.5,target2:97,target3:95.5,agreement:2,agreementFamilies:['elliott-wave','harmonic']}};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?report:{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,1);
  assert.equal(result.trades[0].result,'sl');
  assert.equal(result.trades[0].exit,103);
  assert.ok(result.trades[0].grossR<-1);
});

test('stop hit without an adverse opening gap still exits at the stop price',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:101,low:98,close:99};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?bullishReport():{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,1);
  assert.equal(result.trades[0].exit,98.5);
  assert.equal(result.trades[0].grossR,-1);
});

test('open positions at the end of the sample are excluded',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:101,low:99,close:100};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?bullishReport():{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,0);
});

test('backtest rejects duplicate timestamps and invalid candle geometry',()=>{
  const duplicate=bars();duplicate[221].time=duplicate[220].time;
  assert.throws(()=>simulate(duplicate),/strictly chronological/);
  const invalid=bars();invalid[221].high=90;
  assert.throws(()=>simulate(invalid),/geometry/);
});

test('backtest does not use candles beyond the signal point to make a decision',()=>{
  const data=bars(230),lengths=[];
  simulate(data,0,{analyze:(sample,index)=>{lengths.push(sample.length);assert.equal(sample.length,index+1);return {selector:{decision:'WAIT'}};}});
  assert.ok(lengths.every((length,i)=>length===221+i));
});


test('out-of-sample range uses prior candles only as warm-up and never trades past its end',()=>{
  const data=bars(240),seen=[];
  data[226]={...data[226],open:100,high:105,low:99,close:104};
  const result=simulate(data,0,{startIndex:225,endIndex:230,analyze:(sample,index)=>{seen.push(index);return index===225?bullishReport():{selector:{decision:'WAIT'}};}});
  assert.equal(seen[0],225);
  assert.ok(seen.every(index=>index>=225&&index<230));
  assert.equal(result.evaluationStartIndex,225);
  assert.equal(result.evaluationEndIndex,230);
  assert.equal(result.trades.length,1);
  assert.ok(result.trades[0].exitTime<=data[230].time);
});

test('profit factor is calculated from net winning and losing R after fees',()=>{
  const data=bars();
  data[221]={...data[221],open:100,high:105,low:99,close:104};
  data[223]={...data[223],open:100,high:101,low:98,close:99};
  const result=simulate(data,0.1,{analyze:(sample,index)=>((index===220||index===222)?bullishReport():{selector:{decision:'WAIT'}})});
  assert.equal(result.trades.length,2);
  assert.ok(result.metrics.profitFactor>0);
  assert.equal(result.metrics.profitFactor,
    result.trades.filter(x=>x.netR>0).reduce((s,x)=>s+x.netR,0)/
    Math.abs(result.trades.filter(x=>x.netR<0).reduce((s,x)=>s+x.netR,0)));
});

test('out-of-sample range rejects a start index without 220 warm-up candles',()=>{
  assert.throws(()=>simulate(bars(),0,{startIndex:100,endIndex:224}),/Invalid backtest evaluation range/);
});


test('Harmonic backtest uses the selector-provided XABCD target levels',()=>{
  const data=bars();
  data[221]={...data[221],open:101,high:128,low:100.5,close:127};
  const harmonicReport={selector:{
    decision:'BUY',
    selected:{direction:'bullish',id:'harmonic',label:'Harmonic Gartley'},
    entry:100,stop:95,target1:108,target2:115,target3:127,
    agreement:1,agreementFamilies:['harmonic']
  }};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?harmonicReport:{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,1);
  const trade=result.trades[0];
  assert.equal(trade.plannedEntry,100);
  assert.equal(trade.entry,101);
  assert.equal(trade.target1,108);
  assert.equal(trade.target2,115);
  assert.equal(trade.target3,127);
  assert.ok(Math.abs(trade.grossR-(26/6))<1e-10);
});

test('backtest skips a next-candle gap beyond the selector first target',()=>{
  const data=bars();
  data[221]={...data[221],open:102,high:110,low:101,close:108};
  const harmonicReport={selector:{
    decision:'BUY',
    selected:{direction:'bullish',id:'harmonic',label:'Harmonic Gartley'},
    entry:100,stop:95,target1:101.5,target2:105,target3:110,
    agreement:1,agreementFamilies:['harmonic']
  }};
  const result=simulate(data,0,{analyze:(sample,index)=>index===220?harmonicReport:{selector:{decision:'WAIT'}}});
  assert.equal(result.trades.length,0);
});
