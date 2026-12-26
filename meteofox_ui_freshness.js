(() => {
  'use strict';
  // This is an optional UI-only check, not a meteorological data synchronisation.
  // Never gate a page or load a fallback document on network/check failure.
  if (window.parent !== window || location.origin !== 'https://meteofox.pt' ||
      !['/','/index.html','/mapa.html'].includes(location.pathname) ||
      new URLSearchParams(location.search).get('embedded') === '1') return;
  const android = navigator.userAgentData?.platform?.toLowerCase() === 'android' ||
    /\bAndroid\b/i.test(navigator.userAgent) || document.documentElement.classList.contains('mf-apk-webview');
  // Apple browsers and installed web apps can keep a page alive between launches.
  const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent||'') ||
    (navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const standalone = navigator.standalone === true || window.matchMedia?.('(display-mode: standalone)').matches;
  if (!android && !apple && !standalone) return;
  const current = document.querySelector('meta[name="meteofox-ui-revision"]')?.content;
  const valid = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
  // Unstamped development or fallback pages don't check the public revision.
  if (!valid(current)) return;
  let lastCheck = 0, checking = false;
  const key = 'meteofox.ui.lastReload.v1';
  async function check() {
    const now = Date.now();
    if (checking || document.visibilityState === 'hidden' || navigator.onLine === false || now-lastCheck < 60000) return;
    lastCheck = now;
    checking = true;
    let fallbackTimer;
    try {
      let signal;
      if (typeof AbortSignal.timeout==='function') signal=AbortSignal.timeout(3500);
      else {
        const controller=new AbortController();
        fallbackTimer=setTimeout(()=>controller.abort(),3500);
        signal=controller.signal;
      }
      const result = await fetch('/meteofox_ui_version.json?t='+Math.floor(now/60000), {
        cache:'no-store', credentials:'same-origin', signal
      });
      if (!result.ok || document.visibilityState === 'hidden') return;
      const body = await result.text();
      if (body.length > 512) return;
      const revision = JSON.parse(body).revision;
      if (!valid(revision) || revision === current) return;
      const next = new URL(location.href);
      let previous;
      try { previous = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch {}
      // If an edge cache momentarily serves an older page, avoid any refresh loop.
      if (previous?.revision === revision && now-previous.time < 120000) return;
      const repeated = next.searchParams.get('mf_ui') === revision;
      if (repeated && !previous) return; // unavailable storage: never reload the same URL
      try { sessionStorage.setItem(key, JSON.stringify({revision,time:now})); }
      catch { if(repeated) return; }
      next.searchParams.set('mf_ui', revision);
      if (repeated) next.searchParams.set('mf_ui_try', String(Math.floor(now/120000)));
      else next.searchParams.delete('mf_ui_try');
      // Preserve current tab, query options and hash. Other resources keep normal caching.
      location.replace(next.href);
    } catch { /* no internet / unavailable marker: continue normally */ }
    finally { if(fallbackTimer!==undefined)clearTimeout(fallbackTimer); checking = false; }
  }
  window.addEventListener('pageshow',check);
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState === 'visible')check();});
  document.addEventListener('click',event=>{
    if(event.target instanceof Element && event.target.closest('.visual-nav [data-tab]'))setTimeout(check,200);
  });
  // The check runs after initial rendering, never in the critical loading path.
  setTimeout(check,1200);
})();
