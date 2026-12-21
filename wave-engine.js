/* WavePilot AI - transparent Elliott Wave rule-checking prototype.
   Heuristic swing scanner; not a trained AI or a validated trading system. */
(function(){
  function pivots(bars, depth=3){
    const out=[];
    for(let i=depth;i<bars.length-depth;i++){
      let high=true,low=true;
      for(let j=i-depth;j<=i+depth;j++){if(j===i)continue;if(bars[j].high>=bars[i].high)high=false;if(bars[j].low<=bars[i].low)low=false;}
      if(high)out.push({index:i,price:bars[i].high,type:'H',time:bars[i].time});
      if(low)out.push({index:i,price:bars[i].low,type:'L',time:bars[i].time});
    }
    out.sort((a,b)=>a.index-b.index);const clean=[];
    for(const p of out){const last=clean[clean.length-1];if(last&&last.type===p.type){if((p.type==='H'&&p.price>last.price)||(p.type==='L'&&p.price<last.price))clean[clean.length-1]=p;}else clean.push(p);}
    return clean;
  }
  function inspect(points,direction){
    if(points.length!==6)return null;
    const types=direction==='bullish'?['L','H','L','H','L','H']:['H','L','H','L','H','L'];
    if(points.some((p,i)=>p.type!==types[i]))return null;
    const [p0,p1,p2,p3,p4,p5]=points.map(p=>p.price);
    const w1=Math.abs(p1-p0),w2=Math.abs(p2-p1),w3=Math.abs(p3-p2),w4=Math.abs(p4-p3),w5=Math.abs(p5-p4);
    if(!w1||!w2||!w3||!w4||!w5)return null;
    const retrace2=w2/w1,retrace4=w4/w3,wave3NotShortest=w3>=Math.min(w1,w5);
    const noWave4Overlap=direction==='bullish'?p4>p1:p4<p0;
    const wave5ExtendsWave3=direction==='bullish'?p5>p3:p5<p3;
    const rules={wave2WithinStart:retrace2<1,wave3NotShortest,noWave4Overlap,wave5ExtendsWave3};
    if(Object.values(rules).filter(Boolean).length!==4)return null;
    const fib={wave2Retracement:retrace2,wave3Extension:w3/w1,wave4Retracement:retrace4};
    // Preference ranges for a transparent heuristic grade; these are guidelines, not Elliott rules.
    const fibChecks={
      wave2Preferred:retrace2>=0.382&&retrace2<=0.786,
      wave3Preferred:(w3/w1)>=1.618&&(w3/w1)<=2.618,
      wave4Preferred:retrace4>=0.236&&retrace4<=0.5
    };
    const fibPassed=Object.values(fibChecks).filter(Boolean).length;
    const fibQuality={grade:fibPassed===3?'A':fibPassed===2?'B':'C',passed:fibPassed,total:3,checks:fibChecks};
    // Heuristic structure/Fibonacci quality score only; never a win probability.
    // All four hard Elliott checks must pass before a candidate reaches this point.
    const qualityScore=60+(fibPassed*10);
    return {direction,points,waves:{w1,w2,w3,w4,w5},fib,fibQuality,rules,score:qualityScore,scoreLabel:'heuristic-quality-not-probability'};
  }
  function findABC(swings,impulse){
    const after=swings.filter(p=>p.index>impulse.points[5].index),expected=impulse.direction==='bullish'?['L','H','L']:['H','L','H'];
    for(let i=0;i<=after.length-3;i++){const pts=after.slice(i,i+3);if(pts.some((p,j)=>p.type!==expected[j]))continue;
      const [a,b,c]=pts.map(p=>p.price),wave5=impulse.points[5].price;
      const bWithinWave5=impulse.direction==='bullish'?b<wave5:b>wave5,cBeyondA=impulse.direction==='bullish'?c<a:c>a,valid=bWithinWave5&&cBeyondA;
      return {status:valid?'candidate':'forming',points:pts,rules:{bWithinWave5,cBeyondA},note:valid?'A–B–C zigzag-like correction candidate.':'A–B–C swing sequence found, but one or more basic zigzag checks are not met.'};
    }
    return {status:'not-found',points:[],rules:{},note:'No complete three-swing A–B–C sequence found after Wave 5 in the available candles.'};
  }
  function analyze(bars){
    if(!Array.isArray(bars)||bars.length<80)throw new Error('At least 80 candles are needed for a preliminary swing scan.');
    const swings=pivots(bars,3),candidates=[];
    for(let i=Math.max(0,swings.length-30);i<=swings.length-6;i++){const segment=swings.slice(i,i+6);for(const direction of ['bullish','bearish']){const candidate=inspect(segment,direction);if(candidate)candidates.push(candidate);}}
    candidates.sort((a,b)=>b.points[5].index-a.points[5].index);
    const comparison={bullish:candidates.find(c=>c.direction==='bullish')||null,bearish:candidates.find(c=>c.direction==='bearish')||null};
    const best=candidates[0]||null;
    return {barCount:bars.length,pivotCount:swings.length,pivots:swings.slice(-12),candidate:best,comparison,correction:best?findABC(swings,best):null,lastClose:bars[bars.length-1].close,updatedAt:bars[bars.length-1].time};
  }
  window.WavePilotEngine={analyze};
})();
