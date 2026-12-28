/* WavePilot AI — Elliott Wave Engine v3
 * Deterministic, auditable market-structure research engine.
 * Not machine learning, not a probability model, and not a validated trading system.
 */
(() => {
  'use strict';

  const VERSION = '3.0.0';
  const DEPTHS = [2, 3, 5, 8];
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const mean = xs => xs.length ? xs.reduce((a,b)=>a+b,0)/xs.length : 0;
  const finite = v => Number.isFinite(Number(v));

  function normalizeBars(input) {
    if (!Array.isArray(input)) throw new Error('Candle input must be an array.');
    const bars = input.map((raw,i) => {
      if(!raw || !['time','open','high','low','close'].every(k=>Number.isFinite(Number(raw[k]))))
        throw new Error('Invalid OHLC candle at index '+i+'.');
      const b={index:i,time:Number(raw.time),open:Number(raw.open),high:Number(raw.high),
        low:Number(raw.low),close:Number(raw.close),volume:Number(raw.volume ?? 0)};
      if(!Number.isFinite(b.volume)||b.volume<0||b.close<=0||
        !(b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high)))
        throw new Error('Invalid OHLCV candle at index '+i+'.');
      if(i&&b.time<=Number(input[i-1].time))
        throw new Error('Candles must be strictly chronological with no duplicate timestamps.');
      return b;
    });
    if (bars.length < 100) throw new Error('At least 100 valid candles are required for Elliott Wave analysis.');
    return bars;
  }

  function atrSeries(bars, period=14) {
    const tr = bars.map((b,i) => i===0 ? b.high-b.low :
      Math.max(b.high-b.low,Math.abs(b.high-bars[i-1].close),Math.abs(b.low-bars[i-1].close)));
    const out = Array(bars.length).fill(null);
    if (bars.length <= period) return out;
    let value=mean(tr.slice(1,period+1)); out[period]=value;
    for(let i=period+1;i<bars.length;i++){ value=(value*(period-1)+tr[i])/period; out[i]=value; }
    return out;
  }

  // Confirmed pivots only: a pivot is emitted after 'depth' candles have closed to its right.
  function pivots(bars, depth=3) {
    const raw=[];
    for(let i=depth;i<bars.length-depth;i++){
      let high=true,low=true;
      for(let j=i-depth;j<=i+depth;j++){
        if(j===i)continue;
        if(bars[j].high>bars[i].high)high=false;
        if(bars[j].low<bars[i].low)low=false;
      }
      if(high&&low)continue; // Ambiguous outside-bar pivot: skip rather than invent an order.
      if(high)raw.push({index:i,price:bars[i].high,type:'H',time:bars[i].time,depth});
      if(low)raw.push({index:i,price:bars[i].low,type:'L',time:bars[i].time,depth});
    }
    raw.sort((a,b)=>a.index-b.index || (a.type==='H'?-1:1));
    const clean=[];
    for(const p of raw){
      const last=clean[clean.length-1];
      if(last && last.type===p.type){
        if((p.type==='H'&&p.price>last.price)||(p.type==='L'&&p.price<last.price))clean[clean.length-1]=p;
      } else if(!last || last.index!==p.index) clean.push(p);
      else if(p.type!==last.type) {
        const prior=clean[clean.length-2];
        if(!prior || prior.type!==p.type) clean.push(p);
      }
    }
    return clean;
  }

  function inspect(points, direction, bars, depth) {
    if(points.length!==6)return null;
    const expected=direction==='bullish'?['L','H','L','H','L','H']:['H','L','H','L','H','L'];
    if(points.some((p,i)=>p.type!==expected[i]))return null;
    const [p0,p1,p2,p3,p4,p5]=points.map(p=>p.price);
    const w1=Math.abs(p1-p0),w2=Math.abs(p2-p1),w3=Math.abs(p3-p2),w4=Math.abs(p4-p3),w5=Math.abs(p5-p4);
    if([w1,w2,w3,w4,w5].some(v=>!Number.isFinite(v)||v<=0))return null;

    const bullish=direction==='bullish';
    const wave2Retracement=w2/w1;
    const wave3Extension=w3/w1;
    const wave4Retracement=w4/w3;
    const wave5Extension=w5/w1;
    // A tiny fifth-wave poke is a common pivot-noise false positive. This is a conservative quality filter, not a universal Elliott rule.
    const wave5HasMinimumExtension=wave5Extension>=0.236;

    // Elliott impulse rules. For bearish impulses Wave 4 must stay below the Wave 1 low (p1).
    // Check the full candle path of Waves 2 and 4, not just the pivot endpoints.
    const wave2Bars=bars.slice(points[1].index,points[2].index+1);
    const wave4Bars=bars.slice(points[3].index,points[4].index+1);
    if(!wave2Bars.length||!wave4Bars.length)return null;
    const wave2Extreme=bullish?Math.min(p2,...wave2Bars.map(b=>b.low)):Math.max(p2,...wave2Bars.map(b=>b.high));
    const wave4Extreme=bullish?Math.min(p4,...wave4Bars.map(b=>b.low)):Math.max(p4,...wave4Bars.map(b=>b.high));
    const wave2WithinStart=bullish?wave2Extreme>p0:wave2Extreme<p0;
    const wave3NotShortest=w3+1e-10>=Math.min(w1,w5);
    const noWave4Overlap=bullish?wave4Extreme>p1:wave4Extreme<p1;
    const wave5ExtendsWave3=bullish?p5>p3:p5<p3;
    const rules={wave2WithinStart,wave3NotShortest,noWave4Overlap,wave5ExtendsWave3};
    const structuralChecksPassed=Object.values(rules).filter(Boolean).length;
    if(structuralChecksPassed!==4||!wave5HasMinimumExtension)return null;

    const fibChecks={
      wave2Preferred:wave2Retracement>=0.382&&wave2Retracement<=0.786,
      wave3Minimum:wave3Extension>=1.0,
      wave3Preferred:wave3Extension>=1.618&&wave3Extension<=2.618,
      wave4Preferred:wave4Retracement>=0.236&&wave4Retracement<=0.5,
      wave5Preferred:wave5Extension>=0.382&&wave5Extension<=1.618
    };
    const fibPassed=[fibChecks.wave2Preferred,fibChecks.wave3Preferred,fibChecks.wave4Preferred].filter(Boolean).length;
    const fibQuality={grade:fibPassed===3?'A':fibPassed===2?'B':'C',passed:fibPassed,total:3,checks:fibChecks};
    const atr=atrSeries(bars)[bars.length-1] || mean(bars.slice(-14).map(b=>b.high-b.low));
    const legQuality=[w1,w2,w3,w4,w5].map(v=>atr?v/atr:0);
    const shallowLegs=legQuality.filter(v=>v<0.8).length;
    const age=bars.length-1-points[5].index;
    const maxAge=Math.max(12,depth*4);
    const fresh=age<=maxAge;
    // Elliott/Fibonacci-only ranking: no moving-average or external indicator bonus.
    const qualityScore=clamp(48+fibPassed*8+(fibChecks.wave3Preferred?5:0)+(fresh?7:-18)-(fibChecks.wave5Preferred?0:3)-shallowLegs*4,0,100);
    return {
      direction,points,waves:{w1,w2,w3,w4,w5},
      fib:{wave2Retracement,wave3Extension,wave4Retracement,wave5Extension},
      fibQuality,rules,structuralChecksPassed,structuralChecksTotal:4,
      qualityScore,qualityLabel:qualityScore>=80?'Strong structure':qualityScore>=65?'Moderate structure':'Weak structure',wave5HasMinimumExtension,
      pathValidation:{wave2Extreme,wave4Extreme,wave2CheckedCandles:wave2Bars.length,wave4CheckedCandles:wave4Bars.length},
      pivotDepth:depth,degreeDepth:depth,pivotAge:age,maxPivotAge:maxAge,fresh,legQuality,
      invalidation:{type:'impulse-origin',price:p0,rule:bullish?'A close below the impulse origin invalidates this bullish count.':'A close above the impulse origin invalidates this bearish count.'}
    };
  }

  function scanDiagnostics(pivotSets, bars) {
    const d={sequences:0,bullishSequences:0,bearishSequences:0,fullyValid:0,gradeA:0,gradeB:0,gradeC:0,
      uniqueSequences:0,crossDepthDuplicateOccurrences:0,uniqueFullyValid:0,uniqueGradeA:0,uniqueGradeB:0,uniqueGradeC:0,
      ruleChecks:{wave2WithinStart:{passed:0,failed:0},wave3NotShortest:{passed:0,failed:0},noWave4Overlap:{passed:0,failed:0},wave5ExtendsWave3:{passed:0,failed:0}},
      directionRuleChecks:{bullish:{},bearish:{}},
      wave4Isolated:{bullish:{passed:0,failed:0},bearish:{passed:0,failed:0}},
      wave4Overlap:{bullish:{count:0,sumPct:0,maxPct:0,examples:[]},bearish:{count:0,sumPct:0,maxPct:0,examples:[]}}};
    for(const side of ['bullish','bearish']) for(const key of Object.keys(d.ruleChecks)) d.directionRuleChecks[side][key]={passed:0,failed:0};
    const seen=new Set(),seenAcrossDepths=new Set();
    for(const {points,depth} of pivotSets){
      for(let i=0;i<=points.length-6;i++){
        const pts=points.slice(i,i+6),key=depth+':'+pts.map(p=>p.index).join('-');
        if(seen.has(key))continue;seen.add(key);
        for(const side of ['bullish','bearish']){
          const expected=side==='bullish'?['L','H','L','H','L','H']:['H','L','H','L','H','L'];
          if(pts.some((p,j)=>p.type!==expected[j]))continue;
          const [p0,p1,p2,p3,p4,p5]=pts.map(p=>p.price),w1=Math.abs(p1-p0),w2=Math.abs(p2-p1),w3=Math.abs(p3-p2),w5=Math.abs(p5-p4);
          if(!w1||!w2||!w3||!w5)continue;
          const wave2Bars=bars.slice(pts[1].index,pts[2].index+1);
          const wave4Bars=bars.slice(pts[3].index,pts[4].index+1);
          if(!wave2Bars.length||!wave4Bars.length)continue;
          // Match inspect(): validate the entire Wave 2 and Wave 4 candle paths, not only pivot endpoints.
          const wave2Extreme=side==='bullish'?Math.min(p2,...wave2Bars.map(b=>b.low)):Math.max(p2,...wave2Bars.map(b=>b.high));
          const wave4Extreme=side==='bullish'?Math.min(p4,...wave4Bars.map(b=>b.low)):Math.max(p4,...wave4Bars.map(b=>b.high));
          d.sequences++;if(side==='bullish')d.bullishSequences++;else d.bearishSequences++;
          const crossDepthKey=side+':'+pts.map(p=>p.index).join('-');
          const uniqueAcrossDepths=!seenAcrossDepths.has(crossDepthKey);
          if(uniqueAcrossDepths){seenAcrossDepths.add(crossDepthKey);d.uniqueSequences++;}else d.crossDepthDuplicateOccurrences++;
          const checks={wave2WithinStart:side==='bullish'?wave2Extreme>p0:wave2Extreme<p0,wave3NotShortest:w3+1e-10>=Math.min(w1,w5),
            noWave4Overlap:side==='bullish'?wave4Extreme>p1:wave4Extreme<p1,wave5ExtendsWave3:side==='bullish'?p5>p3:p5<p3};
          Object.entries(checks).forEach(([key,ok])=>{d.ruleChecks[key][ok?'passed':'failed']++;d.directionRuleChecks[side][key][ok?'passed':'failed']++;});
          if(checks.wave2WithinStart&&checks.wave3NotShortest&&checks.wave5ExtendsWave3){
            d.wave4Isolated[side][checks.noWave4Overlap?'passed':'failed']++;
            if(!checks.noWave4Overlap){
              const overlap=side==='bullish'?p1-wave4Extreme:wave4Extreme-p1,overlapPct=Math.max(0,overlap/Math.max(w1,1e-12)*100);
              const bucket=d.wave4Overlap[side];bucket.count++;bucket.sumPct+=overlapPct;bucket.maxPct=Math.max(bucket.maxPct,overlapPct);
              const example={direction:side,depth,pivotIndices:pts.map(p=>p.index),pivotTypes:pts.map(p=>p.type),pivotPrices:[p0,p1,p2,p3,p4,p5],waveLengths:{w1,w2,w3,w4:Math.abs(p4-p3),w5},wave1Start:p0,wave1End:p1,wave2End:p2,wave3End:p3,wave4PivotPrice:p4,wave5End:p5,wave2PathExtreme:wave2Extreme,wave4ExtremePrice:wave4Extreme,wave4PathStartIndex:pts[3].index,wave4PathEndIndex:pts[4].index,wave4CheckedCandles:wave4Bars.length,wave4Candles:wave4Bars.map((b,i)=>({index:pts[3].index+i,time:b.time,open:b.open,high:b.high,low:b.low,close:b.close})),overlapAmount:overlap,overlapPct};bucket.examples.push(example);bucket.examples.sort((a,b)=>b.overlapPct-a.overlapPct);bucket.examples=bucket.examples.slice(0,3);
            }
          }
          const candidate=inspect(pts,side,bars,depth);
          if(candidate){d.fullyValid++;const g=candidate.fibQuality.grade;if(g==='A')d.gradeA++;else if(g==='B')d.gradeB++;else d.gradeC++;
            if(uniqueAcrossDepths){d.uniqueFullyValid++;if(g==='A')d.uniqueGradeA++;else if(g==='B')d.uniqueGradeB++;else d.uniqueGradeC++;}}
        }
      }
    }
    return d;
  }

  function findCorrections(swings, impulse) {
    const after=swings.filter(p=>p.index>impulse.points[5].index);
    const bullish=impulse.direction==='bullish';
    const expected=bullish?['L','H','L']:['H','L','H'];
    const wave5=impulse.points[5].price;
    const candidates=[];
    for(let i=0;i<=after.length-3;i++){
      const pts=after.slice(i,i+3);
      if(pts.some((p,j)=>p.type!==expected[j]))continue;
      const [a,b,c]=pts.map(p=>p.price);
      const aBeyondWave5=bullish?a<wave5:a>wave5;
      const bRetracement=Math.abs(b-a)/Math.max(Math.abs(wave5-a),1e-12);
      const cToARatio=Math.abs(c-b)/Math.max(Math.abs(wave5-a),1e-12);
      const cBeyondA=bullish?c<a:c>a;
      const zigzag=aBeyondWave5&&cBeyondA&&bRetracement>=0.382&&bRetracement<=0.786&&cToARatio>=0.618&&cToARatio<=1.618;
      const flat=aBeyondWave5&&cBeyondA&&bRetracement>=0.85&&bRetracement<=1.15&&cToARatio>=0.9&&cToARatio<=1.8;
      if(zigzag||flat)candidates.push({status:'candidate',pattern:zigzag?'zigzag':'flat',points:pts,
        measurements:{bRetracementOfA:bRetracement,cLengthToALength:cToARatio},
        rules:{aBeyondWave5,bBeyondA:cBeyondA,bRetracementInPreferredRange:true,cLengthInPreferredRange:true},
        note:(zigzag?'A–B–C zigzag':'A–B–C flat')+' candidate. Ratios are guideline ranges, not hard Elliott rules.'});
      else candidates.push({status:'forming',pattern:'possible-correction',points:pts,
        measurements:{bRetracementOfA:bRetracement,cLengthToBLength:cToARatio},
        rules:{aBeyondWave5,bBeyondA:cBeyondA},
        note:'Three alternating corrective swings found, but the measured ratios do not confirm a simplified zigzag or flat.'});
    }
    // Five confirmed alternating swings can form a contracting A-B-C-D-E triangle.
    const triangleTypes=bullish?['L','H','L','H','L']:['H','L','H','L','H'];
    for(let i=0;i<=after.length-5;i++){
      const pts=after.slice(i,i+5);
      if(pts.some((p,j)=>p.type!==triangleTypes[j]))continue;
      const highs=pts.filter(p=>p.type==='H').map(p=>p.price);
      const lows=pts.filter(p=>p.type==='L').map(p=>p.price);
      const upperContracts=highs.length>=2&&highs.at(-1)<highs[0];
      const lowerContracts=lows.length>=2&&lows.at(-1)>lows[0];
      const alternatingLegs=pts.slice(1).every((p,j)=>p.index>pts[j].index);
      if(upperContracts&&lowerContracts&&alternatingLegs)candidates.push({
        status:'candidate',pattern:'contracting-triangle',points:pts,
        measurements:{upperRange:highs[0]-highs.at(-1),lowerRange:lows.at(-1)-lows[0]},
        rules:{upperBoundaryContracting:upperContracts,lowerBoundaryRising:lowerContracts,confirmedAlternation:alternatingLegs},
        note:'Possible contracting A-B-C-D-E triangle after Wave 5. Confirm degree and context manually.'
      });
    }
    candidates.sort((a,b)=>({candidate:2,forming:1}[b.status]||0)-({candidate:2,forming:1}[a.status]||0));
    return candidates[0]||{status:'not-found',pattern:null,points:[],measurements:{},rules:{},
      note:'No complete confirmed ABC or contracting-triangle candidate found after Wave 5.'};
  }

  function fibonacciTargets(candidate) {
    if(!candidate||!Array.isArray(candidate.points)||candidate.points.length!==6)return null;
    const [p0,p1,p2,p3,p4,p5]=candidate.points.map(p=>Number(p.price));
    if(![p0,p1,p2,p3,p4,p5].every(Number.isFinite))return null;
    const bullish=candidate.direction==='bullish',sign=bullish?1:-1;
    const w1=Math.abs(p1-p0),w3=Math.abs(p3-p2),w5=Math.abs(p5-p4);
    if(!(w1>0&&w3>0&&w5>0))return null;
    const project=(origin,move,ratio)=>origin+sign*move*ratio;
    const levels=(origin,move,ratios)=>ratios.map(r=>({ratio:r,price:project(origin,move,r)}));
    const nearest=(value,targets)=>targets.reduce((best,item)=>Math.abs(item.price-value)<Math.abs(best.price-value)?item:best,targets[0]);
    const wave3=levels(p2,w1,[1,1.272,1.618,2,2.618]);
    const wave5=levels(p4,w1,[0.618,1,1.272,1.618]);
    const wave4=levels(p3,w3,[0.236,0.382,0.5,0.618]).map(x=>({ratio:x.ratio,retracementPrice:bullish?p3-x.price+p3:p3-(x.price-p3),price:bullish?p3-w3*x.ratio:p3+w3*x.ratio}));
    return {
      basis:'Measured from confirmed impulse pivots; projections are reference zones, not guaranteed targets.',
      observed:{wave2Retracement:Math.abs(p1-p2)/w1,wave3Extension:w3/w1,wave4Retracement:Math.abs(p3-p4)/w3,wave5Extension:w5/w1},
      wave3ExtensionFromWave2:wave3,
      wave4RetracementFromWave3:wave4.map(x=>({ratio:x.ratio,price:x.price})),
      wave5ProjectionFromWave4:wave5,
      nearestWave3Projection:nearest(p3,wave3),
      nearestWave5Projection:nearest(p5,wave5)
    };
  }

  function higherTimeframeContext(input, direction) {
    const bars=normalizeBars(input);
    // Higher-timeframe confirmation must come from the same Elliott/Fibonacci rules,
    // never from EMA or another standalone indicator.
    const report=analyze(bars,{style:'conservative'});
    const candidate=report.candidates
      .filter(item=>item.fresh===true&&['A','B'].includes(item.fibQuality?.grade))
      .sort((a,b)=>b.points[5].index-a.points[5].index||b.qualityScore-a.qualityScore)[0]||null;
    const confirmed=!!candidate;
    const trend=confirmed?candidate.direction:'mixed';
    return {trend,direction,aligned:trend===direction,conflict:confirmed&&trend!==direction,
      source:'elliott-wave-structure',status:confirmed?'confirmed':'unconfirmed',
      grade:confirmed?candidate.fibQuality.grade:null,
      lastClose:bars[bars.length-1].close,lastCandleTime:bars[bars.length-1].time,candlesUsed:bars.length};
  }

  function analyze(input, options={}) {
    const bars=normalizeBars(input),allSets=[],allCandidates=[];
    const style=['conservative','balanced','aggressive'].includes(String(options.style||'balanced').toLowerCase())?String(options.style||'balanced').toLowerCase():'balanced';
    const allowedDepths=style==='conservative'?[5,8]:style==='aggressive'?[2,3,5,8]:[3,5,8];
    for(const depth of DEPTHS){
      const ps=pivots(bars,depth);allSets.push({depth,points:ps});
      if(!allowedDepths.includes(depth))continue;
      for(let i=Math.max(0,ps.length-40);i<=ps.length-6;i++){
        const segment=ps.slice(i,i+6);
        for(const direction of ['bullish','bearish']){
          const candidate=inspect(segment,direction,bars,depth);
          if(candidate)allCandidates.push(candidate);
        }
      }
    }
    // De-duplicate identical pivot sequences detected at different fractal depths.
    const unique=new Map();
    for(const c of allCandidates){
      const key=c.direction+':'+c.points.map(p=>p.index).join('-');
      const prior=unique.get(key);
      if(!prior||c.qualityScore>prior.qualityScore)unique.set(key,c);
    }
    const candidates=[...unique.values()].sort((a,b)=>
      b.qualityScore-a.qualityScore || b.points[5].index-a.points[5].index);
    const newestBySide=side=>candidates.filter(c=>c.direction===side).sort((a,b)=>
      b.points[5].index-a.points[5].index || b.qualityScore-a.qualityScore)[0]||null;
    const comparison={bullish:newestBySide('bullish'),bearish:newestBySide('bearish')};
    const best=candidates[0]||null;
    const multiTimeframe=Array.isArray(options.higherTimeframeBars)?
      {bullish:higherTimeframeContext(options.higherTimeframeBars,'bullish'),
       bearish:higherTimeframeContext(options.higherTimeframeBars,'bearish')} : null;
    if(multiTimeframe) for(const candidate of candidates)
      candidate.higherTimeframe=multiTimeframe[candidate.direction];
    const pivotSet=allSets.find(s=>s.depth===best?.degreeDepth)||allSets.slice().sort((a,b)=>b.points.length-a.points.length)[0]||{points:[],depth:3};
    const mergedPivots=allSets.flatMap(s=>s.points).sort((a,b)=>a.index-b.index);
    const pivotMap=new Map();for(const p of mergedPivots){const key=p.index+':'+p.type,old=pivotMap.get(key);if(!old||p.depth>old.depth)pivotMap.set(key,p);}
    const allPivots=[...pivotMap.values()].sort((a,b)=>a.index-b.index);
    const pivotsOut=allPivots.slice(-30);
    const diagnostics=scanDiagnostics(allSets.flatMap(s=>[{points:s.points,depth:s.depth}]),bars);
    const atr=atrSeries(bars);
    return {version:VERSION,analysisStyle:style,barCount:bars.length,pivotCount:allPivots.length,pivots:pivotsOut,
      candidate:best, candidates:candidates.slice(0,12),comparison,
      correction:best?findCorrections(pivotSet.points,best):null,
      fibonacciTargets:best?fibonacciTargets(best):null,
      diagnostics,multiTimeframe,lastClose:bars[bars.length-1].close,updatedAt:bars[bars.length-1].time,
      atr:atr[atr.length-1],degrees:allSets.map(s=>({depth:s.depth,pivotCount:s.points.length}))};
  }

  function buildTradePlan(bars,candidate) {
    if(!candidate||!Array.isArray(candidate.points)||candidate.points.length!==6||!Array.isArray(bars)||bars.length<30)return null;
    const normalized=bars.map(b=>({open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close),time:Number(b.time),volume:Number(b.volume||0)}));
    const entry=normalized[normalized.length-1].close,bullish=candidate.direction==='bullish';
    const origin=candidate.points[0].price;
    if(candidate.fresh===false)return {valid:false,reasonType:'stale',reason:'The Wave 5 pivot is too old for a fresh entry. Wait for a new impulse structure.',currentPrice:entry,invalidation:origin,direction:candidate.direction};
    const tr=normalized.slice(-15).map((b,i,a)=>i===0?b.high-b.low:Math.max(b.high-b.low,Math.abs(b.high-a[i-1].close),Math.abs(b.low-a[i-1].close)));
    const atr=mean(tr),buffer=Math.max(atr*0.5,entry*0.001);
    const invalidation=origin;
    const invalidated=bullish?entry<=invalidation:entry>=invalidation;
    if(invalidated)return {valid:false,reasonType:'invalidation',reason:'Price crossed the impulse origin. This Elliott count is structurally invalidated; wait for a new count.',currentPrice:entry,invalidation,direction:candidate.direction};
    const grade=candidate.fibQuality?.grade||'C';
    if(!['A','B'].includes(grade))return {valid:false,reasonType:'quality',reason:'The structure passed basic rules but Fibonacci quality is Grade C. It remains a scenario, not an eligible trade plan.',currentPrice:entry,invalidation,direction:candidate.direction};
    const stop=bullish?invalidation-buffer:invalidation+buffer;
    const risk=Math.abs(entry-stop);
    if(!(risk>0&&Number.isFinite(risk)))return {valid:false,reasonType:'risk',reason:'No valid risk distance is available for this scenario.',currentPrice:entry,invalidation,direction:candidate.direction};
    const sign=bullish?1:-1,limitEntry=entry-sign*atr*0.5,limitValid=bullish?limitEntry>stop:limitEntry<stop;
    const limitRisk=limitValid?Math.abs(limitEntry-stop):null;
    return {valid:true,direction:candidate.direction,entryType:'market',entry,stop,invalidation,
      tp1:entry+sign*risk,tp2:entry+sign*risk*2,tp3:entry+sign*risk*3,
      limitEntry:limitValid?limitEntry:null,limitStop:limitValid?stop:null,
      limitTp1:limitValid?limitEntry+sign*limitRisk:null,
      limitTp2:limitValid?limitEntry+sign*limitRisk*2:null,
      limitTp3:limitValid?limitEntry+sign*limitRisk*3:null,
      riskDistance:risk,atr,rr1:'1:1',rr2:'1:2',rr3:'1:3',
      note:'Illustrative scenario only. Invalidation is the impulse origin, not the Wave 5 endpoint. Independent confirmation and human review are still required.'};
  }

  window.WavePilotEngine={version:VERSION,analyze,pivots,evaluateCandidate:inspect,auditSequences:scanDiagnostics,buildTradePlan,higherTimeframeContext,findCorrections,fibonacciTargets};
})();
