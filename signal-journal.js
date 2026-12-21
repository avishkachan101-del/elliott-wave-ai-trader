(() => {
  const KEY = 'wavepilot.paper-journal.v1';
  const $ = id => document.getElementById(id);
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  const read = () => {
    try { const value = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(value) ? value : []; }
    catch (error) { console.warn('WavePilot journal could not be read:', error); return []; }
  };
  const write = rows => {
    try { localStorage.setItem(KEY, JSON.stringify(rows)); return true; }
    catch (error) { alert('Could not save the journal in this browser. Check available site storage.'); return false; }
  };
  const price = value => Number(value).toLocaleString('en-US', {maximumFractionDigits: 8});
  function render() {
    const rows = read(), wins = rows.filter(x => ['tp1','tp2','tp3'].includes(x.result)).length;
    const losses = rows.filter(x => x.result === 'sl').length, closed = wins + losses;
    $('journal-total').textContent = rows.length;
    $('journal-wins').textContent = wins;
    $('journal-losses').textContent = losses;
    $('journal-winrate').textContent = closed ? (wins / closed * 100).toFixed(1) + '%' : '—';
    const root = $('journal-list');
    if (!rows.length) { root.className = 'journal-list empty-state'; root.textContent = 'No paper setups recorded. Run a scan and choose Track Market Entry or Track Limit Entry.'; return; }
    root.className = 'journal-list';
    root.innerHTML = rows.slice().reverse().map(row => {
      const result = row.result || 'open';
      return '<article class="journal-row"><div class="journal-row-top"><div><b>'+escapeHtml(row.symbol)+' · '+escapeHtml(row.timeframe)+'</b><small>'+escapeHtml(row.direction.toUpperCase())+' · '+escapeHtml(row.entryType.toUpperCase())+' ENTRY · '+escapeHtml(new Date(row.createdAt).toLocaleString())+'</small></div><button type="button" class="journal-remove" data-journal-remove="'+escapeHtml(row.id)+'" aria-label="Remove journal row">×</button></div><div class="journal-prices"><span>Entry <b>'+price(row.entry)+'</b></span><span>SL <b>'+price(row.stop)+'</b></span><span>TP1 <b>'+price(row.tp1)+'</b></span><span>TP2 <b>'+price(row.tp2)+'</b></span><span>TP3 <b>'+price(row.tp3)+'</b></span></div><label class="journal-result-label">Observed outcome <select data-journal-result="'+escapeHtml(row.id)+'"><option value="open" '+(result==='open'?'selected':'')+'>Still monitoring</option><option value="tp1" '+(result==='tp1'?'selected':'')+'>TP1 reached</option><option value="tp2" '+(result==='tp2'?'selected':'')+'>TP2 reached</option><option value="tp3" '+(result==='tp3'?'selected':'')+'>Final TP reached</option><option value="sl" '+(result==='sl'?'selected':'')+'>Stop loss reached</option><option value="unfilled" '+(result==='unfilled'?'selected':'')+'>Limit not filled</option><option value="expired" '+(result==='expired'?'selected':'')+'>Expired / cancelled</option></select></label></article>';
    }).join('');
  }
  document.addEventListener('click', event => {
    const add = event.target.closest('[data-journal-add]');
    if (add) {
      const d = add.dataset, rows = read();
      const key = [d.symbol,d.timeframe,d.direction,d.entryType,d.entry,d.stop].join('|');
      if (rows.some(row => row.key === key)) { alert('This exact setup is already in your journal.'); return; }
      rows.push({id: (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random()),key,symbol:d.symbol,timeframe:d.timeframe,market:d.market,direction:d.direction,entryType:d.entryType,entry:Number(d.entry),stop:Number(d.stop),tp1:Number(d.tp1),tp2:Number(d.tp2),tp3:Number(d.tp3),result:'open',createdAt:new Date().toISOString()});
      if (write(rows)) { render(); add.textContent = '✓ Added to journal'; add.disabled = true; }
    }
    const remove = event.target.closest('[data-journal-remove]');
    if (remove && confirm('Remove this paper journal record?')) { write(read().filter(row => row.id !== remove.dataset.journalRemove)); render(); }
  });
  document.addEventListener('change', event => {
    const select = event.target.closest('[data-journal-result]');
    if (!select) return;
    const rows = read(), row = rows.find(item => item.id === select.dataset.journalResult);
    if (row) { row.result = select.value; if (write(rows)) render(); }
  });
  render();
})();