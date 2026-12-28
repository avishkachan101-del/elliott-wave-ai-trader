const test = require('node:test');
const assert = require('node:assert/strict');

global.window = {};
require('../historical-data.js');
const { loadClosedCandles } = global.window.WavePilotHistoricalData;

function kline(openTime, closeTime) {
  return [openTime,'100','101','99','100','25',closeTime,'0','0','0','0','0'];
}

test('paginates older Binance candles and returns the requested number of closed candles in order', async () => {
  const now = Date.now();
  const firstPage = Array.from({length:1000},(_,i)=>{
    const open = now - (1000-i)*60000;
    return kline(open,i===999?now+1000:open+59999);
  });
  const secondPage = Array.from({length:502},(_,i)=>{
    const open = now - (1502-i)*60000;
    return kline(open,open+59999);
  });
  const requests=[];
  const progress=[];
  let waits=0;
  const result=await loadClosedCandles('spot','BTCUSDT','1h',1500,{
    fetch:async url=>{
      requests.push(url);
      return {ok:true,json:async()=>requests.length===1?firstPage:secondPage};
    },
    wait:async()=>{waits++;},
    onProgress:value=>progress.push(value)
  });
  assert.equal(result.length,1500);
  assert.equal(requests.length,2);
  assert.equal(waits,1);
  assert.equal(progress.length,2);
  assert.equal(progress[0].loaded,999);
  assert.equal(progress[1].loaded,1500);
  assert.equal(new URL(requests[1]).searchParams.get('endTime'),String(Number(firstPage[0][0])-1));
  assert.equal(result[0].time,Number(secondPage[1][0]));
  assert.equal(result.at(-1).time,Number(firstPage[998][0]));
  assert.ok(result.every(candle=>candle.time<now));
  assert.ok(result.every((candle,i)=>i===0||candle.time>result[i-1].time));
});

test('uses the Binance USD-M Futures endpoint when futures market is selected', async () => {
  let requestedUrl='';
  const now=Date.now();
  const result=await loadClosedCandles('futures','ETHUSDT','15m',100,{
    fetch:async url=>{requestedUrl=url;return {ok:true,json:async()=>Array.from({length:100},(_,i)=>kline(now-10000000+i*60000,now-5000))};},
    wait:async()=>{}
  });
  assert.match(requestedUrl,/fapi\.binance\.com\/fapi\/v1\/klines/);
  assert.equal(result.length,100);
});

test('returns available history when Binance has fewer candles than requested', async () => {
  const now=Date.now();
  const result=await loadClosedCandles('spot','BTCUSDT','1d',500,{
    fetch:async()=>({ok:true,json:async()=>Array.from({length:80},(_,i)=>kline(now-100000000+i*86400000,now-5000))}),
    wait:async()=>{}
  });
  assert.equal(result.length,80);
});

test('rejects unsupported historical sample sizes before making a request', async () => {
  let requested=false;
  await assert.rejects(
    loadClosedCandles('spot','BTCUSDT','1h',5001,{fetch:async()=>{requested=true;}}),
    /between 100 and 5,000/
  );
  assert.equal(requested,false);
});

test('reports Binance HTTP failures with the status code', async () => {
  await assert.rejects(
    loadClosedCandles('spot','BTCUSDT','1h',500,{fetch:async()=>({ok:false,status:429})}),
    /HTTP 429/
  );
});
