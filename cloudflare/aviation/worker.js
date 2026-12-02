export default {
 async fetch(request, env) {
  const url = new URL(request.url);
  if (request.method !== "GET") return new Response("Method not allowed", {status:405});
  if (url.pathname !== "/" && url.pathname !== "/health") return new Response("Not found",{status:404});
  try {
   const row = await env.DB.prepare("SELECT 1 AS ok").first();
   return Response.json({service:"MeteoFox Aviation",phase:"infrastructure-test",database:row?.ok===1,utc:new Date().toISOString(),collection_enabled:false},{headers:{"Cache-Control":"no-store"}});
  } catch {
   return Response.json({service:"MeteoFox Aviation",database:false,collection_enabled:false},{status:503,headers:{"Cache-Control":"no-store"}});
  }
 }
};
