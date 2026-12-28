// Optional isolated endpoint. This file is NOT deployed by existing MeteoFox workflows.
// It returns only the initial language hint; no browser identifiers, IP storage, KV, D1 or logs.
export default {
  fetch(request) {
    const headers = {
      'Cache-Control': 'private, no-store',
      'Vary': 'Origin',
      'Content-Type': 'application/json; charset=utf-8'
    };
    const origin = request.headers.get('Origin');
    if (origin !== 'https://meteofox.pt') return new Response(null, {status:403,headers});
    headers['Access-Control-Allow-Origin'] = origin;
    if (new URL(request.url).pathname !== '/locale') return new Response(null,{status:404,headers});
    if (request.method !== 'GET') return new Response(null,{status:405,headers:{...headers,Allow:'GET'}});
    const country = request.cf?.country;
    const language = country === 'PT' ? 'pt' :
      typeof country === 'string' && /^[A-Z]{2}$/.test(country) && country !== 'XX' ? 'en' : null;
    return new Response(JSON.stringify({language}), {headers});
  }
};
