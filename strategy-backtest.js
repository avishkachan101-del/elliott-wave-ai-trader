/* Browser UI for the Elliott Wave + Harmonic historical walk-forward backtest. */
(() => {
  'use strict';
  const $=id=>document.getElementById(id);
  const fmt=(value,digits=2)=>Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{minimumFractionDigits:digits,maximumFractionDigits:digits}):'—';
  const price=value=>Number.isFinite(Number(value))?Number(value).toLocaleString('en-US',{maximumFractionDigits:8}):'—';
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function status(message,kind=''){const el=$('strategy-backtest-status');if(el){el.className='scan-status'+(kind?' '+kind:'');el.textContent=message;}}
  async function load(market,symbol,interval,limit){
    if(!window.WavePilotHistoricalData?.loadClosedCandles)throw new Error('Historical data loader is unavailable. Refresh the application and try again.');
    return window.WavePilotHistoricalData.loadClosedCandles(market,symbol,interval,limit,{
      onProgress:progress=>status('Downloaded '+progress.loaded.toLocaleString('en-US')+' / '+progress.requested.toLocaleString('en-US')+' closed candles from Binance…')
    });
  }
  function render(result,holdout,bars,market,symbol,interval,fee,split){
    const m=result.metrics,trades=result.trades,o=holdout.metrics;
    const values=[
      ['In-sample closed trades',m.closedTrades],['In-sample win rate',m.winRate===null?'—':fmt(m.winRate,1)+'%'],
      ['Net result · in-sample',fmt(m.netR)+'R'],['Max drawdown · in-sample',fmt(m.maxDrawdownR)+'R'],
      ['Profit factor · in-sample',m.profitFactor===null?'—':fmt(m.profitFactor)],
      ['Gross result · in-sample',fmt(m.grossR)+'R'],['Estimated fees · in-sample',fmt(m.feesR)+'R'],
      ['Average / trade · in-sample',m.averageR===null?'—':fmt(m.averageR)+'R'],
      ['Out-of-sample closed trades',o.closedTrades],['Out-of-sample win rate',o.winRate===null?'—':fmt(o.winRate,1)+'%'],
      ['Out-of-sample net R',fmt(o.netR)+'R'],['Out-of-sample profit factor',o.profitFactor===null?'—':fmt(o.profitFactor)],
      ['Out-of-sample max DD',fmt(o.maxDrawdownR)+'R'],
      ['TP1 touched · in-sample',m.tp1Touches+'/'+m.closedTrades],['TP2 touched · in-sample',m.tp2Touches+'/'+m.closedTrades],
      ['TP1 touched · out-of-sample',o.tp1Touches+'/'+o.closedTrades],['TP2 touched · out-of-sample',o.tp2Touches+'/'+o.closedTrades],
      ['Average MFE · in-sample',m.averageMfeR===null?'—':fmt(m.averageMfeR)+'R'],
      ['Average MAE · in-sample',m.averageMaeR===null?'—':fmt(m.averageMaeR)+'R'],
      ['Average MFE · out-of-sample',o.averageMfeR===null?'—':fmt(o.averageMfeR)+'R'],
      ['Average MAE · out-of-sample',o.averageMaeR===null?'—':fmt(o.averageMaeR)+'R']
    ];
    $('strategy-backtest-metrics').innerHTML=values.map(([label,value])=>'<div class="metric"><span>'+esc(label)+'</span><strong>'+esc(value)+'</strong></div>').join('');
    $('strategy-backtest-summary').textContent='Sample: '+bars.length+' completed Binance '+(market==='futures'?'USDⓈ-M Futures':'Spot')+' candles · '+symbol+' · '+interval+' · first 70% in-sample (through candle '+split+') · final 30% out-of-sample (from candle '+(split+1)+') · earlier candles used only as warm-up for out-of-sample decisions · '+fee.toFixed(3)+'% estimated fee per side · next-candle open entry · selector-provided stop and pattern-specific targets · TP3-only exit · same-candle stop priority · open positions excluded.';
    const groups=[...new Set(trades.map(t=>t.strategy))].map(name=>{
      const list=trades.filter(t=>t.strategy===name),wins=list.filter(t=>t.result==='tp3').length,net=list.reduce((sum,t)=>sum+t.netR,0);
      return '<tr><td>'+esc(name)+'</td><td>'+list.length+'</td><td>'+fmt(list.length?wins/list.length*100:0,1)+'%</td><td>'+fmt(net)+'R</td><td>'+fmt(net/list.length)+'R</td></tr>';
    }).join('');
    $('strategy-backtest-diagnostics').innerHTML='<h4>Out-of-sample holdout</h4><p class="backtest-summary">Final 30% of the candle history, evaluated only after the split. Closed trades: '+o.closedTrades+' · wins: '+o.wins+' · losses: '+o.losses+' · net: '+fmt(o.netR)+'R · profit factor: '+(o.profitFactor===null?'—':fmt(o.profitFactor))+' · max drawdown: '+fmt(o.maxDrawdownR)+'R. This chronological holdout is not proof of future profitability.</p><h4>Results by selected method · in-sample</h4><div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Selected pattern</th><th>Trades</th><th>Win rate</th><th>Net result</th><th>Average</th></tr></thead><tbody>'+(groups||'<tr><td colspan="5">No closed trades in this sample.</td></tr>')+'</tbody></table></div>'+
      '<p class="backtest-summary">MFE/MAE are maximum favourable/adverse movement in initial-risk units. TP1/TP2 are touch diagnostics only; all simulated trades exit at TP3 or stop. This test does not include historical higher-timeframe context, funding, spread, slippage, partial fills, latency or contract-specific costs. Small samples cannot establish an edge.</p>';
    const rows=trades.slice().reverse().map(t=>'<tr><td>'+new Date(t.signalTime).toLocaleString()+'</td><td>'+t.direction.toUpperCase()+'</td><td>'+esc(t.strategy)+'</td><td>'+price(t.entry)+'</td><td>'+price(t.stop)+'</td><td>'+price(t.exit)+'</td><td class="'+(t.netR>=0?'positive':'negative')+'">'+fmt(t.netR)+'R</td><td>'+t.agreement+'</td><td>'+t.result.toUpperCase()+'</td></tr>').join('');
    $('strategy-backtest-results').innerHTML=trades.length?'<div class="backtest-table-wrap"><table class="backtest-table"><thead><tr><th>Signal time</th><th>Side</th><th>Selected setup</th><th>Entry</th><th>Stop</th><th>Exit</th><th>Net R</th><th>Methods</th><th>Outcome</th></tr></thead><tbody>'+rows+'</tbody></table></div>':'<div class="empty-state">No completed Elliott + Harmonic trades were found. WAIT decisions and open positions are not counted as trades.</div>';
  }
  async function run(){
    const button=$('strategy-backtest-run');
    if(button.disabled)return;
    const market=$('backtest-market')?.value||'spot';
    const symbol=($('backtest-symbol')?.value||'BTCUSDT').trim().toUpperCase();
    const interval=$('backtest-timeframe')?.value||'1h';
    const limit=Number($('backtest-candles')?.value||1000);
    const fee=Number($('backtest-fee')?.value||0.1);
    if(!/^[A-Z0-9]{5,20}$/.test(symbol)){status('Enter a valid exchange symbol.','error');return;}
    if(!Number.isFinite(fee)||fee<0||fee>1){status('Fee must be between 0 and 1 percent per side.','error');return;}
    button.disabled=true;button.textContent='Backtesting…';
    $('strategy-backtest-metrics').innerHTML='';$('strategy-backtest-diagnostics').innerHTML='';$('strategy-backtest-results').innerHTML='';
    try{
      status('Downloading '+limit+' historical '+symbol+' candles from Binance…');
      const bars=await load(market,symbol,interval,limit);
      if(bars.length<221)throw new Error('Only '+bars.length+' closed candles available; at least 221 are required.');
      status('Running Elliott Wave + Harmonic analysis on each historical candle. This may take a little while…');
      await new Promise(resolve=>setTimeout(resolve,30));
      const split=Math.floor(bars.length*0.7);
      if(split<221||split>=bars.length-1)throw new Error('At least 400 completed candles are required for a 70/30 in-sample and out-of-sample test.');
      const result=window.WavePilotStrategyBacktest.simulate(bars,fee,{startIndex:220,endIndex:split-1});
      const holdout=window.WavePilotStrategyBacktest.simulate(bars,fee,{startIndex:split,endIndex:bars.length-1});
      render(result,holdout,bars,market,symbol,interval,fee,split);
      status('Two-pattern validation complete · '+result.metrics.closedTrades+' in-sample and '+holdout.metrics.closedTrades+' out-of-sample closed trades. Historical simulation only.','success');
    }catch(error){status(error.message||'Two-pattern backtest failed.','error');}
    finally{button.disabled=false;button.textContent='Run two-pattern backtest';}
  }
  document.addEventListener('DOMContentLoaded',()=>{$('strategy-backtest-run')?.addEventListener('click',run);});
})();