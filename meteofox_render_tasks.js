// Optional browser rendering worker. The existing renderer remains the fallback.
// Multiple selected products can share ONE validity, never queue future validities.
window.MeteoFoxRender=(()=>{
 let worker=null,disabled=false,active=null,id=0;
 const queue=[];
 function fail(){
  worker?.terminate();worker=null;disabled=true;
  const jobs=[active,...queue].filter(Boolean);active=null;queue.length=0;
  for(const job of jobs){clearTimeout(job.timeout);job.resolve(job.wanted()?null:undefined);}
 }
 function next(){
  if(active)return;
  while(queue.length){
   const job=queue.shift();
   if(!job.wanted()){job.resolve(undefined);continue;}
   if(disabled){job.resolve(null);continue;}
   active=job;
   try{
    if(!worker){
     worker=new Worker('./meteofox_forecast_worker.js?v=4');
     worker.onerror=e=>{e.preventDefault();fail();};
     worker.onmessageerror=fail;
     worker.onmessage=({data})=>{
      const job=active;
      if(!job||data.id!==job.id){data.bitmap?.close();return;}
      if(data.error||!data.bounds||!data.bitmap&&(!(data.pixels instanceof ArrayBuffer)||!Number.isInteger(data.width)||!Number.isInteger(data.height)||data.width<1||data.height<1||data.width*data.height>4320000||data.pixels.byteLength!==data.width*data.height*4)){data.bitmap?.close();fail();return;}
      clearTimeout(job.timeout);active=null;
      if(job.wanted())job.resolve(data);
      else{data.bitmap?.close();job.resolve(undefined);}
      next();
     };
    }
    job.timeout=setTimeout(fail,30000);
    worker.postMessage({id:job.id,kind:job.kind,args:job.args});
   }catch{fail();}
   return;
  }
 }
 function render(kind,args,wanted=()=>true){
  if(!wanted())return Promise.resolve(undefined);
  if(disabled||typeof Worker==='undefined'||typeof OffscreenCanvas==='undefined')return Promise.resolve(null);
  return new Promise(resolve=>{
   for(let i=queue.length-1;i>=0;i--)if(!queue[i].wanted()){queue[i].resolve(undefined);queue.splice(i,1);}
   // At most the selected products for the requested validity. No speculative frames.
   if(queue.length>=8){resolve(null);return;}
   queue.push({id:++id,kind,args,wanted,resolve});next();
  });
 }
 return {render};
})();
