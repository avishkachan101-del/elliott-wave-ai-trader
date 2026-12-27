(() => {
  const $ = id => document.getElementById(id);
  const number = id => Number($(id)?.value);
  const money = (n, digits=4) => Number(n).toLocaleString('en-US',{minimumFractionDigits:2,maximumFractionDigits:digits});
  const showError = message => {
    $('order-validation').className='order-validation error';
    $('order-validation').textContent=message;
    window.dispatchEvent(new CustomEvent('wavepilot:order-preview',{detail:{valid:false}}));
    $('order-preview').className='order-preview-empty';
    $('order-preview').textContent='Please correct the order details to see a valid preview.';
  };
  function calculate() {
    const market=$('order-market').value;
    const symbol=$('order-symbol').value.trim().toUpperCase();
    const side=$('order-side').value;
    const entry=number('order-entry'), stop=number('order-stop');
    const balance=number('order-balance'), riskPct=number('order-risk'), leverage=number('order-leverage');
    if(!symbol) return showError('Enter an instrument symbol.');
    if(!Number.isFinite(entry)||entry<=0||!Number.isFinite(stop)||stop<=0) return showError('Enter positive entry and stop-loss prices.');
    if(!Number.isFinite(balance)||balance<=0) return showError('Account balance must be greater than zero.');
    if(!Number.isFinite(riskPct)||riskPct<0.1||riskPct>5) return showError('Risk per trade must be between 0.1% and 5%.');
    if(!Number.isFinite(leverage)||leverage<1) return showError('Choose a valid leverage.');
    const riskDistance=Math.abs(entry-stop);
    if(riskDistance<=0) return showError('Entry and stop-loss prices cannot be the same.');
    if(side==='BUY'&&stop>=entry) return showError('For BUY / LONG, the stop-loss must be below the entry price.');
    if(side==='SELL'&&stop<=entry) return showError('For SELL / SHORT, the stop-loss must be above the entry price.');
    const riskCash=balance*riskPct/100;
    const qtyFromRisk=riskCash/riskDistance;
    const maxQtyByMargin=(balance*leverage)/entry;
    const qty=Math.min(qtyFromRisk,maxQtyByMargin);
    if(!Number.isFinite(qty)||qty<=0) return showError('Could not calculate a valid position size.');
    const notional=qty*entry, margin=notional/leverage, actualRisk=qty*riskDistance;
    const direction=side==='BUY'?1:-1;
    const tp1=entry+direction*riskDistance, tp2=entry+direction*riskDistance*2, tp3=entry+direction*riskDistance*3;
    const capped=qty<qtyFromRisk;
    $('order-validation').className='order-validation success';
    $('order-validation').textContent=capped
      ? 'Preview calculated. Position size was reduced to fit the selected balance and leverage; estimated price risk is below your risk budget.'
      : 'Preview calculated. Estimated loss at the stop is within your selected risk budget. No order has been sent.';
    $('order-preview').className='order-preview';
    window.dispatchEvent(new CustomEvent('wavepilot:order-preview',{detail:{valid:true,direction:side==='BUY'?'bullish':'bearish',entry,stop,tp1,tp2,tp3,limitEntry:entry,limitStop:stop,limitTp1:tp1,limitTp2:tp2,limitTp3:tp3}}));
  $('order-preview').innerHTML=`
      <div class="order-direction ${side==='BUY'?'buy':'sell'}"><div><small>${symbol} · ${market.toUpperCase()}</small><br><b>${side==='BUY'?'BUY / LONG':'SELL / SHORT'}</b></div><span class="tag">LIMIT · PREVIEW</span></div>
      <div class="order-summary">
        <div class="order-stat emphasis"><small>LIMIT ENTRY</small><b>${money(entry,8)}</b></div>
        <div class="order-stat stop"><small>STOP LOSS</small><b>${money(stop,8)}</b></div>
        <div class="order-stat target"><small>TAKE PROFIT 1 · 1R</small><b>${money(tp1,8)}</b></div>
        <div class="order-stat target"><small>TAKE PROFIT 2 · 2R</small><b>${money(tp2,8)}</b></div>
        <div class="order-stat target"><small>TAKE PROFIT 3 · 3R</small><b>${money(tp3,8)}</b></div>
        <div class="order-stat"><small>POSITION SIZE</small><b>${money(qty,8)} units</b></div>
        <div class="order-stat"><small>POSITION VALUE</small><b>${money(notional,4)} USDT</b></div>
        <div class="order-stat"><small>EST. MARGIN</small><b>${money(margin,4)} USDT · ${leverage}×</b></div>
        <div class="order-stat"><small>RISK BUDGET</small><b>${money(riskCash,4)} USDT</b></div>
        <div class="order-stat"><small>EST. STOP LOSS</small><b>${money(actualRisk,4)} USDT</b></div>
      </div>
      <p class="order-caution">Calculations exclude fees, funding, slippage, liquidation mechanics, minimum order sizes and exchange-specific contract rules. Forex and Spot are calculation previews only; this is not an exchange order ticket.</p>`;
  }
  $('build-order-preview')?.addEventListener('click',calculate);
  ['order-entry','order-stop','order-balance','order-risk','order-leverage','order-side','order-symbol','order-market'].forEach(id=>{
    $(id)?.addEventListener('keydown',e=>{if(e.key==='Enter')calculate();});
  });
})();