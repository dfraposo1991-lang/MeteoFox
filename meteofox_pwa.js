/* Installation is strictly optional. No SW registration, cache interception or weather data. */
(() => {
  const apple = /iPhone|iPad|iPod/i.test(navigator.userAgent || '') ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /\bAndroid\b/i.test(navigator.userAgent || '') ||
    navigator.userAgentData?.platform?.toLowerCase() === 'android';
  const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches ||
    matchMedia('(display-mode: fullscreen)').matches ||
    matchMedia('(display-mode: minimal-ui)').matches;
  const webview = /\bwv\b/i.test(navigator.userAgent || '') ||
    document.documentElement.classList.contains('mf-apk-webview');
  const onlineSite = location.protocol === 'https:' && location.hostname === 'meteofox.pt';
  const labels = {
    pt:'Instalar no iPhone/iPad',en:'Install on iPhone/iPad',es:'Instalar en iPhone/iPad',fr:'Installer sur iPhone/iPad',
    de:'Auf iPhone/iPad installieren',it:'Installa su iPhone/iPad',ru:'Установить на iPhone/iPad',uk:'Встановити на iPhone/iPad',zh:'在 iPhone/iPad 上安装'
  };
  if (apple && !android && !installed && !webview && onlineSite) {
    for (const link of document.querySelectorAll('[data-mf-pwa-install]')) {
      const language = document.documentElement.lang.split('-')[0];
      link.textContent = labels[language] || labels.en;
      link.hidden = false;
    }
  }
  // Browser-install button, only on the dedicated instructions page and only
  // if the browser supplies a native install prompt. Safari uses Share.
  const instructions = document.getElementById('pwa-instructions');
  if (!instructions) return;
  let saved = '';
  try { saved = localStorage.getItem('meteofox.language') || ''; } catch {}
  const chosen = new URLSearchParams(location.search).get('lang');
  // Same local hint as the portal. This is not a country-of-connection
  // lookup; neither time zone nor locale is transmitted or stored.
  function initialInstructionsLanguage() {
    try {
      const zone = String(Intl.DateTimeFormat().resolvedOptions().timeZone || '').toLowerCase();
      if (['europe/lisbon','atlantic/madeira','atlantic/azores','portugal'].includes(zone)) return 'pt';
      if (/^[a-z_]+\/[a-z_]+(?:\/[a-z_]+)?$/.test(zone) && !zone.startsWith('etc/')) return 'en';
    } catch {}
    try {
      const hint = String(navigator.language || navigator.languages?.[0] || '').toLowerCase();
      const parts = hint.split('-');
      const region = parts[1]?.length === 4 ? parts[2] : parts[1];
      if (region === 'pt') return 'pt';
      if (hint) return hint === 'pt' ? 'pt' : 'en';
    } catch {}
    return 'pt';
  }
  const language = ['pt','en'].includes(chosen) ? chosen :
    (Object.hasOwn(labels,saved) ? (saved === 'pt' ? 'pt' : 'en') : initialInstructionsLanguage());
  document.documentElement.lang = language === 'pt' ? 'pt-PT' : 'en-GB';
  instructions.querySelectorAll('[data-pwa-language]').forEach(section => {
    section.hidden = section.dataset.pwaLanguage !== language;
  });
  const button = instructions.querySelector('[data-pwa-prompt]');
  button.textContent = language === 'pt' ? 'Instalar MeteoFox' : 'Install MeteoFox';
  const status = instructions.querySelector('[data-pwa-status]');
  if (installed) status.textContent = language === 'pt' ?
    'Já estás a utilizar a aplicação web.' : 'You are already using the web app.';
  if (!installed && !apple && !webview && onlineSite) {
    let pending = null;
    addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      pending = event;
      button.hidden = false;
    });
    button.addEventListener('click', async () => {
      if (!pending) return;
      const event = pending;
      pending = null;
      button.hidden = true;
      // Invocation must happen immediately within the user's click gesture.
      try { await event.prompt(); } catch {}
    });
    addEventListener('appinstalled', () => {
      pending = null;
      button.hidden = true;
      status.textContent = language === 'pt' ? 'Aplicação instalada.' : 'App installed.';
    });
  }
})();
