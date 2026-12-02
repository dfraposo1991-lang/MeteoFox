export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET") return new Response("Method not allowed", {status:405});
  if (url.pathname === "/test/ipma") {
   const key = new Request(url.origin + "/test/ipma?v=3");
   const cached = await caches.default.match(key);
   if (cached) return cached;
   const start = Date.now();
   try {
    const upstream = await fetch("https://brief-ng.ipma.pt/pages/query/opmet_query.php?hash_link=%23showColourMetars", {
     method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded","Accept":"text/html"},
     body:new URLSearchParams({icaos:"lpfr lppt lpar lpst lpcs lpmt lpbj lppr lpov lpmr lpla lpma lpps lppd lphr lpfl lppi lpsj lpgr lpcr lpaz",type:"",colour:"true",_page_hash:"showColourMetars"}).toString(),
     redirect:"manual", signal:AbortSignal.timeout(15000)
    });
    const html = await upstream.text();
    const count = (name) => [...html.matchAll(/class\s*=\s*["']([^"']*)["']/gi)].filter(m=>m[1].split(/\s+/).includes(name)).length;
    const metar = count("js-metar"), taf = count("js-taf");
    const records = [];
    for (const kind of ["metar","taf"]) {
     let current = null;
     const flush = () => { if(current) records.push({kind,text:current.parts.join("").replace(/\s+/g," ").trim()}); current=null; };
     const rewriter = new HTMLRewriter().on(".js-"+kind,{
      element(e){flush();current={parts:[]};e.onEndTag(()=>flush());},
      text(t){if(current)current.parts.push(t.text);}
     }).on(".js-"+kind+" a", {element(e){e.remove();}}).on(".js-"+kind+" br", {element(){if(current)current.parts.push(" ");}}).on(".js-"+kind+" div", {element(e){if(current)current.parts.push(" ");e.onEndTag(()=>{if(current)current.parts.push(" ");});}});
     await rewriter.transform(new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8"}})).text();
     flush();
    }
    const stations = "LPFR LPPT LPAR LPST LPCS LPMT LPBJ LPPR LPOV LPMR LPLA LPMA LPPS LPPD LPHR LPFL LPPI LPSJ LPGR LPCR LPAZ".split(" ");
    const diagnostics = records.map(({kind,text})=>{
     const tokens=text.toUpperCase().split(/\s+/);
     const station=tokens.find(t=>stations.includes(t))||null;
     const issue=tokens.find(t=>/^\d{6}Z$/.test(t))||null;
     return {kind,station,issue,characters:text.length,terminator:text.endsWith("="),nil:tokens.some(t=>/^NIL=?$/.test(t)),amd:tokens.includes("AMD"),cor:tokens.includes("COR"),speci:tokens.includes("SPECI"),rmk:tokens.includes("RMK")};
    });
    const coverage=Object.fromEntries(["metar","taf"].map(k=>[k,stations.filter(s=>diagnostics.some(d=>d.kind===k&&d.station===s&&d.issue))]));
    const missing=Object.fromEntries(["metar","taf"].map(k=>[k,stations.filter(s=>!coverage[k].includes(s))]));
    const extraction_ok=upstream.ok&&diagnostics.length>0&&diagnostics.every(d=>d.station&&d.issue&&d.terminator);
    const complete_coverage=missing.metar.length===0&&missing.taf.length===0;
    const result = Response.json({source:"IPMA",phase:"isolated-test",utc:new Date().toISOString(),upstream_status:upstream.status,elapsed_ms:Date.now()-start,metar_elements:metar,taf_elements:taf,expected_elements_found:upstream.ok && metar>0 && taf>0,extraction_ok,complete_coverage,missing,coverage,diagnostics,collection_enabled:false},{headers:{"Cache-Control":"public, max-age=300"}});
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
