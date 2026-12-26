/* Local chart screenshot selection. No image is transmitted or interpreted by a vision model in this build. */
(() => {
  'use strict';
  const input=document.getElementById('chart-review-image');
  const preview=document.getElementById('chart-review-preview');
  const status=document.getElementById('chart-review-status');
  const clear=document.getElementById('chart-review-clear');
  if(!input||!preview||!status||!clear)return;
  let objectUrl=null;
  function reset(){
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=null;input.value='';preview.removeAttribute('src');preview.hidden=true;
    status.textContent='No screenshot selected. The sequential engine currently analyses live closed-candle data; visual AI interpretation requires a secure vision-provider connection.';
  }
  input.addEventListener('change',()=>{
    const file=input.files?.[0];if(!file){reset();return;}
    if(!/^image\/(png|jpeg|webp)$/.test(file.type)){reset();status.textContent='Unsupported image. Choose PNG, JPEG or WebP.';return;}
    if(file.size>8*1024*1024){reset();status.textContent='Image is larger than 8 MB. Choose a smaller chart screenshot.';return;}
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    objectUrl=URL.createObjectURL(file);preview.src=objectUrl;preview.hidden=false;
    status.textContent='Screenshot selected locally: '+file.name+'. It is shown as a reference only; it is not sent to a server or interpreted by AI yet. Live market analysis remains based on Binance closed candles.';
  });
  clear.addEventListener('click',reset);
})();