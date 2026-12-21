/* WavePilot AI - transparent Elliott Wave rule-checking prototype.
   Conservative pivot scanner; heuristics are not a trained AI or validated trading system. */
(function(){
  function validBars(bars){
    return Array.isArray(bars)&&bars.length>=80&&bars.every(b=>
      b&&Number.isFinite(b.open)&&Number.isFinite(b.high)&&Number.isFinite(b.low)&&Number.isFinite(b.close)&&
      b.high>=b.low&&b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)
    );
  }
  // A pivot is confirmed only after the configured number of candles on its right have closed.
  // Outside bars that qualify as both a high and a low are skipped because OHLC cannot reveal their intrabar order.
  function pivots(bars,depth=3){
    const out=[];
    for(let i=depth;i<bars.length-depth;i++){
      let high=true,low=true;
      for(let j=i-depth;j<=i+depth;j++){
        if(j===i)continue;
        if(bars[j].high>=bars[i].high)high=false;
        if(bars[j].low<=bars[i].low)low=false;
        if(!high&&!low)break;
      }
      if(high===low)continue;
      out.push({index:i,price:high?bars[i].high:bars[i].low,type:high?'H':'L',time:bars[i].time});
    }
    const clean=[];
    for(const p of out){
      const last=clean[clean.length-1];
      if(!last){clean.push(p);continue;}
      if(last.type===p.type){
        if((p.type==='H'&&p.price>last.price)||(p.type==='L'&&p.price<last.price))clean[clean.length-1]=p;
        continue;
      }
      // Ignore immediately adjacent pivots to reduce candle-noise sequences.
      if(p.index-last.index<2)continue;
      clean.push(p);
    }
    return clean;
  }
  function inspect(points,direction){
    if(!Array.isArray(points)||points.length!==6)return null;
    if(points.some((p,i)=>!Number.isFinite(p.price)||!Number.isInteger(p.index)||(i>0&&p.index<=points[i-1].index)))return null;
    const types=direction==='bullish'?['L','H','L','H','L','H']:['H','L','H','L','H','L'];
    if(points.some((p,i)=>p.type!==types[i]))return null;
    const [p0,p1,p2,p3,p4,p5]=points.map(p=>p.price);
    const directional=direction==='bullish'
      ? p1>p0&&p2<p1&&p2>p0&&p3>p1&&p4<p3&&p4>p1&&p5>p3
      : p1<p0&&p2>p1&&p2<p0&&p3<p1&&p4>p3&&p4<p1&&p5<p3;
    if(!directional)return null;
    const w1=Math.abs(p1-p0),w2=Math.abs(p2-p1),w3=Math.abs(p3-p2),w4=Math.abs(p4-p3),w5=Math.abs(p5-p4);
    if(!w1||!w2||!w3||!w4||!w5)return null;
    const retrace2=w2/w1,retrace4=w4/w3,wave3NotShortest=w3>=Math.min(w1,w5);
    // Wave 4 must stay outside Wave 1 price territory: above Wave 1 high in a bull impulse, below Wave 1 low in a bear impulse.
    const noWave4Overlap=direction==='bullish'?p4>p1:p4<p1;
    const wave5ExtendsWave3=direction==='bullish'?p5>p3:p5<p3;
    const rules={wave2WithinStart:retrace2<1,wave3NotShortest,noWave4Overlap,wave5ExtendsWave3};
    if(Object.values(rules).filter(Boolean).length!==4)return null;
    const fib={wave2Retracement:retrace2,wave3Extension:w3/w1,wave4Retracement:retrace4};
    // Preference bands are heuristic guidelines, not Elliott Wave rules.
    const fibChecks={
      wave2Preferred:retrace2>=0.382&&retrace2<=0.786,
      wave3Preferred:(w3/w1)>=1.618&&(w3/w1)<=2.618,
      wave4Preferred:retrace4>=0.236&&retrace4<=0.5
    };
    const fibPassed=Object.values(fibChecks).filter(Boolean).length;
    const fibQuality={grade:fibPassed===3?'A':fibPassed===2?'B':'C',passed:fibPassed,total:3,checks:fibChecks};
    return {direction,points,waves:{w1,w2,w3,w4,w5},fib,fibQuality,rules,structuralChecksPassed:4,structuralChecksTotal:4};
  }
  // Shared trade-plan builder used by live signals and historical backtests.
  // Keeps grade filtering, invalidation, ATR buffer and stop calculations identical.
  function buildTradePlan(bars,candidate){
    if(!candidate||!Array.isArray(bars)||bars.length<20)return null;
    const grade=candidate.fibQuality?.grade||'C';
    if(!['A','B'].includes(grade))return {valid:false,reasonType:'filter',reason:'Signal Filter blocked this setup: Fibonacci grade '+grade+' ('+(candidate.fibQuality?.passed??0)+'/3). Only Grade A or B candidates can receive an entry plan.',currentPrice:bars[bars.length-1].close,invalidation:candidate.points?.[5]?.price??null};
    const p=candidate.points,entry=bars[bars.length-1].close,bullish=candidate.direction==='bullish';
    const recent=bars.slice(-15);let tr=0;
    for(let i=1;i<recent.length;i++){const b=recent[i],prev=recent[i-1].close;tr+=Math.max(b.high-b.low,Math.abs(b.high-prev),Math.abs(b.low-prev));}
    const atr=tr/Math.max(1,recent.length-1),buffer=Math.max(atr*0.5,entry*0.001);
    const invalidation=p[5].price;
    if((bullish&&entry<=invalidation)||(!bullish&&entry>=invalidation))return {valid:false,reasonType:'invalidation',reason:'Current price has crossed the Wave 5 invalidation level. This wave count is no longer valid for an entry; wait for a fresh structure.',currentPrice:entry,invalidation,direction:candidate.direction};
    const stop=bullish?invalidation-buffer:invalidation+buffer,risk=Math.abs(entry-stop);
    if(!(risk>0&&Number.isFinite(risk)))return null;
    const sign=bullish?1:-1,limitEntry=entry-sign*atr*0.5,limitValid=bullish?limitEntry>stop:limitEntry<stop;
    const limitRisk=limitValid?Math.abs(limitEntry-stop):null;
    return {valid:true,direction:candidate.direction,entry,stop,invalidation,
      tp1:entry+sign*risk,tp2:entry+sign*risk*2,tp3:entry+sign*risk*3,
      limitEntry:limitValid?limitEntry:null,limitStop:limitValid?stop:null,
      limitTp1:limitValid?limitEntry+sign*limitRisk:null,
      limitTp2:limitValid?limitEntry+sign*limitRisk*2:null,
      limitTp3:limitValid?limitEntry+sign*limitRisk*3:null,
      riskDistance:risk,atr,rr1:'1:1',rr2:'1:2',rr3:'1:3',
      note:'Market reference uses the latest candle closing price. The optional limit idea is placed 0.5 ATR toward a pullback and must remain beyond the Wave 5 stop. Targets use 1R, 2R and 3R multiples.'};
  }
  // Count structural rule outcomes independently across alternating six-pivot sequences.
  // Descriptive diagnostics only; these are not predictive accuracy measurements.
  // Independent rule audit plus an isolated Wave 4 test.
  // The isolated test only evaluates Wave 4 after Wave 2, Wave 3 and Wave 5 checks pass.
  function diagnose(swings){
    const ruleKeys=['wave2WithinStart','wave3NotShortest','noWave4Overlap','wave5ExtendsWave3'];
    const blankChecks=()=>Object.fromEntries(ruleKeys.map(k=>[k,{passed:0,failed:0}]));
    const report={
      sequences:0,bullishSequences:0,bearishSequences:0,fullyValid:0,gradeA:0,gradeB:0,gradeC:0,
      ruleChecks:blankChecks(),
      directionRuleChecks:{bullish:blankChecks(),bearish:blankChecks()},
      wave4Isolated:{bullish:{passed:0,failed:0},bearish:{passed:0,failed:0}},
      wave4Overlap:{
        bullish:{count:0,sumPct:0,maxPct:0,examples:[]},
        bearish:{count:0,sumPct:0,maxPct:0,examples:[]}
      }
    };
    for(let i=Math.max(0,swings.length-30);i<=swings.length-6;i++){
      const pts=swings.slice(i,i+6);
      if(pts.length!==6)continue;
      for(const direction of ['bullish','bearish']){
        const expected=direction==='bullish'?['L','H','L','H','L','H']:['H','L','H','L','H','L'];
        if(pts.some((p,j)=>p.type!==expected[j]))continue;
        const [p0,p1,p2,p3,p4,p5]=pts.map(p=>p.price);
        const impulseShape=direction==='bullish'
          ?p1>p0&&p2<p1&&p3>p1&&p4<p3
          :p1<p0&&p2>p1&&p3<p1&&p4>p3;
        if(!impulseShape)continue;
        const w1=Math.abs(p1-p0),w2=Math.abs(p2-p1),w3=Math.abs(p3-p2),w4=Math.abs(p4-p3),w5=Math.abs(p5-p4);
        if(![w1,w2,w3,w4,w5].every(x=>Number.isFinite(x)&&x>0))continue;
        const rules={
          wave2WithinStart:direction==='bullish'?p2>p0:p2<p0,
          wave3NotShortest:w3>=Math.min(w1,w5),
          noWave4Overlap:direction==='bullish'?p4>p1:p4<p1,
          wave5ExtendsWave3:direction==='bullish'?p5>p3:p5<p3
        };
        report.sequences++;
        if(direction==='bullish')report.bullishSequences++;else report.bearishSequences++;
        for(const [key,passed] of Object.entries(rules)){
          const outcome=passed?'passed':'failed';
          report.ruleChecks[key][outcome]++;
          report.directionRuleChecks[direction][key][outcome]++;
        }
        // Isolate Wave 4: exclude sequences that already fail another core impulse rule.
        const eligibleForWave4=rules.wave2WithinStart&&rules.wave3NotShortest&&rules.wave5ExtendsWave3;
        if(eligibleForWave4){
          const isolated=report.wave4Isolated[direction];
          if(rules.noWave4Overlap) isolated.passed++;
          else {
            isolated.failed++;
            const amount=direction==='bullish'?p1-p4:p4-p1;
            const pct=amount/w1*100;
            const bucket=report.wave4Overlap[direction];
            bucket.count++;
            bucket.sumPct+=pct;
            bucket.maxPct=Math.max(bucket.maxPct,pct);
            const example={
              pivotIndices:pts.map(p=>p.index),
              wave1Start:p0,wave1End:p1,wave4Price:p4,
              overlapAmount:amount,overlapPct:pct
            };
            const key=example.pivotIndices.join('-');
            if(!bucket.examples.some(x=>x.pivotIndices.join('-')===key)){
              bucket.examples.push(example);
              bucket.examples.sort((a,b)=>b.overlapPct-a.overlapPct);
              bucket.examples=bucket.examples.slice(0,3);
            }
          }
        }
        if(Object.values(rules).every(Boolean)){
          report.fullyValid++;
          const fib=[w2/w1>=.382&&w2/w1<=.786,w3/w1>=1.618&&w3/w1<=2.618,w4/w3>=.236&&w4/w3<=.5].filter(Boolean).length;
          if(fib===3)report.gradeA++;else if(fib===2)report.gradeB++;else report.gradeC++;
        }
      }
    }
    return report;
  }
  function findABC(swings,impulse){
    const after=swings.filter(p=>p.index>impulse.points[5].index);
    const expected=impulse.direction==='bullish'?['L','H','L']:['H','L','H'];
    for(let i=0;i<=after.length-3;i++){
      const pts=after.slice(i,i+3);
      if(pts.some((p,j)=>p.type!==expected[j]))continue;
      const [a,b,c]=pts.map(p=>p.price),wave5=impulse.points[5].price;
      const bWithinWave5=impulse.direction==='bullish'?b<wave5:b>wave5;
      const cBeyondA=impulse.direction==='bullish'?c<a:c>a;
      const valid=bWithinWave5&&cBeyondA;
      return {status:valid?'candidate':'forming',points:pts,rules:{bWithinWave5,cBeyondA},note:valid?'A–B–C zigzag-like correction candidate.':'A–B–C swing sequence found, but one or more basic zigzag checks are not met.'};
    }
    return {status:'not-found',points:[],rules:{},note:'No complete three-swing A–B–C sequence found after Wave 5 in the available candles.'};
  }
  function analyze(bars){
    if(!validBars(bars))throw new Error('At least 80 valid OHLC candles are required for a preliminary swing scan.');
    const swings=pivots(bars,3),candidates=[];
    const diagnostics=diagnose(swings);
    for(let i=Math.max(0,swings.length-30);i<=swings.length-6;i++){
      const segment=swings.slice(i,i+6);
      for(const direction of ['bullish','bearish']){
        const candidate=inspect(segment,direction);
        if(candidate)candidates.push(candidate);
      }
    }
    candidates.sort((a,b)=>b.points[5].index-a.points[5].index);
    const comparison={
      bullish:candidates.find(c=>c.direction==='bullish')||null,
      bearish:candidates.find(c=>c.direction==='bearish')||null
    };
    const best=candidates[0]||null;
    return {barCount:bars.length,pivotCount:swings.length,pivots:swings.slice(-12),diagnostics,
      candidate:best,comparison,correction:best?findABC(swings,best):null,
      lastClose:bars[bars.length-1].close,updatedAt:bars[bars.length-1].time};
  }
  window.WavePilotEngine={analyze,buildTradePlan};
})();
