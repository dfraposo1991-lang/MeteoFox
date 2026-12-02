export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET") return new Response("Method not allowed", {status:405});
  if (url.pathname === "/test/ipma") {
   const key = new Request(url.origin + "/test/ipma");
   const cached = await caches.default.match(key);
   if (cached) return cached;
   const start = Date.now();
   try {
    const upstream = await fetch("https://brief-ng.ipma.pt/pages/query/opmet_query.php?hash_link=%23showColourMetars", {
     method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"text/html"},
     body:new URLSearchParams({icaos:"lppr lpov lpmr lppt lpmt lpst lpar lpbj lpfr",type:"",colour:"true",_page_hash:"showColourMetars"}).toString(),
     redirect:"manual", signal:AbortSignal.timeout(15000)
    });
    const html = await upstream.text();
    const count = (name) => [...html.matchAll(/class\s*=\s*["']([^"']*)["']/gi)].filter(m=>m[1].split(/\s+/).includes(name)).length;
    const metar = count("js-metar"), taf = count("js-taf");
    const result = Response.json({source:"IPMA",phase:"isolated-test",utc:new Date().toISOString(),upstream_status:upstream.status,elapsed_ms:Date.now()-start,metar_elements:metar,taf_elements:taf,expected_elements_found:upstream.ok && metar>0 && taf>0,collection_enabled:false},{headers:{"Cache-Control":"public, max-age=300"}});
    await caches.default.put(key,result.clone());
    return result;
   } catch {
    return Response.json({source:"IPMA",phase:"isolated-test",utc:new Date().toISOString(),error:"upstream request failed",collection_enabled:false},{status:502});
   }
  }
  if (url.pathname !== "/" && url.pathname !== "/health") return new Response("Not found",{status:404});
  try {
   const row = await env.DB.prepare("SELECT 1 AS ok").first();
   return Response.json({service:"MeteoFox Aviation",phase:"infrastructure-test",database:row?.ok===1,utc:new Date().toISOString(),collection_enabled:false},{headers:{"Cache-Control":"no-store"}});
  } catch {
   return Response.json({service:"MeteoFox Aviation",database:false,collection_enabled:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
 }
};
