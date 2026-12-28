(() => {
  'use strict';

  const MAX_CANDLES = 5000;
  const PAGE_LIMIT = 1000;
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

  async function loadClosedCandles(market, symbol, interval, limit, options = {}) {
    const requested = Number(limit);
    if (!Number.isInteger(requested) || requested < 100 || requested > MAX_CANDLES) {
      throw new Error('Historical candle count must be between 100 and 5,000.');
    }
    const base = market === 'futures'
      ? 'https://fapi.binance.com/fapi/v1/klines'
      : 'https://api.binance.com/api/v3/klines';
    const request = options.fetch || fetch;
    const pause = options.wait || wait;
    const collected = new Map();
    let endTime = null;
    let pages = 0;
    const maxPages = Math.ceil(requested / PAGE_LIMIT) + 2;

    while (collected.size < requested && pages < maxPages) {
      const pageLimit = Math.min(PAGE_LIMIT, requested - collected.size + 1);
      let url = base + '?symbol=' + encodeURIComponent(symbol) +
        '&interval=' + encodeURIComponent(interval) + '&limit=' + pageLimit;
      if (endTime !== null) url += '&endTime=' + endTime;

      const response = await request(url);
      if (!response.ok) {
        throw new Error('Binance historical data request failed (HTTP ' + response.status + ').');
      }
      const raw = await response.json();
      if (!Array.isArray(raw)) throw new Error('Invalid historical candle response.');
      if (!raw.length) break;

      const oldestOpenTime = Number(raw[0][0]);
      const now = Date.now();
      for (const row of raw) {
        const openTime = Number(row[0]);
        const closeTime = Number(row[6]);
        if (Number.isFinite(openTime) && Number.isFinite(closeTime) && closeTime < now) {
          collected.set(openTime, row);
        }
      }
      pages += 1;

      if (collected.size >= requested || raw.length < pageLimit) break;
      const nextEndTime = oldestOpenTime - 1;
      if (!Number.isFinite(nextEndTime) || (endTime !== null && nextEndTime >= endTime)) break;
      endTime = nextEndTime;

      if (typeof options.onProgress === 'function') {
        options.onProgress({ pages, loaded: Math.min(collected.size, requested), requested });
      }
      if (collected.size < requested) await pause(120);
    }

    return [...collected.values()]
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .slice(-requested)
      .map(row => ({
        time: Number(row[0]),
        open: Number(row[1]),
        high: Number(row[2]),
        low: Number(row[3]),
        close: Number(row[4]),
        volume: Number(row[5])
      }));
  }

  window.WavePilotHistoricalData = { loadClosedCandles };
})();
