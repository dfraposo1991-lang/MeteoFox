(() => {
  'use strict';

  const storageKey = 'meteofox.language';
  let savedLanguage;
  try { savedLanguage = localStorage.getItem(storageKey); } catch {}
  const languages = [
    {code:'pt',label:'Português',locale:'pt-PT',choose:'Idioma'},
    {code:'en',label:'English',locale:'en-GB',choose:'Language'},
    {code:'es',label:'Español',locale:'es-ES',choose:'Idioma'},
    {code:'fr',label:'Français',locale:'fr-FR',choose:'Langue'},
    {code:'de',label:'Deutsch',locale:'de-DE',choose:'Sprache'},
    {code:'it',label:'Italiano',locale:'it-IT',choose:'Lingua'},
    {code:'ru',label:'Русский',locale:'ru-RU',choose:'Язык'},
    {code:'uk',label:'Українська',locale:'uk-UA',choose:'Мова'},
    {code:'zh',label:'简体中文 · Chinese',locale:'zh-CN',choose:'语言'}
  ];
  // A device's civil time zone is a local hint, not network-geolocation.
  // Never transmit it, request permissions, or save an inferred language as a choice.
  function initialLanguageCode() {
    try {
      const zone = String(Intl.DateTimeFormat().resolvedOptions().timeZone || '').toLowerCase();
      if (['europe/lisbon', 'atlantic/madeira', 'atlantic/azores', 'portugal'].includes(zone)) return 'pt';
      if (/^[a-z_]+\/[a-z_]+(?:\/[a-z_]+)?$/.test(zone) && !zone.startsWith('etc/')) return 'en';
    } catch {}
    // UTC, fixed offsets and unavailable time zone: prefer the device's region hint.
    try {
      const hint = String(navigator.language || navigator.languages?.[0] || '').toLowerCase();
      const parts = hint.split('-');
      const region = parts[1]?.length === 4 ? parts[2] : parts[1];
      if (region === 'pt') return 'pt';
      if (hint) return hint === 'pt' ? 'pt' : 'en';
    } catch {}
    return 'pt';
  }
  const selectedLanguage = languages.find(x => x.code === savedLanguage) ||
    languages.find(x => x.code === initialLanguageCode()) || languages[0];
  const language = selectedLanguage.locale;
  document.documentElement.lang = language;

  const translatedAttributes = ['title', 'aria-label', 'alt', 'placeholder'];
  const skipSelector = 'script,style,textarea,code,[contenteditable],.mf-language-switch,.mf-language-menu';
  const bulletinPlaceholder = new Set(['Indisponível', 'Sem METAR disponível', 'Sem TAF disponível']);
  const phraseWords = new Set([
    'agora', 'anterior', 'arquivo', 'avisos', 'chuva', 'consulta', 'dados',
    'disponível', 'disponíveis', 'emissão', 'estações', 'expirado', 'imagem',
    'indisponível', 'início', 'nebulosidade', 'observação', 'previsto', 'prevista',
    'precipitação', 'previsão', 'predominante:', 'rajada', 'rajadas', 'referência', 'satélite',
    'segundo', 'seguinte', 'temperatura', 'validade', 'válido', 'vento', 'visibilidade'
  ]);
  let exact, phrases;
  function prepareTranslations() {
    const dictionary = selectedLanguage.code === 'en' ? english :
      Object.fromEntries(Object.entries(additionalTranslations).map(([source, values]) => [source, values[translationCodes.indexOf(selectedLanguage.code)] ?? english[source] ?? source]));
    exact = new Map(Object.entries(dictionary));
    const groups = new Map();
    for (const [source, target] of exact) {
      const lower = source.toLowerCase();
      if (!groups.has(lower) || source === lower) groups.set(lower, target);
    }
    const keys = [...groups.keys()].filter(key => {
      if (!/^\p{L}/u.test(key)) return false;
      if (phraseWords.has(key)) return true;
      return key.length >= 7 && (key.includes(' ') || /[а-яё]/i.test(key));
    }).sort((a, b) => b.length - a.length);
    const alternatives = keys.map(key => key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const pattern = new RegExp('(?<![\\p{L}\\p{N}_])(?:' + alternatives.join('|') + ')(?![\\p{L}\\p{N}_])', 'giu');
    phrases = text => text.replace(pattern, match => {
      const target = exact.get(match) ?? groups.get(match.toLowerCase());
      return language === 'de-DE' || language === 'zh-CN' ? target : /^\p{Lu}/u.test(match) ? target[0].toUpperCase() + target.slice(1) : target[0].toLowerCase() + target.slice(1);
    });
  }

  function translate(text) {
    if (language === 'pt-PT' || typeof text !== 'string' || !text.trim()) return text;
    if (!exact) prepareTranslations();
    const key = text.trim().replace(/\s+/g, ' ');
    const result = exact.get(key) ?? phrases(key);
    return result === key ? text : text.replace(/\S[\s\S]*\S|\S/, result);
  }
  window.MeteoFoxLanguage = { locale: language, translate };

  const tricolor = (a,b,c,vertical=false) => '<svg viewBox="0 0 30 20" aria-hidden="true">' +
    (vertical ? '<path fill="'+a+'" d="M0 0h10v20H0z"/><path fill="'+b+'" d="M10 0h10v20H10z"/><path fill="'+c+'" d="M20 0h10v20H20z"/>' :
    '<path fill="'+a+'" d="M0 0h30v6.67H0z"/><path fill="'+b+'" d="M0 6.67h30v6.66H0z"/><path fill="'+c+'" d="M0 13.33h30V20H0z"/>') + '</svg>';
  const flags = {
    es:'<svg viewBox="0 0 30 20" aria-hidden="true"><path fill="#aa151b" d="M0 0h30v20H0z"/><path fill="#f1bf00" d="M0 5h30v10H0z"/><path fill="#aa151b" d="M7 7h3v6H7z"/></svg>',
    fr:tricolor('#0055a4','#fff','#ef4135',true),
    de:tricolor('#111','#dd0000','#ffce00'),
    it:tricolor('#009246','#fff','#ce2b37',true),
    ru:tricolor('#fff','#0039a6','#d52b1e'),
    uk:'<svg viewBox="0 0 30 20" aria-hidden="true"><path fill="#0057b7" d="M0 0h30v10H0z"/><path fill="#ffd700" d="M0 10h30v10H0z"/></svg>',
    zh:'<svg viewBox="0 0 30 20" aria-hidden="true"><path fill="#de2910" d="M0 0h30v20H0z"/><path fill="#ffde00" d="M5 2l.9 2.8h3L6.5 6.5l.9 2.8L5 7.6 2.6 9.3l.9-2.8L1 4.8h3z"/><g fill="#ffde00"><circle cx="10" cy="2.7" r=".7"/><circle cx="12" cy="4.3" r=".7"/><circle cx="12" cy="7" r=".7"/><circle cx="10" cy="9" r=".7"/></g></svg>',
    pt: '<svg viewBox="0 0 30 20" aria-hidden="true"><path fill="#d71920" d="M0 0h30v20H0z"/><path fill="#046a38" d="M0 0h12v20H0z"/><circle cx="12" cy="10" r="4.3" fill="none" stroke="#ffd442" stroke-width="1.2"/><path d="M9 7h6v4a3 3 0 0 1-6 0z" fill="#fff" stroke="#d71920" stroke-width="1"/><path d="M12 8.5v3.6m-1.6-2h3.2" fill="none" stroke="#06538a" stroke-width="1"/></svg>',
    en: '<svg viewBox="0 0 30 20" aria-hidden="true"><path fill="white" d="M0 0h30v20H0z"/><path fill="#c8102e" d="M12.5 0h5v20h-5zM0 7.5h30v5H0z"/></svg>'
  };

  function addSwitch() {
    if (window.parent !== window || new URLSearchParams(location.search).get('embedded') === '1') return;
    const target = document.querySelector('[data-mf-language-target]') || document.querySelector('header');
    if (!target || document.querySelector('.mf-language-switch')) return;
    const controls = document.createElement('div');
    controls.className = 'mf-language-switch';
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'mf-language-trigger';
    trigger.lang = selectedLanguage.locale;
    trigger.title = selectedLanguage.choose + ' · ' + selectedLanguage.label;
    trigger.setAttribute('aria-label', trigger.title);
    trigger.setAttribute('aria-expanded', 'false');
    trigger.setAttribute('aria-controls', 'mf-language-menu');
    trigger.innerHTML = flags[selectedLanguage.code] + '<span class="mf-language-caret" aria-hidden="true">▾</span>';
    controls.append(trigger);
    const menu = document.createElement('div');
    menu.id = 'mf-language-menu';
    menu.className = 'mf-language-menu';
    menu.setAttribute('role','group');
    menu.setAttribute('aria-label',selectedLanguage.choose);
    menu.hidden = true;
    for (const {code,label,locale} of languages) {
      const button = document.createElement('button');
      button.type = 'button';
      button.lang = locale;
      button.title = label;
      button.setAttribute('aria-pressed', String(locale === language));
      button.innerHTML = flags[code];
      const text = document.createElement('span');
      text.textContent = label;
      button.append(text);
      button.addEventListener('click', () => {
        try {
          // A deliberate click is a choice even when it matches the automatic default.
          localStorage.setItem(storageKey, code);
          if (locale === language) { close(true); return; }
          location.reload();
        } catch { close(true); }
      });
      menu.append(button);
    }
    function close(focus = false) {
      menu.hidden = true;
      trigger.setAttribute('aria-expanded','false');
      if(focus) trigger.focus({preventScroll:true});
    }
    function open() {
      const rect = trigger.getBoundingClientRect();
      menu.hidden = false;
      trigger.setAttribute('aria-expanded','true');
      const width = menu.offsetWidth, height = menu.offsetHeight;
      menu.style.left = Math.max(8,Math.min(rect.right-width,window.innerWidth-width-8))+'px';
      menu.style.top = Math.max(8,Math.min(rect.bottom+6,window.innerHeight-height-8))+'px';
      menu.querySelector('[aria-pressed="true"]')?.focus({preventScroll:true});
    }
    trigger.addEventListener('click',()=>menu.hidden?open():close(true));
    document.addEventListener('click',event=>{if(!menu.hidden&&!controls.contains(event.target)&&!menu.contains(event.target))close();});
    document.addEventListener('keydown',event=>{if(!menu.hidden&&event.key==='Escape'){event.preventDefault();close(true);}});
    window.addEventListener('resize',()=>{if(!menu.hidden)close();});
    // A scroll of the page can move the anchor; a scroll inside the menu must not dismiss it.
    window.addEventListener('scroll',event=>{if(!menu.hidden&&(!(event.target instanceof Node)||!menu.contains(event.target)))close();},{capture:true,passive:true});
    target.append(controls);
    document.body.append(menu);
  }

  function start() {
    addSwitch();
    if (language === 'pt-PT') return;
    const translatedText = new WeakMap();
    function localizeText(node) {
      if (!node.parentElement || node.parentElement.closest(skipSelector)) return;
      const text = node.data;
      if (translatedText.get(node) === text) return;
      if (node.parentElement.closest('pre:not(.ru-decoded-report)') && !bulletinPlaceholder.has(text.trim())) return;
      const localized = node.parentElement.closest('.ru-decoded-report')
        ? text.split('\n').map(translate).join('\n') : translate(text);
      translatedText.set(node, localized);
      if (localized === text) return;
      const option = node.parentElement.closest('option');
      if (option && !option.hasAttribute('value')) option.value = option.value;
      node.data = localized;
    }
    const translatedValues = new WeakMap();
    function localizeAttributes(element) {
      if (element.closest(skipSelector)) return;
      let previous = translatedValues.get(element);
      for (const attr of translatedAttributes) {
        const value = element.getAttribute(attr);
        if (!value || previous?.get(attr) === value) continue;
        const localized = translate(value);
        if (!previous) translatedValues.set(element, previous = new Map());
        previous.set(attr, localized);
        if (localized !== value) element.setAttribute(attr, localized);
      }
    }
    function localize(node) {
      if (node.nodeType === Node.TEXT_NODE) return localizeText(node);
      if (node.nodeType !== Node.ELEMENT_NODE || node.closest(skipSelector)) return;
      localizeAttributes(node);
      node.querySelectorAll(translatedAttributes.map(attr => '[' + attr + ']').join(',')).forEach(localizeAttributes);
      const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) localizeText(walker.currentNode);
    }
    localize(document.documentElement);
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'attributes') localizeAttributes(record.target);
        else if (record.type === 'characterData') localizeText(record.target);
        else for (const node of record.addedNodes) localize(node);
      }
    });
    observer.observe(document.documentElement, {
      subtree: true, childList: true, characterData: true,
      attributes: true, attributeFilter: translatedAttributes
    });
  }

  document.addEventListener('DOMContentLoaded', start, { once: true });

  const english = {
  "Precipitação · mm/3 h": "Precipitation · mm/3 h",
  "Período de precipitação": "Precipitation period",
  "A consultar precipitação de 3 h…": "Loading 3 h precipitation…",

  "Precipitação · mm/6 h": "Precipitation · mm/6 h",
  "Nebulosidade total · %": "Total cloud cover · %",
  "Área B · prazos de 6 h · estatísticas dos quatro prazos do dia": "Area B · 6 h steps · statistics of four daily samples",
  "Área A · precipitação comparável IFS/GFS/ICON; restantes campos quando disponíveis": "Area A · IFS/GFS/ICON precipitation comparison; other fields when available",

  "Meteograma simplificado": "Simplified meteogram",
  "Com perfil de nuvens": "With cloud profile",
  "Horas de validade em UTC.": "Validity times in UTC.",
  "Legendas do meteograma": "Meteogram legends",
  "Perfil de nuvens": "Cloud profile",
  "Condições próximas da saturação em água": "Near water saturation",
  "Condições compatíveis com saturação em gelo": "Conditions compatible with ice saturation",
  "Indício fraco de nuvens, fase indeterminada": "Weak cloud signal, phase undetermined",
  "Isotérmica de 0 °C": "0 °C isotherm",
  "Potencial de convecção profunda": "Deep convection potential",
  "Altitudes em pés acima do terreno (ft AGL). A intensidade das cores representa a força do sinal, não uma probabilidade calibrada.": "Heights in feet above ground (ft AGL). Colour intensity represents signal strength, not a calibrated probability.",
  "Nuvens e visibilidade": "Clouds and visibility",
  "Teto estimado de nuvens, em ft AGL": "Estimated cloud ceiling, in ft AGL",
  "Teto de nuvens (GFS), em ft AGL": "Cloud ceiling (GFS), in ft AGL",
  "Sem teto diagnosticado pelo GFS": "No ceiling diagnosed by GFS",
  "Ceiling · GFS": "Ceiling · GFS",
  "Base provável de nuvens, em ft AGL": "Likely cloud base, in ft AGL",
  "Cobertura de nuvens baixas, médias e altas (%)": "Low, middle and high cloud cover (%)",
  "Sem nuvens detetadas": "No cloud detected",
  "Sem indicação disponível": "No indication available",
  "Visibilidade · GFS": "Visibility · GFS",
  "Visibilidade reduzida (GFS)": "Reduced visibility (GFS)",
  "Visibilidade muito reduzida (GFS)": "Very reduced visibility (GFS)",
  "Teto entre 500 e 1499 ft": "Ceiling between 500 and 1499 ft",
  "Teto inferior a 500 ft": "Ceiling below 500 ft",
  "T tem prioridade sobre BN. Toca na célula de nuvens ou visibilidade para consultar os detalhes disponíveis.": "T takes precedence over BN. Tap the cloud or visibility cell for available details.",
  "Meteorologia à superfície": "Surface weather",
  "Temperatura a 2 m (°C)": "Temperature at 2 m (°C)",
  "Sentido do vento; direção de origem em graus no detalhe": "Wind flow direction; source direction in degrees in the detail",
  "Vento em nós": "Wind in knots",
  "Rajadas de 25 a 44 kt": "Gusts from 25 to 44 kt",
  "Rajadas a partir de 45 kt": "Gusts of 45 kt or more",
  "Precipitação acumulada (mm/3 h)": "Accumulated precipitation (mm/3 h)",
  "Neve em mm de equivalente em água": "Snow in mm of water equivalent",
  "Horas de validade em UTC. Toca no perfil para ler a temperatura, a humidade e o potencial experimental de gelo, quando disponível.": "Forecast times in UTC. Tap the profile for temperature, humidity and experimental icing potential, when available.",
  "Tipo de mapa": "Map view",
  "Estações": "Stations",
  "Municípios": "Municipalities",
  "Distritos": "Districts",
  "Média": "Average",
  "Média das estações": "Station average",
  "Estações utilizadas": "Stations used",
  "Traços: 0,05 mm por estação": "Trace: 0.05 mm per station",
  "Estações junto ao limite": "Stations near a boundary",
  "Estações sem correspondência geográfica": "Stations without a geographic match",
  "A carregar limites administrativos…": "Loading administrative boundaries…",
  "Limites administrativos indisponíveis. Mantêm-se as estações.": "Administrative boundaries unavailable. Stations remain visible.",

  "Potencial de Trovoada": "Thunderstorm Potential",
  "Potencial de Convecção": "Convective Potential",
  "TCU/CB experimental": "Experimental TCU/CB",
  "Método NOAA/NWS · Dados ECMWF IFS": "NOAA/NWS method · ECMWF IFS data",
  "IndexCON (referência científica)": "IndexCON (scientific reference)",
  "Lightning · ECMWF OpenCharts ↗": "Lightning · ECMWF OpenCharts ↗",
  "Não são apresentados dados simulados.": "Simulated data are not displayed.",
  "(mm/3 h)": "(mm/3h)",
  "(parcela de superfície)": "(surface portion)",
  "). Reposição segura do GeoColour.": "). Safe replacement of GeoColour.",
  "+ Avisos": "+ Warnings",
  "+ Produtos": "+ Products",
  ", não substituem avisos ICAO.": ", do not replace ICAO notices.",
  ", кучево-дождевые облака": ", cumulonimbus clouds",
  ", мощные кучевые облака": ", powerful cumulus clouds",
  ", порывы до": ", gusts up",
  "-го числа,": "- number",
  "-е число,": "-th number",
  "/4 indicadores)": "/4 indicators)",
  "/4 indicadores) · verificar fontes": "/4 indicators) · check sources",
  "/4 modelos disponíveis": "/4 models available",
  "0 mm": "0mm",
  "10 min (áreas)": "10 min (areas)",
  "12 h (mm)": "12h (mm)",
  "12 horas": "12 hours",
  "24 h (mm)": "24h (mm)",
  "24 h UTC": "24h UTC",
  "24 horas": "24 hours",
  "4/4 indicadores NOAA disponíveis": "4/4 NOAA indicators available",
  "4/4 indicadores NOAA disponíveis ·": "4/4 NOAA indicators available ·",
  "6 h (mm)": "6h (mm)",
  "6 horas": "6 hours",
  "7 dias": "7 days",
  ":00 UTC": ":00UTC",
  ":00 UTC до": ":00 UTC to",
  "; точка росы:": "; dew point:",
  "A aguardar SYNOP": "Waiting for SYNOP",
  "A aguardar as cartas ECMWF:": "Waiting for ECMWF letters:",
  "A aguardar atualização…": "Waiting for update…",
  "A aguardar consulta…": "Waiting for data…",
  "A aguardar dados MetPy da mesma execução ECMWF. MLCAPE/MLCIN: camada média de 100 hPa; MUCAPE/MUCIN: parcela mais instável nos primeiros 300 hPa. Valores experimentais, não observações.": "Waiting for MetPy data from the same ECMWF run. MLCAPE/MLCIN: 100 hPa middle layer; MUCAPE/MUCIN: most unstable portion in the first 300 hPa. Experimental values, not observations.",
  "A aguardar parâmetros termodinâmicos e cinemáticos do mesmo perfil. Aproximações de camadas fixas, não SCP/STP operacionais: não substituem SRH e shear efetivos nem constituem previsão de supercélulas ou tornados.": "Waiting for thermodynamic and kinematic parameters of the same profile. Fixed layer approaches, not operational SCP/STP: do not replace effective SRH and shear nor constitute a supercell or tornado forecast.",
  "A aguardar perfil…": "Waiting for profile…",
  "A atualizar METAR e TAF…": "Updating METAR and TAF…",
  "A atualizar indicadores NOAA…": "Updating NOAA indicators…",
  "A camada é disponibilizada pelo Windy. Se o painel não carregar, verifica a ligação à Internet ou abre": "The layer is provided by Windy. If the dashboard doesn't load, check your internet connection or open",
  "A carregar": "Loading",
  "A carregar alertas…": "Loading alerts…",
  "A carregar avisos…": "Loading warnings…",
  "A carregar mapa…": "Loading map…",
  "A carregar os dados ECMWF experimentais…": "Loading experimental ECMWF data…",
  "A carregar radar…": "Loading radar…",
  "A carregar série temporal NOAA…": "Loading NOAA time series…",
  "A carregar vento…": "Carrying wind…",
  "A carregar…": "Loading…",
  "A cobertura depende da NOAA": "Coverage depends on NOAA",
  "A consultar OGIMET…": "Checking OGIMET…",
  "A consultar dados ECMWF de Lisboa…": "Consulting ECMWF data from Lisbon…",
  "A consultar dados de aviação…": "Consulting aviation data…",
  "A consultar horas de radar RainViewer…": "Checking RainViewer radar hours…",
  "A consultar horários UTC": "Checking UTC times",
  "A consultar previsão ECMWF…": "Consulting ECMWF forecast…",
  "A consultar previsões ECMWF e observações METAR/SYNOP…": "Consulting ECMWF forecasts and METAR/SYNOP observations…",
  "A consultar quatro modelos…": "Consulting four models…",
  "A consultar…": "Checking…",
  "A iniciar…": "Starting…",
  "A obter dados NOAA…": "Getting NOAA data…",
  "A obter dados internacionais…": "Obtaining international data…",
  "A obter os boletins mundiais…": "Getting the global bulletins…",
  "A obter previsão ECMWF IFS…": "Loading ECMWF IFS forecast…",
  "A procurar pares de previsão ECMWF e radiossondagem observada às 12 UTC…": "Looking for pairs of ECMWF forecast and observed radiosonde at 12 UTC…",
  "A velocidade do vento solar e o Kp não fornecem, por si só, uma previsão quantitativa do arrasto orbital, carregamento ou dose de radiação. Para avaliação de risco são necessários produtos específicos, órbita e características do veículo.": "Solar wind speed and Kp do not, by themselves, provide a quantitative prediction of orbital drag, loading, or radiation dose. Specific products, orbit and vehicle characteristics are required for risk assessment.",
  "A verificar…": "Checking…",
  "AGL (aprox.)": "AGL (approx.)",
  "AGL (aprox.) ·": "AGL (approx.) ·",
  "API meteorológica indisponível (": "Weather API unavailable (",
  "Abaixo do nível do mar": "Below sea level",
  "Abrir mapa em ecrã inteiro": "Open map in full screen",
  "Abrir mapa meteorológico interativo em grande": "Open the full-size interactive weather map",
  "Acumulado SYNOP recente indisponível": "Accumulated recent SYNOP unavailable",
  "Aeródromo": "Aerodrome",
  "Aeródromos": "Aerodromes",
  "Agendado": "Scheduled",
  "Agendados": "Scheduled",
  "Agora": "Now",
  "Alentejo e Algarve": "Alentejo and Algarve",
  "Alertas NOAA SWPC": "NOAA SWPC Alerts",
  "Alertas NOAA SWPC · mensagens recentes": "NOAA SWPC Alerts · recent messages",
  "Alertas NOAA, não são avisos ICAO SWX. Consultar avisos ICAO no acesso acima.": "NOAA alerts are not ICAO SWX warnings. See ICAO notices in the access above.",
  "Altas": "Highs",
  "Alterar velocidade da animação": "Change animation speed",
  "Altitude em metros": "Altitude in metres",
  "Altitude · toca no mapa": "Altitude · tap on the map",
  "Altitudes em pés acima do nível de partida da parcela (AGL aproximado); pressão entre parênteses. O LCL é uma estimativa de base convectiva, não uma observação de nuvens. TCU e CB não podem ser identificados nem ter os topos determinados apenas com estes perfis.": "Altitudes in feet above parcel starting level (approximate AGL); pressure in parentheses. The LCL is a convective-based estimate, not a cloud observation. TCU and CB cannot be identified or have their tops determined using these profiles alone.",
  "Altura do topo das nuvens": "Cloud top height",
  "Altura do topo das nuvens · Cloud Type Modified": "Cloud top height · Cloud Type Modified",
  "Alturas AGL indisponíveis:": "AGL heights unavailable:",
  "Alturas hipsométricas indisponíveis": "Hypsometric heights unavailable",
  "Ambiente espacial e riscos orbitais": "Space environment and orbital hazards",
  "Ambiente potencialmente organizado": "Potentially organized environment",
  "Ampliar meteograma ECMWF da localidade selecionada": "Enlarge ECMWF meteogram of the selected location",
  "Ampliar sondagens previstas ECMWF e hodógrafo para Porto, Lisboa e Beja": "Expand planned ECMWF and hodograph surveys for Porto, Lisbon and Beja",
  "Animar": "Animate",
  "Animar vento": "Animate wind",
  "Animação": "Animation",
  "Análise experimental": "Experimental analysis",
  "Arquivo MeteoFox / WMS": "MeteoFox/WMS file",
  "Arquivo de previsões ECMWF 12Z indisponível. Não é possível comparar datas.": "ECMWF 12Z forecast file unavailable. It is not possible to compare dates.",
  "As cartas +9 a +54 h ainda não foram publicadas": "Letters +9 to +54 h have not yet been published",
  "As curvas são alinhadas pela hora válida da previsão (UTC), não pelo índice da série.": "The curves are aligned by the forecast valid time (UTC), not the series index.",
  "As imagens Meteosat animadas estão disponíveis apenas no mapa em grande, para manter esta página leve.": "Animated Meteosat images are only available on the large map, to keep this page light.",
  "Atenção: METAR emitido há": "Attention: METAR issued",
  "Ativa o radar e/ou o satélite. As horas apresentadas são UTC verificadas.": "Activates the radar and/or satellite. Times shown are verified UTC.",
  "Ativa uma camada com imagens temporais disponíveis.": "Activates a layer with available temporal images.",
  "Ativo": "Active",
  "Ativos": "Active",
  "Atualização parcial (": "Partial update (",
  "Aviso": "Warning",
  "Aviso invalido": "Invalid notice",
  "Aviso meteorológico": "Weather warning",
  "Aviso meteorológico planeado": "Planned weather warning",
  "Avisos": "Warnings",
  "Avisos centrais indisponíveis": "Central notices unavailable",
  "Avisos e impactos aeronáuticos": "Aviation warnings and impacts",
  "Avisos indisponíveis": "Warnings unavailable",
  "Avisos meteorológicos": "Weather warnings",
  "Avisos por unidade": "Warnings per unit",
  "Avisos publicados": "Published warnings",
  "Avisos publicados ·": "Published warnings ·",
  "Avisos · +": "Warnings · +",
  "Açores": "Azores",
  "Açores ·": "Azores ·",
  "B indisponível": "B unavailable",
  "Baixa": "Low",
  "Baixas": "Casualties",
  "Baixas + altas": "Lows + highs",
  "Baixas + médias": "Lows + mids",
  "Bandeira": "Flag",
  "Bandeira em vigor": "Flag warning in effect",
  "Bandeira planeado": "Scheduled flag warning",
  "Base das nuvens e potencial convectivo previsto": "Cloud base and predicted convective potential",
  "Base estimada (LCL)": "Estimated cloud base (LCL)",
  "Base estimada (LCL) · ft AGL (hPa)": "Estimated basis (LCL) ft AGL (hPa)",
  "Base nuvens": "Cloud base",
  "Biblioteca cartográfica indisponível": "Cartographic library unavailable",
  "Boletins aeronáuticos originais": "Original aeronautical bulletins",
  "Bunkers direita": "Bunkers right",
  "Bunkers esquerda": "Left Bunkers",
  "Bz interplanetário": "Interplanetary Bz",
  "CAPE de referência": "Reference CAPE",
  "CB · potencial previsto · ft AGL (hPa)": "CB · predicted potential · ft AGL (hPa)",
  "CENTRO DE ANÁLISE METEOROLÓGICA": "WEATHER ANALYSIS CENTER",
  "Calculado": "Calculated",
  "Calculado ·": "Calculated ·",
  "Camada Meteosat não encontrada": "Meteosat layer not found",
  "Camada de radar RainViewer sobre cartografia OpenStreetMap": "RainViewer radar layer over OpenStreetMap cartography",
  "Camada de radar RainViewer sobre cartografia OpenStreetMap · animação temporal": "RainViewer radar layer over OpenStreetMap cartography · temporal animation",
  "Campo magnético interplanetário": "Interplanetary magnetic field",
  "Campo magnético interplanetário · Bz": "Interplanetary magnetic field · Bz",
  "Categoria determinada pela condição mais restritiva de visibilidade e teto. SM = milha terrestre. Classificação indicativa baseada no METAR disponível; não substitui informação aeronáutica oficial.": "Category determined by the most restrictive visibility and ceiling condition. SM = statute mile. Indicative classification based on the available METAR; does not replace official aeronautical information.",
  "Centro": "Center",
  "Centro de Análise Meteorológica": "Weather Analysis Centre",
  "Chuva": "Rain",
  "Chuva e Rajadas": "Rain and Gusts",
  "Chuva e Rajadas · ECMWF IFS": "Rain and Gusts · ECMWF IFS",
  "Cinemática": "Kinematics",
  "Cinemática experimental": "Experimental kinematics",
  "Cinemática experimental · alturas AGL aproximadas (integração hipsométrica). Shear vetorial em kt; SRH com movimento Bunkers à direita. Direção de deslocação da tempestade (para onde vai).": "Experimental kinematics · approximate AGL heights (hypsometric integration). Vector shear in kt; SRH with Bunkers movement on the right. Direction of travel of the storm (where it is going).",
  "Cisalhamento": "Wind shear",
  "Cisalhamento 0–6 km": "Shear 0–6 km",
  "Classificação indisponível por dados insuficientes": "Classification unavailable due to insufficient data",
  "Classificação visual calculada a partir do METAR disponível. BLU/WHT/GRN/YLO1/YLO2/AMB/RED e VFR/MVFR/IFR/LIFR são escalas distintas. As observações podem estar desatualizadas; a categoria não substitui informação aeronáutica oficial. Ao selecionar um marcador são apresentados os boletins originais.": "Visual classification calculated from the available METAR. BLU/WHT/GRN/YLO1/YLO2/AMB/RED and VFR/MVFR/IFR/LIFR are different scales. Observations may be out of date; the category does not replace official aeronautical information. When selecting a marker, the original bulletins are displayed.",
  "Cloud Type Modified indisponível": "Cloud Type Modified unavailable",
  "Cloud Type Modified indisponível ·": "Cloud Type Modified unavailable ·",
  "Cloudflare · snapshot": "Cloudflare snapshot",
  "Comparar Skew-T ECMWF das 12Z com radiossondagem real de Lisboa às mesmas 12Z": "Compare Skew-T ECMWF at 12Z with real Lisbon radiosonde at the same 12Z",
  "Comparação apenas quando previsão e observação têm exatamente a mesma validade nominal de 12 UTC. O ECMWF deve ter sido emitido antes dessa validade. A resolução vertical do modelo é inferior à da radiossondagem. Dados observados: University of Wyoming / estação 08579 quando existe perfil bruto; alternativa visual: página oficial IPMA, sem correspondência automática de data; os diagnósticos termodinâmicos são calculados pelo MeteoFox e continuam experimentais. Nunca são substituídos por perfis fictícios.": "Comparison only when prediction and observation have exactly the same nominal validity of 12 UTC. The ECMWF must have been issued before this validity. The vertical resolution of the model is lower than that of radiosonde. Observed data: University of Wyoming / station 08579 when raw profile exists; visual alternative: official IPMA page, without automatic date matching; thermodynamic diagnostics are calculated by MeteoFox and remain experimental. They are never replaced by fictitious profiles.",
  "Comparação de modelos": "Model comparison",
  "Comparação de modelos numéricos": "Comparison of numerical models",
  "Comparação diária por variável": "Daily comparison by variable",
  "Comparação diária por variável · próximos 3 dias": "Daily comparison by variable · next 3 days",
  "Componente magnética": "Magnetic component",
  "Componente magnética · nT": "Magnetic component nT",
  "Confirmar sempre produto, área afetada, hora UTC, validade, severidade e evolução prevista. Kp, raios X ou vento solar isoladamente não determinam a categoria de um aviso aeronáutico.": "Always confirm product, affected area, UTC time, validity, severity and expected evolution. Kp, X-rays or solar wind alone do not determine the category of an aeronautical warning.",
  "Considerações operacionais": "Operational considerations",
  "Consulta": "Consultation",
  "Consulta internacional indisponível": "International consultation unavailable",
  "Consulta mundial": "Worldwide consultation",
  "Consultar avisos oficiais, severidade, áreas afetadas e períodos de validade": "Consult official warnings, severity, affected areas and validity periods",
  "Consultar fonte": "Consult source",
  "Contexto de risco para rotas polares e elevada altitude": "Risk context for polar routes and high altitude",
  "Contexto para alterações de densidade termosférica e arrasto em LEO": "Context for thermospheric density changes and drag in LEO",
  "Continente": "Continent",
  "Controlos Meteosat e radar": "Meteosat and radar controls",
  "Convecção": "Convection",
  "Convecção profunda não favorecida pelo perfil": "Deep convection not favored by the profile",
  "Convecção severa": "Severe convection",
  "Convecção severa · cinemática estimada": "Severe convection estimated kinematics",
  "Convecção severa · Índices compostos experimentais": "Severe convection · Experimental composite indices",
  "Copiado": "Copied",
  "Copiar": "Copy",
  "Critérios indicativos (não operacionais): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR média 700–500 hPa ≥45% e": "Indicative criteria (non-operational): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, mean RH 700–500 hPa ≥45% and",
  "Critérios indicativos (não operacionais): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR média 700–500 hPa ≥45% e |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%, |CIN| ≤125 J/kg e temperatura no EL ≤−20 °C. Requerem LFC e EL identificados. Base LCL e EL em ft acima do nível de partida (hPa entre parênteses). O EL não é o topo real de uma nuvem; não confirma TCU/CB. Se o EL estiver acima do limite superior do perfil, a avaliação fica inconclusiva.": "Indicative criteria (non-operational): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, mean RH 700–500 hPa ≥45% and |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, RH ≥55%, |CIN| ≤125 J/kg and temperature in the EL ≤−20 °C. Require identified LFC and EL. Base LCL and EL in ft above starting level (hPa in parentheses). The EL is not the actual top of a cloud; does not confirm TCU/CB. If the EL is above the upper limit of the profile, the assessment is inconclusive.",
  "Cronograma temporal": "Timeline",
  "Cronograma temporal · UTC": "Timeline · UTC",
  "Cursor temporal UTC": "UTC time cursor",
  "Cursor temporal de observação UTC": "UTC observation time cursor",
  "Código": "Code",
  "Códigos ignorados (formato inválido):": "Ignored codes (invalid format):",
  "Cópia indisponível": "Copy unavailable",
  "DISPONIBILIDADE VARIÁVEL": "VARIABLE AVAILABILITY",
  "Dados de aviação incompletos": "Incomplete aviation data",
  "Dados de previsão.": "Forecast data.",
  "Dados indisponíveis": "Data unavailable",
  "Dados insuficientes": "Insufficient data",
  "Dados internacionais ainda não publicados (HTTP": "International data not yet published (HTTP",
  "Dados não publicados (HTTP": "Unpublished data (HTTP",
  "Dados ©": "Data ©",
  "Dados: NOAA SWPC": "Data: NOAA SWPC",
  "Desatualizado": "Outdated",
  "Desatualizado ·": "Outdated ·",
  "Descargas": "Lightning",
  "Descargas elétricas": "Electrical discharges",
  "Descargas:": "Lightning:",
  "Desconhecido": "Unknown",
  "Descrição do aviso": "Warning description",
  "Deslocar para consultar avisos futuros": "Scroll to see future notices",
  "Dia": "Day",
  "Diagnóstico Fog HTTP": "HTTP Fog Diagnostics",
  "Diagnóstico inconclusivo: dados essenciais indisponíveis": "Inconclusive diagnosis: essential data unavailable",
  "Diagnóstico indisponível:": "Diagnosis unavailable:",
  "Diagnóstico vertical": "Vertical diagnostics",
  "Diagnósticos calculados da previsão ECMWF": "ECMWF Forecast Calculated Diagnostics",
  "Diagnósticos calculados da radiossondagem observada": "Calculated diagnoses from observed radiosonding",
  "Diagnósticos complementares": "Complementary diagnostics",
  "Diagnósticos de cisalhamento e helicidade": "Shear and helicity diagnostics",
  "Diagrama Skew-T de níveis de pressão selecionados (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL e trajetória da parcela são estimativas de superfície calculadas com interpolação dos níveis disponíveis; a resolução vertical limitada pode afetar significativamente os resultados. Não representa uma radiossondagem observada; os valores são retirados do ponto de grelha ECMWF mais próximo.": "Skew-T diagram of selected pressure levels (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL and plot trajectory are surface estimates calculated with interpolation of available levels; limited vertical resolution can significantly affect results. It does not represent an observed radiosonde; values are taken from the nearest ECMWF grid point.",
  "Diagrama de sondagem deslocável horizontalmente": "Horizontally moveable drilling diagram",
  "Diagrama de temperatura e ponto de orvalho com escala logarítmica de pressão": "Temperature and dew point diagram with logarithmic pressure scale",
  "Diferença": "Difference",
  "Diferença = modelo − observado. As horas e intervalos são aproximados à resolução horária do modelo. A rajada METAR é uma observação reportada e pode não ser diretamente equivalente à rajada horária prevista. A precipitação é comparada apenas em intervalos de igual duração.": "Difference = model − observed. Times and intervals are approximate to the model's hourly resolution. The METAR gust is a reported observation and may not be directly equivalent to the forecast hourly gust. Precipitation is compared only at intervals of equal duration.",
  "Direção do vento": "Wind direction",
  "Disponibilidade e referência temporal": "Availability and time reference",
  "ECMWF IFS 0,25° / Open-Meteo": "ECMWF IFS 0.25° / Open-Meteo",
  "ECMWF IFS 0,25° via Open-Meteo": "ECMWF IFS 0.25° via Open-Meteo",
  "ECMWF IFS · Sondagens previstas": "ECMWF IFS · Planned drillings",
  "ECMWF IFS · run": "ECMWF IFS run",
  "ECMWF IFS × observações instrumentais": "ECMWF IFS × instrumental observations",
  "ECMWF IFS × инструментальные наблюдения": "ECMWF IFS × instrumental observations",
  "ECMWF/Open-Meteo indisponível (": "ECMWF/Open-Meteo unavailable (",
  "Elemento": "Element",
  "Elevada": "High",
  "Elevação": "Elevation",
  "Elevação ©": "Elevation ©",
  "Em vigor": "In effect",
  "Emissão há": "Issued",
  "Emissão recente": "Recent issue",
  "Erro nos dados SYNOP": "SYNOP data error",
  "Erro: biblioteca do mapa indisponível. Atualiza a página.": "Error: Map library unavailable. Refreshes the page.",
  "Escalas NOAA": "NOAA Scales",
  "Escolher visualização": "Choose view",
  "Escreve um ou vários códigos ICAO de quatro letras, separados por espaços. Exemplo:": "Write one or more four-letter ICAO codes, separated by spaces. Example:",
  "Estado": "State",
  "Estado à hora selecionada": "Status at selected time",
  "Estação": "Station",
  "Estação SYNOP": "SYNOP Station",
  "Estações civis e militares": "Civil and military stations",
  "Estações civis e militares · PT e Ilhas · horas UTC": "Civil and military stations · PT and Islands · UTC times",
  "Este navegador não suporta ficheiros gzip. Atualiza o Chrome ou Edge.": "This browser does not support gzip files. Update Chrome or Edge.",
  "Estilo ©": "Style ©",
  "Estimativas experimentais com altura hipsométrica AGL aproximada. Bunkers requer perfil até 6 km; SRH calculada para movimento Bunkers à direita. Direção do movimento indica para onde a tempestade se desloca. Não é aviso de tempo severo.": "Experimental estimates with approximate AGL hypsometric height. Bunkers require profile up to 6 km; SRH calculated for Bunkers movement to the right. Direction of movement indicates where the storm is moving. It is not a severe weather warning.",
  "Eventos de partículas energéticas e efeitos na eletrónica": "Energetic particle events and effects in electronics",
  "Evolução de Bz": "Evolution of Bz",
  "Evolução do índice Kp": "Evolution of the Kp index",
  "Ex.: EGLL LFPG KJFK LPPT": "Ex: EGLL LFPG KJFK LPPT",
  "Expandir painel do mapa": "Expand map panel",
  "Expirado": "Expired",
  "Expirados": "Expired",
  "Falha na atualização": "Update failed",
  "Falha na consulta:": "Query failed:",
  "Faltam variáveis horárias do meteograma": "Hourly variables are missing from the meteogram",
  "Fechar": "Close",
  "Fechar Skew-T e hodógrafo": "Close Skew-T and hodograph",
  "Fechar legendas": "Close subtitles",
  "Fechar meteograma ampliado": "Close enlarged meteogram",
  "Fenomeno invalido": "Invalid phenomenon",
  "Fenómenos": "Phenomena",
  "Ferramenta de apoio à análise meteorológica": "Meteorological analysis support tool",
  "Ferramentas de previsão ECMWF": "ECMWF Forecast Tools",
  "Fim UTC": "End (UTC)",
  "Fim da validade": "Valid until",
  "Fluxo de eletrões": "Electron flux",
  "Fluxo de eletrões GOES": "GOES electron flux",
  "Fluxo de protões": "Proton flux",
  "Fluxo de protões GOES": "GOES proton flux",
  "Fluxo raios X": "X-ray flux",
  "Fog MTG sem validação recente de imagens e horário UTC": "Fog MTG without recent validation of images and UTC time",
  "Fog RGB indisponível (": "Fog RGB unavailable (",
  "Fog RGB não validado; apenas GeoColour, sem mistura VIS / FOG": "Fog RGB not validated; just GeoColour, no VIS/FOG mix",
  "Fog sem instante UTC validado": "Fog without instant UTC validated",
  "Fonte NOAA": "Source NOAA",
  "Fonte central indisponível": "Central source unavailable",
  "Fonte central indisponível · últimos dados conservados": "Central source unavailable · last data kept",
  "Fonte oficial IPMA. Selecionar Lisboa e a mesma data/hora da previsão na página do IPMA. A correspondência de datas ainda não é automática.": "Official IPMA source. Select Lisbon and the same date/time as the forecast on the IPMA page. Date matching is not automatic yet.",
  "Fonte temporal": "Temporal source",
  "Fonte: ECMWF IFS Open Data": "Source: ECMWF IFS Open Data",
  "Fonte: ECMWF IFS Open Data (CC BY 4.0) · Área B a 0,1°. A chuva apresentada é acumulada nas últimas 3 horas. A escala de cores indica a intensidade das rajadas em nós. As barbelas representam o vento a 10 m.": "Source: ECMWF IFS Open Data (CC BY 4.0) · Area B at 0.1°. Rainfall is accumulated over the last 3 hours. The colour scale shows gust intensity in knots. Wind barbs show the wind at 10 m.",
  "Fonte: ECMWF IFS Open Data · licença CC BY 4.0. Produto experimental: os dados são gerados e validados por um processo separado. Se a atualização falhar, o portal principal mantém-se independente.": "Source: ECMWF IFS Open Data · CC BY 4.0 license. Experimental product: Data is generated and validated by a separate process. If the update fails, the main portal remains independent.",
  "Fonte: ECMWF IFS Open Data · sondagens previstas, não observadas": "Source: ECMWF IFS Open Data · forecasted, unobserved soundings",
  "Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA": "Source: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · dados de observação.": "Source: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · observation data.",
  "Fonte: RainViewer. A disponibilidade, cobertura e atraso das imagens dependem do fornecedor. O radar representa estimativas de precipitação e não substitui observações oficiais do IPMA.": "Source: RainViewer. Image availability, coverage, and delay are vendor dependent. The radar represents precipitation estimates and does not replace official IPMA observations.",
  "Fontes NOAA indisponíveis neste momento": "NOAA sources unavailable at this time",
  "Fontes NOAA indisponíveis neste momento · consultar ligações oficiais": "NOAA sources unavailable at this time · see official links",
  "Formato de dados internacionais inválido": "Invalid international data format",
  "Formato do manifesto inválido": "Invalid manifest format",
  "Formato invalido": "Invalid format",
  "Fotograma incompatível": "Incompatible frame",
  "Fotograma indisponível": "Frame unavailable",
  "Fox Analysis - síntese meteorológica": "Fox Analysis - meteorological synthesis",
  "Fox Analysis · Diagnóstico vertical": "Fox Analysis Vertical Diagnostics",
  "Fox Verified ·": "Fox Verified ·",
  "Fox Verified · Skew-T 12Z · Lisboa": "Fox Verified · Skew-T 12Z · Lisbon",
  "Fox Verified · comparação meteorológica": "Fox Verified weather comparison",
  "Fundo do mapa": "Map background",
  "G: tempestades geomagnéticas": "G: geomagnetic storms",
  "G: tempestades geomagnéticas · R: radio blackouts · S: tempestades de radiação solar. Não confundir com as categorias MOD/SEV dos avisos ICAO.": "G: geomagnetic storms · R: radio blackouts · S: solar radiation storms. Not to be confused with the MOD/SEV categories of ICAO notices.",
  "GNSS · Total Electron Content": "GNSS Total Electron Content",
  "GOES · Fluxo de eletrões": "GOES · Electron flux",
  "GOES · Fluxo de protões": "GOES · Proton flux",
  "GOES · Fluxo raios X": "GOES · X-ray flux",
  "GOES · classificação indicativa": "GOES · indicative classification",
  "GeoColour durante o dia e RGB Fog nas regiões noturnas, com transição automática. A camada está disponível no mapa meteorológico interativo.": "GeoColour during the day and RGB Fog in the night regions, with automatic transition. The layer is available on the interactive weather map.",
  "GeoJSON inválido": "Invalid GeoJSON",
  "Gravoso": "Severe",
  "Gravoso em vigor": "Severe warning in effect",
  "Gravoso planeado": "Scheduled severe warning",
  "Grelha Theta-E inválida": "Invalid Theta-E Grid",
  "Grelha inválida": "Invalid grid",
  "Gráfico de barras da velocidade do vento solar": "Solar wind speed bar chart",
  "HR 700–500 hPa": "RH 700–500 hPa",
  "HR média": "Mean RH",
  "Histórico": "History",
  "Histórico aeronáutico": "Aeronautical history",
  "Histórico aeronáutico · 24 h UTC": "Aeronautical history · 24 h UTC",
  "Histórico temporariamente indisponível.": "History temporarily unavailable.",
  "Hodógrafo": "Hodograph",
  "Hodógrafo das componentes horizontais do vento, em nós, por nível de pressão": "Hodograph of horizontal wind components, in knots, by pressure level",
  "Hodógrafo · vento observado (kt)": "Hodograph · observed wind (kt)",
  "Hodógrafo · vento previsto (kt)": "Hodograph · predicted wind (kt)",
  "Hora UTC": "UTC time",
  "Hora UTC:": "UTC time:",
  "Hora de emissão não verificável": "Unverifiable emission time",
  "Hora de validade UTC": "Valid time (UTC)",
  "Hora indisponível": "Unavailable time",
  "Hora não indicada": "Time not indicated",
  "Hora não verificável": "Unverifiable time",
  "Horas UTC": "UTC times",
  "Horas em UTC": "Time in UTC",
  "Horários indisponíveis:": "Unavailable times:",
  "Humidade média": "Mean humidity",
  "Humidade relativa": "Relative humidity",
  "ICAO ou nome": "ICAO or name",
  "Imagem NOAA não disponível neste momento. Consulta a fonte oficial.": "NOAA image not available at this time. Consult the official source.",
  "Imagem anterior": "Previous image",
  "Imagem anterior mantida": "Previous image retained",
  "Imagem anterior mantida ·": "Previous image maintained ·",
  "Imagem anterior mantida · sem horários mais recentes confirmados": "Previous image maintained · no latest times confirmed",
  "Imagem de satélite": "Satellite imagery",
  "Imagem seguinte": "Next image",
  "Impacto da absorção ionosférica nas comunicações HF": "Impact of ionospheric absorption on HF communications",
  "Indeterminada": "Undetermined",
  "Indeterminado": "Undetermined",
  "Indicadores comuns": "Common indicators",
  "Indicadores de perturbação ionosférica; cobertura regional dependente do produto": "Ionospheric disturbance indicators; product-dependent regional coverage",
  "Indisponível": "Unavailable",
  "Indisponível:": "Unavailable:",
  "Indisponível: previsão ECMWF, diagnóstico MetPy e perfil cinemático não correspondem à mesma validade.": "Unavailable: ECMWF prediction, MetPy diagnosis and kinematic profile do not correspond to the same validity.",
  "Informação de apoio — não certificada para uso operacional.": "Supporting Information — Not certified for operational use.",
  "Inibição CIN": "CIN inhibition",
  "Instabilidade": "Instability",
  "Instabilidade e cisalhamento favoráveis à organização potencial": "Instability and shear favorable to potential organization",
  "Instabilidade limitada; avaliar forçamento e humidade": "Limited instability; evaluate forcing and humidity",
  "Instabilidade presente; organização depende do ambiente": "Instability present; organization depends on the environment",
  "Interpretação operacional": "Operational interpretation",
  "Início UTC": "Start (UTC)",
  "Início da validade": "Valid from",
  "Kp · evolução recente": "Kp · recent evolution",
  "Kp · último valor": "Kp · last value",
  "Kp é um índice geomagnético global; não traduz diretamente impactos GNSS ou HF numa rota.": "Kp is a global geomagnetic index; does not directly translate GNSS or HF impacts into a route.",
  "LEVC · Аэропорт Валенсии": "LEVC Valencia Airport",
  "LEVC: boletins indisponíveis": "LEVC: bulletins unavailable",
  "LFC/EL não completos ou não identificados.": "LFC/EL not complete or not identified.",
  "LI observado": "LI observed",
  "LI observado ·": "LI observed ·",
  "LI: a verificar": "LI: to be checked",
  "LI: ativa VIS, Fog ou Radar": "LI: activates VIS, Fog or Radar",
  "LI: dados indisponíveis para": "LI: data unavailable for",
  "Leaflet indisponível": "Leaflet unavailable",
  "Legenda de avisos": "Warning legend",
  "Legenda do hodógrafo": "Hodograph legend",
  "Legendas": "Subtitles",
  "Legendas meteorológicas": "Weather captions",
  "Limitada pelo cisalhamento": "Limited by shear",
  "Lisboa": "Lisbon",
  "Lisboa / Humberto Delgado": "Lisbon / Humberto Delgado",
  "Lisboa / Portela": "Lisbon / Portela",
  "Lisboa 08579": "Lisbon 08579",
  "Lisboa 12 UTC": "Lisbon 12 UTC",
  "Lisboa e Vale do Tejo": "Lisbon and Tagus Valley",
  "Localidade": "Location",
  "A minha localização": "My location",
  "Outras localidades": "Other locations",
  "Selecionar": "Select",
  "A localizar…": "Locating…",
  "Localização atual": "Current location",
  "Localização indisponível": "Location unavailable",
  "Localização não autorizada": "Location not authorised",
  "Fora da Área A": "Outside Area A",
  "Localizar no mapa": "Locate on map",
  "Localização por confirmar": "Location to be confirmed",
  "Log10 do fluxo de raios X (W/m²)": "Log10 of X-ray flux (W/m²)",
  "Log10 fluxo integral ≥10 MeV (pfu)": "Log10 integral flux ≥10 MeV (pfu)",
  "Log10 fluxo integral ≥2 MeV": "Log10 integral flux ≥2 MeV",
  "Logótipo MeteoFox": "MeteoFox logo",
  "METAR consultados": "METAR consulted",
  "METAR indisponível": "METAR unavailable",
  "METAR original": "Original METAR",
  "METAR recente indisponível": "Recent METAR unavailable",
  "METAR/SPECI OGIMET · TAF NOAA, recolhidos pelo MeteoFox": "METAR/SPECI OGIMET · TAF NOAA, collected by MeteoFox",
  "MILITARY COLOUR CODE": "MILITARY COLOR CODE",
  "MODELO PRINCIPAL": "MAIN MODEL",
  "MODELO PRINCIPAL · ECMWF IFS · Dados de previsão.": "MAIN MODEL · ECMWF IFS · Forecast data.",
  "MTG Lightning Imager · atividade elétrica observada": "MTG Lightning Imager electrical activity observed",
  "Madeira": "Wood",
  "Madeira ·": "Wood ·",
  "Mais informações": "More information",
  "Manifesto HTTP": "HTTP Manifest",
  "Manifesto de cartas inválido": "Invalid letter manifest",
  "Manifesto de horários desatualizado": "Outdated timetable manifest",
  "Manifesto indisponível": "Manifest unavailable",
  "Mapa D-RAP": "D-RAP Map",
  "Mapa D-RAP · absorção HF": "D-RAP map · HF absorption",
  "Mapa ECMWF de precipitação em 3 horas": "ECMWF 3-Hour Precipitation Map",
  "Mapa ECMWF de rajadas": "ECMWF Gust Map",
  "Mapa NOAA OVATION de probabilidade de aurora": "NOAA OVATION aurora probability map",
  "Mapa de aurora": "Aurora map",
  "Mapa de aurora · hemisfério norte": "Aurora map · northern hemisphere",
  "Mapa de categorias meteorológicas dos aeródromos": "Map of aerodrome meteorological categories",
  "Mapa de estações SYNOP e acumulados de precipitação": "Map of SYNOP stations and precipitation accumulations",
  "Mapa de relevo original": "Original relief map",
  "Mapa físico mundial Natural Earth II": "Natural Earth II world physical map",
  "Mapa global NOAA D-RAP de absorção ionosférica": "NOAA D-RAP global map of ionospheric absorption",
  "Mapa interativo de aeródromos e imagens de satélite": "Interactive map of aerodromes and satellite imagery",
  "Mapa meteorológico": "Weather map",
  "Mapa meteorológico de aeródromos": "Aerodrome weather map",
  "Mapa: seleciona Portugal e Ilhas ou outra região": "Map: select Portugal and Islands or another region",
  "Mapas": "Maps",
  "Mapzen / Tilezen e fornecedores de dados": "Mapzen/Tilezen and data providers",
  "Mensagem NOAA SWPC": "NOAA SWPC Message",
  "Mensagem indisponível": "Message unavailable",
  "MetPy / ECMWF": "MetPy/ECMWF",
  "MeteoFox · Avisos": "MeteoFox · Warnings",
  "MeteoFox · Ferramenta de apoio à análise meteorológica": "MeteoFox · Meteorological analysis support tool",
  "MeteoFox · Space Weather · Dados: NOAA SWPC · Referências: ICAO / ESA · Horas em UTC": "MeteoFox · Space Weather · Data: NOAA SWPC · References: ICAO / ESA · Time in UTC",
  "MeteoFox — Centro de Análise Meteorológica": "MeteoFox — Weather Analysis Centre",
  "MeteoFox — Centro de Análise Meteorológica | Portugal": "MeteoFox — Weather Analysis Centre | Portugal",
  "MeteoFox — Mapa Meteorológico Interativo": "MeteoFox — Interactive Weather Map",
  "MeteoFox — Sondagens Skew-T ECMWF": "MeteoFox — ECMWF Skew-T Soundings",
  "MeteoFox: consulta direta indisponível": "MeteoFox: direct consultation unavailable",
  "MeteoFox: contornos de países indisponíveis:": "MeteoFox: contours of unavailable countries:",
  "MeteoFox: falha ao iniciar radar:": "MeteoFox: Failed to start radar:",
  "MeteoFox: falha ao iniciar satélite:": "MeteoFox: Failed to start satellite:",
  "Meteograma": "Meteogram",
  "Meteograma ampliado da localidade selecionada": "Enlarged meteogram of the selected location",
  "Meteograma ampliado de Lisboa com nebulosidade, precipitação, temperatura, direção do vento, vento médio e rajadas": "Extended meteogram of Lisbon with cloudiness, precipitation, temperature, wind direction, average wind and gusts",
  "Meteograma indisponível:": "Meteogram unavailable:",
  "Meteograma ·": "Meteogram ·",
  "Meteograma · Lisboa": "Meteogram · Lisbon",
  "Meteosat sem horários recentes confirmados. A imagem fica oculta para não apresentar uma hora errada.": "Meteosat no recent confirmed times. The image is hidden so as not to show the wrong time.",
  "Modelo": "Model",
  "Moderada": "Moderate",
  "Modo de satélite": "Satellite mode",
  "Modo visual IPMA: a previsão ECMWF está arquivada, mas a observação deve ser selecionada no IPMA para a mesma data e 12 UTC. Sem dados brutos não há verificação numérica automática.": "IPMA visual mode: the ECMWF forecast is archived, but the observation must be selected in IPMA for the same date and 12 UTC. Without raw data there is no automatic numerical verification.",
  "Monitorização do ambiente de carregamento de satélites": "Monitoring the satellite loading environment",
  "Monitorização solar e geomagnética": "Solar and geomagnetic monitoring",
  "Monitorização solar e geomagnética · NOAA SWPC · Horas UTC": "Solar and geomagnetic monitoring · NOAA SWPC · UTC times",
  "Monitorização solar e geomagnética · Produtos para aviação e operações com satélites": "Solar and geomagnetic monitoring · Products for aviation and satellite operations",
  "Mosaico de relevo indisponível": "Relief mosaic unavailable",
  "Mostrar fundos do mapa": "Show map backgrounds",
  "Mostrar ou ocultar boletins aeronáuticos": "Show or hide aeronautical bulletins",
  "Mostrar ou ocultar opções de opacidade": "Show or hide opacity options",
  "Muito baixa": "Very low",
  "Muito elevada": "Very high",
  "Muito reduzida": "Very reduced",
  "Mundo": "World",
  "Mundo · ICAO": "World · ICAO",
  "Médias": "Averages",
  "Médias + altas": "Mids + highs",
  "NIL recebido:": "NIL received:",
  "NOAA SWPC · índice planetário": "NOAA SWPC planetary index",
  "Nas regiões insulares são apresentados os postos SYNOP identificados por código WMO; a cobertura pode ser incompleta, mesmo que existam aeródromos adicionais. Valores observados descodificados de SYNOP. — significa período não comunicado, não 0 mm. «Traços» significa precipitação inferior a 0,1 mm. A hora de cada acumulado pode diferir da última observação. Códigos e nomes de estação fornecidos pelo utilizador; algumas correspondências carecem de validação.": "In island regions, SYNOP stations identified by WMO code are shown; coverage may be incomplete even if additional aerodromes exist. Observed values ​​decoded from SYNOP. — means unreported period, not 0 mm. “Traces” means precipitation less than 0.1 mm. The time of each accumulation may differ from the last observation. User-supplied station codes and names; some matches require validation.",
  "Navegação do MeteoFox": "MeteoFox Navigation",
  "Navegação temporal UTC": "UTC time navigation",
  "Navegação temporal com painel recolhido": "Time navigation with collapsed panel",
  "Navegação temporal. Mantém premido para mover": "Temporal navigation. Press and hold to move",
  "Nebulosidade": "Cloud cover",
  "Nebulosidade RGB": "RGB cloud cover",
  "Nenhum aeródromo corresponde à pesquisa ou à região selecionada.": "No airfields match the selected search or region.",
  "Nenhum modelo disponível": "No models available",
  "Norte": "North",
  "Nota metodológica: comparação indicativa com previsões consultadas no momento, que podem já incorporar observações recentes; não constitui verificação histórica de um ciclo ECMWF arquivado. Dados em falta ou desatualizados ficam assinalados como «—».": "Methodological note: indicative comparison with currently consulted forecasts, which may already incorporate recent observations; does not constitute historical verification of an archived ECMWF cycle. Missing or outdated data are marked as «—».",
  "Nuvens": "Clouds",
  "Nuvens, precipitação, temperatura e vento ao longo do tempo": "Clouds, precipitation, temperature and wind over time",
  "Não constitui aviso meteorológico.": "It does not constitute a meteorological warning.",
  "Não existem dados": "There is no data",
  "Não favorecida pelo perfil": "Not favored by profile",
  "Não foi possível apresentar as observações SYNOP:": "Unable to present SYNOP observations:",
  "Não foi possível carregar as cartas ECMWF.": "Unable to load ECMWF charts.",
  "Não foi possível carregar os avisos.": "Unable to load notices.",
  "Não foi possível consultar os boletins:": "It was not possible to consult the bulletins:",
  "Não foi possível consultar os dados horários do GitHub:": "Unable to query hourly data from GitHub:",
  "Não foi possível obter a comparação:": "Unable to get comparison:",
  "Não foi possível obter a lista de alertas NOAA. Consulta a fonte oficial.": "Unable to obtain NOAA alert list. Consult the official source.",
  "Não há parâmetros suficientes para uma interpretação integrada.": "There are not enough parameters for an integrated interpretation.",
  "Níveis ou prazos Skew-T incompletos": "Incomplete Skew-T levels or deadlines",
  "Nível": "Level",
  "OGIMET · referência": "OGIMET reference",
  "Observado": "Observed",
  "Observação": "Note",
  "Observação TEMP FM35": "Note TEMP FM35",
  "Observação TEMP FM35 · WMO 08579": "Note TEMP FM35 · WMO 08579",
  "Observação real TEMP FM35": "Real observation TEMP FM35",
  "Observação real de Lisboa 12Z": "Real observation of Lisbon 12Z",
  "Observação real de Lisboa 12Z · University of Wyoming, TEMP FM35. Ponto de orvalho derivado de temperatura e humidade relativa; índices recalculados pelo motor experimental MeteoFox. Não são índices oficiais da estação.": "Real observation of Lisbon 12Z · University of Wyoming, TEMP FM35. Dew point derived from temperature and relative humidity; indices recalculated by the experimental MeteoFox engine. These are not official station indices.",
  "Observação · tefigramas oficiais IPMA": "Note · official IPMA tefigrams",
  "Opacidade": "Opacity",
  "Opacidade das camadas": "Layer opacity",
  "Organização convectiva": "Convective organization",
  "Os avisos ICAO SWX são a referência para impactos aeronáuticos. Os indicadores NOAA apresentados acima são": "ICAO SWX warnings are the reference for aeronautical impacts. The NOAA indicators presented above are",
  "Os indicadores são recolhidos de produtos públicos NOAA SWPC e podem sofrer atrasos ou indisponibilidade. As mensagens e decisões operacionais devem ser verificadas nas fontes oficiais. Valores ausentes são apresentados como «—», nunca substituídos por dados simulados.": "Indicators are collected from public NOAA SWPC products and may be delayed or unavailable. Operational messages and decisions must be verified with official sources. Missing values ​​are displayed as «—», never replaced by simulated data.",
  "Os marcadores representam apenas estações com localização conhecida. A tabela abaixo mantém todas as estações, incluindo as que ainda não têm coordenadas verificadas. «Traços» não é igual a zero; horas UTC do período indicadas ao clicar.": "Markers only represent stations with known locations. The table below maintains all stations, including those that do not yet have verified coordinates. «Traces» is not equal to zero; UTC hours of the period indicated by clicking.",
  "PORTUGAL · CENTRO DE ANÁLISE METEOROLÓGICA": "PORTUGAL · WEATHER ANALYSIS CENTRE",
  "PT e Ilhas": "PT and Islands",
  "Parar vento": "Stop wind",
  "Parcela de superfície": "Surface plot",
  "Parâmetros de análise": "Analysis parameters",
  "Passagem OCA indisponível": "OCA ticket unavailable",
  "Passo anterior": "Previous step",
  "Passo seguinte": "Next step",
  "Pausar": "Pause",
  "Perfil com vento insuficiente para apresentação comparável": "Insufficient wind profile for comparable presentation",
  "Perfil indisponível:": "Profile unavailable:",
  "Perfil não cobre 6 km: parâmetros dependentes dessa camada indisponíveis.": "Profile does not cover 6 km: parameters dependent on this layer unavailable.",
  "Perfil vertical insuficiente": "Insufficient vertical profile",
  "Período UTC:": "UTC Period:",
  "Período de precipitação": "Precipitation period",
  "Períodos ECMWF incompletos para esta localidade:": "Incomplete ECMWF periods for this location:",
  "Pesquisa mundial": "Worldwide search",
  "Pesquisa mundial · boletins ICAO": "Worldwide search · ICAO bulletins",
  "Pesquisar aeródromo": "Search aerodrome",
  "Planeado": "Planned",
  "Ponto de orvalho calculado a partir da humidade relativa": "Dew point calculated from relative humidity",
  "Por carregar": "For loading",
  "Por consultar": "For consultation",
  "Portugal continental": "mainland Portugal",
  "Portugal continental e Atlântico próximo": "Mainland Portugal and nearby Atlantic",
  "Portugal continental e Atlântico próximo · 16°W a 6°W · resolução 0,1°": "Mainland Portugal and nearby Atlantic · 16°W to 6°W · 0.1° resolution",
  "Portugal continental, Madeira e Açores": "Mainland Portugal, Madeira and Azores",
  "Portugal e Ilhas": "Portugal and Islands",
  "Portugal: METAR e SPECI do OGIMET e NOAA, TAF da NOAA.": "Portugal: METAR and SPECI from OGIMET and NOAA, TAF from NOAA.",
  "Potencial CB": "CB Potential",
  "Potencial CB não conclusivo": "CB potential not conclusive",
  "Potencial CB · base": "CB potential base",
  "Potencial TCU": "TCU Potential",
  "Potencial TCU não conclusivo": "Potential TCU not conclusive",
  "Potencial TCU · base": "TCU potential · base",
  "Potencial de convecção profunda (ver CB)": "Deep convection potential (see CB)",
  "Potencial de organização moderado": "Moderate organizational potential",
  "Prazo VIS inválido": "Invalid VIS deadline",
  "Prazo anterior": "Previous forecast step",
  "Prazo comum da chuva e rajadas": "Common period of rain and squalls",
  "Prazo de previsão": "Forecast lead time",
  "Prazo de previsão Skew-T": "Skew-T Forecast Timeframe",
  "Prazo seguinte": "Next forecast step",
  "Precipitação": "Precipitation",
  "Precipitação (mm)": "Precipitation (mm)",
  "Precipitação acumulada em 3 h": "Accumulated precipitation in 3 h",
  "Precipitação acumulada em 3 h · mm": "Accumulated precipitation in 3 h mm",
  "Precipitação horária": "Hourly precipitation",
  "Precipitação horária · mm": "Hourly precipitation mm",
  "Precipitação observada": "Observed precipitation",
  "Precipitação observada · SYNOP": "Observed precipitation · SYNOP",
  "Pressão MSL": "MSL Pressure",
  "Pressão MSL · hPa": "MSL Pressure hPa",
  "Previsão": "Forecast",
  "Previsão / avisos": "Forecast/warnings",
  "Previsão ECMWF": "ECMWF Forecast",
  "Previsão ECMWF IFS —": "ECMWF IFS forecast —",
  "Previsão ECMWF IFS — Lisboa": "ECMWF IFS Forecast — Lisbon",
  "Previsão ECMWF Lisboa 12 UTC": "ECMWF Lisbon Forecast 12 UTC",
  "Previsão ECMWF não publicada": "Unpublished ECMWF Forecast",
  "Previsão ECMWF · 12Z": "ECMWF Forecast · 12Z",
  "Previsão ECMWF · Lisboa 12 UTC": "ECMWF Forecast · Lisbon 12 UTC",
  "Previsão de aurora; não representa diretamente o risco para um satélite.": "Aurora forecast; does not directly pose a risk to a satellite.",
  "Previsão diária": "Daily forecast",
  "Próximas 12 horas · 3 h": "Next 12 hours · 3 h",
  "Parcial": "Partial",
  "Previsão IFS": "IFS forecast",
  "Previsão diária · 7 dias": "Daily forecast · 7 days",
  "Previsão horária": "Hourly forecast",
  "Previsão horária não disponível": "Time forecast not available",
  "Previsão horária · próximas 12 horas": "Hourly forecast · next 12 hours",
  "Previsão indisponível": "Forecast unavailable",
  "Previsão temporariamente indisponível:": "Forecast temporarily unavailable:",
  "Privacidade": "Privacy",
  "Produto observacional/modelado; consultar legenda, validade e cobertura na fonte oficial.": "Observational/modeled product; consult caption, validity and coverage in the official source.",
  "Produto oficial e interpretação": "Official product and interpretation",
  "Produtos": "Products",
  "Produtos ECMWF: chuva e rajadas": "ECMWF Products: Rain and Flurries",
  "Produtos de previsão": "Forecast products",
  "Produtos especializados para GEO, LEO e radiação espacial": "Specialized products for GEO, LEO and space radiation",
  "Produtos para aviação e operações com satélites": "Aviation products and satellite operations",
  "Profundidade LFC–EL": "LFC–EL Depth",
  "Próximas 48 horas": "Next 48 hours",
  "Próximas 48 horas · intervalos de 1 hora. Seleciona uma barra para consultar a hora de início. Arrasta a etiqueta azul para alterar a hora selecionada.": "Next 48 hours · 1 hour intervals. Select a bar to check the start time. Drag the blue label to change the selected time.",
  "Página oficial de tefigramas IPMA": "Official IPMA tefigramas page",
  "Qualidade: análise parcial; indisponível:": "Quality: partial analysis; unavailable:",
  "Qualidade: parâmetros principais disponíveis; alturas AGL aproximadas e níveis isobáricos limitados.": "Quality: main parameters available; approximate AGL heights and limited isobaric levels.",
  "R: radio blackouts": "A: radio blackouts",
  "Radar de precipitação": "Precipitation Radar",
  "Radar indisponível:": "Radar unavailable:",
  "Radar: ligado": "Radar: on",
  "Radiação solar e operações em altitude": "Solar radiation and operations at altitude",
  "Radiossondagem observada": "Observed radiosonde",
  "Radiossondagem observada · Lisboa 08579 · 12Z": "Observed radiosonde · Lisbon 08579 · 12Z",
  "RainViewer indisponível": "RainViewer unavailable",
  "Raios X GOES": "GOES X-rays",
  "Raios X GOES · últimas 24 horas": "GOES X-rays · last 24 hours",
  "Rajada": "Gust",
  "Rajada máxima: última 1 h": "Maximum gust: last 1 h",
  "Rajada máxima: últimas 3 h": "Maximum gust: last 3 h",
  "Rajada não reportada no METAR": "Gust not reported in METAR",
  "Rajada não reportada no METAR · não equivale a 0 kt": "Gust not reported in METAR · does not equal 0 kt",
  "Rajada —": "Gust —",
  "Rajadas": "Gusts",
  "Rajadas (kt)": "Gusts (kt)",
  "Rajadas + vento": "Gusts + wind",
  "Rajadas / vento": "Gusts / wind",
  "Rajadas máximas": "Maximum gusts",
  "Rajadas máximas · kt": "Maximum gusts · kt",
  "Recolher fundos do mapa": "Collect funds from the map",
  "Recolher painel do mapa": "Collapse map panel",
  "Reduzida": "Reduced",
  "Referência": "Reference",
  "Referência UTC": "UTC Reference",
  "Referências: ICAO / ESA": "References: ICAO / ESA",
  "Região": "Region",
  "Regiões e ferramentas do mapa": "Map regions and tools",
  "Rejeitado pelo controlo de qualidade": "Rejected by quality control",
  "Relevo colorido": "Color relief",
  "Reportado": "Reported",
  "Reportado ·": "Reported ·",
  "Resolução regional inválida": "Invalid regional resolution",
  "Run e validade UTC": "Run and UTC validity",
  "Run e validade da precipitação": "Run and precipitation validity",
  "Run e validade da sondagem": "Poll Run and Validity",
  "Run e validade das rajadas": "Run and validity of bursts",
  "S: tempestades de radiação solar. Não confundir com as categorias MOD/SEV dos avisos ICAO.": "S: solar radiation storms. Not to be confused with the MOD/SEV categories of ICAO notices.",
  "SCP · camadas fixas": "SCP fixed layers",
  "SPECI original": "Original SPECI",
  "SRH 0–1 km": "SRH 0–1km",
  "SRH 0–3 km": "SRH 0–3km",
  "STP · camadas fixas": "STP fixed layers",
  "SYNOP incompleto": "SYNOP incomplete",
  "SYNOP indisponível": "SYNOP unavailable",
  "Sair do ecrã inteiro": "Exit full screen",
  "Satélite": "Satellite",
  "Satélite / radar": "Satellite / radar",
  "Satélite VIS / FOG Auto": "Automatic VIS / FOG satellite imagery",
  "Satélite e Radar": "Satellite and Radar",
  "Satélite e Radar · visualização anterior": "Satellite and Radar · previous view",
  "Satélite meteorológico": "Weather satellite",
  "Satélite simulado": "Simulated satellite imagery",
  "Satélite ·": "Satellite ·",
  "Se o IPMA impedir a incorporação,": "If IPMA prevents incorporation,",
  "Seguinte ▶": "Next ▶",
  "Seleciona o separador para consultar os boletins.": "Select the tab to consult the bulletins.",
  "Seleciona um ponto do hodógrafo para consultar o vento e a altura estimada.": "Select a point on the hodograph to check the wind and estimated height.",
  "Seleciona um ponto para consultar o vento; R/L indicam os movimentos Bunkers quando disponíveis.": "Select a point to check the wind; R/L indicate Bunker moves when available.",
  "Selecionado": "Selected",
  "Selecionar dia com previsão e observação coincidentes": "Select day with coinciding forecast and observation",
  "Selecionar prazo do meteograma": "Select meteogram deadline",
  "Selecionar previsão arquivada": "Select archived forecast",
  "Sem METAR disponível": "No METAR available",
  "Sem TAF disponível": "No TAF available",
  "Sem aviso": "No warning",
  "Sem aviso ativo à hora selecionada": "No active warning at the selected time",
  "Sem avisos disponíveis.": "No warnings available.",
  "Sem avisos em vigor ou planeados nas próximas 48 horas.": "No warnings in place or planned for the next 48 hours.",
  "Sem avisos para os filtros selecionados.": "No warnings for selected filters.",
  "Sem boletins disponíveis nas últimas 24 horas.": "No bulletins available in the last 24 hours.",
  "Sem boletins disponíveis.": "No newsletters available.",
  "Sem dados": "No data",
  "Sem dados no período": "No data in the period",
  "Sem dados novos": "No new data",
  "Sem dados novos · marcadores mantidos": "No new data · bookmarks kept",
  "Sem dados recentes": "No recent data",
  "Sem grelha publicada": "No grid published",
  "Sem horas UTC publicadas": "No published UTC times",
  "Sem imagens disponíveis": "No images available",
  "Sem imagens radar/Meteosat com horários UTC compatíveis. Desliga uma camada para a consultar isoladamente.": "No radar/Meteosat images with compatible UTC times. Disables a layer to query it in isolation.",
  "Sem instantes disponíveis": "No moments available",
  "Sem par 12Z disponível": "No 12Z pair available",
  "Sem passagens OCA disponíveis": "No OCA tickets available",
  "Sem prazos válidos": "No valid deadlines",
  "Sem previsão ECMWF arquivada para as 12 UTC.": "No ECMWF forecast on file for 12 UTC.",
  "Sem sequência recente confirmada": "No recent sequence confirmed",
  "Sem série disponível nesta fonte; consultar produto oficial.": "No series available from this source; consult official product.",
  "Sem vento para este prazo": "No wind for this period",
  "Sensação": "Feel",
  "Sensação —": "Sensation —",
  "Skew-T + Hodógrafo": "Skew-T + Hodograph",
  "Skew-T / log-P": "Skew-T/log-P",
  "Skew-T e hodógrafo ECMWF para Lisboa, Porto e Beja": "Skew-T and ECMWF hodograph for Lisbon, Porto and Beja",
  "Skew-T observado Lisboa às 12 UTC": "Skew-T observed Lisbon at 12 UTC",
  "Skew-T previsto ECMWF Lisboa às 12 UTC": "Skew-T predicted ECMWF Lisbon at 12 UTC",
  "Skew-T: Porto, Lisboa e Beja": "Skew-T: Porto, Lisbon and Beja",
  "Skew-T: Porto, Lisboa e Beja · previsão ECMWF IFS Open Data.": "Skew-T: Porto, Lisbon and Beja · ECMWF IFS Open Data forecast.",
  "Sondagens incompletas": "Incomplete polls",
  "Sondagens previstas": "Expected polls",
  "Suspeito": "Suspicious",
  "Série temporal de raios X GOES": "GOES X-ray time series",
  "Síntese": "Overview",
  "Síntese determinística do perfil, não uma previsão de ocorrência. Não avalia forçamento, convergência ou iniciação convectiva.": "Deterministic profile synthesis, not an occurrence prediction. It does not evaluate forcing, convergence or convective initiation.",
  "TAF NOAA, recolhidos pelo MeteoFox": "TAF NOAA, collected by MeteoFox",
  "TAF original": "original TAF",
  "TAF: sem dados / falha": "TAF: no data / failure",
  "TCU · potencial previsto · ft AGL (hPa)": "TCU · predicted potential · ft AGL (hPa)",
  "Tabela detalhada de todos os avisos importados": "Detailed table of all imported notices",
  "Tabelas de cores METAR e categorias de voo": "METAR color tables and flight categories",
  "Temperatura": "Temperature",
  "Temperatura (°C)": "Temperature (°C)",
  "Temperatura a 2 m": "Temperature at 2 m",
  "Temperatura a 2 m · °C": "Temperature at 2 m · °C",
  "Temperatura atual": "Current temperature",
  "Temperatura máxima": "Maximum temperature",
  "Temperatura máxima (°C)": "Maximum temperature (°C)",
  "Temperatura mínima": "Minimum temperature",
  "Temperatura mínima (°C)": "Minimum temperature (°C)",
  "Temperatura °C": "Temperature °C",
  "Temperatura °C · linhas inclinadas: isotérmicas": "Temperature °C · inclined lines: isotherms",
  "Tempestades geomagnéticas": "Geomagnetic storms",
  "Tempo frio": "Cold weather",
  "Tempo quente": "Hot weather",
  "Termodinâmica": "Thermodynamics",
  "Termodinâmica MetPy indisponível:": "MetPy Thermodynamics unavailable:",
  "Termodinâmica convectiva": "Convective thermodynamics",
  "Termodinâmica convectiva experimental": "Experimental convective thermodynamics",
  "Termodinâmica convectiva · MetPy / ECMWF": "Convective thermodynamics MetPy / ECMWF",
  "Termos": "Terms",
  "Teto": "Ceiling",
  "Teto indeterminado (VV/// ou nuvens sem altura)": "Indeterminate ceiling (VV/// or heightless clouds)",
  "Teto:": "Ceiling:",
  "Tipo": "Type",
  "Todas as estações": "All stations",
  "Todas as estações ·": "All stations ·",
  "Todas as unidades": "All units",
  "Todos": "All",
  "Todos os níveis": "All levels",
  "Topo termodinâmico": "Thermodynamic top",
  "Topográfico": "Topographic",
  "Traços": "Traits",
  "Três níveis": "Three levels",
  "UTC · Chuva": "UTC · Rain",
  "UTC · Осадки": "UTC Precipitation",
  "UTC. Camada média 100 hPa; parcela mais instável pesquisada até 300 hPa. Níveis isobáricos limitados; análise experimental, não aviso meteorológico.": "UTC. Middle layer 100 hPa; most unstable portion surveyed up to 300 hPa. Limited isobaric levels; experimental analysis, not meteorological warning.",
  "Unidade": "Unit",
  "University of Wyoming, TEMP FM35. Ponto de orvalho derivado de temperatura e humidade relativa; índices recalculados pelo motor experimental MeteoFox. Não são índices oficiais da estação.": "University of Wyoming, TEMP FM35. Dew point derived from temperature and relative humidity; indices recalculated by the experimental MeteoFox engine. These are not official station indices.",
  "VENTO (kt)": "WIND (kt)",
  "VIS / GeoColour": "VIS/GeoColour",
  "VIS indisponível": "VIS unavailable",
  "Validade 12Z inválida": "Invalid 12Z validity",
  "Validade dos avisos:": "Warning validity:",
  "Validade observada (UTC)": "Observation time (UTC)",
  "Valor ECMWF inválido:": "Invalid ECMWF value:",
  "Valência": "Valencia",
  "Valência · Валенсия": "Valencia",
  "Variável": "Variable",
  "Velocidade": "Speed",
  "Velocidade da animação:": "Animation speed:",
  "Velocidade da animação: 1 vez": "Animation speed: 1 time",
  "Velocidade · km/s": "Speed · km/s",
  "Velocidade:": "Speed:",
  "Velocidade: 1×": "Speed: 1×",
  "Vento": "Wind",
  "Vento a": "Wind to",
  "Vento a 10 m": "Wind at 10 m",
  "Vento a 10 m · kt": "Wind at 10 m · kt",
  "Vento em kt": "Wind in kt",
  "Vento em kt · eixos U/V · níveis de pressão, não camadas de altitude fixa": "Wind in kt · U/V axes · pressure levels, not fixed altitude layers",
  "Vento indisponível": "Wind unavailable",
  "Vento médio": "Mean wind",
  "Vento médio (kt)": "Mean wind (kt)",
  "Vento médio ·": "Average wind ·",
  "Vento perto da superfície insuficiente": "Insufficient near-surface wind",
  "Vento solar": "solar wind",
  "Vento solar propagado": "propagated solar wind",
  "Vento solar propagado · série NOAA da última hora (UTC)": "Propagated solar wind · NOAA last hour series (UTC)",
  "Vento solar · histórico recente": "Solar wind · recent history",
  "Vento: direção de origem e velocidade (kt) por nível": "Wind: direction of origin and speed (kt) per level",
  "Ventos insuficientes para o hodógrafo": "Insufficient winds for the hodograph",
  "Visibilidade": "Visibility",
  "Visibilidade ou informação de nebulosidade ausente/não reconhecida": "Missing/unrecognized visibility or cloud information",
  "Visibilidade:": "Visibility:",
  "Visualização anterior mantida durante a validação. No mapa grande podes combinar satélite, radar e METAR.": "Previous view retained during validation. On the large map you can combine satellite, radar and METAR.",
  "Visualização de nebulosidade e evolução das massas de nuvens sobre Portugal": "Visualization of cloud cover and evolution of cloud masses over Portugal",
  "Voltar ao MeteoFox": "Return to MeteoFox",
  "Voltar ao MeteoFox · Produtos": "Return to MeteoFox · Products",
  "Voltar à página principal do MeteoFox": "Return to MeteoFox main page",
  "Voo:": "Flight:",
  "Válido até": "Valid until",
  "Windy · camada de satélite": "Windy satellite layer",
  "a 2 metros": "at 2 metres",
  "a aguardar METAR": "Waiting for METAR",
  "a aguardar boletins": "waiting for bulletins",
  "a verificar ligação.": "checking connection.",
  "abrir o tefigrama no IPMA": "open the tefigram at IPMA",
  "absorção HF": "HF absorption",
  "aeródromo": "aerodrome",
  "aeródromos": "airfields",
  "aeródromos no mapa": "airfields on the map",
  "aeródromos no mapa ·": "airfields on the map ·",
  "aeródromos ·": "airfields ·",
  "alturas AGL aproximadas (integração hipsométrica). Shear vetorial em kt; SRH com movimento Bunkers à direita. Direção de deslocação da tempestade (para onde vai).": "approximate AGL heights (hypsometric integration). Vector shear in kt; SRH with Bunkers movement on the right. Direction of travel of the storm (where it is going).",
  "amostras": "samples",
  "amostras · valores de fonte NOAA": "samples · NOAA source values",
  "animação temporal": "time animation",
  "associações": "associations",
  "atividade elétrica observada": "observed electrical activity",
  "boletins ICAO": "ICAO bulletins",
  "boletins consultados": "bulletins consulted",
  "camada de satélite": "satellite layer",
  "camadas fixas": "fixed layers",
  "campo ausente": "missing field",
  "ciclo não indicado pela API": "cycle not indicated by the API",
  "cinemática estimada": "estimated kinematics",
  "classificação indicativa": "indicative rating",
  "clicar para ampliar": "click to enlarge",
  "com dados no período": "with data in the period",
  "com dados no período ·": "with data in the period ·",
  "comparação meteorológica": "meteorological comparison",
  "consulta": "consultation",
  "consultar ligações oficiais": "consult official links",
  "contexto de monitorização": "monitoring context",
  "dados de observação.": "observation data.",
  "dados recebidos": "data received",
  "disponível": "available",
  "disponível · ciclo não indicado pela API": "available · cycle not indicated by the API",
  "eixos U/V": "U/V axes",
  "estações no mapa": "stations on the map",
  "estações no mapa ·": "stations on the map ·",
  "evolução recente": "recent developments",
  "h até": "h until",
  "h · válido": "h · valid",
  "hemisfério norte": "northern hemisphere",
  "histórico recente": "recent history",
  "hora UTC indisponível": "UTC time unavailable",
  "hora não indicada": "time not indicated",
  "horas": "hours",
  "horas UTC": "UTC hours",
  "idade": "age",
  "imagens anteriores": "previous images",
  "imagens anteriores ·": "previous images ·",
  "imagens de radar disponíveis, com hora UTC indicada.": "radar images available, with UTC time indicated.",
  "indisponível": "unavailable",
  "intervalos de 1 hora. Seleciona uma barra para consultar a hora de início. Arrasta a etiqueta azul para alterar a hora selecionada.": "1 hour intervals. Select a bar to check the start time. Drag the blue label to change the selected time.",
  "kt · Nuvens": "kt · Clouds",
  "kt · Precipitação": "kt · Precipitation",
  "kt · Rajada": "kt · Gust",
  "kt · Rajadas": "kt · Gusts",
  "kt · precipitação prevista nos próximos 7 dias:": "kt · predicted precipitation in the next 7 days:",
  "licença CC BY 4.0. Produto experimental: os dados são gerados e validados por um processo separado. Se a atualização falhar, o portal principal mantém-se independente.": "CC BY 4.0 license. Experimental product: Data is generated and validated by a separate process. If the update fails, the main portal remains independent.",
  "linhas inclinadas: isotérmicas": "inclined lines: isotherms",
  "m de altitude": "m altitude",
  "marcadores mantidos": "kept markers",
  "mensagens recentes": "recent messages",
  "mm/3h · Temperatura": "mm/3h · Temperature",
  "média": "mean",
  "média do vento": "mean wind",
  "não equivale a 0 kt": "does not equate to 0 kt",
  "não indicada": "not indicated",
  "níveis brutos selecionados": "selected raw levels",
  "níveis brutos selecionados · válido": "selected raw levels · valid",
  "níveis de pressão, não camadas de altitude fixa": "pressure levels, not fixed altitude layers",
  "para": "for",
  "potencial previsto": "predicted potential",
  "precipitação prevista nos próximos 7 dias:": "Predicted precipitation over the next 7 days:",
  "previsão": "forecast",
  "previsão ECMWF IFS Open Data.": "ECMWF IFS Open Data forecast.",
  "próximas 12 horas": "next 12 hours",
  "próximos 3 dias": "next 3 days",
  "referência": "reference",
  "resolução 0,1°": "resolution 0.1°",
  "sem dados": "No data",
  "sem dados / falha": "no data / failure",
  "sem horários mais recentes confirmados": "no latest confirmed times",
  "sem localização": "no location",
  "sem registo": "No record",
  "sem teto limitativo reportado": "no limited ceiling reported",
  "sem validade comum": "no common validity",
  "sondagens previstas, não observadas": "planned polls, not observed",
  "série NOAA da última hora (UTC)": "NOAA series of the last hour (UTC)",
  "tefigramas oficiais IPMA": "official IPMA tephigrams",
  "tentativa": "attempt",
  "toca no mapa": "tap the map",
  "unidades": "units",
  "validade UTC a confirmar": "UTC validity to be confirmed",
  "valor previsto para a hora atual": "predicted value for the current time",
  "valores de fonte NOAA": "NOAA source values",
  "vento": "wind",
  "vento observado (kt)": "observed wind (kt)",
  "vento previsto (kt)": "predicted wind (kt)",
  "verificar fontes": "check sources",
  "verificar manualmente a mesma data no IPMA": "manually check the same date in IPMA",
  "vezes": "times",
  "visualização anterior": "previous view",
  "válido": "valid",
  "válido —": "valid —",
  "| Indisponível:": "| Unavailable:",
  "| TAF: sem dados / falha": "| TAF: no data / failure",
  "° (de onde sopra)": "° (where it blows from)",
  "° (para onde vai) /": "° (where are you going) /",
  "° до": "° to",
  "°C · Vento": "°C · Wind",
  "°C · vento": "°C · wind",
  "°C · Ветер": "°C Wind",
  "°C · ветер": "°C wind",
  "· 10 min (áreas)": "· 10 min (areas)",
  "· A cobertura depende da NOAA": "· Coverage depends on NOAA",
  "· A consultar previsão ECMWF…": "· Consult ECMWF forecast…",
  "· Agora": "· Now",
  "· As imagens Meteosat animadas estão disponíveis apenas no mapa em grande, para manter esta página leve.": "· Animated Meteosat images are only available on the large map, to keep this page light.",
  "· Avisos meteorológicos": "· Weather warnings",
  "· Consulta": "· Consultation",
  "· Consulta mundial": "· Worldwide consultation",
  "· ECMWF IFS 0,25° / Open-Meteo · время UTC · нажмите для увеличения": "· ECMWF IFS 0.25° / Open-Meteo · UTC time · click to enlarge",
  "· ECMWF IFS 0,25° via Open-Meteo · horas UTC · clicar para ampliar": "· ECMWF IFS 0.25° via Open-Meteo · UTC hours · click to enlarge",
  "· Elevação": "· Elevation",
  "· Estilo ©": "· Style ©",
  "· Meteograma indisponível:": "· Meteogram unavailable:",
  "· Selecionado": "· Selected",
  "· Teto:": "· Ceiling:",
  "· consulta": "· consultation",
  "· idade": "· age",
  "· tentativa": "· attempt",
  "· unidades": "· units",
  "· verificar manualmente a mesma data no IPMA": "· manually check the same date in IPMA",
  "· válido": "· valid",
  "· Última publicação:": "· Last publication:",
  "· último METAR válido preservado": "· last valid METAR preserved",
  "· Загрузка прогноза ECMWF…": "· Loading ECMWF forecast...",
  "· Метеограмма недоступна:": "· Meteogram not available:",
  "Área operacional": "Operational area",
  "Índice Kp": "Kp Index",
  "Índice OCA inválido": "Invalid OCA index",
  "Índices compostos de convecção severa": "Severe convection composite indices",
  "Índices compostos experimentais": "Experimental composite indices",
  "Índices experimentais de camadas fixas: SCP = MUCAPE × SRH 0–3 km × shear 0–6 km; STP = MLCAPE × SRH 0–1 km × shear 0–6 km × ML-LCL (AGL) × MLCIN, com normalizações e limites próprios. Shear convertido de kt para m/s; LCL em metros AGL aproximados. Não são índices de camada efetiva nem previsões determinísticas de supercélulas/tornados. — indica dados insuficientes.": "Fixed layer experimental indices: SCP = MUCAPE × SRH 0–3 km × shear 0–6 km; STP = MLCAPE × SRH 0–1 km × shear 0–6 km × ML-LCL (AGL) × MLCIN, with own normalizations and limits. Shear converted from kt to m/s; LCL in approximate AGL metres. They are not effective layer indices or deterministic supercell/tornado forecasts. — indicates insufficient data.",
  "Índices indisponíveis para esta cidade e validade; perfil insuficiente ou cálculo não concluído.": "Indexes unavailable for this city and validity; insufficient profile or calculation not completed.",
  "Índices indisponíveis: dados MetPy não publicados ou execução ECMWF diferente. Não são reutilizados valores de outro ciclo.": "Unavailable indices: Unpublished MetPy data or different ECMWF run. Values ​​from another cycle are not reused.",
  "Índices termodinâmicos": "Thermodynamic indices",
  "Última imagem": "Last image",
  "Última mensagem:": "Last message:",
  "Última observação UTC": "Latest observation (UTC)",
  "Última publicação:": "Last publication:",
  "Última recolha:": "Last collection:",
  "Últimos avisos guardados": "Last saved notices",
  "Últimos avisos guardados · a verificar ligação.": "Last saved announcements · checking connection.",
  "índice": "index",
  "índice planetário": "planetary index",
  "últimas 24 horas": "last 24 hours",
  "último METAR válido preservado": "last valid METAR preserved",
  "último valor": "last value",
  "últimos dados conservados": "last saved data",
  "Автоматическая расшифровка для этого бюллетеня недоступна.": "Automatic transcription is not available for this newsletter.",
  "Автоматическая расшифровка на русском языке. Для полётов используйте официальные сообщения.": "Automatic transcription in Russian. For flights, use official messages.",
  "Аэропорт Валенсии": "Valencia Airport",
  "Бюллетень пока недоступен.": "The newsletter is not yet available.",
  "Валенсия": "Valencia",
  "Валенсия / Манисес": "Valencia / Manises",
  "Валенсия / аэропорт Валенсии": "Valencia / Valencia airport",
  "Вероятность следующих условий: 30%": "Chance of the following conditions: 30%",
  "Вероятность следующих условий: 40%": "Probability of the following conditions: 40%",
  "Вертикальная видимость не определена": "Vertical visibility not defined",
  "Ветер": "Wind",
  "Ветер (км/ч)": "Wind (km/h)",
  "Ветер:": "Wind:",
  "Видимость не менее 10 км, существенная погода и значимая облачность отсутствуют (CAVOK)": "Visibility of at least 10 km, no significant weather and no significant clouds (CAVOK)",
  "Временные изменения погоды": "Temporary weather changes",
  "Время UTC": "UTC time",
  "Время выпуска:": "Release time:",
  "Выбрать срок прогноза": "Select forecast period",
  "Горизонтальная видимость:": "Horizontal visibility:",
  "Горизонтальная видимость: 10 км или более": "Horizontal visibility: 10 km or more",
  "Давление QNH:": "QNH pressure:",
  "Давление:": "Pressure:",
  "Дополнительные замечания станции": "Additional station notes",
  "Ед.": "Unit",
  "Загрузка прогноза ECMWF…": "Loading ECMWF Forecast...",
  "Загрузка прогноза и наблюдений METAR/SYNOP…": "Loading forecast and observations METAR/SYNOP…",
  "Закрыть метеограмму": "Close meteogram",
  "Значимой облачности нет": "No significant cloudiness",
  "Значимые погодные явления прекратятся": "Significant weather events will cease",
  "Изменение направления ветра: от": "Wind direction change: from",
  "Изменение прогноза с": "Forecast change from",
  "Источник": "Source",
  "Метеограмма": "Meteogram",
  "Метеограмма ·": "Meteogram ·",
  "Метеограмма недоступна:": "Meteogram not available:",
  "Методология: ориентировочное сопоставление с текущим прогнозом, не архивная проверка отдельного цикла ECMWF. Пропущенные или устаревшие данные показаны знаком «—».": "Methodology: Indicative comparison to current forecast, not archival verification of a single ECMWF cycle. Missing or outdated data is shown with a “—”.",
  "Модель": "Model",
  "Наблюдение": "Observation",
  "Направление ветра": "Wind direction",
  "Не удалось выполнить сравнение:": "Comparison failed:",
  "Некоторые специализированные группы не интерпретированы; для авиационных решений необходим официальный бюллетень.": "Some specialty groups are not interpreted; For aviation decisions, an official bulletin is required.",
  "Нет актуального METAR": "No current METAR",
  "Нет сопоставимых данных SYNOP": "No comparable SYNOP data",
  "ОСНОВНАЯ МОДЕЛЬ": "BASIC MODEL",
  "ОСНОВНАЯ МОДЕЛЬ · ECMWF IFS · Прогнозные данные.": "BASIC MODEL · ECMWF IFS · Forecast data.",
  "Облака:": "Clouds:",
  "Облачность": "Cloudiness",
  "Облачность не обнаружена автоматической системой": "Cloud cover not detected by the automatic system",
  "Облачность, осадки, температура и ветер": "Cloudiness, precipitation, temperature and wind",
  "Обновлено": "Updated",
  "Осадки": "Precipitation",
  "Относительная влажность": "Relative humidity",
  "Ошибка обновления": "Update error",
  "Ощущается как": "Feels like",
  "Параметр": "Parameter",
  "Период прогноза: с": "Forecast period: from",
  "Подробная метеограмма для Валенсии": "Detailed meteogram for Valencia",
  "Порывы": "Gusts",
  "Порывы (км/ч)": "Gusts (km/h)",
  "Порывы не указаны в METAR; это не означает нулевую скорость": "Gusts are not listed in METAR; this does not mean zero speed",
  "Постепенное изменение условий": "Gradual change in conditions",
  "Почасовой прогноз": "Hourly forecast",
  "Почасовой прогноз · ближайшие 12 часов": "Hourly forecast · next 12 hours",
  "Предупреждение о сдвиге ветра": "Wind Shear Warning",
  "Предыдущий срок прогноза": "Previous forecast date",
  "Прогноз ECMWF IFS —": "ECMWF IFS Forecast -",
  "Прогноз TAF недоступен.": "TAF forecast not available.",
  "Прогноз временно недоступен:": "Forecast temporarily unavailable:",
  "Прогноз максимальной температуры:": "Maximum Temperature Forecast:",
  "Прогноз минимальной температуры:": "Minimum temperature forecast:",
  "Прогноз на 7 дней": "7 day forecast",
  "Прогнозные данные.": "Forecast data.",
  "Разница": "Difference",
  "Разница = модель минус наблюдение. Сравниваются ближайшие сроки по UTC. Порывы в METAR могут отличаться по определению от часовых порывов модели. Осадки сравниваются только за одинаковые интервалы.": "Difference = model minus observation. The nearest UTC dates are compared. METAR gusts may differ in definition from hourly model gusts. Precipitation is compared only for equal intervals.",
  "Русская расшифровка временно недоступна.": "Russian transcript is temporarily unavailable.",
  "Сводка": "Summary",
  "Следующий срок прогноза": "Next forecast date",
  "Средний ветер": "Medium wind",
  "Существенных изменений в ближайшие два часа не ожидается": "No significant changes are expected in the next two hours",
  "Текущая температура": "Current temperature",
  "Температура": "Temperature",
  "Температура (°C)": "Temperature (°C)",
  "Температура воздуха:": "Air temperature:",
  "Увеличить метеограмму ECMWF": "Enlarge ECMWF meteogram",
  "Ясное небо": "Clear skies",
  "ближайшие 12 часов": "next 12 hours",
  "вертикальная видимость": "vertical visibility",
  "ветер": "wind",
  "водяные брызги": "water splashes",
  "воронкообразное облако": "funnel cloud",
  "время UTC": "UTC time",
  "вулканический пепел": "volcanic ash",
  "гПа": "hPa",
  "град": "hail",
  "гроза": "thunderstorm",
  "дождь": "rain",
  "дым": "smoke",
  "дымка": "haze",
  "дюйма рт. ст.": "inches Hg Art.",
  "значительная облачность (5–7 октантов)": "significant cloudiness (5–7 octants)",
  "клочья": "shreds",
  "км": "km",
  "км/ч": "km/h",
  "км/ч · Облачность": "km/h Cloud cover",
  "км/ч · Порывы": "km/h · Gusts",
  "км/ч · прогноз осадков на следующие 7 дней:": "km/h · precipitation forecast for the next 7 days:",
  "ледяная крупа": "ice pellets",
  "ледяные кристаллы": "ice crystals",
  "ливневые осадки": "rainfall",
  "мгла": "haze",
  "мелкий град": "small hail",
  "метель": "blizzard",
  "мин.": "min.",
  "мм": "mm",
  "мм.": "mm.",
  "мм/3 ч": "mm/3 h",
  "мм/3 ч · Температура": "mm/3 h Temperature",
  "морось": "drizzle",
  "на высоте 2 м": "at a height of 2 m",
  "нажмите для увеличения": "click to enlarge",
  "направление неизвестно": "direction unknown",
  "не определена": "not defined",
  "не установлена": "not installed",
  "недавние": "recent",
  "недавно": "recently",
  "недоступна.": "not available.",
  "незначительная облачность (1–2 октанта)": "slightly cloudy (1–2 octants)",
  "нижняя граница": "lower limit",
  "низкий": "low",
  "осадки неопределённого типа": "unspecified precipitation",
  "переменное направление": "alternating direction",
  "переохлаждённые осадки": "supercooled precipitation",
  "песок": "sand",
  "песчаная буря": "sandstorm",
  "поблизости": "nearby",
  "позёмок": "drifting snow",
  "прогноз на текущий час": "forecast for the current hour",
  "прогноз осадков на следующие 7 дней:": "Precipitation forecast for the next 7 days:",
  "пыль": "dust",
  "пыльная буря": "dust storm",
  "пыльные вихри": "dust devils",
  "рассеянная облачность (3–4 октанта)": "scattered clouds (3–4 octants)",
  "сильная интенсивность": "strong intensity",
  "слабая интенсивность": "low intensity",
  "снег": "snow",
  "снежные зёрна": "snow grains",
  "сплошная облачность (8 октантов)": "overcast (8 octants)",
  "туман": "fog",
  "ч до": "h to",
  "частичный": "partial",
  "шквал": "squall",
  "— (EL não identificado)": "— (EL unidentified)",
  "Ⅱ Pausar": "Ⅱ Pause",
  "← Página principal": "← Home page",
  "↻ Atualizar indicadores": "↻ Update indicators",
  "↻ Atualizar observações": "↻ Update observations",
  "↻ Consultar dados": "↻ Consult data",
  "− Avisos": "− Warnings",
  "≤125 J/kg e temperatura no EL ≤−20 °C. Requerem LFC e EL identificados. Base LCL e EL em ft acima do nível de partida (hPa entre parênteses). O EL não é o topo real de uma nuvem; não confirma TCU/CB. Se o EL estiver acima do limite superior do perfil, a avaliação fica inconclusiva.": "≤125 J/kg and temperature in the EL ≤−20 °C. Require identified LFC and EL. Base LCL and EL in ft above starting level (hPa in parentheses). The EL is not the actual top of a cloud; does not confirm TCU/CB. If the EL is above the upper limit of the profile, the assessment is inconclusive.",
  "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%,": "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, RH ≥55%,",
  "⌁ Comparação de modelos": "⌁ Model comparison",
  "⏸ Pausar": "⏸ Pause",
  "▤ Produtos": "▤ Products",
  "▦ Síntese": "▦ Overview",
  "▶ Animar": "▶ Animate",
  "◀ Anterior": "◀ Previous",
  "◈ Precipitação SYNOP": "◈ SYNOP Precipitation",
  "● Bandeira": "● Flag",
  "● DADOS ONLINE": "● ONLINE DATA",
  "● DADOS ONLINE · DISPONIBILIDADE VARIÁVEL": "● ONLINE DATA · VARIABLE AVAILABILITY",
  "● Gravoso": "● Severe",
  "● Sem aviso": "● No warning",
  "● ≥ 19 685 ft": "● ≥ 19,685 ft",
  "◐ Opacidade": "◐ Opacity",
  "◐ Opacidade ▴": "◐ Opacity ▴",
  "☀ VIS: desligado": "☀ VIS: off",
  "☁ GeoColour (Fog indisponível)": "☁ GeoColour (Fog unavailable)",
  "☁ Satélite": "☁ Satellite",
  "☾ RGB Fog: desligado": "☾ RGB Fog: off",
  "⚠ Avisos": "⚠ Warnings",
  "⚡ Descargas:": "⚡ Lightning:",
  "⚡ Descargas: desligado": "⚡ Lightning: off",
  "⚡ Descargas: ligado": "⚡ Lightning: on",
  "⚡ Trovoada": "⚡ Thunderstorm",
  "⛶ Abrir mapa meteorológico em grande": "⛶ Open weather map in large",
  "⛶ Ampliar": "⛶ Enlarge",
  "⛶ Увеличить": "⛶ Enlarge",
  "✈ Aeródromos": "✈ Aerodromes",
  "✕ Fechar": "✕ Close",
  "✕ Закрыть": "✕ Close",
  "❄️ Neve": "❄️ Snow",
  "🌗 Abrir VIS / FOG Auto no mapa interativo": "🌗 Open VIS/FOG Auto on interactive map",
  "🌗 Satélite VIS / FOG Auto": "🌗 Automatic VIS / FOG satellite imagery",
  "🌗 Satélite VIS / FOG Auto · Meteosat": "🌗 VIS/FOG Auto Satellite · Meteosat",
  "🌡️ Tempo quente": "🌡️ Hot weather",
  "🌧 Radar: desligado": "🌧 Radar: off",
  "🌨️ Granizo": "🌨️ Hail",
  "💧 Chuva": "💧 Rain",
  "💨 Vento": "💨 Wind",
  "🥶 Tempo frio": "🥶 Cold weather",
  "Tabela de cores": "Colour table",
  "Aeródromos · ICAO": "Aerodromes · ICAO",
  "Escala de cores": "Colour scale",
  "Hora UTC · cor predominante · diagonal na transição · faixas TEMPO/PROB/INTER só quando alteram a cor. Derivado do TAF, consultar o boletim original.": "UTC hour · prevailing colour · diagonal for transitions · TEMPO/PROB/INTER bands only if the category changes. Derived from the TAF; refer to the original bulletin.",
  "Tabela de previsão": "Forecast table",
  "Legenda": "Legend",
  "TAF indisponível": "No TAF available",
  "TAF sem interpretação segura": "TAF could not be interpreted safely",
  "Grupo não suportado": "Unsupported group",
  "TAF cancelado / NIL": "TAF cancelled / NIL",
  "TAF expirado": "TAF expired",
  "Emissão futura": "Future issue time",
  "Predominante:": "Prevailing:",
  "ICAO inválidos:": "Invalid ICAO:",
  "Introduz um ou vários códigos ICAO.": "Enter one or more ICAO codes.",
  "Períodos horários, deslocar horizontalmente": "Hourly periods, scroll horizontally",
  "Períodos horários": "Hourly periods",
  "Previsão horária TAF UTC": "Hourly TAF forecast UTC",
  "Sem TAF": "No TAF",
  "TAF inválido": "Invalid TAF",
  "Não suportado": "Unsupported",
  "Fora da validade": "Outside validity",
  "Consulta até 100 ICAO de cada vez.": "Enter up to 100 ICAO codes at a time.",
  "A consultar TAF…": "Loading TAF…",
  "↓ Descarregar app Android": "↓ Download Android app"
};
// The single cached UI bundle avoids loading a network translator or another script at startup.
const translationCodes = ['es','fr','de','it','ru','uk','zh'];
const additionalTranslations = {
 "Precipitação · mm/3 h": ["Precipitación · mm/3 h", "Précipitations · mm/3 h", "Niederschlag · mm/3 h", "Precipitazioni · mm/3 h", "Осадки · мм/3 ч", "Опади · мм/3 год", "降水量 · 毫米/3小时"],
 "Período de precipitação": ["Periodo de precipitación", "Période de précipitations", "Niederschlagszeitraum", "Periodo di precipitazione", "Период осадков", "Період опадів", "降水时段"],
 "A consultar precipitação de 3 h…": ["Consultando la precipitación de 3 h…", "Chargement des précipitations sur 3 h…", "3-h-Niederschlag wird geladen…", "Caricamento delle precipitazioni su 3 h…", "Загрузка осадков за 3 ч…", "Завантаження опадів за 3 год…", "正在加载3小时降水…"],

 "Precipitação · mm/6 h": ["Precipitación · mm/6 h", "Précipitations · mm/6 h", "Niederschlag · mm/6 h", "Precipitazioni · mm/6 h", "Осадки · мм/6 ч", "Опади · мм/6 год", "降水量 · 毫米/6小时"],
 "Nebulosidade total · %": ["Nubosidad total · %", "Nébulosité totale · %", "Gesamtbewölkung · %", "Nuvolosità totale · %", "Общая облачность · %", "Загальна хмарність · %", "总云量 · %"],
 "Área B · prazos de 6 h · estatísticas dos quatro prazos do dia": ["Área B · plazos de 6 h · estadísticas de cuatro muestras diarias", "Zone B · échéances de 6 h · statistiques sur quatre valeurs quotidiennes", "Gebiet B · 6 h Schritte · Statistik aus vier Tageswerten", "Area B · scadenze di 6 h · statistiche di quattro valori giornalieri", "Зона B · шаг 6 ч · статистика четырёх суточных сроков", "Зона B · крок 6 год · статистика чотирьох добових строків", "B区 · 6小时时效 · 每日四个时次统计"],
 "Área A · precipitação comparável IFS/GFS/ICON; restantes campos quando disponíveis": ["Área A · comparación de precipitación IFS/GFS/ICON; otros campos cuando estén disponibles", "Zone A · comparaison des précipitations IFS/GFS/ICON ; autres champs selon disponibilité", "Gebiet A · Niederschlagsvergleich IFS/GFS/ICON; andere Felder nach Verfügbarkeit", "Area A · confronto precipitazioni IFS/GFS/ICON; altri campi se disponibili", "Зона A · сравнение осадков IFS/GFS/ICON; остальные поля при наличии", "Зона A · порівняння опадів IFS/GFS/ICON; інші поля за наявності", "A区 · IFS/GFS/ICON降水对比；其他要素视可用性而定"],

  "Meteograma simplificado": ["Meteograma simplificado","Météogramme simplifié","Vereinfachtes Meteogramm","Meteogramma semplificato","Упрощённая метеограмма","Спрощена метеограма","简化气象图"],
  "Com perfil de nuvens": ["Con perfil de nubes","Avec profil nuageux","Mit Wolkenprofil","Con profilo delle nubi","С профилем облачности","З профілем хмарності","包含云层垂直剖面"],
  "Horas de validade em UTC.": ["Horas de validez en UTC.","Heures de validité en UTC.","Gültigkeitszeiten in UTC.","Orari di validità in UTC.","Время действия в UTC.","Час дії в UTC.","有效时间采用 UTC。"],
  "Legendas do meteograma": ["Leyendas del meteograma","Légendes du météogramme","Meteogramm-Legenden","Legende del meteogramma","Условные обозначения метеограммы","Умовні позначення метеограми","气象图图例"],
  "Perfil de nuvens": ["Perfil de nubes","Profil nuageux","Wolkenprofil","Profilo delle nubi","Профиль облачности","Профіль хмарності","云层垂直剖面"],
  "Condições próximas da saturação em água": ["Condiciones próximas a la saturación respecto al agua","Conditions proches de la saturation par rapport à l’eau","Nahe der Sättigung über Wasser","Condizioni prossime alla saturazione rispetto all’acqua","Условия, близкие к насыщению над водой","Умови, близькі до насичення над водою","接近水面饱和的条件"],
  "Condições compatíveis com saturação em gelo": ["Condiciones compatibles con la saturación respecto al hielo","Conditions compatibles avec la saturation par rapport à la glace","Bedingungen vereinbar mit Eissättigung","Condizioni compatibili con la saturazione rispetto al ghiaccio","Условия, совместимые с насыщением над льдом","Умови, сумісні з насиченням над льодом","与冰面饱和相符的条件"],
  "Indício fraco de nuvens, fase indeterminada": ["Indicio débil de nubes, fase indeterminada","Signal nuageux faible, phase indéterminée","Schwaches Wolkensignal, Phase unbestimmt","Segnale debole di nubi, fase indeterminata","Слабый признак облачности, фаза не определена","Слабка ознака хмарності, фаза невизначена","弱云层信号，相态不确定"],
  "Isotérmica de 0 °C": ["Isoterma de 0 °C","Isotherme 0 °C","0-°C-Isotherme","Isoterma di 0 °C","Изотерма 0 °C","Ізотерма 0 °C","0 °C 等温线"],
  "Potencial de convecção profunda": ["Potencial de convección profunda","Potentiel de convection profonde","Potenzial für tiefe Konvektion","Potenziale di convezione profonda","Потенциал глубокой конвекции","Потенціал глибокої конвекції","深对流潜势"],
  "Altitudes em pés acima do terreno (ft AGL). A intensidade das cores representa a força do sinal, não uma probabilidade calibrada.": ["Alturas en pies sobre el terreno (ft AGL). La intensidad del color representa la fuerza de la señal, no una probabilidad calibrada.","Altitudes en pieds au-dessus du sol (ft AGL). L’intensité des couleurs représente la force du signal, pas une probabilité étalonnée.","Höhen in Fuß über Grund (ft AGL). Die Farbintensität zeigt die Signalstärke, keine kalibrierte Wahrscheinlichkeit.","Quote in piedi sopra il terreno (ft AGL). L’intensità del colore indica la forza del segnale, non una probabilità calibrata.","Высоты в футах над землёй (ft AGL). Интенсивность цвета отражает силу сигнала, а не калиброванную вероятность.","Висоти у футах над землею (ft AGL). Інтенсивність кольору відображає силу сигналу, а не калібровану ймовірність.","高度以离地英尺（ft AGL）表示。颜色深浅代表信号强度，并非校准概率。"],
  "Nuvens e visibilidade": ["Nubes y visibilidad","Nuages et visibilité","Wolken und Sichtweite","Nubi e visibilità","Облачность и видимость","Хмарність і видимість","云层与能见度"],
  "Teto estimado de nuvens, em ft AGL": ["Techo de nubes estimado, en ft AGL","Plafond nuageux estimé, en ft AGL","Geschätzte Hauptwolkenuntergrenze, in ft AGL","Ceiling nuvoloso stimato, in ft AGL","Расчётная высота потолка облачности, в ft AGL","Оцінка висоти стелі хмар, у ft AGL","估算云幕高度，以 ft AGL 表示"],
  "Teto de nuvens (GFS), em ft AGL": ["Techo de nubes (GFS), en ft AGL","Plafond nuageux (GFS), en ft AGL","Hauptwolkenuntergrenze (GFS), in ft AGL","Ceiling nuvoloso (GFS), in ft AGL","Высота нижней границы облаков (GFS), футы AGL","Висота нижньої межі хмар (GFS), фути AGL","云底高度（GFS），英尺 AGL"],
  "Sem teto diagnosticado pelo GFS": ["Sin techo diagnosticado por GFS","Aucun plafond diagnostiqué par GFS","Keine Hauptwolkenuntergrenze durch GFS diagnostiziert","Nessun ceiling diagnosticato da GFS","GFS не диагностирует нижнюю границу облаков","GFS не діагностує нижню межу хмар","GFS 未诊断出云底"],
  "Ceiling · GFS": ["Techo · GFS","Plafond · GFS","Hauptwolkenuntergrenze · GFS","Ceiling · GFS","Нижняя граница облаков · GFS","Нижня межа хмар · GFS","云底高度 · GFS"],
  "Base provável de nuvens, em ft AGL": ["Base probable de nubes, en ft AGL","Base nuageuse probable, en ft AGL","Wahrscheinliche Wolkenuntergrenze, in ft AGL","Base probabile delle nubi, in ft AGL","Вероятная нижняя граница облаков, в ft AGL","Ймовірна нижня межа хмар, у ft AGL","可能云底高度，以 ft AGL 表示"],
  "Cobertura de nuvens baixas, médias e altas (%)": ["Cobertura de nubes bajas, medias y altas (%)","Couverture nuageuse basse, moyenne et haute (%)","Bedeckung durch tiefe, mittelhohe und hohe Wolken (%)","Copertura di nubi basse, medie e alte (%)","Нижняя, средняя и высокая облачность (%)","Нижня, середня та висока хмарність (%)","低、中、高云量（%）"],
  "Sem nuvens detetadas": ["No se detectan nubes","Aucun nuage détecté","Keine Wolken erkannt","Nessuna nube rilevata","Облака не обнаружены","Хмар не виявлено","未检测到云层"],
  "Sem indicação disponível": ["Sin indicación disponible","Aucune indication disponible","Keine Angabe verfügbar","Nessuna indicazione disponibile","Нет доступных данных","Немає доступних даних","无可用指示"],
  "Visibilidade · GFS": ["Visibilidad · GFS","Visibilité · GFS","Sichtweite · GFS","Visibilità · GFS","Видимость · GFS","Видимість · GFS","能见度 · GFS"],
  "Visibilidade reduzida (GFS)": ["Visibilidad reducida (GFS)","Visibilité réduite (GFS)","Eingeschränkte Sicht (GFS)","Visibilità ridotta (GFS)","Пониженная видимость (GFS)","Знижена видимість (GFS)","能见度降低（GFS）"],
  "Visibilidade muito reduzida (GFS)": ["Visibilidad muy reducida (GFS)","Visibilité très réduite (GFS)","Stark eingeschränkte Sicht (GFS)","Visibilità molto ridotta (GFS)","Сильно пониженная видимость (GFS)","Значно знижена видимість (GFS)","能见度很低（GFS）"],
  "Teto entre 500 e 1499 ft": ["Techo entre 500 y 1499 ft","Plafond entre 500 et 1499 ft","Hauptwolkenuntergrenze zwischen 500 und 1499 ft","Ceiling tra 500 e 1499 ft","Потолок облачности от 500 до 1499 ft","Стеля хмар від 500 до 1499 ft","云幕高度 500 至 1499 ft"],
  "Teto inferior a 500 ft": ["Techo inferior a 500 ft","Plafond inférieur à 500 ft","Hauptwolkenuntergrenze unter 500 ft","Ceiling inferiore a 500 ft","Потолок облачности ниже 500 ft","Стеля хмар нижче 500 ft","云幕高度低于 500 ft"],
  "T tem prioridade sobre BN. Toca na célula de nuvens ou visibilidade para consultar os detalhes disponíveis.": ["T tiene prioridad sobre BN. Toca la celda de nubes o visibilidad para consultar los detalles disponibles.","T est prioritaire sur BN. Touchez la cellule des nuages ou de visibilité pour consulter les détails disponibles.","T hat Vorrang vor BN. Tippen Sie auf die Wolken- oder Sichtzelle für verfügbare Details.","T ha priorità su BN. Tocca la cella delle nubi o della visibilità per i dettagli disponibili.","T имеет приоритет над BN. Нажмите на ячейку облачности или видимости для просмотра доступных сведений.","T має пріоритет над BN. Торкніться клітинки хмарності або видимості, щоб переглянути доступні подробиці.","T 优先于 BN。点击云层或能见度单元格查看可用详情。"],
  "Meteorologia à superfície": ["Meteorología en superficie","Météorologie de surface","Wetter am Boden","Meteorologia in superficie","Погода у поверхности","Погода біля поверхні","地面气象"],
  "Temperatura a 2 m (°C)": ["Temperatura a 2 m (°C)","Température à 2 m (°C)","Temperatur in 2 m Höhe (°C)","Temperatura a 2 m (°C)","Температура на высоте 2 м (°C)","Температура на висоті 2 м (°C)","2 米气温（°C）"],
  "Sentido do vento; direção de origem em graus no detalhe": ["Sentido del viento; dirección de origen en grados en el detalle","Sens du vent ; direction d’origine en degrés dans le détail","Strömungsrichtung des Windes; Herkunftsrichtung in Grad in der Detailansicht","Verso del vento; direzione di provenienza in gradi nel dettaglio","Направление движения ветра; направление, откуда дует ветер, в градусах в подробностях","Напрямок руху вітру; напрямок, звідки дме вітер, у градусах у подробицях","风吹向的方向；详情显示以度数表示的来向"],
  "Vento em nós": ["Viento en nudos","Vent en nœuds","Wind in Knoten","Vento in nodi","Ветер в узлах","Вітер у вузлах","风速以节表示"],
  "Rajadas de 25 a 44 kt": ["Rachas de 25 a 44 kt","Rafales de 25 à 44 kt","Böen von 25 bis 44 kt","Raffiche da 25 a 44 kt","Порывы от 25 до 44 kt","Пориви від 25 до 44 kt","阵风 25 至 44 kt"],
  "Rajadas a partir de 45 kt": ["Rachas a partir de 45 kt","Rafales à partir de 45 kt","Böen ab 45 kt","Raffiche da 45 kt in su","Порывы от 45 kt","Пориви від 45 kt","阵风达到或超过 45 kt"],
  "Precipitação acumulada (mm/3 h)": ["Precipitación acumulada (mm/3 h)","Précipitations cumulées (mm/3 h)","Niederschlagssumme (mm/3 h)","Precipitazioni accumulate (mm/3 h)","Накопленные осадки (мм/3 ч)","Накопичені опади (мм/3 год)","累计降水量（mm/3 h）"],
  "Neve em mm de equivalente em água": ["Nieve en mm de equivalente en agua","Neige en mm d’équivalent en eau","Schnee in mm Wasseräquivalent","Neve in mm di equivalente in acqua","Снег в мм водного эквивалента","Сніг у мм водного еквівалента","降雪量，以毫米水当量表示"],
  "Horas de validade em UTC. Toca no perfil para ler a temperatura, a humidade e o potencial experimental de gelo, quando disponível.": ["Horas de validez en UTC. Toca el perfil para consultar temperatura, humedad y potencial experimental de engelamiento, cuando esté disponible.","Heures de validité en UTC. Touchez le profil pour consulter la température, l’humidité et le potentiel expérimental de givrage, si disponible.","Gültigkeitszeiten in UTC. Tippen Sie auf das Profil für Temperatur, Feuchte und experimentelles Vereisungspotenzial, sofern verfügbar.","Orari di validità in UTC. Tocca il profilo per temperatura, umidità e potenziale sperimentale di formazione di ghiaccio, se disponibile.","Время прогноза в UTC. Нажмите на профиль для просмотра температуры, влажности и экспериментального потенциала обледенения, если доступно.","Час прогнозу в UTC. Торкніться профілю для перегляду температури, вологості та експериментального потенціалу обледеніння, якщо доступно.","预报有效时间为 UTC。点击剖面查看温度、湿度及实验性结冰潜势（若有）。"],
 "Tipo de mapa":["Tipo de mapa", "Type de carte", "Kartenansicht", "Tipo di mappa", "Тип карты", "Тип карти", "地图视图"],
 "Estações":["Estaciones", "Stations", "Stationen", "Stazioni", "Станции", "Станції", "测站"],
 "Municípios":["Municipios", "Municipalités", "Gemeinden", "Comuni", "Муниципалитеты", "Муніципалітети", "市镇"],
 "Distritos":["Distritos", "Districts", "Distrikte", "Distretti", "Округа", "Округи", "区"],
 "Média":["Media", "Moyenne", "Mittelwert", "Media", "Среднее", "Середнє", "平均"],
 "Média das estações":["Media de las estaciones", "Moyenne des stations", "Stationsmittelwert", "Media delle stazioni", "Среднее по станциям", "Середнє по станціях", "测站平均值"],
 "Estações utilizadas":["Estaciones utilizadas", "Stations utilisées", "Verwendete Stationen", "Stazioni utilizzate", "Использованные станции", "Використані станції", "参与计算的测站"],
 "Traços: 0,05 mm por estação":["Trazas: 0,05 mm por estación", "Traces : 0,05 mm par station", "Spuren: 0,05 mm je Station", "Tracce: 0,05 mm per stazione", "Следы: 0,05 мм на станцию", "Сліди: 0,05 мм на станцію", "微量降水：每站按 0.05 毫米计"],
 "Estações junto ao limite":["Estaciones junto al límite", "Stations près de la limite", "Stationen nahe der Grenze", "Stazioni presso il confine", "Станции у границы", "Станції біля межі", "靠近边界的测站"],
 "Estações sem correspondência geográfica":["Estaciones sin correspondencia geográfica", "Stations sans correspondance géographique", "Stationen ohne geografische Zuordnung", "Stazioni senza corrispondenza geografica", "Станции без географического соответствия", "Станції без географічної відповідності", "未匹配行政区的测站"],
 "A carregar limites administrativos…":["Cargando límites administrativos…", "Chargement des limites administratives…", "Verwaltungsgrenzen werden geladen…", "Caricamento dei confini amministrativi…", "Загрузка административных границ…", "Завантаження адміністративних меж…", "正在加载行政区边界…"],
 "Limites administrativos indisponíveis. Mantêm-se as estações.":["Límites administrativos no disponibles. Se mantienen las estaciones.", "Limites administratives indisponibles. Les stations restent visibles.", "Verwaltungsgrenzen nicht verfügbar. Stationen bleiben sichtbar.", "Confini amministrativi non disponibili. Le stazioni restano visibili.", "Административные границы недоступны. Станции остаются видимыми.", "Адміністративні межі недоступні. Станції залишаються видимими.", "行政区边界不可用，继续显示测站。"],

 "Potencial de Trovoada":[
  "Potencial de tormentas",
  "Potentiel orageux",
  "Gewitterpotenzial",
  "Potenziale di temporali",
  "Потенциал гроз",
  "Потенціал гроз",
  "雷暴潜势"
 ],
 "Potencial de Convecção":[
  "Potencial convectivo",
  "Potentiel convectif",
  "Konvektionspotenzial",
  "Potenziale convettivo",
  "Конвективный потенциал",
  "Конвективний потенціал",
  "对流潜势"
 ],
 "TCU/CB experimental":[
  "TCU/CB experimental",
  "TCU/CB expérimental",
  "TCU/CB experimentell",
  "TCU/CB sperimentale",
  "Экспериментальный TCU/CB",
  "Експериментальний TCU/CB",
  "TCU/CB 实验性产品"
 ],
 "Método NOAA/NWS · Dados ECMWF IFS":[
  "Método NOAA/NWS · Datos ECMWF IFS",
  "Méthode NOAA/NWS · Données ECMWF IFS",
  "NOAA/NWS-Methode · ECMWF-IFS-Daten",
  "Metodo NOAA/NWS · Dati ECMWF IFS",
  "Метод NOAA/NWS · данные ECMWF IFS",
  "Метод NOAA/NWS · Дані ECMWF IFS",
  "NOAA/NWS 方法 · ECMWF IFS 数据"
 ],
 "IndexCON (referência científica)":[
  "IndexCON (referencia científica)",
  "IndexCON (référence scientifique)",
  "IndexCON (wissenschaftliche Referenz)",
  "IndexCON (riferimento scientifico)",
  "IndexCON (научный источник)",
  "IndexCON (наукове джерело)",
  "IndexCON（科学参考）"
 ],
 "Lightning · ECMWF OpenCharts ↗":[
  "Descargas eléctricas · ECMWF OpenCharts ↗",
  "Foudre · ECMWF OpenCharts ↗",
  "Blitzaktivität · ECMWF OpenCharts ↗",
  "Lightning · ECMWF OpenCharts ↗",
  "Lightning · ECMWF OpenCharts ↗",
  "Блискавки · ECMWF OpenCharts ↗",
  "闪电 · ECMWF OpenCharts ↗"
 ],
 "Não são apresentados dados simulados.":[
  "No se presentan datos simulados.",
  "Aucune donnée simulée n’est présentée.",
  "Es werden keine simulierten Daten angezeigt.",
  "Non sono visualizzati dati simulati.",
  "Смоделированные данные не отображаются.",
  "Змодельовані дані не відображаються.",
  "不显示模拟数据。"
 ],
 "(mm/3 h)":[
  "(mm/3 h)",
  "(mm/3 h)",
  "(mm/3 h)",
  "(mm/3 h)",
  "(мм/3 ч)",
  "(mm/3 h)",
  "(mm/3 h)"
 ],
 "(parcela de superfície)":[
  "(parcela de superficie)",
  "(parcelle de surface)",
  "(Luftpaket am Boden)",
  "(parcella di superficie)",
  "(приземная частица воздуха)",
  "(приземна частинка)",
  "（地面气块）"
 ],
 "). Reposição segura do GeoColour.":[
  "). Restablecimiento seguro de GeoColour.",
  "). Rétablissement sécurisé de GeoColour.",
  "). Sichere Wiederherstellung von GeoColour.",
  "). Ripristino sicuro del GeoColour.",
  "). Безопасный возврат к GeoColour.",
  "). Безпечне відновлення GeoColour.",
  "）。安全恢复 GeoColour。"
 ],
 "+ Avisos":[
  "+ Avisos",
  "+ Vigilances",
  "+ Warnungen",
  "+ Avvisi",
  "+ Предупреждения",
  "+ Попередження",
  "+ 预警"
 ],
 "+ Produtos":[
  "+ Productos",
  "+ Produits",
  "+ Produkte",
  "+ Prodotti",
  "+ Продукты",
  "+ Продукти",
  "+ 产品"
 ],
 ", não substituem avisos ICAO.":[
  ", no sustituyen los avisos ICAO.",
  ", ne remplacent pas les avis de l’ICAO.",
  ", ersetzen keine ICAO-Warnungen.",
  ", non sostituiscono gli avvisi ICAO.",
  ", не заменяют предупреждения ICAO.",
  ", не замінюють попереджень ICAO.",
  "，不代替 ICAO 警报。"
 ],
 ", кучево-дождевые облака":[
  ", cumulonimbos",
  ", cumulonimbus",
  ", Cumulonimbuswolken",
  ", cumulonembi",
  ", кучево-дождевые облака",
  ", купчасто-дощові хмари",
  "，积雨云"
 ],
 ", мощные кучевые облака":[
  ", cúmulos de gran desarrollo",
  ", cumulus puissants",
  ", mächtige Cumuluswolken",
  ", cumuli imponenti",
  ", мощные кучевые облака",
  ", потужні купчасті хмари",
  "，浓积云"
 ],
 ", порывы до":[
  ", rachas de hasta",
  ", rafales jusqu’à",
  ", Böen bis",
  ", raffiche fino a",
  ", порывы до",
  ", пориви до",
  "，阵风达"
 ],
 "-го числа,":[
  " del mes,",
  "du mois,",
  ". des Monats,",
  "del giorno,",
  "-го числа,",
  "-го числа,",
  "日，"
 ],
 "-е число,":[
  " del mes,",
  "du mois,",
  ". des Monats,",
  "del giorno,",
  "-е число,",
  "-е число,",
  "日，"
 ],
 "/4 indicadores)":[
  "/4 indicadores)",
  "/4 indicateurs)",
  "/4 Indikatoren)",
  "/4 indicatori)",
  "/4 показателей)",
  "/4 індикатори)",
  "/4 项指标)"
 ],
 "/4 indicadores) · verificar fontes":[
  "/4 indicadores) · comprobar fuentes",
  "/4 indicateurs) · vérifier les sources",
  "/4 Indikatoren) · Quellen prüfen",
  "/4 indicatori) · verificare le fonti",
  "/4 показателей) · проверьте источники",
  "/4 індикатори) · перевірити джерела",
  "/4 项指标) · 核对来源"
 ],
 "/4 modelos disponíveis":[
  "/4 modelos disponibles",
  "/4 modèles disponibles",
  "/4 Modelle verfügbar",
  "/4 modelli disponibili",
  "/4 моделей доступно",
  "/4 моделі доступні",
  "/4 个模式可用"
 ],
 "0 mm":[
  "0 mm",
  "0 mm",
  "0 mm",
  "0 mm",
  "0 мм",
  "0 mm",
  "0 mm"
 ],
 "10 min (áreas)":[
  "10 min (áreas)",
  "10 min (zones)",
  "10 min (Gebiete)",
  "10 min (aree)",
  "10 мин (районы)",
  "10 min (зони)",
  "10 min（区域）"
 ],
 "12 h (mm)":[
  "12 h (mm)",
  "12 h (mm)",
  "12 h (mm)",
  "12 h (mm)",
  "12 ч (мм)",
  "12 h (mm)",
  "12 h (mm)"
 ],
 "12 horas":[
  "12 horas",
  "12 heures",
  "12 Stunden",
  "12 ore",
  "12 часов",
  "12 годин",
  "12 小时"
 ],
 "24 h (mm)":[
  "24 h (mm)",
  "24 h (mm)",
  "24 h (mm)",
  "24 h (mm)",
  "24 ч (мм)",
  "24 h (mm)",
  "24 h (mm)"
 ],
 "24 h UTC":[
  "24 h UTC",
  "24 h UTC",
  "24 h UTC",
  "24 h UTC",
  "24 ч UTC",
  "24 h UTC",
  "24 h UTC"
 ],
 "24 horas":[
  "24 horas",
  "24 heures",
  "24 Stunden",
  "24 ore",
  "24 часа",
  "24 години",
  "24 小时"
 ],
 "4/4 indicadores NOAA disponíveis":[
  "4/4 indicadores NOAA disponibles",
  "4/4 indicateurs NOAA disponibles",
  "4/4 NOAA-Indikatoren verfügbar",
  "4/4 indicatori NOAA disponibili",
  "4/4 показателей NOAA доступны",
  "4/4 індикаторів NOAA доступні",
  "4/4 项 NOAA 指标可用"
 ],
 "4/4 indicadores NOAA disponíveis ·":[
  "4/4 indicadores NOAA disponibles ·",
  "4/4 indicateurs NOAA disponibles ·",
  "4/4 NOAA-Indikatoren verfügbar ·",
  "4/4 indicatori NOAA disponibili ·",
  "4/4 показателей NOAA доступны ·",
  "4/4 індикаторів NOAA доступні ·",
  "4/4 项 NOAA 指标可用 ·"
 ],
 "6 h (mm)":[
  "6 h (mm)",
  "6 h (mm)",
  "6 h (mm)",
  "6 h (mm)",
  "6 ч (мм)",
  "6 h (mm)",
  "6 h (mm)"
 ],
 "6 horas":[
  "6 horas",
  "6 heures",
  "6 Stunden",
  "6 ore",
  "6 часов",
  "6 годин",
  "6 小时"
 ],
 "7 dias":[
  "7 días",
  "7 jours",
  "7 Tage",
  "7 giorni",
  "7 дней",
  "7 днів",
  "7 天"
 ],
 ":00 UTC":[
  ":00 UTC",
  ":00 UTC",
  ":00 UTC",
  ":00 UTC",
  ":00 UTC",
  ":00 UTC",
  ":00 UTC"
 ],
 ":00 UTC до":[
  ":00 UTC hasta",
  ":00 UTC à",
  ":00 UTC bis",
  ":00 UTC fino a",
  ":00 UTC до",
  ":00 UTC до",
  ":00 UTC 至"
 ],
 "; точка росы:":[
  "; punto de rocío:",
  "; point de rosée :",
  "; Taupunkt:",
  "; punto di rugiada:",
  "; точка росы:",
  "; точка роси:",
  "；露点："
 ],
 "A aguardar SYNOP":[
  "Esperando SYNOP",
  "En attente de SYNOP",
  "Warte auf SYNOP",
  "In attesa di SYNOP",
  "Ожидание SYNOP",
  "Очікування SYNOP",
  "等待 SYNOP"
 ],
 "A aguardar as cartas ECMWF:":[
  "Esperando los mapas ECMWF:",
  "En attente des cartes ECMWF :",
  "Warte auf ECMWF-Karten:",
  "In attesa delle carte ECMWF:",
  "Ожидание карт ECMWF:",
  "Очікування карт ECMWF:",
  "等待 ECMWF 图表："
 ],
 "A aguardar atualização…":[
  "Esperando actualización…",
  "En attente de mise à jour…",
  "Warte auf Aktualisierung…",
  "In attesa dell'aggiornamento…",
  "Ожидание обновления…",
  "Очікування оновлення…",
  "等待更新…"
 ],
 "A aguardar consulta…":[
  "Esperando consulta…",
  "En attente de consultation…",
  "Warte auf Abfrage…",
  "In attesa dei dati…",
  "Ожидание запроса…",
  "Очікування результатів запиту…",
  "等待查询…"
 ],
 "A aguardar dados MetPy da mesma execução ECMWF. MLCAPE/MLCIN: camada média de 100 hPa; MUCAPE/MUCIN: parcela mais instável nos primeiros 300 hPa. Valores experimentais, não observações.":[
  "Esperando datos MetPy de la misma ejecución de ECMWF. MLCAPE/MLCIN: capa media de 100 hPa; MUCAPE/MUCIN: parcela más inestable en los primeros 300 hPa. Valores experimentales, no observaciones.",
  "En attente des données MetPy du même cycle ECMWF. MLCAPE/MLCIN : couche moyenne de 100 hPa ; MUCAPE/MUCIN : parcelle la plus instable dans les 300 premiers hPa. Valeurs expérimentales, pas des observations.",
  "Warte auf MetPy-Daten desselben ECMWF-Laufs. MLCAPE/MLCIN: über die untersten 100 hPa gemittelte Schicht; MUCAPE/MUCIN: instabilstes Luftpaket in den untersten 300 hPa. Experimentelle Werte, keine Beobachtungen.",
  "In attesa dei dati MetPy della stessa corsa ECMWF. MLCAPE/MLCIN: strato medio di 100 hPa; MUCAPE/MUCIN: parcella più instabile nei primi 300 hPa. Valori sperimentali, non osservazioni.",
  "Ожидание данных MetPy того же запуска ECMWF. MLCAPE/MLCIN: усреднённый слой 100 hPa; MUCAPE/MUCIN: наиболее неустойчивая частица воздуха в первых 300 hPa. Экспериментальные значения, не наблюдения.",
  "Очікування даних MetPy того самого запуску ECMWF. MLCAPE/MLCIN: усереднений шар 100 hPa; MUCAPE/MUCIN: найбільш нестійка частинка в перших 300 hPa. Експериментальні значення, не спостереження.",
  "等待同一 ECMWF 起报的 MetPy 数据。MLCAPE/MLCIN：100 hPa 平均层；MUCAPE/MUCIN：最低 300 hPa 内最不稳定气块。实验值，并非观测值。"
 ],
 "A aguardar parâmetros termodinâmicos e cinemáticos do mesmo perfil. Aproximações de camadas fixas, não SCP/STP operacionais: não substituem SRH e shear efetivos nem constituem previsão de supercélulas ou tornados.":[
  "Esperando parámetros termodinámicos y cinemáticos del mismo perfil. Aproximaciones de capas fijas, no SCP/STP operacionales: no sustituyen la SRH y la cizalladura efectivas ni constituyen una previsión de supercélulas o tornados.",
  "En attente des paramètres thermodynamiques et cinématiques du même profil. Approximations de couches fixes et non SCP/STP opérationnels : ne remplacent ni la SRH ni le cisaillement effectifs et ne constituent pas une prévision de supercellules ou de tornades.",
  "Warte auf thermodynamische und kinematische Parameter desselben Profils. Näherungen für feste Schichten, keine operationellen SCP/STP: Sie ersetzen weder effektive SRH und Windscherung noch stellen sie eine Vorhersage von Superzellen oder Tornados dar.",
  "In attesa dei parametri termodinamici e cinematici dello stesso profilo. Approssimazioni a strati fissi, non SCP/STP operativi: non sostituiscono SRH e shear effettivi né costituiscono previsioni di supercelle o tornado.",
  "Ожидание термодинамических и кинематических параметров того же профиля. Приближения для фиксированных слоёв, а не оперативные SCP/STP: не заменяют эффективные SRH и сдвиг ветра и не являются прогнозом суперячеек или торнадо.",
  "Очікування термодинамічних та кінематичних параметрів того самого профілю. Наближення фіксованих шарів, не оперативні SCP/STP: не замінюють ефективні SRH і зсув вітру та не є прогнозом суперкомірок або торнадо.",
  "等待同一廓线的热力学与运动学参数。固定层近似，并非业务 SCP/STP：不代替有效 SRH 与风切变，也不构成超级单体或龙卷风预报。"
 ],
 "A aguardar perfil…":[
  "Esperando perfil…",
  "En attente du profil…",
  "Warte auf Profil…",
  "In attesa del profilo…",
  "Ожидание профиля…",
  "Очікування профілю…",
  "等待廓线…"
 ],
 "A atualizar METAR e TAF…":[
  "Actualizando METAR y TAF…",
  "Mise à jour des METAR et TAF…",
  "METAR und TAF werden aktualisiert…",
  "Aggiornamento METAR e TAF…",
  "Обновление METAR и TAF…",
  "Оновлення METAR і TAF…",
  "正在更新 METAR 和 TAF…"
 ],
 "A atualizar indicadores NOAA…":[
  "Actualizando indicadores NOAA…",
  "Mise à jour des indicateurs NOAA…",
  "NOAA-Indikatoren werden aktualisiert…",
  "Aggiornamento indicatori NOAA…",
  "Обновление показателей NOAA…",
  "Оновлення індикаторів NOAA…",
  "正在更新 NOAA 指标…"
 ],
 "A camada é disponibilizada pelo Windy. Se o painel não carregar, verifica a ligação à Internet ou abre":[
  "La capa la proporciona Windy. Si el panel no se carga, comprueba la conexión a Internet o abre",
  "La couche est fournie par Windy. Si le panneau ne se charge pas, vérifiez la connexion Internet ou ouvrez",
  "Die Ebene wird von Windy bereitgestellt. Wenn das Fenster nicht lädt, prüfe die Internetverbindung oder öffne",
  "Lo strato è fornito da Windy. Se il pannello non si carica, verifica la connessione Internet o apri",
  "Слой предоставляется Windy. Если панель не загружается, проверьте подключение к интернету или откройте",
  "Шар надає Windy. Якщо панель не завантажується, перевірте підключення до Інтернету або відкрийте",
  "图层由 Windy 提供。如果面板无法加载，请检查互联网连接或打开"
 ],
 "A carregar":[
  "Cargando",
  "Chargement",
  "Wird geladen",
  "Caricamento",
  "Загрузка",
  "Завантаження",
  "正在加载"
 ],
 "A carregar alertas…":[
  "Cargando alertas…",
  "Chargement des alertes…",
  "Meldungen werden geladen…",
  "Caricamento allerte…",
  "Загрузка оповещений…",
  "Завантаження сповіщень…",
  "正在加载警报…"
 ],
 "A carregar avisos…":[
  "Cargando avisos…",
  "Chargement des vigilances…",
  "Warnungen werden geladen…",
  "Caricamento avvisi…",
  "Загрузка предупреждений…",
  "Завантаження попереджень…",
  "正在加载预警…"
 ],
 "A carregar mapa…":[
  "Cargando mapa…",
  "Chargement de la carte…",
  "Karte wird geladen…",
  "Caricamento mappa…",
  "Загрузка карты…",
  "Завантаження карти…",
  "正在加载地图…"
 ],
 "A carregar os dados ECMWF experimentais…":[
  "Cargando datos experimentales ECMWF…",
  "Chargement des données ECMWF expérimentales…",
  "Experimentelle ECMWF-Daten werden geladen…",
  "Caricamento dati ECMWF sperimentali…",
  "Загрузка экспериментальных данных ECMWF…",
  "Завантаження експериментальних даних ECMWF…",
  "正在加载 ECMWF 实验数据…"
 ],
 "A carregar radar…":[
  "Cargando radar…",
  "Chargement du radar…",
  "Radar wird geladen…",
  "Caricamento radar…",
  "Загрузка радара…",
  "Завантаження радара…",
  "正在加载雷达…"
 ],
 "A carregar série temporal NOAA…":[
  "Cargando serie temporal NOAA…",
  "Chargement de la série temporelle NOAA…",
  "NOAA-Zeitreihe wird geladen…",
  "Caricamento serie temporale NOAA…",
  "Загрузка временного ряда NOAA…",
  "Завантаження часового ряду NOAA…",
  "正在加载 NOAA 时间序列…"
 ],
 "A carregar vento…":[
  "Cargando viento…",
  "Chargement du vent…",
  "Wind wird geladen…",
  "Caricamento vento…",
  "Загрузка ветра…",
  "Завантаження вітру…",
  "正在加载风场…"
 ],
 "A carregar…":[
  "Cargando…",
  "Chargement…",
  "Wird geladen…",
  "Caricamento…",
  "Загрузка…",
  "Завантаження…",
  "正在加载…"
 ],
 "A cobertura depende da NOAA":[
  "La cobertura depende de NOAA",
  "La couverture dépend de la NOAA",
  "Abdeckung hängt von NOAA ab",
  "La copertura dipende da NOAA",
  "Покрытие зависит от NOAA",
  "Покриття залежить від NOAA",
  "覆盖范围取决于 NOAA"
 ],
 "A consultar OGIMET…":[
  "Consultando OGIMET…",
  "Consultation d’OGIMET…",
  "OGIMET wird abgefragt…",
  "Consultazione OGIMET…",
  "Запрос OGIMET…",
  "Запит до OGIMET…",
  "正在查询 OGIMET…"
 ],
 "A consultar dados ECMWF de Lisboa…":[
  "Consultando datos ECMWF de Lisboa…",
  "Consultation des données ECMWF de Lisbonne…",
  "ECMWF-Daten für Lissabon werden abgefragt…",
  "Consultazione dati ECMWF di Lisbona…",
  "Запрос данных ECMWF для Лиссабона…",
  "Запит даних ECMWF для Лісабона…",
  "正在查询里斯本 ECMWF 数据…"
 ],
 "A consultar dados de aviação…":[
  "Consultando datos aeronáuticos…",
  "Consultation des données aéronautiques…",
  "Luftfahrtdaten werden abgefragt…",
  "Consultazione dati aeronautici…",
  "Запрос авиационных данных…",
  "Запит авіаційних даних…",
  "正在查询航空气象数据…"
 ],
 "A consultar horas de radar RainViewer…":[
  "Consultando horas del radar RainViewer…",
  "Consultation des horaires radar RainViewer…",
  "RainViewer-Radarzeiten werden abgefragt…",
  "Consultazione orari radar RainViewer…",
  "Запрос времени радарных снимков RainViewer…",
  "Запит часових відміток радара RainViewer…",
  "正在查询 RainViewer 雷达时次…"
 ],
 "A consultar horários UTC":[
  "Consultando horarios UTC",
  "Consultation des horaires UTC",
  "UTC-Zeiten werden abgefragt",
  "Consultazione orari UTC",
  "Запрос времени UTC",
  "Запит часу UTC",
  "正在查询 UTC 时次"
 ],
 "A consultar previsão ECMWF…":[
  "Consultando previsión ECMWF…",
  "Consultation des prévisions ECMWF…",
  "ECMWF-Vorhersage wird abgefragt…",
  "Consultazione previsione ECMWF…",
  "Запрос прогноза ECMWF…",
  "Запит прогнозу ECMWF…",
  "正在查询 ECMWF 预报…"
 ],
 "A consultar previsões ECMWF e observações METAR/SYNOP…":[
  "Consultando previsiones ECMWF y observaciones METAR/SYNOP…",
  "Consultation des prévisions ECMWF et des observations METAR/SYNOP…",
  "ECMWF-Vorhersagen und METAR/SYNOP-Beobachtungen werden abgefragt…",
  "Consultazione previsioni ECMWF e osservazioni METAR/SYNOP…",
  "Запрос прогнозов ECMWF и наблюдений METAR/SYNOP…",
  "Запит прогнозів ECMWF і спостережень METAR/SYNOP…",
  "正在查询 ECMWF 预报和 METAR/SYNOP 观测…"
 ],
 "A consultar quatro modelos…":[
  "Consultando cuatro modelos…",
  "Consultation de quatre modèles…",
  "Vier Modelle werden abgefragt…",
  "Consultazione dei quattro modelli…",
  "Запрос данных четырёх моделей…",
  "Запит чотирьох моделей…",
  "正在查询四个模式…"
 ],
 "A consultar…":[
  "Consultando…",
  "Consultation…",
  "Abfrage läuft…",
  "Consultazione…",
  "Запрос данных…",
  "Запит…",
  "正在查询…"
 ],
 "A iniciar…":[
  "Iniciando…",
  "Démarrage…",
  "Wird gestartet…",
  "Avvio…",
  "Запуск…",
  "Запуск…",
  "正在启动…"
 ],
 "A obter dados NOAA…":[
  "Obteniendo datos NOAA…",
  "Récupération des données NOAA…",
  "NOAA-Daten werden abgerufen…",
  "Acquisizione dati NOAA…",
  "Получение данных NOAA…",
  "Отримання даних NOAA…",
  "正在获取 NOAA 数据…"
 ],
 "A obter dados internacionais…":[
  "Obteniendo datos internacionales…",
  "Récupération des données internationales…",
  "Internationale Daten werden abgerufen…",
  "Acquisizione dati internazionali…",
  "Получение международных данных…",
  "Отримання міжнародних даних…",
  "正在获取国际数据…"
 ],
 "A obter os boletins mundiais…":[
  "Obteniendo boletines mundiales…",
  "Récupération des bulletins mondiaux…",
  "Weltweite Meldungen werden abgerufen…",
  "Acquisizione bollettini mondiali…",
  "Получение мировых бюллетеней…",
  "Отримання світових бюлетенів…",
  "正在获取全球报文…"
 ],
 "A obter previsão ECMWF IFS…":[
  "Obteniendo previsión ECMWF IFS…",
  "Récupération des prévisions ECMWF IFS…",
  "ECMWF-IFS-Vorhersage wird abgerufen…",
  "Caricamento previsione ECMWF IFS…",
  "Получение прогноза ECMWF IFS…",
  "Отримання прогнозу ECMWF IFS…",
  "正在获取 ECMWF IFS 预报…"
 ],
 "A procurar pares de previsão ECMWF e radiossondagem observada às 12 UTC…":[
  "Buscando pares de previsión ECMWF y radiosondeo observado a las 12 UTC…",
  "Recherche de paires prévision ECMWF et radiosondage observé à 12 UTC…",
  "Suche nach ECMWF-Vorhersagen und beobachteten Radiosondierungen jeweils um 12 UTC…",
  "Ricerca di coppie di previsione ECMWF e radiosondaggio osservato alle 12 UTC…",
  "Поиск пар прогнозов ECMWF и наблюдаемых радиозондирований на 12 UTC…",
  "Пошук пар прогнозу ECMWF та фактичного радіозондування на 12 UTC…",
  "正在查找 12 UTC 的 ECMWF 预报与实测探空配对…"
 ],
 "A velocidade do vento solar e o Kp não fornecem, por si só, uma previsão quantitativa do arrasto orbital, carregamento ou dose de radiação. Para avaliação de risco são necessários produtos específicos, órbita e características do veículo.":[
  "La velocidad del viento solar y el Kp no proporcionan, por sí solos, una previsión cuantitativa del arrastre orbital, la carga eléctrica o la dosis de radiación. Para evaluar el riesgo se requieren productos específicos, la órbita y las características del vehículo.",
  "La vitesse du vent solaire et le Kp ne fournissent pas, à eux seuls, une prévision quantitative de la traînée orbitale, de la charge électrique ou de la dose de rayonnement. L’évaluation des risques nécessite des produits spécifiques, l’orbite et les caractéristiques du véhicule.",
  "Sonnenwindgeschwindigkeit und Kp ermöglichen für sich genommen keine quantitative Vorhersage von orbitalem Luftwiderstand, Aufladung oder Strahlendosis. Zur Risikobewertung sind spezifische Produkte, die Umlaufbahn und die Eigenschaften des Raumfahrzeugs erforderlich.",
  "La velocità del vento solare e il Kp non forniscono da soli una previsione quantitativa della resistenza orbitale, della carica o della dose di radiazioni. Per valutare il rischio sono necessari prodotti specifici, orbita e caratteristiche del veicolo.",
  "Скорость солнечного ветра и Kp сами по себе не дают количественного прогноза орбитального сопротивления, электризации или дозы радиации. Для оценки риска нужны специализированные продукты, орбита и характеристики аппарата.",
  "Швидкість сонячного вітру та Kp самі по собі не дають кількісного прогнозу орбітального гальмування, електризації або дози випромінювання. Для оцінювання ризику потрібні спеціальні продукти, орбіта й характеристики апарата.",
  "太阳风速度和 Kp 本身不能提供轨道阻力、充电或辐射剂量的定量预报。风险评估需要专门产品、轨道及航天器特性。"
 ],
 "A verificar…":[
  "Comprobando…",
  "Vérification…",
  "Wird geprüft…",
  "Verifica…",
  "Проверка…",
  "Перевірка…",
  "正在核查…"
 ],
 "AGL (aprox.)":[
  "AGL (aprox.)",
  "AGL (env.)",
  "AGL (ca.)",
  "AGL (circa)",
  "AGL (прибл.)",
  "AGL (прибл.)",
  "AGL（约）"
 ],
 "AGL (aprox.) ·":[
  "AGL (aprox.) ·",
  "AGL (env.) ·",
  "AGL (ca.) ·",
  "AGL (circa) ·",
  "AGL (прибл.) ·",
  "AGL (прибл.) ·",
  "AGL（约） ·"
 ],
 "API meteorológica indisponível (":[
  "API meteorológica no disponible (",
  "API météorologique indisponible (",
  "Wetter-API nicht verfügbar (",
  "API meteorologica non disponibile (",
  "Метеорологический API недоступен (",
  "Метеорологічний API недоступний (",
  "气象 API 不可用 ("
 ],
 "Abaixo do nível do mar":[
  "Por debajo del nivel del mar",
  "Sous le niveau de la mer",
  "Unterhalb des Meeresspiegels",
  "Sotto il livello del mare",
  "Ниже уровня моря",
  "Нижче рівня моря",
  "低于海平面"
 ],
 "Abrir mapa em ecrã inteiro":[
  "Abrir mapa a pantalla completa",
  "Ouvrir la carte en plein écran",
  "Karte im Vollbild öffnen",
  "Apri mappa a schermo intero",
  "Открыть карту на весь экран",
  "Відкрити карту на весь екран",
  "全屏打开地图"
 ],
 "Abrir mapa meteorológico interativo em grande":[
  "Abrir mapa meteorológico interactivo en grande",
  "Ouvrir la grande carte météorologique interactive",
  "Große interaktive Wetterkarte öffnen",
  "Apri la mappa meteorologica interattiva a schermo intero",
  "Открыть большую интерактивную метеокарту",
  "Відкрити велику інтерактивну метеокарту",
  "打开大型交互式气象地图"
 ],
 "Acumulado SYNOP recente indisponível":[
  "Acumulado SYNOP reciente no disponible",
  "Cumul SYNOP récent indisponible",
  "Aktuelle SYNOP-Akkumulation nicht verfügbar",
  "Accumulo SYNOP recente non disponibile",
  "Недоступна недавняя сумма осадков SYNOP",
  "Недоступна остання сума опадів SYNOP",
  "近期 SYNOP 累积量不可用"
 ],
 "Aeródromo":[
  "Aeródromo",
  "Aérodrome",
  "Flugplatz",
  "Aerodromo",
  "Аэродром",
  "Аеродром",
  "机场"
 ],
 "Aeródromos":[
  "Aeródromos",
  "Aérodromes",
  "Flugplätze",
  "Aerodromi",
  "Аэродромы",
  "Аеродроми",
  "机场"
 ],
 "Agendado":[
  "Programado",
  "Programmé",
  "Geplant",
  "Programmato",
  "Запланировано",
  "Заплановано",
  "已安排"
 ],
 "Agendados":[
  "Programados",
  "Programmés",
  "Geplant",
  "Programmati",
  "Запланированы",
  "Заплановані",
  "已安排"
 ],
 "Agora":[
  "Ahora",
  "Maintenant",
  "Jetzt",
  "Ora",
  "Сейчас",
  "Зараз",
  "现在"
 ],
 "Alentejo e Algarve":[
  "Alentejo y Algarve",
  "Alentejo et Algarve",
  "Alentejo und Algarve",
  "Alentejo e Algarve",
  "Алентежу и Алгарве",
  "Алентежу й Алгарве",
  "阿连特茹和阿尔加维"
 ],
 "Alertas NOAA SWPC":[
  "Alertas NOAA SWPC",
  "Alertes NOAA SWPC",
  "NOAA SWPC-Meldungen",
  "Allerte NOAA SWPC",
  "Оповещения NOAA SWPC",
  "Сповіщення NOAA SWPC",
  "NOAA SWPC 警报"
 ],
 "Alertas NOAA SWPC · mensagens recentes":[
  "Alertas NOAA SWPC · mensajes recientes",
  "Alertes NOAA SWPC · messages récents",
  "NOAA SWPC-Meldungen · aktuelle Nachrichten",
  "Allerte NOAA SWPC · messaggi recenti",
  "Оповещения NOAA SWPC · недавние сообщения",
  "Сповіщення NOAA SWPC · останні повідомлення",
  "NOAA SWPC 警报 · 近期消息"
 ],
 "Alertas NOAA, não são avisos ICAO SWX. Consultar avisos ICAO no acesso acima.":[
  "Alertas NOAA, no son avisos SWX de la ICAO. Consulta los avisos ICAO en el acceso anterior.",
  "Les alertes NOAA ne sont pas des avis SWX de l’ICAO. Consulter les avis ICAO via le lien ci-dessus.",
  "NOAA-Meldungen sind keine ICAO-SWX-Warnungen. ICAO-Warnungen über den obigen Zugang abrufen.",
  "Allerte NOAA, non sono avvisi ICAO SWX. Consultare gli avvisi ICAO nel collegamento sopra.",
  "Оповещения NOAA не являются предупреждениями ICAO SWX. См. предупреждения ICAO по ссылке выше.",
  "Сповіщення NOAA не є попередженнями ICAO SWX. Див. попередження ICAO за посиланням вище.",
  "NOAA 警报，并非 ICAO SWX 警报。请通过上方入口查阅 ICAO 警报。"
 ],
 "Altas":[
  "Altas",
  "Hautes",
  "Hohe",
  "Alte pressioni",
  "Высокие",
  "Максимуми",
  "高云"
 ],
 "Alterar velocidade da animação":[
  "Cambiar velocidad de animación",
  "Modifier la vitesse de l’animation",
  "Animationsgeschwindigkeit ändern",
  "Cambia velocità dell'animazione",
  "Изменить скорость анимации",
  "Змінити швидкість анімації",
  "调整动画速度"
 ],
 "Altitude em metros":[
  "Altitud en metros",
  "Altitude en mètres",
  "Höhe in Metern",
  "Altitudine in metri",
  "Высота в метрах",
  "Висота в метрах",
  "海拔（米）"
 ],
 "Altitude · toca no mapa":[
  "Altitud · toca el mapa",
  "Altitude · touchez la carte",
  "Höhe · Karte antippen",
  "Altitudine · tocca la mappa",
  "Высота · нажмите на карту",
  "Висота · торкніться карти",
  "海拔 · 点击地图"
 ],
 "Altitudes em pés acima do nível de partida da parcela (AGL aproximado); pressão entre parênteses. O LCL é uma estimativa de base convectiva, não uma observação de nuvens. TCU e CB não podem ser identificados nem ter os topos determinados apenas com estes perfis.":[
  "Altitudes en pies por encima del nivel de partida de la parcela (AGL aproximado); presión entre paréntesis. El LCL es una estimación de la base convectiva, no una observación de nubes. Los TCU y CB no pueden identificarse ni determinarse sus topes solo con estos perfiles.",
  "Altitudes en pieds au-dessus du niveau de départ de la parcelle (AGL approximatif) ; pression entre parenthèses. Le LCL est une estimation de la base convective, pas une observation de nuages. Ces seuls profils ne permettent ni d’identifier les TCU et CB ni de déterminer leur sommet.",
  "Höhen in Fuß über dem Ausgangsniveau des Luftpakets (ungefähre AGL-Höhe); Druck in Klammern. Das LCL ist eine Schätzung der konvektiven Wolkenbasis, keine Wolkenbeobachtung. TCU und CB können anhand dieser Profile allein weder identifiziert noch ihre Obergrenzen bestimmt werden.",
  "Altitudini in piedi sopra il livello di partenza della parcella (AGL approssimativo); pressione tra parentesi. L'LCL è una stima della base convettiva, non un'osservazione delle nubi. TCU e CB non possono essere identificati né si può determinare la loro sommità solo con questi profili.",
  "Высоты в футах над исходным уровнем частицы (приблизительно AGL); давление в скобках. LCL — оценка основания конвективных облаков, а не наблюдение облачности. TCU и CB и высоту их верхней границы нельзя определить только по этим профилям.",
  "Висоти у футах над початковим рівнем частинки (приблизно AGL); тиск у дужках. LCL — оцінка конвективної основи, а не спостереження хмар. TCU і CB та висоти їхніх вершин не можна визначити лише за цими профілями.",
  "高度为气块起始高度以上的英尺数（近似 AGL）；气压见括号。LCL 是对流云底的估计值，并非云层观测。仅凭这些廓线无法识别 TCU 和 CB 或确定其顶部高度。"
 ],
 "Altura do topo das nuvens":[
  "Altura del tope de las nubes",
  "Hauteur du sommet des nuages",
  "Wolkenobergrenze",
  "Altezza della sommità delle nubi",
  "Высота верхней границы облаков",
  "Висота верхньої межі хмар",
  "云顶高度"
 ],
 "Altura do topo das nuvens · Cloud Type Modified":[
  "Altura del tope de las nubes · Cloud Type Modified",
  "Hauteur du sommet des nuages · Cloud Type Modified",
  "Wolkenobergrenze · Cloud Type Modified",
  "Altezza della sommità delle nubi · Cloud Type Modified",
  "Высота верхней границы облаков · Cloud Type Modified",
  "Висота верхньої межі хмар · Cloud Type Modified",
  "云顶高度 · Cloud Type Modified"
 ],
 "Alturas AGL indisponíveis:":[
  "Alturas AGL no disponibles:",
  "Hauteurs AGL indisponibles :",
  "AGL-Höhen nicht verfügbar:",
  "Altezze AGL non disponibili:",
  "Высоты AGL недоступны:",
  "Висоти AGL недоступні:",
  "AGL 高度不可用："
 ],
 "Alturas hipsométricas indisponíveis":[
  "Alturas hipsométricas no disponibles",
  "Hauteurs hypsométriques indisponibles",
  "Hypsometrische Höhen nicht verfügbar",
  "Altezze ipsometriche non disponibili",
  "Гипсометрические высоты недоступны",
  "Гіпсометричні висоти недоступні",
  "气压高度不可用"
 ],
 "Ambiente espacial e riscos orbitais":[
  "Entorno espacial y riesgos orbitales",
  "Environnement spatial et risques orbitaux",
  "Weltraumumgebung und orbitale Risiken",
  "Ambiente spaziale e rischi orbitali",
  "Космическая среда и орбитальные риски",
  "Космічне середовище й орбітальні ризики",
  "空间环境及轨道风险"
 ],
 "Ambiente potencialmente organizado":[
  "Entorno potencialmente organizado",
  "Environnement potentiellement organisé",
  "Potenziell organisierte Umgebung",
  "Ambiente potenzialmente organizzato",
  "Потенциально организованная среда",
  "Потенційно організоване середовище",
  "可能具有组织性的环境"
 ],
 "Ampliar meteograma ECMWF da localidade selecionada":[
  "Ampliar meteograma ECMWF de la localidad seleccionada",
  "Agrandir le météogramme ECMWF de la localité sélectionnée",
  "ECMWF-Meteogramm des gewählten Ortes vergrößern",
  "Ingrandisci il meteogramma ECMWF della località selezionata",
  "Увеличить метеограмму ECMWF для выбранного места",
  "Збільшити метеограму ECMWF вибраної місцевості",
  "放大所选地点的 ECMWF 气象图"
 ],
 "Ampliar sondagens previstas ECMWF e hodógrafo para Porto, Lisboa e Beja":[
  "Ampliar sondeos previstos ECMWF y hodógrafo para Oporto, Lisboa y Beja",
  "Agrandir les sondages prévus ECMWF et l’hodographe pour Porto, Lisbonne et Beja",
  "ECMWF-Prognosesondierungen und Hodographen für Porto, Lissabon und Beja vergrößern",
  "Ingrandisci i radiosondaggi previsti ECMWF e l'odografo per Porto, Lisbona e Beja",
  "Увеличить прогнозные зондирования ECMWF и годограф для Порту, Лиссабона и Бежи",
  "Збільшити прогнозні зондування ECMWF і годограф для Порту, Лісабона та Бежі",
  "放大波尔图、里斯本和贝雅的 ECMWF 预报探空及风矢端迹图"
 ],
 "Animar":[
  "Animar",
  "Animer",
  "Animieren",
  "Anima",
  "Анимировать",
  "Анімувати",
  "播放动画"
 ],
 "Animar vento":[
  "Animar viento",
  "Animer le vent",
  "Wind animieren",
  "Anima il vento",
  "Анимировать ветер",
  "Анімувати вітер",
  "播放风场动画"
 ],
 "Animação":[
  "Animación",
  "Animation",
  "Animation",
  "Animazione",
  "Анимация",
  "Анімація",
  "动画"
 ],
 "Análise experimental":[
  "Análisis experimental",
  "Analyse expérimentale",
  "Experimentelle Analyse",
  "Analisi sperimentale",
  "Экспериментальный анализ",
  "Експериментальний аналіз",
  "实验性分析"
 ],
 "Arquivo MeteoFox / WMS":[
  "Archivo MeteoFox / WMS",
  "Archives MeteoFox / WMS",
  "MeteoFox-Archiv / WMS",
  "Archivio MeteoFox / WMS",
  "Архив MeteoFox / WMS",
  "Архів MeteoFox / WMS",
  "MeteoFox / WMS 存档"
 ],
 "Arquivo de previsões ECMWF 12Z indisponível. Não é possível comparar datas.":[
  "Archivo de previsiones ECMWF 12Z no disponible. No se pueden comparar fechas.",
  "Archives des prévisions ECMWF 12Z indisponibles. Impossible de comparer les dates.",
  "Archiv der ECMWF-Vorhersagen von 12Z nicht verfügbar. Datumsvergleich nicht möglich.",
  "Archivio previsioni ECMWF 12Z non disponibile. Impossibile confrontare le date.",
  "Архив прогнозов ECMWF 12Z недоступен. Сравнение дат невозможно.",
  "Архів прогнозів ECMWF 12Z недоступний. Порівняння дат неможливе.",
  "ECMWF 12Z 预报存档不可用。无法比较日期。"
 ],
 "As cartas +9 a +54 h ainda não foram publicadas":[
  "Los mapas de +9 a +54 h aún no se han publicado",
  "Les cartes +9 à +54 h n’ont pas encore été publiées",
  "Karten +9 bis +54 h sind noch nicht veröffentlicht",
  "Le carte da +9 a +54 h non sono ancora state pubblicate",
  "Карты +9–+54 ч ещё не опубликованы",
  "Карти +9 до +54 h ще не опубліковані",
  "+9 至 +54 h 的图表尚未发布"
 ],
 "As curvas são alinhadas pela hora válida da previsão (UTC), não pelo índice da série.":[
  "Las curvas se alinean por la hora de validez de la previsión (UTC), no por el índice de la serie.",
  "Les courbes sont alignées sur l’heure de validité de la prévision (UTC), et non sur l’indice de la série.",
  "Die Kurven werden anhand des Gültigkeitszeitpunkts der Vorhersage (UTC) ausgerichtet, nicht anhand des Reihenindex.",
  "Le curve sono allineate all'ora di validità della previsione (UTC), non all'indice della serie.",
  "Кривые совмещаются по времени действия прогноза (UTC), а не по индексу ряда.",
  "Криві вирівняні за часом дії прогнозу (UTC), а не за індексом ряду.",
  "曲线按预报有效时间 (UTC) 对齐，而非序列索引。"
 ],
 "As imagens Meteosat animadas estão disponíveis apenas no mapa em grande, para manter esta página leve.":[
  "Las imágenes animadas Meteosat solo están disponibles en el mapa en grande, para mantener esta página ligera.",
  "Les images Meteosat animées ne sont disponibles que sur la grande carte, afin de garder cette page légère.",
  "Animierte Meteosat-Bilder sind nur in der großen Karte verfügbar, damit diese Seite schlank bleibt.",
  "Le immagini Meteosat animate sono disponibili solo nella mappa a schermo intero, per mantenere leggera questa pagina.",
  "Анимированные снимки Meteosat доступны только на большой карте, чтобы не перегружать эту страницу.",
  "Анімовані зображення Meteosat доступні лише на великій карті, щоб не перевантажувати цю сторінку.",
  "为保持本页面轻量，Meteosat 动画图像仅在大型地图中提供。"
 ],
 "Atenção: METAR emitido há":[
  "Atención: METAR emitido hace",
  "Attention : METAR émis il y a",
  "Achtung: METAR ausgegeben vor",
  "Attenzione: METAR emesso",
  "Внимание: METAR выпущен",
  "Увага: від часу випуску METAR минуло",
  "注意：METAR 发布于距今"
 ],
 "Ativa o radar e/ou o satélite. As horas apresentadas são UTC verificadas.":[
  "Activa el radar y/o el satélite. Las horas mostradas son UTC verificadas.",
  "Activez le radar et/ou le satellite. Les horaires affichés sont des horaires UTC vérifiés.",
  "Aktiviere Radar und/oder Satellit. Die angezeigten Zeiten sind überprüfte UTC-Zeiten.",
  "Attiva il radar e/o il satellite. Gli orari indicati sono UTC verificati.",
  "Включите радар и/или спутник. Отображается проверенное время UTC.",
  "Увімкніть радар та/або супутник. Показаний час — перевірений UTC.",
  "开启雷达和/或卫星。显示的时次为经核实的 UTC。"
 ],
 "Ativa uma camada com imagens temporais disponíveis.":[
  "Activa una capa con imágenes temporales disponibles.",
  "Activez une couche disposant d’images temporelles.",
  "Aktiviere eine Ebene mit verfügbaren zeitlich aufgelösten Bildern.",
  "Attiva uno strato con immagini temporali disponibili.",
  "Включите слой с доступными снимками по времени.",
  "Увімкніть шар із доступними часовими зображеннями.",
  "开启具有可用时间序列图像的图层。"
 ],
 "Ativo":[
  "Activo",
  "Actif",
  "Aktiv",
  "Attivo",
  "Активно",
  "Активний",
  "有效"
 ],
 "Ativos":[
  "Activos",
  "Actifs",
  "Aktiv",
  "Attivi",
  "Активные",
  "Активні",
  "有效"
 ],
 "Atualização parcial (":[
  "Actualización parcial (",
  "Mise à jour partielle (",
  "Teilweise Aktualisierung (",
  "Aggiornamento parziale (",
  "Частичное обновление (",
  "Часткове оновлення (",
  "部分更新 ("
 ],
 "Aviso":[
  "Aviso",
  "Vigilance",
  "Warnung",
  "Avviso",
  "Предупреждение",
  "Попередження",
  "预警"
 ],
 "Aviso invalido":[
  "Aviso no válido",
  "Avis invalide",
  "Ungültige Warnung",
  "Avviso non valido",
  "Недействительное предупреждение",
  "Недійсне попередження",
  "无效预警"
 ],
 "Aviso meteorológico":[
  "Aviso meteorológico",
  "Vigilance météorologique",
  "Wetterwarnung",
  "Avviso meteorologico",
  "Метеорологическое предупреждение",
  "Метеорологічне попередження",
  "气象预警"
 ],
 "Aviso meteorológico planeado":[
  "Aviso meteorológico previsto",
  "Vigilance météorologique prévue",
  "Geplante Wetterwarnung",
  "Avviso meteorologico programmato",
  "Запланированное метеорологическое предупреждение",
  "Заплановане метеорологічне попередження",
  "计划气象预警"
 ],
 "Avisos":[
  "Avisos",
  "Vigilances",
  "Warnungen",
  "Avvisi",
  "Предупреждения",
  "Попередження",
  "预警"
 ],
 "Avisos centrais indisponíveis":[
  "Avisos centrales no disponibles",
  "Avis centraux indisponibles",
  "Zentrale Warnungen nicht verfügbar",
  "Avvisi centrali non disponibili",
  "Центральные предупреждения недоступны",
  "Центральні попередження недоступні",
  "中心预警不可用"
 ],
 "Avisos e impactos aeronáuticos":[
  "Avisos e impactos aeronáuticos",
  "Vigilances et impacts aéronautiques",
  "Warnungen und Auswirkungen auf die Luftfahrt",
  "Avvisi e impatti aeronautici",
  "Авиационные предупреждения и последствия",
  "Авіаційні попередження та наслідки",
  "预警及航空影响"
 ],
 "Avisos indisponíveis":[
  "Avisos no disponibles",
  "Vigilances indisponibles",
  "Warnungen nicht verfügbar",
  "Avvisi non disponibili",
  "Предупреждения недоступны",
  "Попередження недоступні",
  "预警不可用"
 ],
 "Avisos meteorológicos":[
  "Avisos meteorológicos",
  "Vigilances météorologiques",
  "Wetterwarnungen",
  "Avvisi meteorologici",
  "Метеорологические предупреждения",
  "Метеорологічні попередження",
  "气象预警"
 ],
 "Avisos por unidade":[
  "Avisos por unidad",
  "Vigilances par unité",
  "Warnungen pro Einheit",
  "Avvisi per unità",
  "Предупреждения по единицам",
  "Попередження за підрозділами",
  "按单位查看预警"
 ],
 "Avisos publicados":[
  "Avisos publicados",
  "Vigilances publiées",
  "Veröffentlichte Warnungen",
  "Avvisi pubblicati",
  "Опубликованные предупреждения",
  "Опубліковані попередження",
  "已发布预警"
 ],
 "Avisos publicados ·":[
  "Avisos publicados ·",
  "Vigilances publiées ·",
  "Veröffentlichte Warnungen ·",
  "Avvisi pubblicati ·",
  "Опубликованные предупреждения ·",
  "Опубліковані попередження ·",
  "已发布预警 ·"
 ],
 "Avisos · +":[
  "Avisos · +",
  "Vigilances · +",
  "Warnungen · +",
  "Avvisi · +",
  "Предупреждения · +",
  "Попередження · +",
  "预警 · +"
 ],
 "Açores":[
  "Azores",
  "Açores",
  "Azoren",
  "Azzorre",
  "Азорские острова",
  "Азорські острови",
  "亚速尔群岛"
 ],
 "Açores ·":[
  "Azores ·",
  "Açores ·",
  "Azoren ·",
  "Azzorre ·",
  "Азорские острова ·",
  "Азорські острови ·",
  "亚速尔群岛 ·"
 ],
 "B indisponível":[
  "B no disponible",
  "B indisponible",
  "B nicht verfügbar",
  "B non disponibile",
  "B недоступна",
  "B недоступна",
  "B 区不可用"
 ],
 "Baixa":[
  "Baja",
  "Basse",
  "Niedrige",
  "Bassa",
  "Низкая",
  "Мінімум",
  "低"
 ],
 "Baixas":[
  "Bajas",
  "Basses",
  "Niedrige",
  "Basse pressioni",
  "Низкие",
  "Мінімуми",
  "低云"
 ],
 "Baixas + altas":[
  "Bajas + altas",
  "Basses + hautes",
  "Niedrige + hohe",
  "Basse + alte",
  "Низкие + высокие",
  "Мінімуми + максимуми",
  "低云 + 高云"
 ],
 "Baixas + médias":[
  "Bajas + medias",
  "Basses + moyennes",
  "Niedrige + mittlere",
  "Basse + medie",
  "Низкие + средние",
  "Мінімуми + середні",
  "低云 + 中云"
 ],
 "Bandeira":[
  "Bandera",
  "Drapeau",
  "Flagge",
  "Bandiera",
  "Флаг",
  "Прапор",
  "旗帜"
 ],
 "Bandeira em vigor":[
  "Bandera en vigor",
  "Drapeau en vigueur",
  "Flaggenwarnung in Kraft",
  "Bandiera in vigore",
  "Действующий флаг",
  "Попередження прапором чинне",
  "旗帜预警生效中"
 ],
 "Bandeira planeado":[
  "Bandera prevista",
  "Drapeau prévu",
  "Geplante Flaggenwarnung",
  "Bandiera programmata",
  "Запланированный флаг",
  "Заплановане попередження прапором",
  "计划旗帜预警"
 ],
 "Base das nuvens e potencial convectivo previsto":[
  "Base de las nubes y potencial convectivo previsto",
  "Base des nuages et potentiel convectif prévu",
  "Wolkenbasis und vorhergesagtes Konvektionspotenzial",
  "Base delle nubi e potenziale convettivo previsto",
  "Нижняя граница облаков и прогнозный конвективный потенциал",
  "Основа хмар і прогнозований конвективний потенціал",
  "云底高度和预报对流潜势"
 ],
 "Base estimada (LCL)":[
  "Base estimada (LCL)",
  "Base estimée (LCL)",
  "Geschätzte Basis (LCL)",
  "Base stimata (LCL)",
  "Оценочная нижняя граница (LCL)",
  "Розрахункова основа (LCL)",
  "估计云底 (LCL)"
 ],
 "Base estimada (LCL) · ft AGL (hPa)":[
  "Base estimada (LCL) · ft AGL (hPa)",
  "Base estimée (LCL) · ft AGL (hPa)",
  "Geschätzte Basis (LCL) · ft AGL (hPa)",
  "Base stimata (LCL) · ft AGL (hPa)",
  "Оценочная нижняя граница (LCL) · ft AGL (hPa)",
  "Розрахункова основа (LCL) · ft AGL (hPa)",
  "估计云底 (LCL) · ft AGL (hPa)"
 ],
 "Base nuvens":[
  "Base de las nubes",
  "Base des nuages",
  "Wolkenbasis",
  "Base delle nubi",
  "Нижняя граница облаков",
  "Основа хмар",
  "云底"
 ],
 "Biblioteca cartográfica indisponível":[
  "Biblioteca cartográfica no disponible",
  "Bibliothèque cartographique indisponible",
  "Kartenbibliothek nicht verfügbar",
  "Libreria cartografica non disponibile",
  "Картографическая библиотека недоступна",
  "Картографічна бібліотека недоступна",
  "地图绘制库不可用"
 ],
 "Boletins aeronáuticos originais":[
  "Boletines aeronáuticos originales",
  "Bulletins aéronautiques originaux",
  "Originale Luftfahrtwettermeldungen",
  "Bollettini aeronautici originali",
  "Оригинальные авиационные бюллетени",
  "Оригінальні авіаційні бюлетені",
  "原始航空气象报文"
 ],
 "Bunkers direita":[
  "Bunkers derecha",
  "Bunkers droite",
  "Bunkers rechts",
  "Bunkers destra",
  "Bunkers вправо",
  "Bunkers праворуч",
  "Bunkers 右移"
 ],
 "Bunkers esquerda":[
  "Bunkers izquierda",
  "Bunkers gauche",
  "Bunkers links",
  "Bunkers sinistra",
  "Bunkers влево",
  "Bunkers ліворуч",
  "Bunkers 左移"
 ],
 "Bz interplanetário":[
  "Bz interplanetario",
  "Bz interplanétaire",
  "Interplanetares Bz",
  "Bz interplanetario",
  "Межпланетный Bz",
  "Міжпланетний Bz",
  "行星际 Bz"
 ],
 "CAPE de referência":[
  "CAPE de referencia",
  "CAPE de référence",
  "Referenz-CAPE",
  "CAPE di riferimento",
  "Опорное CAPE",
  "Опорне CAPE",
  "参考 CAPE"
 ],
 "CB · potencial previsto · ft AGL (hPa)":[
  "CB · potencial previsto · ft AGL (hPa)",
  "CB · potentiel prévu · ft AGL (hPa)",
  "CB · vorhergesagtes Potenzial · ft AGL (hPa)",
  "CB · potenziale previsto · ft AGL (hPa)",
  "CB · прогнозный потенциал · ft AGL (hPa)",
  "CB · прогнозований потенціал · ft AGL (hPa)",
  "CB · 预报潜势 · ft AGL (hPa)"
 ],
 "CENTRO DE ANÁLISE METEOROLÓGICA":[
  "CENTRO DE ANÁLISIS METEOROLÓGICO",
  "CENTRE D’ANALYSE MÉTÉOROLOGIQUE",
  "METEOROLOGISCHES ANALYSEZENTRUM",
  "CENTRO DI ANALISI METEOROLOGICA",
  "ЦЕНТР МЕТЕОРОЛОГИЧЕСКОГО АНАЛИЗА",
  "ЦЕНТР МЕТЕОРОЛОГІЧНОГО АНАЛІЗУ",
  "气象分析中心"
 ],
 "Calculado":[
  "Calculado",
  "Calculé",
  "Berechnet",
  "Calcolato",
  "Рассчитано",
  "Розраховано",
  "已计算"
 ],
 "Calculado ·":[
  "Calculado ·",
  "Calculé ·",
  "Berechnet ·",
  "Calcolato ·",
  "Рассчитано ·",
  "Розраховано ·",
  "已计算 ·"
 ],
 "Camada Meteosat não encontrada":[
  "Capa Meteosat no encontrada",
  "Couche Meteosat introuvable",
  "Meteosat-Ebene nicht gefunden",
  "Strato Meteosat non trovato",
  "Слой Meteosat не найден",
  "Шар Meteosat не знайдено",
  "未找到 Meteosat 图层"
 ],
 "Camada de radar RainViewer sobre cartografia OpenStreetMap":[
  "Capa de radar RainViewer sobre cartografía OpenStreetMap",
  "Couche radar RainViewer sur cartographie OpenStreetMap",
  "RainViewer-Radarebene auf OpenStreetMap-Karte",
  "Strato radar RainViewer su cartografia OpenStreetMap",
  "Радарный слой RainViewer на картографии OpenStreetMap",
  "Шар радара RainViewer на карті OpenStreetMap",
  "OpenStreetMap 底图上的 RainViewer 雷达图层"
 ],
 "Camada de radar RainViewer sobre cartografia OpenStreetMap · animação temporal":[
  "Capa de radar RainViewer sobre cartografía OpenStreetMap · animación temporal",
  "Couche radar RainViewer sur cartographie OpenStreetMap · animation temporelle",
  "RainViewer-Radarebene auf OpenStreetMap-Karte · zeitliche Animation",
  "Strato radar RainViewer su cartografia OpenStreetMap · animazione temporale",
  "Радарный слой RainViewer на картографии OpenStreetMap · анимация по времени",
  "Шар радара RainViewer на карті OpenStreetMap · анімація в часі",
  "OpenStreetMap 底图上的 RainViewer 雷达图层 · 时间动画"
 ],
 "Campo magnético interplanetário":[
  "Campo magnético interplanetario",
  "Champ magnétique interplanétaire",
  "Interplanetares Magnetfeld",
  "Campo magnetico interplanetario",
  "Межпланетное магнитное поле",
  "Міжпланетне магнітне поле",
  "行星际磁场"
 ],
 "Campo magnético interplanetário · Bz":[
  "Campo magnético interplanetario · Bz",
  "Champ magnétique interplanétaire · Bz",
  "Interplanetares Magnetfeld · Bz",
  "Campo magnetico interplanetario · Bz",
  "Межпланетное магнитное поле · Bz",
  "Міжпланетне магнітне поле · Bz",
  "行星际磁场 · Bz"
 ],
 "Categoria determinada pela condição mais restritiva de visibilidade e teto. SM = milha terrestre. Classificação indicativa baseada no METAR disponível; não substitui informação aeronáutica oficial.":[
  "Categoría determinada por la condición más restrictiva de visibilidad y techo. SM = milla terrestre. Clasificación indicativa basada en el METAR disponible; no sustituye a la información aeronáutica oficial.",
  "Catégorie déterminée par la condition la plus restrictive de visibilité et de plafond. SM = mille terrestre. Classification indicative basée sur le METAR disponible ; ne remplace pas l’information aéronautique officielle.",
  "Die Kategorie richtet sich nach der jeweils ungünstigsten Bedingung von Sichtweite und Hauptwolkenuntergrenze. SM = Landmeile. Unverbindliche Klassifizierung anhand des verfügbaren METAR; sie ersetzt keine amtlichen Luftfahrtinformationen.",
  "Categoria determinata dalla condizione più restrittiva di visibilità e ceiling. SM = miglio terrestre. Classificazione indicativa basata sul METAR disponibile; non sostituisce le informazioni aeronautiche ufficiali.",
  "Категорию определяет наиболее ограничивающее условие видимости и высоты нижней границы облаков. SM = статутная миля. Справочная классификация основана на доступном METAR и не заменяет официальную авиационную информацию.",
  "Категорію визначає найобмежувальніша умова видимості та висоти нижньої межі хмар. SM = статутна миля. Орієнтовна класифікація за доступним METAR; не замінює офіційну аеронавігаційну інформацію.",
  "类别取决于能见度和云幕高的最严格条件。SM = 法定英里。该指示性分类基于可用 METAR；不代替官方航空信息。"
 ],
 "Centro":[
  "Centro",
  "Centre",
  "Zentrum",
  "Centro",
  "Центр",
  "Центр",
  "中部"
 ],
 "Centro de Análise Meteorológica":[
  "Centro de Análisis Meteorológico",
  "Centre d’analyse météorologique",
  "Meteorologisches Analysezentrum",
  "Centro di Analisi Meteorologica",
  "Центр метеорологического анализа",
  "Центр метеорологічного аналізу",
  "气象分析中心"
 ],
 "Chuva":[
  "Lluvia",
  "Pluie",
  "Regen",
  "Pioggia",
  "Дождь",
  "Дощ",
  "降雨"
 ],
 "Chuva e Rajadas":[
  "Lluvia y rachas",
  "Pluie et rafales",
  "Regen und Böen",
  "Pioggia e raffiche",
  "Дождь и порывы ветра",
  "Дощ і пориви",
  "降雨和阵风"
 ],
 "Chuva e Rajadas · ECMWF IFS":[
  "Lluvia y rachas · ECMWF IFS",
  "Pluie et rafales · ECMWF IFS",
  "Regen und Böen · ECMWF IFS",
  "Pioggia e raffiche · ECMWF IFS",
  "Дождь и порывы ветра · ECMWF IFS",
  "Дощ і пориви · ECMWF IFS",
  "降雨和阵风 · ECMWF IFS"
 ],
 "Cinemática":[
  "Cinemática",
  "Cinématique",
  "Kinematik",
  "Cinematica",
  "Кинематика",
  "Кінематика",
  "运动学"
 ],
 "Cinemática experimental":[
  "Cinemática experimental",
  "Cinématique expérimentale",
  "Experimentelle Kinematik",
  "Cinematica sperimentale",
  "Экспериментальная кинематика",
  "Експериментальна кінематика",
  "实验性运动学"
 ],
 "Cinemática experimental · alturas AGL aproximadas (integração hipsométrica). Shear vetorial em kt; SRH com movimento Bunkers à direita. Direção de deslocação da tempestade (para onde vai).":[
  "Cinemática experimental · alturas AGL aproximadas (integración hipsométrica). Cizalladura vectorial en kt; SRH con movimiento Bunkers a la derecha. Dirección de desplazamiento de la tormenta (hacia donde va).",
  "Cinématique expérimentale · hauteurs AGL approximatives (intégration hypsométrique). Cisaillement vectoriel en kt ; SRH avec mouvement Bunkers à droite. Direction de déplacement de l’orage (vers laquelle il se dirige).",
  "Experimentelle Kinematik · angenäherte AGL-Höhen (hypsometrische Integration). Vektorielle Windscherung in kt; SRH mit rechtsziehender Bunkers-Sturmbewegung. Zugrichtung des Gewitters (wohin es zieht).",
  "Cinematica sperimentale · altezze AGL approssimative (integrazione ipsometrica). Shear vettoriale in kt; SRH con movimento Bunkers a destra. Direzione di spostamento del temporale (verso dove si dirige).",
  "Экспериментальная кинематика · приблизительные высоты AGL (гипсометрическое интегрирование). Векторный сдвиг ветра в kt; SRH с правым движением Bunkers. Направление движения грозы (куда она движется).",
  "Експериментальна кінематика · приблизні висоти AGL (гіпсометричне інтегрування). Векторний зсув вітру в kt; SRH із рухом Bunkers праворуч. Напрямок переміщення грози (куди рухається).",
  "实验性运动学 · 近似 AGL 高度（测高积分）。矢量风切变单位为 kt；SRH 采用 Bunkers 右移计算。风暴移动方向（去向）。"
 ],
 "Cisalhamento":[
  "Cizalladura",
  "Cisaillement",
  "Windscherung",
  "Wind shear",
  "Сдвиг ветра",
  "Зсув вітру",
  "风切变"
 ],
 "Cisalhamento 0–6 km":[
  "Cizalladura 0–6 km",
  "Cisaillement 0–6 km",
  "Windscherung 0–6 km",
  "Wind shear 0–6 km",
  "Сдвиг ветра 0–6 км",
  "Зсув вітру 0–6 km",
  "0–6 km 风切变"
 ],
 "Classificação indisponível por dados insuficientes":[
  "Clasificación no disponible por datos insuficientes",
  "Classification indisponible faute de données suffisantes",
  "Klassifizierung wegen unzureichender Daten nicht verfügbar",
  "Classificazione non disponibile per dati insufficienti",
  "Классификация недоступна из-за недостатка данных",
  "Класифікація недоступна через недостатні дані",
  "数据不足，无法分类"
 ],
 "Classificação visual calculada a partir do METAR disponível. BLU/WHT/GRN/YLO1/YLO2/AMB/RED e VFR/MVFR/IFR/LIFR são escalas distintas. As observações podem estar desatualizadas; a categoria não substitui informação aeronáutica oficial. Ao selecionar um marcador são apresentados os boletins originais.":[
  "Clasificación visual calculada a partir del METAR disponible. BLU/WHT/GRN/YLO1/YLO2/AMB/RED y VFR/MVFR/IFR/LIFR son escalas distintas. Las observaciones pueden estar desactualizadas; la categoría no sustituye a la información aeronáutica oficial. Al seleccionar un marcador se muestran los boletines originales.",
  "Classification visuelle calculée à partir du METAR disponible. BLU/WHT/GRN/YLO1/YLO2/AMB/RED et VFR/MVFR/IFR/LIFR sont des échelles distinctes. Les observations peuvent être obsolètes ; la catégorie ne remplace pas l’information aéronautique officielle. La sélection d’un marqueur affiche les bulletins originaux.",
  "Sichtflugwetter-Klassifizierung anhand des verfügbaren METAR. BLU/WHT/GRN/YLO1/YLO2/AMB/RED und VFR/MVFR/IFR/LIFR sind unterschiedliche Skalen. Die Beobachtungen können veraltet sein; die Kategorie ersetzt keine amtlichen Luftfahrtinformationen. Bei Auswahl einer Markierung werden die Originalmeldungen angezeigt.",
  "Classificazione visiva calcolata dal METAR disponibile. BLU/WHT/GRN/YLO1/YLO2/AMB/RED e VFR/MVFR/IFR/LIFR sono scale distinte. Le osservazioni possono essere obsolete; la categoria non sostituisce le informazioni aeronautiche ufficiali. Selezionando un indicatore vengono mostrati i bollettini originali.",
  "Визуальная классификация рассчитана по доступному METAR. BLU/WHT/GRN/YLO1/YLO2/AMB/RED и VFR/MVFR/IFR/LIFR — разные шкалы. Наблюдения могут быть устаревшими; категория не заменяет официальную авиационную информацию. При выборе маркера отображаются оригинальные бюллетени.",
  "Візуальна класифікація розрахована за доступним METAR. BLU/WHT/GRN/YLO1/YLO2/AMB/RED та VFR/MVFR/IFR/LIFR — різні шкали. Спостереження можуть бути застарілими; категорія не замінює офіційну аеронавігаційну інформацію. При виборі маркера показуються оригінальні бюлетені.",
  "根据可用 METAR 计算的可视化分类。BLU/WHT/GRN/YLO1/YLO2/AMB/RED 和 VFR/MVFR/IFR/LIFR 为不同等级体系。观测可能过期；类别不能替代官方航空信息。选择标记后会显示原始报文。"
 ],
 "Cloud Type Modified indisponível":[
  "Cloud Type Modified no disponible",
  "Cloud Type Modified indisponible",
  "Cloud Type Modified nicht verfügbar",
  "Cloud Type Modified non disponibile",
  "Cloud Type Modified недоступен",
  "Cloud Type Modified недоступний",
  "Cloud Type Modified 不可用"
 ],
 "Cloud Type Modified indisponível ·":[
  "Cloud Type Modified no disponible ·",
  "Cloud Type Modified indisponible ·",
  "Cloud Type Modified nicht verfügbar ·",
  "Cloud Type Modified non disponibile ·",
  "Cloud Type Modified недоступен ·",
  "Cloud Type Modified недоступний ·",
  "Cloud Type Modified 不可用 ·"
 ],
 "Cloudflare · snapshot":[
  "Cloudflare · instantánea",
  "Cloudflare · instantané",
  "Cloudflare · Snapshot",
  "Cloudflare · snapshot",
  "Cloudflare · снимок",
  "Cloudflare · знімок",
  "Cloudflare · 快照"
 ],
 "Comparar Skew-T ECMWF das 12Z com radiossondagem real de Lisboa às mesmas 12Z":[
  "Comparar Skew-T ECMWF de las 12Z con el radiosondeo real de Lisboa de las mismas 12Z",
  "Comparer le Skew-T ECMWF de 12Z au radiosondage réel de Lisbonne à la même échéance 12Z",
  "ECMWF-Skew-T von 12Z mit beobachteter Radiosondierung in Lissabon zur selben Zeit (12Z) vergleichen",
  "Confronta Skew-T ECMWF delle 12Z con il radiosondaggio reale di Lisbona delle stesse 12Z",
  "Сравнить Skew-T ECMWF на 12Z с фактическим радиозондированием в Лиссабоне на те же 12Z",
  "Порівняти Skew-T ECMWF на 12Z із фактичним радіозондуванням Лісабона на ті самі 12Z",
  "比较 12Z ECMWF Skew-T 与里斯本同一 12Z 的实测探空"
 ],
 "Comparação apenas quando previsão e observação têm exatamente a mesma validade nominal de 12 UTC. O ECMWF deve ter sido emitido antes dessa validade. A resolução vertical do modelo é inferior à da radiossondagem. Dados observados: University of Wyoming / estação 08579 quando existe perfil bruto; alternativa visual: página oficial IPMA, sem correspondência automática de data; os diagnósticos termodinâmicos são calculados pelo MeteoFox e continuam experimentais. Nunca são substituídos por perfis fictícios.":[
  "Comparación solo cuando la previsión y la observación tienen exactamente la misma validez nominal de las 12 UTC. El ECMWF debe haberse emitido antes de esa validez. La resolución vertical del modelo es inferior a la del radiosondeo. Datos observados: University of Wyoming / estación 08579 cuando existe perfil bruto; alternativa visual: página oficial IPMA, sin correspondencia automática de fecha; los diagnósticos termodinámicos los calcula MeteoFox y siguen siendo experimentales. Nunca se sustituyen por perfiles ficticios.",
  "Comparaison uniquement lorsque la prévision et l’observation ont exactement la même validité nominale de 12 UTC. L’ECMWF doit avoir été émis avant cette validité. La résolution verticale du modèle est inférieure à celle du radiosondage. Données observées : University of Wyoming / station 08579 lorsqu’un profil brut existe ; alternative visuelle : page officielle IPMA, sans correspondance automatique des dates ; les diagnostics thermodynamiques sont calculés par MeteoFox et restent expérimentaux. Ils ne sont jamais remplacés par des profils fictifs.",
  "Vergleich nur, wenn Vorhersage und Beobachtung exakt dieselbe nominelle Gültigkeit um 12 UTC haben. Das ECMWF-Ergebnis muss vor diesem Gültigkeitszeitpunkt ausgegeben worden sein. Die vertikale Auflösung des Modells ist geringer als die der Radiosondierung. Beobachtungsdaten: University of Wyoming / Station 08579, sofern ein Rohprofil vorliegt; visuelle Alternative: offizielle IPMA-Seite ohne automatischen Datumsabgleich. Die thermodynamischen Diagnosen werden von MeteoFox berechnet und bleiben experimentell. Es werden niemals fiktive Profile als Ersatz verwendet.",
  "Confronto solo quando previsione e osservazione hanno esattamente la stessa validità nominale delle 12 UTC. L'ECMWF deve essere stato emesso prima di tale validità. La risoluzione verticale del modello è inferiore a quella del radiosondaggio. Dati osservati: University of Wyoming / stazione 08579 se esiste un profilo grezzo; alternativa visiva: pagina ufficiale IPMA, senza corrispondenza automatica della data; le diagnosi termodinamiche sono calcolate da MeteoFox e rimangono sperimentali. Non vengono mai sostituite da profili fittizi.",
  "Сравнение проводится только тогда, когда прогноз и наблюдение имеют точно одинаковый номинальный срок 12 UTC. Прогноз ECMWF должен быть выпущен до этого срока. Вертикальное разрешение модели ниже, чем у радиозонда. Данные наблюдений: University of Wyoming / станция 08579 при наличии исходного профиля; визуальная альтернатива — официальная страница IPMA без автоматического сопоставления дат. Термодинамическая диагностика рассчитывается MeteoFox и остаётся экспериментальной. Данные никогда не заменяются фиктивными профилями.",
  "Порівняння лише за однакового номінального часу дії прогнозу та спостереження — 12 UTC. ECMWF має бути випущений до цього часу. Вертикальна роздільна здатність моделі нижча, ніж у радіозонда. Спостережені дані: University of Wyoming / станція 08579 за наявності первинного профілю; візуальна альтернатива: офіційна сторінка IPMA, без автоматичного зіставлення дати; термодинамічні діагнози розраховує MeteoFox і вони залишаються експериментальними. Вигадані профілі не використовуються.",
  "仅在预报和观测具有完全相同的 12 UTC 名义有效时间时进行比较。ECMWF 必须在该有效时间前发布。模式的垂直分辨率低于探空。观测数据：如有原始廓线，使用 University of Wyoming / 站点 08579；可视化备选：IPMA 官方页面，日期不自动匹配；热力学诊断由 MeteoFox 计算，仍属实验性质。绝不以虚构廓线替代。"
 ],
 "Comparação de modelos":[
  "Comparación de modelos",
  "Comparaison des modèles",
  "Modellvergleich",
  "Confronto modelli",
  "Сравнение моделей",
  "Порівняння моделей",
  "模式比较"
 ],
 "Comparação de modelos numéricos":[
  "Comparación de modelos numéricos",
  "Comparaison des modèles numériques",
  "Vergleich numerischer Modelle",
  "Confronto modelli numerici",
  "Сравнение численных моделей",
  "Порівняння чисельних моделей",
  "数值模式比较"
 ],
 "Comparação diária por variável":[
  "Comparación diaria por variable",
  "Comparaison quotidienne par variable",
  "Tagesvergleich nach Variable",
  "Confronto giornaliero per variabile",
  "Ежедневное сравнение по параметру",
  "Щоденне порівняння за параметрами",
  "按变量进行逐日比较"
 ],
 "Comparação diária por variável · próximos 3 dias":[
  "Comparación diaria por variable · próximos 3 días",
  "Comparaison quotidienne par variable · 3 prochains jours",
  "Tagesvergleich nach Variable · nächste 3 Tage",
  "Confronto giornaliero per variabile · prossimi 3 giorni",
  "Ежедневное сравнение по параметру · ближайшие 3 дня",
  "Щоденне порівняння за параметрами · наступні 3 дні",
  "按变量进行逐日比较 · 未来 3 天"
 ],
 "Componente magnética":[
  "Componente magnética",
  "Composante magnétique",
  "Magnetische Komponente",
  "Componente magnetica",
  "Магнитная составляющая",
  "Магнітна складова",
  "磁场分量"
 ],
 "Componente magnética · nT":[
  "Componente magnética · nT",
  "Composante magnétique · nT",
  "Magnetische Komponente · nT",
  "Componente magnetica · nT",
  "Магнитная составляющая · nT",
  "Магнітна складова · nT",
  "磁场分量 · nT"
 ],
 "Confirmar sempre produto, área afetada, hora UTC, validade, severidade e evolução prevista. Kp, raios X ou vento solar isoladamente não determinam a categoria de um aviso aeronáutico.":[
  "Confirmar siempre el producto, área afectada, hora UTC, validez, severidad y evolución prevista. Kp, rayos X o viento solar de forma aislada no determinan la categoría de un aviso aeronáutico.",
  "Toujours confirmer le produit, la zone concernée, l’heure UTC, la validité, la sévérité et l’évolution prévue. Le Kp, les rayons X ou le vent solaire pris isolément ne déterminent pas la catégorie d’un avis aéronautique.",
  "Prüfe stets Produkt, betroffenes Gebiet, UTC-Zeit, Gültigkeit, Schweregrad und erwartete Entwicklung. Kp, Röntgenstrahlung oder Sonnenwind allein bestimmen nicht die Kategorie einer Luftfahrtwarnung.",
  "Confermare sempre prodotto, area interessata, ora UTC, validità, gravità ed evoluzione prevista. Kp, raggi X o vento solare da soli non determinano la categoria di un avviso aeronautico.",
  "Всегда проверяйте продукт, затронутую область, время UTC, срок действия, степень опасности и прогнозируемое развитие. Kp, рентгеновское излучение или солнечный ветер по отдельности не определяют категорию авиационного предупреждения.",
  "Завжди підтверджуйте продукт, уражену зону, час UTC, термін дії, серйозність і прогнозовану динаміку. Kp, рентгенівські промені або сонячний вітер окремо не визначають категорію авіаційного попередження.",
  "务必确认产品、影响区域、UTC 时刻、有效期、严重程度和预期演变。单独的 Kp、X 射线或太阳风不能决定航空警报类别。"
 ],
 "Considerações operacionais":[
  "Consideraciones operativas",
  "Considérations opérationnelles",
  "Operationelle Hinweise",
  "Considerazioni operative",
  "Эксплуатационные соображения",
  "Операційні міркування",
  "运行注意事项"
 ],
 "Consulta":[
  "Consulta",
  "Consultation",
  "Abfrage",
  "Consultazione",
  "Запрос",
  "Запит",
  "查询"
 ],
 "Consulta internacional indisponível":[
  "Consulta internacional no disponible",
  "Consultation internationale indisponible",
  "Internationale Abfrage nicht verfügbar",
  "Consultazione internazionale non disponibile",
  "Международный запрос недоступен",
  "Міжнародний запит недоступний",
  "国际查询不可用"
 ],
 "Consulta mundial":[
  "Consulta mundial",
  "Consultation mondiale",
  "Weltweite Abfrage",
  "Consultazione mondiale",
  "Международный запрос",
  "Світовий запит",
  "全球查询"
 ],
 "Consultar avisos oficiais, severidade, áreas afetadas e períodos de validade":[
  "Consultar avisos oficiales, severidad, áreas afectadas y periodos de validez",
  "Consulter les avis officiels, leur sévérité, les zones touchées et les périodes de validité",
  "Offizielle Warnungen, Schweregrad, betroffene Gebiete und Gültigkeitszeiträume konsultieren",
  "Consultare avvisi ufficiali, gravità, aree interessate e periodi di validità",
  "См. официальные предупреждения, степень опасности, затронутые области и сроки действия",
  "Переглянути офіційні попередження, рівень небезпеки, уражені зони та періоди дії",
  "查阅官方预警、严重程度、影响区域和有效期"
 ],
 "Consultar fonte":[
  "Consultar fuente",
  "Consulter la source",
  "Quelle aufrufen",
  "Consulta la fonte",
  "См. источник",
  "Переглянути джерело",
  "查阅来源"
 ],
 "Contexto de risco para rotas polares e elevada altitude":[
  "Contexto de riesgo para rutas polares y gran altitud",
  "Contexte des risques pour les routes polaires et les hautes altitudes",
  "Risikokontext für Polar- und Höhenrouten",
  "Contesto di rischio per rotte polari e alta quota",
  "Контекст рисков для полярных маршрутов и больших высот",
  "Контекст ризиків для полярних маршрутів і великих висот",
  "极地航线和高空运行的风险背景"
 ],
 "Contexto para alterações de densidade termosférica e arrasto em LEO":[
  "Contexto para cambios en la densidad termosférica y el arrastre en LEO",
  "Contexte des changements de densité thermosphérique et de traînée en LEO",
  "Kontext für Änderungen der thermosphärischen Dichte und des Luftwiderstands im LEO",
  "Contesto per variazioni della densità termosferica e resistenza in LEO",
  "Контекст изменений плотности термосферы и сопротивления на LEO",
  "Контекст змін густини термосфери та гальмування на LEO",
  "LEO 热层密度变化及阻力背景"
 ],
 "Continente":[
  "Continente",
  "Portugal continental",
  "Festland",
  "Continente",
  "Материковая часть",
  "Материк",
  "葡萄牙大陆"
 ],
 "Controlos Meteosat e radar":[
  "Controles Meteosat y radar",
  "Commandes Meteosat et radar",
  "Meteosat- und Radarsteuerung",
  "Controlli Meteosat e radar",
  "Элементы управления Meteosat и радаром",
  "Керування Meteosat і радаром",
  "Meteosat 和雷达控制"
 ],
 "Convecção":[
  "Convección",
  "Convection",
  "Konvektion",
  "Convezione",
  "Конвекция",
  "Конвекція",
  "对流"
 ],
 "Convecção profunda não favorecida pelo perfil":[
  "Convección profunda no favorecida por el perfil",
  "Convection profonde non favorisée par le profil",
  "Profil begünstigt keine hochreichende Konvektion",
  "Convezione profonda non favorita dal profilo",
  "Профиль не способствует глубокой конвекции",
  "Профіль не сприяє глибокій конвекції",
  "廓线不利于深对流"
 ],
 "Convecção severa":[
  "Convección severa",
  "Convection sévère",
  "Schwere Konvektion",
  "Convezione intensa",
  "Опасная конвекция",
  "Сильна конвекція",
  "强对流"
 ],
 "Convecção severa · cinemática estimada":[
  "Convección severa · cinemática estimada",
  "Convection sévère · cinématique estimée",
  "Schwere Konvektion · geschätzte Kinematik",
  "Convezione intensa · cinematica stimata",
  "Опасная конвекция · оценочная кинематика",
  "Сильна конвекція · розрахункова кінематика",
  "强对流 · 估算运动学参数"
 ],
 "Convecção severa · Índices compostos experimentais":[
  "Convección severa · Índices compuestos experimentales",
  "Convection sévère · Indices composites expérimentaux",
  "Schwere Konvektion · experimentelle zusammengesetzte Indizes",
  "Convezione intensa · indici compositi sperimentali",
  "Опасная конвекция · экспериментальные составные индексы",
  "Сильна конвекція · експериментальні комплексні індекси",
  "强对流 · 实验性综合指数"
 ],
 "Copiado":[
  "Copiado",
  "Copié",
  "Kopiert",
  "Copiato",
  "Скопировано",
  "Скопійовано",
  "已复制"
 ],
 "Copiar":[
  "Copiar",
  "Copier",
  "Kopieren",
  "Copia",
  "Копировать",
  "Копіювати",
  "复制"
 ],
 "Critérios indicativos (não operacionais): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR média 700–500 hPa ≥45% e":[
  "Criterios indicativos (no operacionales): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR media 700–500 hPa ≥45% y",
  "Critères indicatifs (non opérationnels) : TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR moyenne 700–500 hPa ≥45% et",
  "Richtwerte (nicht operationell): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, mittlere rF 700–500 hPa ≥45% und",
  "Criteri indicativi (non operativi): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, UR media 700–500 hPa ≥45% e",
  "Ориентировочные (неоперативные) критерии: TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, средняя RH 700–500 hPa ≥45% и",
  "Орієнтовні критерії (неоперативні): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, середня HR 700–500 hPa ≥45% та",
  "指示性标准（非业务用途）：TCU CAPE ≥100 J/kg，LFC–EL ≥1 800 m，700–500 hPa 平均相对湿度 HR ≥45% 且"
 ],
 "Critérios indicativos (não operacionais): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR média 700–500 hPa ≥45% e |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%, |CIN| ≤125 J/kg e temperatura no EL ≤−20 °C. Requerem LFC e EL identificados. Base LCL e EL em ft acima do nível de partida (hPa entre parênteses). O EL não é o topo real de uma nuvem; não confirma TCU/CB. Se o EL estiver acima do limite superior do perfil, a avaliação fica inconclusiva.":[
  "Criterios indicativos (no operacionales): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR media 700–500 hPa ≥45% y |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%, |CIN| ≤125 J/kg y temperatura en el EL ≤−20 °C. Requieren LFC y EL identificados. Base LCL y EL en ft por encima del nivel de partida (hPa entre paréntesis). El EL no es el tope real de una nube; no confirma TCU/CB. Si el EL está por encima del límite superior del perfil, la evaluación no es concluyente.",
  "Critères indicatifs (non opérationnels) : TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, HR moyenne 700–500 hPa ≥45% et |CIN| ≤200 J/kg ; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%, |CIN| ≤125 J/kg et température à l’EL ≤−20 °C. Nécessitent un LFC et un EL identifiés. Base LCL et EL en ft au-dessus du niveau de départ (hPa entre parenthèses). L’EL n’est pas le véritable sommet d’un nuage ; ne confirme pas les TCU/CB. Si l’EL se trouve au-dessus de la limite supérieure du profil, l’évaluation reste non concluante.",
  "Richtwerte (nicht operationell): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, mittlere rF 700–500 hPa ≥45% und |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, rF ≥55%, |CIN| ≤125 J/kg und Temperatur am EL ≤−20 °C. LFC und EL müssen bestimmt sein. LCL-Basis und EL in ft über dem Ausgangsniveau (hPa in Klammern). Das EL ist nicht die tatsächliche Wolkenobergrenze; es bestätigt keine TCU/CB. Liegt das EL oberhalb der Profilobergrenze, ist die Beurteilung nicht eindeutig.",
  "Criteri indicativi (non operativi): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, UR media 700–500 hPa ≥45% e |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, UR ≥55%, |CIN| ≤125 J/kg e temperatura all'EL ≤−20 °C. Richiedono LFC ed EL identificati. Base LCL ed EL in ft sopra il livello di partenza (hPa tra parentesi). L'EL non è la vera sommità di una nube; non conferma TCU/CB. Se l'EL supera il limite superiore del profilo, la valutazione resta inconcludente.",
  "Ориентировочные (неоперативные) критерии: TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, средняя RH 700–500 hPa ≥45% и |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, RH ≥55%, |CIN| ≤125 J/kg и температура на EL ≤−20 °C. Требуется определение LFC и EL. LCL и EL выражены в ft над исходным уровнем (hPa в скобках). EL не является фактической верхней границей облака и не подтверждает TCU/CB. Если EL выше верхней границы профиля, оценка остаётся неопределённой.",
  "Орієнтовні критерії (неоперативні): TCU CAPE ≥100 J/kg, LFC–EL ≥1 800 m, середня HR 700–500 hPa ≥45% та |CIN| ≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%, |CIN| ≤125 J/kg та температура на EL ≤−20 °C. Необхідно визначити LFC та EL. Основа LCL та EL у ft над початковим рівнем (hPa у дужках). EL не є справжньою вершиною хмари; не підтверджує TCU/CB. Якщо EL вище верхньої межі профілю, оцінка непереконлива.",
  "指示性标准（非业务用途）：TCU CAPE ≥100 J/kg，LFC–EL ≥1 800 m，700–500 hPa 平均相对湿度 HR ≥45% 且 |CIN| ≤200 J/kg；CB CAPE ≥500 J/kg，LFC–EL ≥5 500 m，HR ≥55%，|CIN| ≤125 J/kg 且 EL 温度 ≤−20 °C。必须识别 LFC 和 EL。LCL 云底和 EL 为气块起始高度以上的 ft（气压 hPa 见括号）。EL 并非实际云顶；不能确认 TCU/CB。若 EL 高于廓线上界，则评估结果不确定。"
 ],
 "Cronograma temporal":[
  "Cronología",
  "Frise chronologique",
  "Zeitachse",
  "Cronologia",
  "Временная шкала",
  "Часова шкала",
  "时间轴"
 ],
 "Cronograma temporal · UTC":[
  "Cronología · UTC",
  "Frise chronologique · UTC",
  "Zeitachse · UTC",
  "Cronologia · UTC",
  "Временная шкала · UTC",
  "Часова шкала · UTC",
  "时间轴 · UTC"
 ],
 "Cursor temporal UTC":[
  "Cursor temporal UTC",
  "Curseur temporel UTC",
  "UTC-Zeitregler",
  "Cursore temporale UTC",
  "Курсор времени UTC",
  "Часовий курсор UTC",
  "UTC 时间滑块"
 ],
 "Cursor temporal de observação UTC":[
  "Cursor temporal de observación UTC",
  "Curseur temporel d’observation UTC",
  "UTC-Zeitregler für Beobachtungen",
  "Cursore temporale di osservazione UTC",
  "Курсор времени наблюдения UTC",
  "Часовий курсор спостережень UTC",
  "UTC 观测时间滑块"
 ],
 "Código":[
  "Código",
  "Code",
  "Code",
  "Codice",
  "Код",
  "Код",
  "代码"
 ],
 "Códigos ignorados (formato inválido):":[
  "Códigos ignorados (formato no válido):",
  "Codes ignorés (format invalide) :",
  "Ignorierte Codes (ungültiges Format):",
  "Codici ignorati (formato non valido):",
  "Проигнорированы коды (неверный формат):",
  "Проігноровані коди (недійсний формат):",
  "已忽略代码（格式无效）："
 ],
 "Cópia indisponível":[
  "Copia no disponible",
  "Copie indisponible",
  "Kopieren nicht verfügbar",
  "Copia non disponibile",
  "Копирование недоступно",
  "Копіювання недоступне",
  "无法复制"
 ],
 "DISPONIBILIDADE VARIÁVEL":[
  "DISPONIBILIDAD VARIABLE",
  "DISPONIBILITÉ VARIABLE",
  "VARIABLE VERFÜGBARKEIT",
  "DISPONIBILITÀ VARIABILE",
  "ПЕРЕМЕННАЯ ДОСТУПНОСТЬ",
  "ЗМІННА ДОСТУПНІСТЬ",
  "可用性不固定"
 ],
 "Dados de aviação incompletos":[
  "Datos aeronáuticos incompletos",
  "Données aéronautiques incomplètes",
  "Unvollständige Luftfahrtdaten",
  "Dati aeronautici incompleti",
  "Неполные авиационные данные",
  "Неповні авіаційні дані",
  "航空气象数据不完整"
 ],
 "Dados de previsão.":[
  "Datos de previsión.",
  "Données de prévision.",
  "Vorhersagedaten.",
  "Dati previsionali.",
  "Прогнозные данные.",
  "Дані прогнозу.",
  "预报数据。"
 ],
 "Dados indisponíveis":[
  "Datos no disponibles",
  "Données indisponibles",
  "Daten nicht verfügbar",
  "Dati non disponibili",
  "Данные недоступны",
  "Дані недоступні",
  "数据不可用"
 ],
 "Dados insuficientes":[
  "Datos insuficientes",
  "Données insuffisantes",
  "Unzureichende Daten",
  "Dati insufficienti",
  "Недостаточно данных",
  "Недостатньо даних",
  "数据不足"
 ],
 "Dados internacionais ainda não publicados (HTTP":[
  "Datos internacionales aún no publicados (HTTP",
  "Données internationales pas encore publiées (HTTP",
  "Internationale Daten noch nicht veröffentlicht (HTTP",
  "Dati internazionali non ancora pubblicati (HTTP",
  "Международные данные ещё не опубликованы (HTTP",
  "Міжнародні дані ще не опубліковані (HTTP",
  "国际数据尚未发布 (HTTP"
 ],
 "Dados não publicados (HTTP":[
  "Datos no publicados (HTTP",
  "Données non publiées (HTTP",
  "Daten nicht veröffentlicht (HTTP",
  "Dati non pubblicati (HTTP",
  "Данные не опубликованы (HTTP",
  "Неопубліковані дані (HTTP",
  "数据尚未发布 (HTTP"
 ],
 "Dados ©":[
  "Datos ©",
  "Données ©",
  "Daten ©",
  "Dati ©",
  "Данные ©",
  "Дані ©",
  "数据 ©"
 ],
 "Dados: NOAA SWPC":[
  "Datos: NOAA SWPC",
  "Données : NOAA SWPC",
  "Daten: NOAA SWPC",
  "Dati: NOAA SWPC",
  "Данные: NOAA SWPC",
  "Дані: NOAA SWPC",
  "数据：NOAA SWPC"
 ],
 "Desatualizado":[
  "Desactualizado",
  "Obsolète",
  "Veraltet",
  "Non aggiornato",
  "Устарело",
  "Застаріле",
  "已过期"
 ],
 "Desatualizado ·":[
  "Desactualizado ·",
  "Obsolète ·",
  "Veraltet ·",
  "Non aggiornato ·",
  "Устарело ·",
  "Застаріле ·",
  "已过期 ·"
 ],
 "Descargas":[
  "Descargas",
  "Foudre",
  "Blitze",
  "Fulmini",
  "Молнии",
  "Блискавки",
  "闪电"
 ],
 "Descargas elétricas":[
  "Descargas eléctricas",
  "Décharges électriques",
  "Elektrische Entladungen",
  "Scariche elettriche",
  "Электрические разряды",
  "Електричні розряди",
  "闪电放电"
 ],
 "Descargas:":[
  "Descargas:",
  "Foudre :",
  "Blitze:",
  "Fulmini:",
  "Молнии:",
  "Блискавки:",
  "闪电："
 ],
 "Desconhecido":[
  "Desconocido",
  "Inconnu",
  "Unbekannt",
  "Sconosciuto",
  "Неизвестно",
  "Невідомо",
  "未知"
 ],
 "Descrição do aviso":[
  "Descripción del aviso",
  "Description de l’avis",
  "Warnungsbeschreibung",
  "Descrizione dell'avviso",
  "Описание предупреждения",
  "Опис попередження",
  "预警说明"
 ],
 "Deslocar para consultar avisos futuros":[
  "Desplazar para consultar avisos futuros",
  "Faire défiler pour consulter les vigilances futures",
  "Verschieben, um künftige Warnungen anzuzeigen",
  "Scorri per consultare gli avvisi futuri",
  "Прокрутите для просмотра будущих предупреждений",
  "Прокрутіть, щоб переглянути майбутні попередження",
  "滚动查看后续预警"
 ],
 "Dia":[
  "Día",
  "Jour",
  "Tag",
  "Giorno",
  "День",
  "День",
  "日期"
 ],
 "Diagnóstico Fog HTTP":[
  "Diagnóstico Fog HTTP",
  "Diagnostic Fog HTTP",
  "Fog-Diagnose HTTP",
  "Diagnostica Fog HTTP",
  "Диагностика Fog HTTP",
  "Діагностика Fog HTTP",
  "Fog HTTP 诊断"
 ],
 "Diagnóstico inconclusivo: dados essenciais indisponíveis":[
  "Diagnóstico no concluyente: datos esenciales no disponibles",
  "Diagnostic non concluant : données essentielles indisponibles",
  "Diagnose ohne eindeutiges Ergebnis: wesentliche Daten fehlen",
  "Diagnosi inconcludente: dati essenziali non disponibili",
  "Неопределённая диагностика: важные данные недоступны",
  "Діагноз непереконливий: необхідні дані недоступні",
  "诊断不确定：核心数据不可用"
 ],
 "Diagnóstico indisponível:":[
  "Diagnóstico no disponible:",
  "Diagnostic indisponible :",
  "Diagnose nicht verfügbar:",
  "Diagnosi non disponibile:",
  "Диагностика недоступна:",
  "Діагностика недоступна:",
  "诊断不可用："
 ],
 "Diagnóstico vertical":[
  "Diagnóstico vertical",
  "Diagnostic vertical",
  "Vertikaldiagnose",
  "Diagnostica verticale",
  "Вертикальная диагностика",
  "Вертикальна діагностика",
  "垂直诊断"
 ],
 "Diagnósticos calculados da previsão ECMWF":[
  "Diagnósticos calculados de la previsión ECMWF",
  "Diagnostics calculés à partir de la prévision ECMWF",
  "Berechnete Diagnosen aus ECMWF-Vorhersagen",
  "Diagnostica calcolata dalla previsione ECMWF",
  "Диагностика, рассчитанная по прогнозу ECMWF",
  "Діагностика за прогнозом ECMWF",
  "ECMWF 预报计算诊断"
 ],
 "Diagnósticos calculados da radiossondagem observada":[
  "Diagnósticos calculados del radiosondeo observado",
  "Diagnostics calculés à partir du radiosondage observé",
  "Berechnete Diagnosen aus beobachteter Radiosondierung",
  "Diagnostica calcolata dal radiosondaggio osservato",
  "Диагностика, рассчитанная по наблюдаемому радиозондированию",
  "Діагностика за спостереженим радіозондуванням",
  "实测探空计算诊断"
 ],
 "Diagnósticos complementares":[
  "Diagnósticos complementarios",
  "Diagnostics complémentaires",
  "Ergänzende Diagnosen",
  "Diagnostica complementare",
  "Дополнительная диагностика",
  "Додаткова діагностика",
  "辅助诊断"
 ],
 "Diagnósticos de cisalhamento e helicidade":[
  "Diagnósticos de cizalladura y helicidad",
  "Diagnostics de cisaillement et d’hélicité",
  "Windscherungs- und Helizitätsdiagnosen",
  "Diagnostica di shear ed elicità",
  "Диагностика сдвига ветра и спиральности",
  "Діагностика зсуву вітру й спіральності",
  "风切变和螺旋度诊断"
 ],
 "Diagrama Skew-T de níveis de pressão selecionados (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL e trajetória da parcela são estimativas de superfície calculadas com interpolação dos níveis disponíveis; a resolução vertical limitada pode afetar significativamente os resultados. Não representa uma radiossondagem observada; os valores são retirados do ponto de grelha ECMWF mais próximo.":[
  "Diagrama Skew-T de niveles de presión seleccionados (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL y trayectoria de la parcela son estimaciones de superficie calculadas mediante interpolación de los niveles disponibles; la resolución vertical limitada puede afectar significativamente a los resultados. No representa un radiosondeo observado; los valores se extraen del punto de rejilla ECMWF más próximo.",
  "Diagramme Skew-T des niveaux de pression sélectionnés (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL et trajectoire de la parcelle sont des estimations de surface calculées par interpolation des niveaux disponibles ; la résolution verticale limitée peut affecter sensiblement les résultats. Il ne représente pas un radiosondage observé ; les valeurs sont extraites du point de grille ECMWF le plus proche.",
  "Skew-T-Diagramm ausgewählter Druckniveaus (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL und Luftpaketbahn sind bodenbezogene Schätzungen, berechnet durch Interpolation der verfügbaren Niveaus; die begrenzte vertikale Auflösung kann die Ergebnisse erheblich beeinflussen. Es handelt sich nicht um eine beobachtete Radiosondierung; die Werte stammen vom nächstgelegenen ECMWF-Gitterpunkt.",
  "Diagramma Skew-T dei livelli di pressione selezionati (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL e traiettoria della parcella sono stime di superficie calcolate interpolando i livelli disponibili; la risoluzione verticale limitata può influenzare significativamente i risultati. Non rappresenta un radiosondaggio osservato; i valori provengono dal punto di griglia ECMWF più vicino.",
  "Диаграмма Skew-T выбранных уровней давления (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL и траектория частицы — приземные оценки, рассчитанные с интерполяцией доступных уровней; ограниченное вертикальное разрешение может значительно повлиять на результаты. Это не наблюдаемое радиозондирование; значения взяты из ближайшей точки сетки ECMWF.",
  "Діаграма Skew-T вибраних рівнів тиску (1000–200 hPa). CAPE/CIN/LI, LCL/LFC/EL і траєкторія частинки — приземні оцінки, розраховані інтерполяцією доступних рівнів; обмежена вертикальна роздільна здатність може суттєво вплинути на результати. Це не спостережене радіозондування; значення взяті з найближчої точки сітки ECMWF.",
  "选定气压层 (1000–200 hPa) 的 Skew-T 图。CAPE/CIN/LI、LCL/LFC/EL 和气块轨迹为通过现有层次插值计算的地面气块估计值；有限垂直分辨率可显著影响结果。并非实测探空，数值取自最近的 ECMWF 格点。"
 ],
 "Diagrama de sondagem deslocável horizontalmente":[
  "Diagrama de sondeo desplazable horizontalmente",
  "Diagramme de sondage défilant horizontalement",
  "Horizontal verschiebbares Sondierungsdiagramm",
  "Diagramma del sondaggio scorrevole orizzontalmente",
  "Диаграмма зондирования с горизонтальной прокруткой",
  "Діаграма зондування з горизонтальним прокручуванням",
  "可水平滚动的探空图"
 ],
 "Diagrama de temperatura e ponto de orvalho com escala logarítmica de pressão":[
  "Diagrama de temperatura y punto de rocío con escala logarítmica de presión",
  "Diagramme de température et de point de rosée avec échelle logarithmique de pression",
  "Temperatur- und Taupunktdiagramm mit logarithmischer Druckskala",
  "Diagramma di temperatura e punto di rugiada con scala logaritmica di pressione",
  "Диаграмма температуры и точки росы с логарифмической шкалой давления",
  "Діаграма температури й точки роси з логарифмічною шкалою тиску",
  "采用对数气压坐标的温度和露点图"
 ],
 "Diferença":[
  "Diferencia",
  "Écart",
  "Differenz",
  "Differenza",
  "Разность",
  "Різниця",
  "差值"
 ],
 "Diferença = modelo − observado. As horas e intervalos são aproximados à resolução horária do modelo. A rajada METAR é uma observação reportada e pode não ser diretamente equivalente à rajada horária prevista. A precipitação é comparada apenas em intervalos de igual duração.":[
  "Diferencia = modelo − observado. Las horas y los intervalos se aproximan a la resolución horaria del modelo. La racha METAR es una observación notificada y puede no ser directamente equivalente a la racha horaria prevista. La precipitación se compara solo en intervalos de igual duración.",
  "Écart = modèle − observation. Les heures et intervalles sont approximés à la résolution horaire du modèle. La rafale METAR est une observation signalée et peut ne pas être directement équivalente à la rafale horaire prévue. Les précipitations ne sont comparées que sur des intervalles de durée égale.",
  "Differenz = Modell − Beobachtung. Zeiten und Intervalle werden an die stündliche Modellauflösung angenähert. Die METAR-Böe ist eine gemeldete Beobachtung und entspricht möglicherweise nicht unmittelbar der vorhergesagten Stundenböe. Niederschlag wird nur für Intervalle gleicher Dauer verglichen.",
  "Differenza = modello − osservato. Orari e intervalli sono approssimati alla risoluzione oraria del modello. La raffica METAR è un'osservazione riportata e potrebbe non essere direttamente equivalente alla raffica oraria prevista. Le precipitazioni vengono confrontate solo per intervalli della stessa durata.",
  "Разность = модель − наблюдение. Время и интервалы приближены к часовой дискретности модели. Порыв METAR является сообщённым наблюдением и может не быть непосредственно эквивалентным прогнозному часовому порыву. Осадки сравниваются только за интервалы одинаковой продолжительности.",
  "Різниця = модель − спостереження. Час та інтервали наближені до годинної роздільної здатності моделі. Порив METAR є повідомленим спостереженням і може не відповідати безпосередньо прогнозованому годинному пориву. Опади порівнюються лише за інтервалами однакової тривалості.",
  "差值 = 模式 − 观测。时次与区间近似到模式的逐小时分辨率。METAR 阵风为报告的观测值，可能不直接等同于预报的逐小时阵风。降水仅在等长区间内比较。"
 ],
 "Direção do vento":[
  "Dirección del viento",
  "Direction du vent",
  "Windrichtung",
  "Direzione del vento",
  "Направление ветра",
  "Напрямок вітру",
  "风向"
 ],
 "Disponibilidade e referência temporal":[
  "Disponibilidad y referencia temporal",
  "Disponibilité et référence temporelle",
  "Verfügbarkeit und Zeitbezug",
  "Disponibilità e riferimento temporale",
  "Доступность и время",
  "Доступність і часові орієнтири",
  "可用性与时间参考"
 ],
 "ECMWF IFS 0,25° / Open-Meteo":[
  "ECMWF IFS 0,25° / Open-Meteo",
  "ECMWF IFS 0,25° / Open-Meteo",
  "ECMWF IFS 0,25° / Open-Meteo",
  "ECMWF IFS 0,25° / Open-Meteo",
  "ECMWF IFS 0,25° / Open-Meteo",
  "ECMWF IFS 0,25° / Open-Meteo",
  "ECMWF IFS 0,25° / Open-Meteo"
 ],
 "ECMWF IFS 0,25° via Open-Meteo":[
  "ECMWF IFS 0,25° vía Open-Meteo",
  "ECMWF IFS 0,25° via Open-Meteo",
  "ECMWF IFS 0,25° über Open-Meteo",
  "ECMWF IFS 0,25° tramite Open-Meteo",
  "ECMWF IFS 0,25° через Open-Meteo",
  "ECMWF IFS 0,25° через Open-Meteo",
  "ECMWF IFS 0,25° 通过 Open-Meteo"
 ],
 "ECMWF IFS · Sondagens previstas":[
  "ECMWF IFS · Sondeos previstos",
  "ECMWF IFS · Sondages prévus",
  "ECMWF IFS · Prognosesondierungen",
  "ECMWF IFS · Sondaggi previsti",
  "ECMWF IFS · прогнозные зондирования",
  "ECMWF IFS · Прогнозні зондування",
  "ECMWF IFS · 预报探空"
 ],
 "ECMWF IFS · run":[
  "ECMWF IFS · ejecución",
  "ECMWF IFS · cycle",
  "ECMWF IFS · Lauf",
  "ECMWF IFS · corsa",
  "ECMWF IFS · запуск",
  "ECMWF IFS · запуск",
  "ECMWF IFS · 起报"
 ],
 "ECMWF IFS × observações instrumentais":[
  "ECMWF IFS × observaciones instrumentales",
  "ECMWF IFS × observations instrumentales",
  "ECMWF IFS × instrumentelle Beobachtungen",
  "ECMWF IFS × osservazioni strumentali",
  "ECMWF IFS × инструментальные наблюдения",
  "ECMWF IFS × інструментальні спостереження",
  "ECMWF IFS × 仪器观测"
 ],
 "ECMWF IFS × инструментальные наблюдения":[
  "ECMWF IFS × observaciones instrumentales",
  "ECMWF IFS × observations instrumentales",
  "ECMWF IFS × instrumentelle Beobachtungen",
  "ECMWF IFS × osservazioni strumentali",
  "ECMWF IFS × инструментальные наблюдения",
  "ECMWF IFS × інструментальні спостереження",
  "ECMWF IFS × 仪器观测"
 ],
 "ECMWF/Open-Meteo indisponível (":[
  "ECMWF/Open-Meteo no disponible (",
  "ECMWF/Open-Meteo indisponible (",
  "ECMWF/Open-Meteo nicht verfügbar (",
  "ECMWF/Open-Meteo non disponibile (",
  "ECMWF/Open-Meteo недоступен (",
  "ECMWF/Open-Meteo недоступний (",
  "ECMWF/Open-Meteo 不可用 ("
 ],
 "Elemento":[
  "Elemento",
  "Élément",
  "Element",
  "Elemento",
  "Элемент",
  "Елемент",
  "要素"
 ],
 "Elevada":[
  "Elevada",
  "Élevée",
  "Erhöht",
  "Elevata",
  "Высокая",
  "Висока",
  "高"
 ],
 "Elevação":[
  "Elevación",
  "Altitude",
  "Geländehöhe",
  "Elevazione",
  "Высота",
  "Висота",
  "海拔"
 ],
 "Elevação ©":[
  "Elevación ©",
  "Altitude ©",
  "Geländehöhe ©",
  "Elevazione ©",
  "Высота ©",
  "Висота ©",
  "海拔 ©"
 ],
 "Em vigor":[
  "En vigor",
  "En vigueur",
  "In Kraft",
  "In vigore",
  "Действует",
  "Чинне",
  "生效中"
 ],
 "Emissão há":[
  "Emitido hace",
  "Émis il y a",
  "Ausgegeben vor",
  "Emesso",
  "Выпущено",
  "Від часу випуску минуло",
  "发布于距今"
 ],
 "Emissão recente":[
  "Emisión reciente",
  "Émission récente",
  "Kürzlich ausgegeben",
  "Emissione recente",
  "Недавний выпуск",
  "Недавній випуск",
  "近期发布"
 ],
 "Erro nos dados SYNOP":[
  "Error en los datos SYNOP",
  "Erreur dans les données SYNOP",
  "Fehler in SYNOP-Daten",
  "Errore nei dati SYNOP",
  "Ошибка данных SYNOP",
  "Помилка даних SYNOP",
  "SYNOP 数据错误"
 ],
 "Erro: biblioteca do mapa indisponível. Atualiza a página.":[
  "Error: biblioteca del mapa no disponible. Actualiza la página.",
  "Erreur : bibliothèque cartographique indisponible. Actualisez la page.",
  "Fehler: Kartenbibliothek nicht verfügbar. Lade die Seite neu.",
  "Errore: libreria cartografica non disponibile. Ricarica la pagina.",
  "Ошибка: библиотека карт недоступна. Обновите страницу.",
  "Помилка: картографічна бібліотека недоступна. Оновіть сторінку.",
  "错误：地图绘制库不可用。请刷新页面。"
 ],
 "Escalas NOAA":[
  "Escalas NOAA",
  "Échelles NOAA",
  "NOAA-Skalen",
  "Scale NOAA",
  "Шкалы NOAA",
  "Шкали NOAA",
  "NOAA 等级"
 ],
 "Escolher visualização":[
  "Elegir visualización",
  "Choisir la visualisation",
  "Ansicht wählen",
  "Scegli visualizzazione",
  "Выбрать вид",
  "Вибрати вид",
  "选择视图"
 ],
 "Escreve um ou vários códigos ICAO de quatro letras, separados por espaços. Exemplo:":[
  "Escribe uno o varios códigos ICAO de cuatro letras, separados por espacios. Ejemplo:",
  "Saisissez un ou plusieurs codes ICAO à quatre lettres, séparés par des espaces. Exemple :",
  "Gib einen oder mehrere vierbuchstabige ICAO-Codes durch Leerzeichen getrennt ein. Beispiel:",
  "Scrivi uno o più codici ICAO di quattro lettere, separati da spazi. Esempio:",
  "Введите один или несколько четырёхбуквенных кодов ICAO через пробел. Пример:",
  "Введіть один або кілька чотирилітерних кодів ICAO, розділених пробілами. Наприклад:",
  "输入一个或多个由四个字母组成的 ICAO 代码，用空格分隔。例如："
 ],
 "Estado":[
  "Estado",
  "État",
  "Status",
  "Stato",
  "Состояние",
  "Стан",
  "状态"
 ],
 "Estado à hora selecionada":[
  "Estado a la hora seleccionada",
  "État à l’heure sélectionnée",
  "Status zur gewählten Zeit",
  "Stato all'ora selezionata",
  "Состояние на выбранное время",
  "Стан у вибраний час",
  "所选时刻的状态"
 ],
 "Estação":[
  "Estación",
  "Station",
  "Station",
  "Stazione",
  "Станция",
  "Станція",
  "站点"
 ],
 "Estação SYNOP":[
  "Estación SYNOP",
  "Station SYNOP",
  "SYNOP-Station",
  "Stazione SYNOP",
  "Станция SYNOP",
  "Станція SYNOP",
  "SYNOP 站点"
 ],
 "Estações civis e militares":[
  "Estaciones civiles y militares",
  "Stations civiles et militaires",
  "Zivile und militärische Stationen",
  "Stazioni civili e militari",
  "Гражданские и военные станции",
  "Цивільні та військові станції",
  "民用及军用站点"
 ],
 "Estações civis e militares · PT e Ilhas · horas UTC":[
  "Estaciones civiles y militares · PT e islas · horas UTC",
  "Stations civiles et militaires · PT et îles · heures UTC",
  "Zivile und militärische Stationen · PT und Inseln · UTC-Zeiten",
  "Stazioni civili e militari · PT e isole · orari UTC",
  "Гражданские и военные станции · Португалия и острова · время UTC",
  "Цивільні та військові станції · PT та острови · час UTC",
  "民用及军用站点 · PT 和岛屿 · UTC 时次"
 ],
 "Este navegador não suporta ficheiros gzip. Atualiza o Chrome ou Edge.":[
  "Este navegador no admite archivos gzip. Actualiza Chrome o Edge.",
  "Ce navigateur ne prend pas en charge les fichiers gzip. Mettez à jour Chrome ou Edge.",
  "Dieser Browser unterstützt keine gzip-Dateien. Aktualisiere Chrome oder Edge.",
  "Questo browser non supporta file gzip. Aggiorna Chrome o Edge.",
  "Этот браузер не поддерживает файлы gzip. Обновите Chrome или Edge.",
  "Цей браузер не підтримує файли gzip. Оновіть Chrome або Edge.",
  "此浏览器不支持 gzip 文件。请更新 Chrome 或 Edge。"
 ],
 "Estilo ©":[
  "Estilo ©",
  "Style ©",
  "Stil ©",
  "Stile ©",
  "Стиль ©",
  "Стиль ©",
  "样式 ©"
 ],
 "Estimativas experimentais com altura hipsométrica AGL aproximada. Bunkers requer perfil até 6 km; SRH calculada para movimento Bunkers à direita. Direção do movimento indica para onde a tempestade se desloca. Não é aviso de tempo severo.":[
  "Estimaciones experimentales con altura hipsométrica AGL aproximada. Bunkers requiere un perfil hasta 6 km; SRH calculada para el movimiento Bunkers a la derecha. La dirección del movimiento indica hacia dónde se desplaza la tormenta. No es un aviso de tiempo severo.",
  "Estimations expérimentales avec hauteur hypsométrique AGL approximative. Bunkers nécessite un profil jusqu’à 6 km ; SRH calculée pour un mouvement Bunkers à droite. La direction du mouvement indique où se dirige l’orage. Ce n’est pas une vigilance de temps sévère.",
  "Experimentelle Schätzungen mit angenäherter hypsometrischer AGL-Höhe. Bunkers erfordert ein Profil bis 6 km; die SRH wird für rechtsziehende Bunkers-Sturmbewegung berechnet. Die Zugrichtung zeigt, wohin sich das Gewitter bewegt. Dies ist keine Unwetterwarnung.",
  "Stime sperimentali con altezza ipsometrica AGL approssimativa. Bunkers richiede profilo fino a 6 km; SRH calcolata per movimento Bunkers a destra. La direzione del movimento indica verso dove si sposta il temporale. Non è un avviso di maltempo severo.",
  "Экспериментальные оценки с приблизительной гипсометрической высотой AGL. Для Bunkers нужен профиль до 6 км; SRH рассчитывается для правого движения Bunkers. Направление движения показывает, куда перемещается гроза. Это не предупреждение об опасной погоде.",
  "Експериментальні оцінки з приблизними гіпсометричними висотами AGL. Bunkers потребує профілю до 6 km; SRH розраховано для руху Bunkers праворуч. Напрямок руху вказує, куди переміщується гроза. Це не попередження про небезпечну погоду.",
  "基于近似测高 AGL 高度的实验性估计。Bunkers 需要达到 6 km 的廓线；SRH 采用 Bunkers 右移计算。移动方向表示风暴去向。并非强天气预警。"
 ],
 "Eventos de partículas energéticas e efeitos na eletrónica":[
  "Eventos de partículas energéticas y efectos en la electrónica",
  "Événements de particules énergétiques et effets sur l’électronique",
  "Ereignisse mit energiereichen Teilchen und Auswirkungen auf Elektronik",
  "Eventi di particelle energetiche ed effetti sull'elettronica",
  "События с энергичными частицами и воздействие на электронику",
  "Події енергетичних частинок і вплив на електроніку",
  "高能粒子事件及其对电子设备的影响"
 ],
 "Evolução de Bz":[
  "Evolución de Bz",
  "Évolution de Bz",
  "Entwicklung von Bz",
  "Evoluzione di Bz",
  "Изменение Bz",
  "Динаміка Bz",
  "Bz 演变"
 ],
 "Evolução do índice Kp":[
  "Evolución del índice Kp",
  "Évolution de l’indice Kp",
  "Entwicklung des Kp-Index",
  "Evoluzione dell'indice Kp",
  "Изменение индекса Kp",
  "Динаміка індексу Kp",
  "Kp 指数演变"
 ],
 "Ex.: EGLL LFPG KJFK LPPT":[
  "Ej.: EGLL LFPG KJFK LPPT",
  "Ex. : EGLL LFPG KJFK LPPT",
  "Bsp.: EGLL LFPG KJFK LPPT",
  "Es.: EGLL LFPG KJFK LPPT",
  "Напр.: EGLL LFPG KJFK LPPT",
  "Напр.: EGLL LFPG KJFK LPPT",
  "例如：EGLL LFPG KJFK LPPT"
 ],
 "Expandir painel do mapa":[
  "Expandir panel del mapa",
  "Agrandir le panneau cartographique",
  "Kartenfenster erweitern",
  "Espandi pannello della mappa",
  "Развернуть панель карты",
  "Розгорнути панель карти",
  "展开地图面板"
 ],
 "Expirado":[
  "Expirado",
  "Expiré",
  "Abgelaufen",
  "Scaduto",
  "Истёк",
  "Термін дії минув",
  "已失效"
 ],
 "Expirados":[
  "Expirados",
  "Expirés",
  "Abgelaufen",
  "Scaduti",
  "Истекли",
  "Прострочені",
  "已失效"
 ],
 "Falha na atualização":[
  "Error de actualización",
  "Échec de la mise à jour",
  "Aktualisierung fehlgeschlagen",
  "Aggiornamento non riuscito",
  "Ошибка обновления",
  "Помилка оновлення",
  "更新失败"
 ],
 "Falha na consulta:":[
  "Error de consulta:",
  "Échec de la consultation :",
  "Abfrage fehlgeschlagen:",
  "Consultazione non riuscita:",
  "Ошибка запроса:",
  "Помилка запиту:",
  "查询失败："
 ],
 "Faltam variáveis horárias do meteograma":[
  "Faltan variables horarias del meteograma",
  "Variables horaires du météogramme manquantes",
  "Stundenvariablen im Meteogramm fehlen",
  "Mancano variabili orarie del meteogramma",
  "Отсутствуют часовые параметры метеограммы",
  "Відсутні погодинні параметри метеограми",
  "气象图缺少逐小时变量"
 ],
 "Fechar":[
  "Cerrar",
  "Fermer",
  "Schließen",
  "Chiudi",
  "Закрыть",
  "Закрити",
  "关闭"
 ],
 "Fechar Skew-T e hodógrafo":[
  "Cerrar Skew-T y hodógrafo",
  "Fermer Skew-T et hodographe",
  "Skew-T und Hodographen schließen",
  "Chiudi Skew-T e odografo",
  "Закрыть Skew-T и годограф",
  "Закрити Skew-T і годограф",
  "关闭 Skew-T 和风矢端迹图"
 ],
 "Fechar legendas":[
  "Cerrar leyendas",
  "Fermer les légendes",
  "Legenden schließen",
  "Chiudi legenda",
  "Закрыть легенды",
  "Закрити легенди",
  "关闭图例"
 ],
 "Fechar meteograma ampliado":[
  "Cerrar meteograma ampliado",
  "Fermer le météogramme agrandi",
  "Vergrößertes Meteogramm schließen",
  "Chiudi meteogramma ingrandito",
  "Закрыть увеличенную метеограмму",
  "Закрити збільшену метеограму",
  "关闭放大的气象图"
 ],
 "Fenomeno invalido":[
  "Fenómeno no válido",
  "Phénomène invalide",
  "Ungültiges Phänomen",
  "Fenomeno non valido",
  "Недопустимое явление",
  "Недійсне явище",
  "气象现象无效"
 ],
 "Fenómenos":[
  "Fenómenos",
  "Phénomènes",
  "Phänomene",
  "Fenomeni",
  "Явления",
  "Явища",
  "气象现象"
 ],
 "Ferramenta de apoio à análise meteorológica":[
  "Herramienta de apoyo al análisis meteorológico",
  "Outil d’aide à l’analyse météorologique",
  "Werkzeug zur meteorologischen Analyse",
  "Strumento di supporto all'analisi meteorologica",
  "Инструмент поддержки метеорологического анализа",
  "Інструмент підтримки метеорологічного аналізу",
  "气象分析辅助工具"
 ],
 "Ferramentas de previsão ECMWF":[
  "Herramientas de previsión ECMWF",
  "Outils de prévision ECMWF",
  "ECMWF-Vorhersagewerkzeuge",
  "Strumenti di previsione ECMWF",
  "Инструменты прогноза ECMWF",
  "Інструменти прогнозування ECMWF",
  "ECMWF 预报工具"
 ],
 "Fim UTC":[
  "Fin UTC",
  "Fin UTC",
  "Ende UTC",
  "Fine UTC",
  "Конец (UTC)",
  "Закінчення UTC",
  "结束 UTC"
 ],
 "Fim da validade":[
  "Fin de la validez",
  "Fin de validité",
  "Gültig bis",
  "Fine validità",
  "Окончание срока действия",
  "Дійсний до",
  "有效期结束"
 ],
 "Fluxo de eletrões":[
  "Flujo de electrones",
  "Flux d’électrons",
  "Elektronenfluss",
  "Flusso di elettroni",
  "Поток электронов",
  "Потік електронів",
  "电子通量"
 ],
 "Fluxo de eletrões GOES":[
  "Flujo de electrones GOES",
  "Flux d’électrons GOES",
  "GOES-Elektronenfluss",
  "Flusso di elettroni GOES",
  "Поток электронов GOES",
  "Потік електронів GOES",
  "GOES 电子通量"
 ],
 "Fluxo de protões":[
  "Flujo de protones",
  "Flux de protons",
  "Protonenfluss",
  "Flusso di protoni",
  "Поток протонов",
  "Потік протонів",
  "质子通量"
 ],
 "Fluxo de protões GOES":[
  "Flujo de protones GOES",
  "Flux de protons GOES",
  "GOES-Protonenfluss",
  "Flusso di protoni GOES",
  "Поток протонов GOES",
  "Потік протонів GOES",
  "GOES 质子通量"
 ],
 "Fluxo raios X":[
  "Flujo de rayos X",
  "Flux de rayons X",
  "Röntgenstrahlungsfluss",
  "Flusso di raggi X",
  "Поток рентгеновского излучения",
  "Потік рентгенівських променів",
  "X 射线通量"
 ],
 "Fog MTG sem validação recente de imagens e horário UTC":[
  "Fog MTG sin validación reciente de imágenes y horario UTC",
  "Fog MTG sans validation récente des images et de l’heure UTC",
  "Fog MTG ohne aktuelle Validierung von Bildern und UTC-Zeit",
  "Fog MTG senza convalida recente delle immagini e dell'orario UTC",
  "Fog MTG без недавней проверки снимков и времени UTC",
  "Fog MTG без недавньої перевірки зображень і часу UTC",
  "Fog MTG 缺少近期图像及 UTC 时次验证"
 ],
 "Fog RGB indisponível (":[
  "Fog RGB no disponible (",
  "Fog RGB indisponible (",
  "Fog RGB nicht verfügbar (",
  "Fog RGB non disponibile (",
  "Fog RGB недоступен (",
  "Fog RGB недоступний (",
  "Fog RGB 不可用 ("
 ],
 "Fog RGB não validado; apenas GeoColour, sem mistura VIS / FOG":[
  "Fog RGB no validado; solo GeoColour, sin mezcla VIS / FOG",
  "Fog RGB non validé ; GeoColour uniquement, sans mélange VIS / FOG",
  "Fog RGB nicht validiert; nur GeoColour, keine Mischung VIS / FOG",
  "Fog RGB non convalidato; solo GeoColour, senza miscela VIS / FOG",
  "Fog RGB не прошёл проверку; только GeoColour, без смешивания VIS / FOG",
  "Fog RGB не перевірений; лише GeoColour, без змішування VIS / FOG",
  "Fog RGB 未经验证；仅显示 GeoColour，不混合 VIS / FOG"
 ],
 "Fog sem instante UTC validado":[
  "Fog sin instante UTC validado",
  "Fog sans instant UTC validé",
  "Fog ohne validierten UTC-Zeitpunkt",
  "Fog senza istante UTC convalidato",
  "Fog без подтверждённого времени UTC",
  "Fog без підтвердженого часу UTC",
  "Fog 缺少经验证的 UTC 时刻"
 ],
 "Fonte NOAA":[
  "Fuente NOAA",
  "Source NOAA",
  "Quelle NOAA",
  "Fonte NOAA",
  "Источник NOAA",
  "Джерело NOAA",
  "NOAA 来源"
 ],
 "Fonte central indisponível":[
  "Fuente central no disponible",
  "Source centrale indisponible",
  "Zentrale Quelle nicht verfügbar",
  "Fonte centrale non disponibile",
  "Центральный источник недоступен",
  "Центральне джерело недоступне",
  "中心来源不可用"
 ],
 "Fonte central indisponível · últimos dados conservados":[
  "Fuente central no disponible · últimos datos conservados",
  "Source centrale indisponible · dernières données conservées",
  "Zentrale Quelle nicht verfügbar · letzte Daten beibehalten",
  "Fonte centrale non disponibile · ultimi dati conservati",
  "Центральный источник недоступен · сохранены последние данные",
  "Центральне джерело недоступне · збережено останні дані",
  "中心来源不可用 · 保留最后的数据"
 ],
 "Fonte oficial IPMA. Selecionar Lisboa e a mesma data/hora da previsão na página do IPMA. A correspondência de datas ainda não é automática.":[
  "Fuente oficial IPMA. Seleccionar Lisboa y la misma fecha/hora de la previsión en la página del IPMA. La correspondencia de fechas aún no es automática.",
  "Source officielle IPMA. Sélectionnez Lisbonne et la même date/heure que la prévision sur la page de l’IPMA. La correspondance des dates n’est pas encore automatique.",
  "Offizielle IPMA-Quelle. Wähle auf der IPMA-Seite Lissabon sowie Datum und Uhrzeit der Vorhersage. Der Datumsabgleich erfolgt noch nicht automatisch.",
  "Fonte ufficiale IPMA. Selezionare Lisbona e la stessa data/ora della previsione nella pagina IPMA. La corrispondenza delle date non è ancora automatica.",
  "Официальный источник IPMA. Выберите Лиссабон и те же дату и время прогноза на странице IPMA. Сопоставление дат пока не автоматизировано.",
  "Офіційне джерело IPMA. Виберіть Лісабон і ту саму дату/час прогнозу на сторінці IPMA. Дати ще не зіставляються автоматично.",
  "IPMA 官方来源。在 IPMA 页面选择里斯本及预报的相同日期/时次。日期尚未自动匹配。"
 ],
 "Fonte temporal":[
  "Fuente temporal",
  "Source temporelle",
  "Zeitquelle",
  "Fonte temporale",
  "Источник времени",
  "Джерело часу",
  "时间来源"
 ],
 "Fonte: ECMWF IFS Open Data":[
  "Fuente: ECMWF IFS Open Data",
  "Source : ECMWF IFS Open Data",
  "Quelle: ECMWF IFS Open Data",
  "Fonte: ECMWF IFS Open Data",
  "Источник: ECMWF IFS Open Data",
  "Джерело: ECMWF IFS Open Data",
  "来源：ECMWF IFS Open Data"
 ],
 "Fonte: ECMWF IFS Open Data (CC BY 4.0) · Área B a 0,1°. A chuva apresentada é acumulada nas últimas 3 horas. A escala de cores indica a intensidade das rajadas em nós. As barbelas representam o vento a 10 m.":[
  "Fuente: ECMWF IFS Open Data (CC BY 4.0) · Área B a 0,1°. La lluvia mostrada se acumula en las últimas 3 horas. La escala de colores indica la intensidad de las rachas en nudos. Las barbas representan el viento a 10 m.",
  "Source : ECMWF IFS Open Data (CC BY 4.0) · Zone B à 0,1°. La pluie affichée est cumulée sur les 3 dernières heures. L’échelle de couleurs indique l’intensité des rafales en nœuds. Les barbules représentent le vent à 10 m.",
  "Quelle: ECMWF IFS Open Data (CC BY 4.0) · Gebiet B bei 0,1°. Der angezeigte Regen ist über die letzten 3 Stunden akkumuliert. Die Farbskala zeigt die Böenstärke in Knoten. Die Windfiedern stellen den Wind in 10 m Höhe dar.",
  "Fonte: ECMWF IFS Open Data (CC BY 4.0) · Area B a 0,1°. La pioggia mostrata è accumulata nelle ultime 3 ore. La scala di colori indica l'intensità delle raffiche in nodi. Le barbule rappresentano il vento a 10 m.",
  "Источник: ECMWF IFS Open Data (CC BY 4.0) · область B с разрешением 0,1°. Показана сумма дождевых осадков за последние 3 часа. Цветовая шкала показывает интенсивность порывов в узлах. Ветровые барбы показывают ветер на высоте 10 m.",
  "Джерело: ECMWF IFS Open Data (CC BY 4.0) · зона B з кроком 0,1°. Показано суму опадів за останні 3 години. Кольорова шкала показує інтенсивність поривів у вузлах. Вітрові штрихи позначають вітер на висоті 10 m.",
  "来源：ECMWF IFS Open Data (CC BY 4.0) · B 区分辨率 0,1°。所显示降雨为最近 3 小时累积量。色标表示阵风强度，单位为节。风羽表示 10 m 高度的风。"
 ],
 "Fonte: ECMWF IFS Open Data · licença CC BY 4.0. Produto experimental: os dados são gerados e validados por um processo separado. Se a atualização falhar, o portal principal mantém-se independente.":[
  "Fuente: ECMWF IFS Open Data · licencia CC BY 4.0. Producto experimental: los datos se generan y validan mediante un proceso independiente. Si falla la actualización, el portal principal se mantiene independiente.",
  "Source : ECMWF IFS Open Data · licence CC BY 4.0. Produit expérimental : données générées et validées par un processus séparé. Si la mise à jour échoue, le portail principal reste indépendant.",
  "Quelle: ECMWF IFS Open Data · Lizenz CC BY 4.0. Experimentelles Produkt: Die Daten werden in einem separaten Prozess erzeugt und validiert. Bei fehlgeschlagener Aktualisierung bleibt das Hauptportal unabhängig.",
  "Fonte: ECMWF IFS Open Data · licenza CC BY 4.0. Prodotto sperimentale: i dati vengono generati e convalidati da un processo separato. Se l'aggiornamento fallisce, il portale principale rimane indipendente.",
  "Источник: ECMWF IFS Open Data · лицензия CC BY 4.0. Экспериментальный продукт: данные создаются и проверяются отдельным процессом. Если обновление не удаётся, основной портал остаётся независимым.",
  "Джерело: ECMWF IFS Open Data · ліцензія CC BY 4.0. Експериментальний продукт: дані генеруються та перевіряються окремим процесом. Якщо оновлення не вдасться, основний портал залишається незалежним.",
  "来源：ECMWF IFS Open Data · CC BY 4.0 许可证。实验性产品：数据通过独立流程生成和验证。如更新失败，主门户仍保持独立。"
 ],
 "Fonte: ECMWF IFS Open Data · sondagens previstas, não observadas":[
  "Fuente: ECMWF IFS Open Data · sondeos previstos, no observados",
  "Source : ECMWF IFS Open Data · sondages prévus, non observés",
  "Quelle: ECMWF IFS Open Data · Prognosesondierungen, keine Beobachtungen",
  "Fonte: ECMWF IFS Open Data · sondaggi previsti, non osservati",
  "Источник: ECMWF IFS Open Data · прогнозные, а не наблюдаемые зондирования",
  "Джерело: ECMWF IFS Open Data · прогнозні, а не спостережені зондування",
  "来源：ECMWF IFS Open Data · 预报探空，非观测探空"
 ],
 "Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA":[
  "Fuente: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "Source : Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "Quelle: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "Источник: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "Джерело: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA",
  "来源：Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA"
 ],
 "Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · dados de observação.":[
  "Fuente: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · datos de observación.",
  "Source : Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · données d’observation.",
  "Quelle: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · Beobachtungsdaten.",
  "Fonte: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Radar © RainViewer · dati osservativi.",
  "Источник: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · радар © RainViewer · данные наблюдений.",
  "Джерело: Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · Радар © RainViewer · дані спостережень.",
  "来源：Meteosat MTG GeoColour / Fog RGB © EUMETSAT/NASA · 雷达 © RainViewer · 观测数据。"
 ],
 "Fonte: RainViewer. A disponibilidade, cobertura e atraso das imagens dependem do fornecedor. O radar representa estimativas de precipitação e não substitui observações oficiais do IPMA.":[
  "Fuente: RainViewer. La disponibilidad, cobertura y retraso de las imágenes dependen del proveedor. El radar representa estimaciones de precipitación y no sustituye a las observaciones oficiales del IPMA.",
  "Source : RainViewer. La disponibilité, la couverture et le délai des images dépendent du fournisseur. Le radar représente des estimations de précipitations et ne remplace pas les observations officielles de l’IPMA.",
  "Quelle: RainViewer. Verfügbarkeit, Abdeckung und Verzögerung der Bilder hängen vom Anbieter ab. Das Radar stellt Niederschlagsschätzungen dar und ersetzt keine offiziellen IPMA-Beobachtungen.",
  "Fonte: RainViewer. La disponibilità, la copertura e il ritardo delle immagini dipendono dal fornitore. Il radar rappresenta stime delle precipitazioni e non sostituisce le osservazioni ufficiali dell'IPMA.",
  "Источник: RainViewer. Доступность, покрытие и задержка снимков зависят от поставщика. Радар показывает оценки осадков и не заменяет официальные наблюдения IPMA.",
  "Джерело: RainViewer. Доступність, покриття та затримка зображень залежать від постачальника. Радар показує оцінки опадів та не замінює офіційні спостереження IPMA.",
  "来源：RainViewer。图像可用性、覆盖范围及延迟取决于供应商。雷达表示降水估计量，不能替代 IPMA 官方观测。"
 ],
 "Fontes NOAA indisponíveis neste momento":[
  "Fuentes NOAA no disponibles en este momento",
  "Sources NOAA momentanément indisponibles",
  "NOAA-Quellen derzeit nicht verfügbar",
  "Fonti NOAA non disponibili al momento",
  "Источники NOAA в данный момент недоступны",
  "Джерела NOAA наразі недоступні",
  "NOAA 来源目前不可用"
 ],
 "Fontes NOAA indisponíveis neste momento · consultar ligações oficiais":[
  "Fuentes NOAA no disponibles en este momento · consultar enlaces oficiales",
  "Sources NOAA momentanément indisponibles · consulter les liens officiels",
  "NOAA-Quellen derzeit nicht verfügbar · offizielle Links prüfen",
  "Fonti NOAA non disponibili al momento · consultare i collegamenti ufficiali",
  "Источники NOAA в данный момент недоступны · см. официальные ссылки",
  "Джерела NOAA наразі недоступні · див. офіційні посилання",
  "NOAA 来源目前不可用 · 查阅官方链接"
 ],
 "Formato de dados internacionais inválido":[
  "Formato de datos internacionales no válido",
  "Format de données internationales invalide",
  "Ungültiges internationales Datenformat",
  "Formato dati internazionali non valido",
  "Неверный формат международных данных",
  "Недійсний формат міжнародних даних",
  "国际数据格式无效"
 ],
 "Formato do manifesto inválido":[
  "Formato del manifiesto no válido",
  "Format du manifeste invalide",
  "Ungültiges Manifestformat",
  "Formato del manifesto non valido",
  "Неверный формат манифеста",
  "Недійсний формат маніфесту",
  "清单格式无效"
 ],
 "Formato invalido":[
  "Formato no válido",
  "Format invalide",
  "Ungültiges Format",
  "Formato non valido",
  "Неверный формат",
  "Недійсний формат",
  "格式无效"
 ],
 "Fotograma incompatível":[
  "Fotograma incompatible",
  "Image incompatible",
  "Inkompatibles Einzelbild",
  "Fotogramma incompatibile",
  "Несовместимый кадр",
  "Несумісний кадр",
  "图像帧不兼容"
 ],
 "Fotograma indisponível":[
  "Fotograma no disponible",
  "Image indisponible",
  "Einzelbild nicht verfügbar",
  "Fotogramma non disponibile",
  "Кадр недоступен",
  "Кадр недоступний",
  "图像帧不可用"
 ],
 "Fox Analysis - síntese meteorológica":[
  "Fox Analysis - síntesis meteorológica",
  "Fox Analysis - synthèse météorologique",
  "Fox Analysis - meteorologische Übersicht",
  "Fox Analysis - sintesi meteorologica",
  "Fox Analysis - метеорологическая сводка",
  "Fox Analysis - метеорологічний огляд",
  "Fox Analysis - 气象综述"
 ],
 "Fox Analysis · Diagnóstico vertical":[
  "Fox Analysis · Diagnóstico vertical",
  "Fox Analysis · Diagnostic vertical",
  "Fox Analysis · Vertikaldiagnose",
  "Fox Analysis · Diagnostica verticale",
  "Fox Analysis · вертикальная диагностика",
  "Fox Analysis · Вертикальна діагностика",
  "Fox Analysis · 垂直诊断"
 ],
 "Fox Verified ·":[
  "Fox Verified ·",
  "Fox Verified ·",
  "Fox Verified ·",
  "Fox Verified ·",
  "Fox Verified ·",
  "Fox Verified ·",
  "Fox Verified ·"
 ],
 "Fox Verified · Skew-T 12Z · Lisboa":[
  "Fox Verified · Skew-T 12Z · Lisboa",
  "Fox Verified · Skew-T 12Z · Lisbonne",
  "Fox Verified · Skew-T 12Z · Lissabon",
  "Fox Verified · Skew-T 12Z · Lisbona",
  "Fox Verified · Skew-T 12Z · Лиссабон",
  "Fox Verified · Skew-T 12Z · Лісабон",
  "Fox Verified · Skew-T 12Z · 里斯本"
 ],
 "Fox Verified · comparação meteorológica":[
  "Fox Verified · comparación meteorológica",
  "Fox Verified · comparaison météorologique",
  "Fox Verified · meteorologischer Vergleich",
  "Fox Verified · confronto meteorologico",
  "Fox Verified · метеорологическое сравнение",
  "Fox Verified · метеорологічне порівняння",
  "Fox Verified · 气象比较"
 ],
 "Fundo do mapa":[
  "Fondo del mapa",
  "Fond de carte",
  "Kartenhintergrund",
  "Sfondo della mappa",
  "Подложка карты",
  "Фон карти",
  "地图底图"
 ],
 "G: tempestades geomagnéticas":[
  "G: tormentas geomagnéticas",
  "G : tempêtes géomagnétiques",
  "G: geomagnetische Stürme",
  "G: tempeste geomagnetiche",
  "G: геомагнитные бури",
  "G: геомагнітні бурі",
  "G：地磁暴"
 ],
 "G: tempestades geomagnéticas · R: radio blackouts · S: tempestades de radiação solar. Não confundir com as categorias MOD/SEV dos avisos ICAO.":[
  "G: tormentas geomagnéticas · R: apagones de radio · S: tormentas de radiación solar. No confundir con las categorías MOD/SEV de los avisos ICAO.",
  "G : tempêtes géomagnétiques · R : coupures radio · S : tempêtes de rayonnement solaire. Ne pas confondre avec les catégories MOD/SEV des avis ICAO.",
  "G: geomagnetische Stürme · R: Funkausfälle · S: solare Strahlungsstürme. Nicht mit den MOD/SEV-Kategorien der ICAO-Warnungen verwechseln.",
  "G: tempeste geomagnetiche · R: blackout radio · S: tempeste di radiazione solare. Da non confondere con le categorie MOD/SEV degli avvisi ICAO.",
  "G: геомагнитные бури · R: нарушения радиосвязи · S: солнечные радиационные бури. Не путать с категориями MOD/SEV предупреждений ICAO.",
  "G: геомагнітні бурі · R: згасання радіозв’язку · S: сонячні радіаційні бурі. Не плутати з категоріями MOD/SEV попереджень ICAO.",
  "G：地磁暴 · R：无线电中断 · S：太阳辐射暴。请勿与 ICAO 警报的 MOD/SEV 类别混淆。"
 ],
 "GNSS · Total Electron Content":[
  "GNSS · Total Electron Content",
  "GNSS · Total Electron Content",
  "GNSS · Total Electron Content",
  "GNSS · Total Electron Content",
  "GNSS · полное электронное содержание",
  "GNSS · Total Electron Content",
  "GNSS · 总电子含量"
 ],
 "GOES · Fluxo de eletrões":[
  "GOES · Flujo de electrones",
  "GOES · Flux d’électrons",
  "GOES · Elektronenfluss",
  "GOES · Flusso di elettroni",
  "GOES · поток электронов",
  "GOES · Потік електронів",
  "GOES · 电子通量"
 ],
 "GOES · Fluxo de protões":[
  "GOES · Flujo de protones",
  "GOES · Flux de protons",
  "GOES · Protonenfluss",
  "GOES · Flusso di protoni",
  "GOES · поток протонов",
  "GOES · Потік протонів",
  "GOES · 质子通量"
 ],
 "GOES · Fluxo raios X":[
  "GOES · Flujo de rayos X",
  "GOES · Flux de rayons X",
  "GOES · Röntgenstrahlungsfluss",
  "GOES · Flusso di raggi X",
  "GOES · поток рентгеновского излучения",
  "GOES · Потік рентгенівських променів",
  "GOES · X 射线通量"
 ],
 "GOES · classificação indicativa":[
  "GOES · clasificación indicativa",
  "GOES · classification indicative",
  "GOES · indikative Klassifizierung",
  "GOES · classificazione indicativa",
  "GOES · ориентировочная классификация",
  "GOES · орієнтовна класифікація",
  "GOES · 指示性分类"
 ],
 "GeoColour durante o dia e RGB Fog nas regiões noturnas, com transição automática. A camada está disponível no mapa meteorológico interativo.":[
  "GeoColour durante el día y RGB Fog en las regiones nocturnas, con transición automática. La capa está disponible en el mapa meteorológico interactivo.",
  "GeoColour le jour et RGB Fog dans les régions de nuit, avec transition automatique. La couche est disponible sur la carte météorologique interactive.",
  "GeoColour am Tag und RGB Fog in Nachtregionen mit automatischem Übergang. Die Ebene ist auf der interaktiven Wetterkarte verfügbar.",
  "GeoColour di giorno e RGB Fog nelle regioni notturne, con transizione automatica. Lo strato è disponibile nella mappa meteorologica interattiva.",
  "GeoColour днём и RGB Fog в ночных регионах с автоматическим переходом. Слой доступен на интерактивной метеокарте.",
  "GeoColour вдень і RGB Fog у нічних регіонах, з автоматичним переходом. Шар доступний на інтерактивній метеокарті.",
  "白天使用 GeoColour，夜间区域使用 RGB Fog，自动切换。该图层可在交互式气象地图中使用。"
 ],
 "GeoJSON inválido":[
  "GeoJSON no válido",
  "GeoJSON invalide",
  "Ungültiges GeoJSON",
  "GeoJSON non valido",
  "Неверный GeoJSON",
  "Недійсний GeoJSON",
  "GeoJSON 无效"
 ],
 "Gravoso":[
  "Grave",
  "Sévère",
  "Schwerwiegend",
  "Grave",
  "Опасный",
  "Серйозний",
  "严重"
 ],
 "Gravoso em vigor":[
  "Grave en vigor",
  "Vigilance sévère en vigueur",
  "Schwerwiegende Warnung in Kraft",
  "Grave in vigore",
  "Опасное предупреждение действует",
  "Чинне серйозне попередження",
  "严重预警生效中"
 ],
 "Gravoso planeado":[
  "Grave previsto",
  "Vigilance sévère prévue",
  "Geplante schwerwiegende Warnung",
  "Grave programmato",
  "Запланированное опасное предупреждение",
  "Заплановане серйозне попередження",
  "计划严重预警"
 ],
 "Grelha Theta-E inválida":[
  "Rejilla Theta-E no válida",
  "Grille Theta-E invalide",
  "Ungültiges Theta-E-Gitter",
  "Griglia Theta-E non valida",
  "Неверная сетка Theta-E",
  "Недійсна сітка Theta-E",
  "Theta-E 网格无效"
 ],
 "Grelha inválida":[
  "Rejilla no válida",
  "Grille invalide",
  "Ungültiges Gitter",
  "Griglia non valida",
  "Неверная сетка",
  "Недійсна сітка",
  "网格无效"
 ],
 "Gráfico de barras da velocidade do vento solar":[
  "Gráfico de barras de la velocidad del viento solar",
  "Graphique en barres de la vitesse du vent solaire",
  "Balkendiagramm der Sonnenwindgeschwindigkeit",
  "Grafico a barre della velocità del vento solare",
  "Столбчатый график скорости солнечного ветра",
  "Стовпчиковий графік швидкості сонячного вітру",
  "太阳风速度柱状图"
 ],
 "HR 700–500 hPa":[
  "HR 700–500 hPa",
  "HR 700–500 hPa",
  "rF 700–500 hPa",
  "UR 700–500 hPa",
  "RH 700–500 hPa",
  "HR 700–500 hPa",
  "700–500 hPa 相对湿度 HR"
 ],
 "HR média":[
  "HR media",
  "HR moyenne",
  "Mittlere rF",
  "UR media",
  "Средняя RH",
  "Середня відносна вологість (HR)",
  "平均相对湿度 HR"
 ],
 "Histórico":[
  "Historial",
  "Historique",
  "Verlauf",
  "Storico",
  "История",
  "Історія",
  "历史记录"
 ],
 "Histórico aeronáutico":[
  "Historial aeronáutico",
  "Historique aéronautique",
  "Luftfahrtwetterverlauf",
  "Storico aeronautico",
  "Авиационная история",
  "Авіаційна історія",
  "航空气象历史记录"
 ],
 "Histórico aeronáutico · 24 h UTC":[
  "Historial aeronáutico · 24 h UTC",
  "Historique aéronautique · 24 h UTC",
  "Luftfahrtwetterverlauf · 24 h UTC",
  "Storico aeronautico · 24 h UTC",
  "Авиационная история · 24 ч UTC",
  "Авіаційна історія · 24 h UTC",
  "航空气象历史记录 · 24 h UTC"
 ],
 "Histórico temporariamente indisponível.":[
  "Historial temporalmente no disponible.",
  "Historique momentanément indisponible.",
  "Verlauf vorübergehend nicht verfügbar.",
  "Storico temporaneamente non disponibile.",
  "История временно недоступна.",
  "Історія тимчасово недоступна.",
  "历史记录暂不可用。"
 ],
 "Hodógrafo":[
  "Hodógrafo",
  "Hodographe",
  "Hodograph",
  "Odografo",
  "Годограф",
  "Годограф",
  "风矢端迹图"
 ],
 "Hodógrafo das componentes horizontais do vento, em nós, por nível de pressão":[
  "Hodógrafo de las componentes horizontales del viento, en nudos, por nivel de presión",
  "Hodographe des composantes horizontales du vent, en nœuds, par niveau de pression",
  "Hodograph der horizontalen Windkomponenten in Knoten nach Druckniveau",
  "Odografo delle componenti orizzontali del vento, in nodi, per livello di pressione",
  "Годограф горизонтальных составляющих ветра в узлах по уровням давления",
  "Годограф горизонтальних складових вітру у вузлах за рівнями тиску",
  "各气压层水平风分量的风矢端迹图，单位为节"
 ],
 "Hodógrafo · vento observado (kt)":[
  "Hodógrafo · viento observado (kt)",
  "Hodographe · vent observé (kt)",
  "Hodograph · beobachteter Wind (kt)",
  "Odografo · vento osservato (kt)",
  "Годограф · наблюдаемый ветер (kt)",
  "Годограф · спостережений вітер (kt)",
  "风矢端迹图 · 观测风 (kt)"
 ],
 "Hodógrafo · vento previsto (kt)":[
  "Hodógrafo · viento previsto (kt)",
  "Hodographe · vent prévu (kt)",
  "Hodograph · vorhergesagter Wind (kt)",
  "Odografo · vento previsto (kt)",
  "Годограф · прогнозный ветер (kt)",
  "Годограф · прогнозований вітер (kt)",
  "风矢端迹图 · 预报风 (kt)"
 ],
 "Hora UTC":[
  "Hora UTC",
  "Heure UTC",
  "UTC-Zeit",
  "Ora UTC",
  "Время UTC",
  "Час UTC",
  "UTC 时刻"
 ],
 "Hora UTC:":[
  "Hora UTC:",
  "Heure UTC :",
  "UTC-Zeit:",
  "Ora UTC:",
  "Время UTC:",
  "Час UTC:",
  "UTC 时刻："
 ],
 "Hora de emissão não verificável":[
  "Hora de emisión no verificable",
  "Heure d’émission non vérifiable",
  "Ausgabezeit nicht überprüfbar",
  "Ora di emissione non verificabile",
  "Невозможно проверить время выпуска",
  "Час випуску не підтверджено",
  "发布时间无法核实"
 ],
 "Hora de validade UTC":[
  "Hora de validez UTC",
  "Heure de validité UTC",
  "Gültigkeitszeit (UTC)",
  "Ora di validità UTC",
  "Срок действия (UTC)",
  "Час дії UTC",
  "UTC 有效时刻"
 ],
 "Hora indisponível":[
  "Hora no disponible",
  "Heure indisponible",
  "Uhrzeit nicht verfügbar",
  "Ora non disponibile",
  "Время недоступно",
  "Час недоступний",
  "时刻不可用"
 ],
 "Hora não indicada":[
  "Hora no indicada",
  "Heure non indiquée",
  "Uhrzeit nicht angegeben",
  "Ora non indicata",
  "Время не указано",
  "Час не вказано",
  "未注明时刻"
 ],
 "Hora não verificável":[
  "Hora no verificable",
  "Heure non vérifiable",
  "Uhrzeit nicht überprüfbar",
  "Ora non verificabile",
  "Невозможно проверить время",
  "Час не підтверджено",
  "时刻无法核实"
 ],
 "Horas UTC":[
  "Horas UTC",
  "Heures UTC",
  "UTC-Zeiten",
  "Orari UTC",
  "Время UTC",
  "Час UTC",
  "UTC 时次"
 ],
 "Horas em UTC":[
  "Horas en UTC",
  "Heures en UTC",
  "Zeiten in UTC",
  "Orari in UTC",
  "Время в UTC",
  "Час у UTC",
  "UTC 时次"
 ],
 "Horários indisponíveis:":[
  "Horarios no disponibles:",
  "Horaires indisponibles :",
  "Zeiten nicht verfügbar:",
  "Orari non disponibili:",
  "Время недоступно:",
  "Часові відмітки недоступні:",
  "时次不可用："
 ],
 "Humidade média":[
  "Humedad media",
  "Humidité moyenne",
  "Mittlere Luftfeuchte",
  "Umidità media",
  "Средняя влажность",
  "Середня вологість",
  "平均湿度"
 ],
 "Humidade relativa":[
  "Humedad relativa",
  "Humidité relative",
  "Relative Luftfeuchte",
  "Umidità relativa",
  "Относительная влажность",
  "Відносна вологість",
  "相对湿度"
 ],
 "ICAO ou nome":[
  "ICAO o nombre",
  "ICAO ou nom",
  "ICAO oder Name",
  "ICAO o nome",
  "ICAO или название",
  "ICAO або назва",
  "ICAO 或名称"
 ],
 "Imagem NOAA não disponível neste momento. Consulta a fonte oficial.":[
  "Imagen NOAA no disponible en este momento. Consulta la fuente oficial.",
  "Image NOAA momentanément indisponible. Consultez la source officielle.",
  "NOAA-Bild derzeit nicht verfügbar. Offizielle Quelle prüfen.",
  "Immagine NOAA non disponibile al momento. Consulta la fonte ufficiale.",
  "Снимок NOAA в данный момент недоступен. См. официальный источник.",
  "Зображення NOAA наразі недоступне. Див. офіційне джерело.",
  "NOAA 图像目前不可用。请查阅官方来源。"
 ],
 "Imagem anterior":[
  "Imagen anterior",
  "Image précédente",
  "Vorheriges Bild",
  "Immagine precedente",
  "Предыдущий снимок",
  "Попереднє зображення",
  "上一张图像"
 ],
 "Imagem anterior mantida":[
  "Imagen anterior conservada",
  "Image précédente conservée",
  "Vorheriges Bild beibehalten",
  "Immagine precedente conservata",
  "Сохранён предыдущий снимок",
  "Попереднє зображення збережено",
  "已保留上一张图像"
 ],
 "Imagem anterior mantida ·":[
  "Imagen anterior conservada ·",
  "Image précédente conservée ·",
  "Vorheriges Bild beibehalten ·",
  "Immagine precedente conservata ·",
  "Сохранён предыдущий снимок ·",
  "Попереднє зображення збережено ·",
  "已保留上一张图像 ·"
 ],
 "Imagem anterior mantida · sem horários mais recentes confirmados":[
  "Imagen anterior conservada · sin horarios más recientes confirmados",
  "Image précédente conservée · sans horaires plus récents confirmés",
  "Vorheriges Bild beibehalten · keine neueren bestätigten Zeiten",
  "Immagine precedente conservata · senza orari più recenti confermati",
  "Сохранён предыдущий снимок · более позднее время не подтверждено",
  "Попереднє зображення збережено · новіший час не підтверджений",
  "已保留上一张图像 · 无更新的经确认时次"
 ],
 "Imagem de satélite":[
  "Imagen de satélite",
  "Image satellite",
  "Satellitenbild",
  "Immagine satellitare",
  "Спутниковые снимки",
  "Супутникове зображення",
  "卫星图像"
 ],
 "Imagem seguinte":[
  "Imagen siguiente",
  "Image suivante",
  "Nächstes Bild",
  "Immagine successiva",
  "Следующий снимок",
  "Наступне зображення",
  "下一张图像"
 ],
 "Impacto da absorção ionosférica nas comunicações HF":[
  "Impacto de la absorción ionosférica en las comunicaciones HF",
  "Impact de l’absorption ionosphérique sur les communications HF",
  "Auswirkungen ionosphärischer Absorption auf HF-Kommunikation",
  "Impatto dell'assorbimento ionosferico sulle comunicazioni HF",
  "Влияние ионосферного поглощения на КВ-связь",
  "Вплив іоносферного поглинання на зв’язок HF",
  "电离层吸收对 HF 通信的影响"
 ],
 "Indeterminada":[
  "Indeterminada",
  "Indéterminée",
  "Unbestimmt",
  "Indeterminata",
  "Не определено",
  "Невизначена",
  "未确定"
 ],
 "Indeterminado":[
  "Indeterminado",
  "Indéterminé",
  "Unbestimmt",
  "Indeterminato",
  "Не определено",
  "Невизначений",
  "未确定"
 ],
 "Indicadores comuns":[
  "Indicadores comunes",
  "Indicateurs communs",
  "Gemeinsame Indikatoren",
  "Indicatori comuni",
  "Общие показатели",
  "Загальні індикатори",
  "通用指标"
 ],
 "Indicadores de perturbação ionosférica; cobertura regional dependente do produto":[
  "Indicadores de perturbación ionosférica; cobertura regional dependiente del producto",
  "Indicateurs de perturbation ionosphérique ; couverture régionale dépendant du produit",
  "Indikatoren ionosphärischer Störungen; regionale Abdeckung produktabhängig",
  "Indicatori di perturbazione ionosferica; copertura regionale dipendente dal prodotto",
  "Показатели ионосферных возмущений; региональное покрытие зависит от продукта",
  "Індикатори іоносферних збурень; регіональне покриття залежить від продукту",
  "电离层扰动指标；区域覆盖取决于产品"
 ],
 "Indisponível":[
  "No disponible",
  "Indisponible",
  "Nicht verfügbar",
  "Non disponibile",
  "Недоступно",
  "Недоступно",
  "不可用"
 ],
 "Indisponível:":[
  "No disponible:",
  "Indisponible :",
  "Nicht verfügbar:",
  "Non disponibile:",
  "Недоступно:",
  "Недоступно:",
  "不可用："
 ],
 "Indisponível: previsão ECMWF, diagnóstico MetPy e perfil cinemático não correspondem à mesma validade.":[
  "No disponible: la previsión ECMWF, el diagnóstico MetPy y el perfil cinemático no corresponden a la misma validez.",
  "Indisponible : la prévision ECMWF, le diagnostic MetPy et le profil cinématique ne correspondent pas à la même validité.",
  "Nicht verfügbar: ECMWF-Vorhersage, MetPy-Diagnose und kinematisches Profil haben nicht dieselbe Gültigkeitszeit.",
  "Non disponibile: previsione ECMWF, diagnosi MetPy e profilo cinematico non corrispondono alla stessa validità.",
  "Недоступно: прогноз ECMWF, диагностика MetPy и кинематический профиль не соответствуют одному сроку действия.",
  "Недоступно: прогноз ECMWF, діагностика MetPy і кінематичний профіль не відповідають одному часу дії.",
  "不可用：ECMWF 预报、MetPy 诊断和运动学廓线的有效时间不一致。"
 ],
 "Informação de apoio — não certificada para uso operacional.":[
  "Información de apoyo — no certificada para uso operacional.",
  "Information d’aide — non certifiée pour un usage opérationnel.",
  "Unterstützende Informationen — nicht für den operationellen Einsatz zertifiziert.",
  "Informazioni di supporto — non certificate per uso operativo.",
  "Справочная информация — не сертифицирована для оперативного использования.",
  "Допоміжна інформація — не сертифікована для оперативного використання.",
  "辅助信息 — 未经业务使用认证。"
 ],
 "Inibição CIN":[
  "Inhibición CIN",
  "Inhibition CIN",
  "Konvektionshemmung CIN",
  "Inibizione CIN",
  "Конвективное торможение CIN",
  "Гальмування конвекції CIN",
  "CIN 对流抑制"
 ],
 "Instabilidade":[
  "Inestabilidad",
  "Instabilité",
  "Instabilität",
  "Instabilità",
  "Неустойчивость",
  "Нестійкість",
  "不稳定度"
 ],
 "Instabilidade e cisalhamento favoráveis à organização potencial":[
  "Inestabilidad y cizalladura favorables a la organización potencial",
  "Instabilité et cisaillement favorables à une organisation potentielle",
  "Instabilität und Windscherung begünstigen potenzielle Organisation",
  "Instabilità e shear favorevoli alla potenziale organizzazione",
  "Неустойчивость и сдвиг ветра благоприятствуют потенциальной организации",
  "Нестійкість і зсув вітру сприяють потенційній організації",
  "不稳定度和风切变有利于潜在组织发展"
 ],
 "Instabilidade limitada; avaliar forçamento e humidade":[
  "Inestabilidad limitada; evaluar forzamiento y humedad",
  "Instabilité limitée ; évaluer le forçage et l’humidité",
  "Begrenzte Instabilität; Hebungsantrieb und Feuchte beurteilen",
  "Instabilità limitata; valutare forzante e umidità",
  "Ограниченная неустойчивость; оцените вынуждающие факторы и влажность",
  "Обмежена нестійкість; оцініть форсування та вологість",
  "不稳定度有限；评估强迫条件与湿度"
 ],
 "Instabilidade presente; organização depende do ambiente":[
  "Inestabilidad presente; la organización depende del entorno",
  "Instabilité présente ; l’organisation dépend de l’environnement",
  "Instabilität vorhanden; Organisation hängt von der Umgebung ab",
  "Instabilità presente; organizzazione dipendente dall'ambiente",
  "Присутствует неустойчивость; организация зависит от среды",
  "Присутня нестійкість; організація залежить від середовища",
  "存在不稳定性；组织性取决于环境"
 ],
 "Interpretação operacional":[
  "Interpretación operativa",
  "Interprétation opérationnelle",
  "Operationelle Interpretation",
  "Interpretazione operativa",
  "Оперативная интерпретация",
  "Операційна інтерпретація",
  "运行解读"
 ],
 "Início UTC":[
  "Inicio UTC",
  "Début UTC",
  "Beginn UTC",
  "Inizio UTC",
  "Начало (UTC)",
  "Початок UTC",
  "UTC 开始"
 ],
 "Início da validade":[
  "Inicio de la validez",
  "Début de validité",
  "Gültig ab",
  "Inizio validità",
  "Начало срока действия",
  "Дійсний з",
  "有效期开始"
 ],
 "Kp · evolução recente":[
  "Kp · evolución reciente",
  "Kp · évolution récente",
  "Kp · jüngste Entwicklung",
  "Kp · evoluzione recente",
  "Kp · недавняя динамика",
  "Kp · остання динаміка",
  "Kp · 近期演变"
 ],
 "Kp · último valor":[
  "Kp · último valor",
  "Kp · dernière valeur",
  "Kp · letzter Wert",
  "Kp · ultimo valore",
  "Kp · последнее значение",
  "Kp · останнє значення",
  "Kp · 最新值"
 ],
 "Kp é um índice geomagnético global; não traduz diretamente impactos GNSS ou HF numa rota.":[
  "Kp es un índice geomagnético global; no refleja directamente los impactos GNSS o HF en una ruta.",
  "Le Kp est un indice géomagnétique global ; il ne traduit pas directement les impacts GNSS ou HF sur une route.",
  "Kp ist ein globaler geomagnetischer Index; er gibt GNSS- oder HF-Auswirkungen auf eine Route nicht direkt wieder.",
  "Kp è un indice geomagnetico globale; non determina direttamente gli impatti GNSS o HF su una rotta.",
  "Kp — глобальный геомагнитный индекс; он не отражает напрямую влияние на GNSS или КВ-связь на маршруте.",
  "Kp — глобальний геомагнітний індекс; не відображає безпосередньо вплив на GNSS або HF на маршруті.",
  "Kp 是全球地磁指数；不能直接反映某条航线的 GNSS 或 HF 影响。"
 ],
 "LEVC · Аэропорт Валенсии":[
  "LEVC · Aeropuerto de Valencia",
  "LEVC · Aéroport de Valence",
  "LEVC · Flughafen Valencia",
  "LEVC · Aeroporto di Valencia",
  "LEVC · Аэропорт Валенсии",
  "LEVC · Аеропорт Валенсії",
  "LEVC · 瓦伦西亚机场"
 ],
 "LEVC: boletins indisponíveis":[
  "LEVC: boletines no disponibles",
  "LEVC : bulletins indisponibles",
  "LEVC: Meldungen nicht verfügbar",
  "LEVC: bollettini non disponibili",
  "LEVC: бюллетени недоступны",
  "LEVC: бюлетені недоступні",
  "LEVC：报文不可用"
 ],
 "LFC/EL não completos ou não identificados.":[
  "LFC/EL incompletos o no identificados.",
  "LFC/EL incomplets ou non identifiés.",
  "LFC/EL unvollständig oder nicht bestimmt.",
  "LFC/EL non completi o non identificati.",
  "LFC/EL неполны или не определены.",
  "LFC/EL неповні або не визначені.",
  "LFC/EL 不完整或未识别。"
 ],
 "LI observado":[
  "LI observado",
  "LI observé",
  "Beobachteter LI",
  "LI osservato",
  "Наблюдаемый LI",
  "Спостережений LI",
  "观测 LI"
 ],
 "LI observado ·":[
  "LI observado ·",
  "LI observé ·",
  "Beobachteter LI ·",
  "LI osservato ·",
  "Наблюдаемый LI ·",
  "Спостережений LI ·",
  "观测 LI ·"
 ],
 "LI: a verificar":[
  "LI: comprobando",
  "LI : vérification",
  "LI: wird geprüft",
  "LI: da verificare",
  "LI: проверка",
  "LI: перевіряється",
  "LI：正在核实"
 ],
 "LI: ativa VIS, Fog ou Radar":[
  "LI: activa VIS, Fog o Radar",
  "LI : activez VIS, Fog ou Radar",
  "LI: VIS, Fog oder Radar aktivieren",
  "LI: attiva VIS, Fog o Radar",
  "LI: включите VIS, Fog или радар",
  "LI: увімкніть VIS, Fog або радар",
  "LI：开启 VIS、Fog 或雷达"
 ],
 "LI: dados indisponíveis para":[
  "LI: datos no disponibles para",
  "LI : données indisponibles pour",
  "LI: Daten nicht verfügbar für",
  "LI: dati non disponibili per",
  "LI: данные недоступны для",
  "LI: дані недоступні для",
  "LI：数据不可用，时次为"
 ],
 "Leaflet indisponível":[
  "Leaflet no disponible",
  "Leaflet indisponible",
  "Leaflet nicht verfügbar",
  "Leaflet non disponibile",
  "Leaflet недоступен",
  "Leaflet недоступний",
  "Leaflet 不可用"
 ],
 "Legenda de avisos":[
  "Leyenda de avisos",
  "Légende des vigilances",
  "Warnungslegende",
  "Legenda avvisi",
  "Легенда предупреждений",
  "Легенда попереджень",
  "预警图例"
 ],
 "Legenda do hodógrafo":[
  "Leyenda del hodógrafo",
  "Légende de l’hodographe",
  "Hodographenlegende",
  "Legenda dell'odografo",
  "Легенда годографа",
  "Легенда годографа",
  "风矢端迹图图例"
 ],
 "Legendas":[
  "Leyendas",
  "Légendes",
  "Legenden",
  "Legende",
  "Легенды",
  "Легенди",
  "图例"
 ],
 "Legendas meteorológicas":[
  "Leyendas meteorológicas",
  "Légendes météorologiques",
  "Wetterkartenlegenden",
  "Legende meteorologiche",
  "Метеорологические легенды",
  "Метеорологічні легенди",
  "气象图例"
 ],
 "Limitada pelo cisalhamento":[
  "Limitada por la cizalladura",
  "Limitée par le cisaillement",
  "Durch Windscherung begrenzt",
  "Limitata dallo shear",
  "Ограничено сдвигом ветра",
  "Обмежено зсувом вітру",
  "受风切变限制"
 ],
 "Lisboa":[
  "Lisboa",
  "Lisbonne",
  "Lissabon",
  "Lisbona",
  "Лиссабон",
  "Лісабон",
  "里斯本"
 ],
 "Lisboa / Humberto Delgado":[
  "Lisboa / Humberto Delgado",
  "Lisbonne / Humberto Delgado",
  "Lissabon / Humberto Delgado",
  "Lisbona / Humberto Delgado",
  "Лиссабон / Умберту Делгаду",
  "Лісабон / Умберту Делгаду",
  "里斯本 / 温贝托·德尔加多"
 ],
 "Lisboa / Portela":[
  "Lisboa / Portela",
  "Lisbonne / Portela",
  "Lissabon / Portela",
  "Lisbona / Portela",
  "Лиссабон / Портела",
  "Лісабон / Портела",
  "里斯本 / 波尔特拉"
 ],
 "Lisboa 08579":[
  "Lisboa 08579",
  "Lisbonne 08579",
  "Lissabon 08579",
  "Lisbona 08579",
  "Лиссабон 08579",
  "Лісабон 08579",
  "里斯本 08579"
 ],
 "Lisboa 12 UTC":[
  "Lisboa 12 UTC",
  "Lisbonne 12 UTC",
  "Lissabon 12 UTC",
  "Lisbona 12 UTC",
  "Лиссабон 12 UTC",
  "Лісабон 12 UTC",
  "里斯本 12 UTC"
 ],
 "Lisboa e Vale do Tejo":[
  "Lisboa y Valle del Tajo",
  "Lisbonne et vallée du Tage",
  "Lissabon und Tejotal",
  "Lisbona e valle del Tago",
  "Лиссабон и долина Тежу",
  "Лісабон і долина Тежу",
  "里斯本及塔霍河谷"
 ],
 "Localidade":[
  "Localidad",
  "Localité",
  "Ort",
  "Località",
  "Местоположение",
  "Місцевість",
  "地点"
 ],
 "A minha localização":[
  "Mi ubicación",
  "Ma position",
  "Mein Standort",
  "La mia posizione",
  "Моё местоположение",
  "Моє місцезнаходження",
  "我的位置"
 ],
 "Outras localidades":[
  "Otras localidades",
  "Autres localités",
  "Weitere Orte",
  "Altre località",
  "Другие места",
  "Інші місцевості",
  "其他地点"
 ],
 "Selecionar":[
  "Seleccionar",
  "Sélectionner",
  "Auswählen",
  "Seleziona",
  "Выбрать",
  "Вибрати",
  "选择"
 ],
 "A localizar…":[
  "Localizando…",
  "Localisation en cours…",
  "Standort wird ermittelt…",
  "Localizzazione…",
  "Определение местоположения…",
  "Визначення місцеположення…",
  "正在定位…"
 ],
 "Localização atual":[
  "Ubicación actual",
  "Position actuelle",
  "Aktueller Standort",
  "Posizione attuale",
  "Текущее местоположение",
  "Поточне місцезнаходження",
  "当前位置"
 ],
 "Localização indisponível":[
  "Ubicación no disponible",
  "Position indisponible",
  "Standort nicht verfügbar",
  "Posizione non disponibile",
  "Местоположение недоступно",
  "Місцезнаходження недоступне",
  "位置不可用"
 ],
 "Localização não autorizada":[
  "Ubicación no autorizada",
  "Localisation non autorisée",
  "Standortfreigabe nicht erteilt",
  "Localizzazione non autorizzata",
  "Нет разрешения на местоположение",
  "Доступ до місцезнаходження не дозволено",
  "未授权定位"
 ],
 "Fora da Área A":[
  "Fuera del Área A",
  "Hors zone A",
  "Außerhalb des Gebiets A",
  "Fuori dall'Area A",
  "За пределами области A",
  "Поза зоною A",
  "位于 A 区之外"
 ],
 "Localizar no mapa":[
  "Localizar en el mapa",
  "Localiser sur la carte",
  "Auf der Karte orten",
  "Localizza sulla mappa",
  "Найти на карте",
  "Знайти на карті",
  "在地图上定位"
 ],
 "Localização por confirmar":[
  "Ubicación por confirmar",
  "Position à confirmer",
  "Standort noch nicht bestätigt",
  "Posizione da confermare",
  "Местоположение не подтверждено",
  "Місцезнаходження потребує підтвердження",
  "位置待确认"
 ],
 "Log10 do fluxo de raios X (W/m²)":[
  "Log10 del flujo de rayos X (W/m²)",
  "Log10 du flux de rayons X (W/m²)",
  "Log10 des Röntgenstrahlungsflusses (W/m²)",
  "Log10 del flusso di raggi X (W/m²)",
  "Log10 потока рентгеновского излучения (W/m²)",
  "Log10 потоку рентгенівського випромінювання (W/m²)",
  "X 射线通量的 Log10 (W/m²)"
 ],
 "Log10 fluxo integral ≥10 MeV (pfu)":[
  "Log10 del flujo integral ≥10 MeV (pfu)",
  "Log10 du flux intégral ≥10 MeV (pfu)",
  "Log10 des Integralflusses ≥10 MeV (pfu)",
  "Log10 flusso integrale ≥10 MeV (pfu)",
  "Log10 интегрального потока ≥10 MeV (pfu)",
  "Log10 інтегрального потоку ≥10 MeV (pfu)",
  "积分通量 Log10 ≥10 MeV (pfu)"
 ],
 "Log10 fluxo integral ≥2 MeV":[
  "Log10 del flujo integral ≥2 MeV",
  "Log10 du flux intégral ≥2 MeV",
  "Log10 des Integralflusses ≥2 MeV",
  "Log10 flusso integrale ≥2 MeV",
  "Log10 интегрального потока ≥2 MeV",
  "Log10 інтегрального потоку ≥2 MeV",
  "积分通量 Log10 ≥2 MeV"
 ],
 "Logótipo MeteoFox":[
  "Logotipo MeteoFox",
  "Logo MeteoFox",
  "MeteoFox-Logo",
  "Logo MeteoFox",
  "Логотип MeteoFox",
  "Логотип MeteoFox",
  "MeteoFox 标志"
 ],
 "METAR consultados":[
  "METAR consultados",
  "METAR consultés",
  "Abgerufene METAR",
  "METAR consultati",
  "Запрошенные METAR",
  "Переглянуті METAR",
  "已查询 METAR"
 ],
 "METAR indisponível":[
  "METAR no disponible",
  "METAR indisponible",
  "METAR nicht verfügbar",
  "METAR non disponibile",
  "METAR недоступен",
  "METAR недоступний",
  "METAR 不可用"
 ],
 "METAR original":[
  "METAR original",
  "METAR original",
  "Original-METAR",
  "METAR originale",
  "Оригинальный METAR",
  "Оригінальний METAR",
  "原始 METAR"
 ],
 "METAR recente indisponível":[
  "METAR reciente no disponible",
  "METAR récent indisponible",
  "Aktuelles METAR nicht verfügbar",
  "METAR recente non disponibile",
  "Недавний METAR недоступен",
  "Недавній METAR недоступний",
  "近期 METAR 不可用"
 ],
 "METAR/SPECI OGIMET · TAF NOAA, recolhidos pelo MeteoFox":[
  "METAR/SPECI OGIMET · TAF NOAA, recopilados por MeteoFox",
  "METAR/SPECI OGIMET · TAF NOAA, recueillis par MeteoFox",
  "METAR/SPECI OGIMET · TAF NOAA, von MeteoFox gesammelt",
  "METAR/SPECI OGIMET · TAF NOAA, raccolti da MeteoFox",
  "METAR/SPECI OGIMET · TAF NOAA, полученные MeteoFox",
  "METAR/SPECI OGIMET · TAF NOAA, зібрані MeteoFox",
  "METAR/SPECI OGIMET · TAF NOAA，由 MeteoFox 收集"
 ],
 "MILITARY COLOUR CODE":[
  "MILITARY COLOUR CODE",
  "MILITARY COLOUR CODE",
  "MILITARY COLOUR CODE",
  "MILITARY COLOUR CODE",
  "ВОЕННАЯ ЦВЕТОВАЯ ШКАЛА",
  "MILITARY COLOUR CODE",
  "MILITARY COLOUR CODE（军用颜色代码）"
 ],
 "MODELO PRINCIPAL":[
  "MODELO PRINCIPAL",
  "MODÈLE PRINCIPAL",
  "HAUPTMODELL",
  "MODELLO PRINCIPALE",
  "ОСНОВНАЯ МОДЕЛЬ",
  "ОСНОВНА МОДЕЛЬ",
  "主要模式"
 ],
 "MODELO PRINCIPAL · ECMWF IFS · Dados de previsão.":[
  "MODELO PRINCIPAL · ECMWF IFS · Datos de previsión.",
  "MODÈLE PRINCIPAL · ECMWF IFS · Données de prévision.",
  "HAUPTMODELL · ECMWF IFS · Vorhersagedaten.",
  "MODELLO PRINCIPALE · ECMWF IFS · Dati previsionali.",
  "ОСНОВНАЯ МОДЕЛЬ · ECMWF IFS · прогнозные данные.",
  "ОСНОВНА МОДЕЛЬ · ECMWF IFS · Дані прогнозу.",
  "主要模式 · ECMWF IFS · 预报数据。"
 ],
 "MTG Lightning Imager · atividade elétrica observada":[
  "MTG Lightning Imager · actividad eléctrica observada",
  "MTG Lightning Imager · activité électrique observée",
  "MTG Lightning Imager · beobachtete elektrische Aktivität",
  "MTG Lightning Imager · attività elettrica osservata",
  "MTG Lightning Imager · наблюдаемая электрическая активность",
  "MTG Lightning Imager · спостережена електрична активність",
  "MTG Lightning Imager · 观测闪电活动"
 ],
 "Madeira":[
  "Madeira",
  "Madère",
  "Madeira",
  "Madeira",
  "Мадейра",
  "Мадейра",
  "马德拉"
 ],
 "Madeira ·":[
  "Madeira ·",
  "Madère ·",
  "Madeira ·",
  "Madeira ·",
  "Мадейра ·",
  "Мадейра ·",
  "马德拉 ·"
 ],
 "Mais informações":[
  "Más información",
  "Plus d’informations",
  "Weitere Informationen",
  "Ulteriori informazioni",
  "Дополнительная информация",
  "Докладніше",
  "更多信息"
 ],
 "Manifesto HTTP":[
  "Manifiesto HTTP",
  "Manifeste HTTP",
  "Manifest HTTP",
  "Manifesto HTTP",
  "Манифест HTTP",
  "Маніфест HTTP",
  "HTTP 清单"
 ],
 "Manifesto de cartas inválido":[
  "Manifiesto de mapas no válido",
  "Manifeste des cartes invalide",
  "Ungültiges Kartenmanifest",
  "Manifesto delle carte non valido",
  "Неверный манифест карт",
  "Недійсний маніфест карт",
  "图表清单无效"
 ],
 "Manifesto de horários desatualizado":[
  "Manifiesto de horarios desactualizado",
  "Manifeste des horaires obsolète",
  "Zeitmanifest veraltet",
  "Manifesto degli orari non aggiornato",
  "Устаревший манифест времени",
  "Застарілий маніфест часу",
  "时次清单已过期"
 ],
 "Manifesto indisponível":[
  "Manifiesto no disponible",
  "Manifeste indisponible",
  "Manifest nicht verfügbar",
  "Manifesto non disponibile",
  "Манифест недоступен",
  "Маніфест недоступний",
  "清单不可用"
 ],
 "Mapa D-RAP":[
  "Mapa D-RAP",
  "Carte D-RAP",
  "D-RAP-Karte",
  "Mappa D-RAP",
  "Карта D-RAP",
  "Карта D-RAP",
  "D-RAP 地图"
 ],
 "Mapa D-RAP · absorção HF":[
  "Mapa D-RAP · absorción HF",
  "Carte D-RAP · absorption HF",
  "D-RAP-Karte · HF-Absorption",
  "Mappa D-RAP · assorbimento HF",
  "Карта D-RAP · поглощение КВ",
  "Карта D-RAP · поглинання HF",
  "D-RAP 地图 · HF 吸收"
 ],
 "Mapa ECMWF de precipitação em 3 horas":[
  "Mapa ECMWF de precipitación en 3 horas",
  "Carte ECMWF des précipitations en 3 heures",
  "ECMWF-Karte des 3-Stunden-Niederschlags",
  "Mappa ECMWF delle precipitazioni in 3 ore",
  "Карта осадков ECMWF за 3 часа",
  "Карта опадів ECMWF за 3 години",
  "ECMWF 3 小时降水地图"
 ],
 "Mapa ECMWF de rajadas":[
  "Mapa ECMWF de rachas",
  "Carte ECMWF des rafales",
  "ECMWF-Böenkarte",
  "Mappa ECMWF delle raffiche",
  "Карта порывов ветра ECMWF",
  "Карта поривів ECMWF",
  "ECMWF 阵风地图"
 ],
 "Mapa NOAA OVATION de probabilidade de aurora":[
  "Mapa NOAA OVATION de probabilidad de aurora",
  "Carte NOAA OVATION de probabilité d’aurore",
  "NOAA-OVATION-Karte der Polarlichtwahrscheinlichkeit",
  "Mappa NOAA OVATION di probabilità di aurora",
  "Карта вероятности полярного сияния NOAA OVATION",
  "Карта ймовірності полярного сяйва NOAA OVATION",
  "NOAA OVATION 极光概率地图"
 ],
 "Mapa de aurora":[
  "Mapa de aurora",
  "Carte des aurores",
  "Polarlichtkarte",
  "Mappa delle aurore",
  "Карта полярного сияния",
  "Карта полярного сяйва",
  "极光地图"
 ],
 "Mapa de aurora · hemisfério norte":[
  "Mapa de aurora · hemisferio norte",
  "Carte des aurores · hémisphère nord",
  "Polarlichtkarte · Nordhalbkugel",
  "Mappa delle aurore · emisfero nord",
  "Карта полярного сияния · северное полушарие",
  "Карта полярного сяйва · північна півкуля",
  "极光地图 · 北半球"
 ],
 "Mapa de categorias meteorológicas dos aeródromos":[
  "Mapa de categorías meteorológicas de los aeródromos",
  "Carte des catégories météorologiques des aérodromes",
  "Karte der Flugplatz-Wetterkategorien",
  "Mappa delle categorie meteorologiche degli aerodromi",
  "Карта метеорологических категорий аэродромов",
  "Карта метеорологічних категорій аеродромів",
  "机场气象类别地图"
 ],
 "Mapa de estações SYNOP e acumulados de precipitação":[
  "Mapa de estaciones SYNOP y acumulados de precipitación",
  "Carte des stations SYNOP et des cumuls de précipitations",
  "Karte der SYNOP-Stationen und Niederschlagssummen",
  "Mappa delle stazioni SYNOP e degli accumuli di precipitazione",
  "Карта станций SYNOP и сумм осадков",
  "Карта станцій SYNOP і сум опадів",
  "SYNOP 站点及累积降水地图"
 ],
 "Mapa de relevo original":[
  "Mapa de relieve original",
  "Carte du relief originale",
  "Ursprüngliche Reliefkarte",
  "Mappa del rilievo originale",
  "Исходная карта рельефа",
  "Оригінальна карта рельєфу",
  "原始地形地图"
 ],
 "Mapa físico mundial Natural Earth II":[
  "Mapa físico mundial Natural Earth II",
  "Carte physique mondiale Natural Earth II",
  "Physische Weltkarte Natural Earth II",
  "Carta fisica mondiale Natural Earth II",
  "Физическая карта мира Natural Earth II",
  "Фізична карта світу Natural Earth II",
  "Natural Earth II 全球自然地理地图"
 ],
 "Mapa global NOAA D-RAP de absorção ionosférica":[
  "Mapa global NOAA D-RAP de absorción ionosférica",
  "Carte mondiale NOAA D-RAP d’absorption ionosphérique",
  "Globale NOAA-D-RAP-Karte der ionosphärischen Absorption",
  "Mappa globale NOAA D-RAP dell'assorbimento ionosferico",
  "Глобальная карта ионосферного поглощения NOAA D-RAP",
  "Глобальна карта іоносферного поглинання NOAA D-RAP",
  "NOAA D-RAP 全球电离层吸收地图"
 ],
 "Mapa interativo de aeródromos e imagens de satélite":[
  "Mapa interactivo de aeródromos e imágenes de satélite",
  "Carte interactive des aérodromes et des images satellite",
  "Interaktive Karte der Flugplätze und Satellitenbilder",
  "Mappa interattiva degli aerodromi e delle immagini satellitari",
  "Интерактивная карта аэродромов и спутниковые снимки",
  "Інтерактивна карта аеродромів і супутникових зображень",
  "机场和卫星图像交互地图"
 ],
 "Mapa meteorológico":[
  "Mapa meteorológico",
  "Carte météorologique",
  "Wetterkarte",
  "Mappa meteorologica",
  "Метеорологическая карта",
  "Метеокарта",
  "气象地图"
 ],
 "Mapa meteorológico de aeródromos":[
  "Mapa meteorológico de aeródromos",
  "Carte météorologique des aérodromes",
  "Flugplatz-Wetterkarte",
  "Mappa meteorologica degli aerodromi",
  "Метеорологическая карта аэродромов",
  "Метеокарта аеродромів",
  "机场气象地图"
 ],
 "Mapa: seleciona Portugal e Ilhas ou outra região":[
  "Mapa: selecciona Portugal e islas u otra región",
  "Carte : sélectionnez Portugal et îles ou une autre région",
  "Karte: Portugal und Inseln oder eine andere Region auswählen",
  "Mappa: seleziona Portogallo e isole o un'altra regione",
  "Карта: выберите Португалию и острова или другой регион",
  "Карта: виберіть Португалію та острови або інший регіон",
  "地图：选择葡萄牙和岛屿或其他区域"
 ],
 "Mapas":[
  "Mapas",
  "Cartes",
  "Karten",
  "Mappe",
  "Карты",
  "Карти",
  "地图"
 ],
 "Mapzen / Tilezen e fornecedores de dados":[
  "Mapzen / Tilezen y proveedores de datos",
  "Mapzen / Tilezen et fournisseurs de données",
  "Mapzen / Tilezen und Datenanbieter",
  "Mapzen / Tilezen e fornitori di dati",
  "Mapzen / Tilezen и поставщики данных",
  "Mapzen / Tilezen та постачальники даних",
  "Mapzen / Tilezen 及数据提供商"
 ],
 "Mensagem NOAA SWPC":[
  "Mensaje NOAA SWPC",
  "Message NOAA SWPC",
  "NOAA SWPC-Nachricht",
  "Messaggio NOAA SWPC",
  "Сообщение NOAA SWPC",
  "Повідомлення NOAA SWPC",
  "NOAA SWPC 消息"
 ],
 "Mensagem indisponível":[
  "Mensaje no disponible",
  "Message indisponible",
  "Nachricht nicht verfügbar",
  "Messaggio non disponibile",
  "Сообщение недоступно",
  "Повідомлення недоступне",
  "消息不可用"
 ],
 "MetPy / ECMWF":[
  "MetPy / ECMWF",
  "MetPy / ECMWF",
  "MetPy / ECMWF",
  "MetPy / ECMWF",
  "MetPy / ECMWF",
  "MetPy / ECMWF",
  "MetPy / ECMWF"
 ],
 "MeteoFox · Avisos":[
  "MeteoFox · Avisos",
  "MeteoFox · Vigilances",
  "MeteoFox · Warnungen",
  "MeteoFox · Avvisi",
  "MeteoFox · Предупреждения",
  "MeteoFox · Попередження",
  "MeteoFox · 预警"
 ],
 "MeteoFox · Ferramenta de apoio à análise meteorológica":[
  "MeteoFox · Herramienta de apoyo al análisis meteorológico",
  "MeteoFox · Outil d’aide à l’analyse météorologique",
  "MeteoFox · Werkzeug zur meteorologischen Analyse",
  "MeteoFox · Strumento di supporto all'analisi meteorologica",
  "MeteoFox · инструмент поддержки метеорологического анализа",
  "MeteoFox · Інструмент підтримки метеорологічного аналізу",
  "MeteoFox · 气象分析辅助工具"
 ],
 "MeteoFox · Space Weather · Dados: NOAA SWPC · Referências: ICAO / ESA · Horas em UTC":[
  "MeteoFox · Space Weather · Datos: NOAA SWPC · Referencias: ICAO / ESA · Horas en UTC",
  "MeteoFox · Météorologie de l’espace · Données : NOAA SWPC · Références : ICAO / ESA · Heures UTC",
  "MeteoFox · Weltraumwetter · Daten: NOAA SWPC · Referenzen: ICAO / ESA · Zeiten in UTC",
  "MeteoFox · Space Weather · Dati: NOAA SWPC · Riferimenti: ICAO / ESA · Orari in UTC",
  "MeteoFox · космическая погода · данные: NOAA SWPC · источники: ICAO / ESA · время UTC",
  "MeteoFox · Космічна погода · Дані: NOAA SWPC · Джерела: ICAO / ESA · Час UTC",
  "MeteoFox · Space Weather（空间天气） · 数据：NOAA SWPC · 参考：ICAO / ESA · 时间为 UTC"
 ],
 "MeteoFox — Centro de Análise Meteorológica":[
  "MeteoFox — Centro de Análisis Meteorológico",
  "MeteoFox — Centre d’analyse météorologique",
  "MeteoFox — Meteorologisches Analysezentrum",
  "MeteoFox — Centro di Analisi Meteorologica",
  "MeteoFox — Центр метеорологического анализа",
  "MeteoFox — Центр метеорологічного аналізу",
  "MeteoFox — 气象分析中心"
 ],
 "MeteoFox — Centro de Análise Meteorológica | Portugal":[
  "MeteoFox — Centro de Análisis Meteorológico | Portugal",
  "MeteoFox — Centre d’analyse météorologique | Portugal",
  "MeteoFox — Meteorologisches Analysezentrum | Portugal",
  "MeteoFox — Centro di Analisi Meteorologica | Portogallo",
  "MeteoFox — Центр метеорологического анализа | Португалия",
  "MeteoFox — Центр метеорологічного аналізу | Португалія",
  "MeteoFox — 气象分析中心 | 葡萄牙"
 ],
 "MeteoFox — Mapa Meteorológico Interativo":[
  "MeteoFox — Mapa Meteorológico Interactivo",
  "MeteoFox — Carte météorologique interactive",
  "MeteoFox — Interaktive Wetterkarte",
  "MeteoFox — Mappa Meteorologica Interattiva",
  "MeteoFox — Интерактивная метеорологическая карта",
  "MeteoFox — Інтерактивна метеокарта",
  "MeteoFox — 交互式气象地图"
 ],
 "MeteoFox — Sondagens Skew-T ECMWF":[
  "MeteoFox — Sondeos Skew-T ECMWF",
  "MeteoFox — Sondages Skew-T ECMWF",
  "MeteoFox — ECMWF-Skew-T-Sondierungen",
  "MeteoFox — Sondaggi Skew-T ECMWF",
  "MeteoFox — прогнозные зондирования Skew-T ECMWF",
  "MeteoFox — Зондування Skew-T ECMWF",
  "MeteoFox — ECMWF Skew-T 探空"
 ],
 "MeteoFox: consulta direta indisponível":[
  "MeteoFox: consulta directa no disponible",
  "MeteoFox : consultation directe indisponible",
  "MeteoFox: direkte Abfrage nicht verfügbar",
  "MeteoFox: consultazione diretta non disponibile",
  "MeteoFox: прямой запрос недоступен",
  "MeteoFox: прямий запит недоступний",
  "MeteoFox：直接查询不可用"
 ],
 "MeteoFox: contornos de países indisponíveis:":[
  "MeteoFox: contornos de países no disponibles:",
  "MeteoFox : contours des pays indisponibles :",
  "MeteoFox: Ländergrenzen nicht verfügbar:",
  "MeteoFox: confini dei paesi non disponibili:",
  "MeteoFox: контуры стран недоступны:",
  "MeteoFox: контури країн недоступні:",
  "MeteoFox：国家边界不可用："
 ],
 "MeteoFox: falha ao iniciar radar:":[
  "MeteoFox: error al iniciar radar:",
  "MeteoFox : échec du démarrage du radar :",
  "MeteoFox: Radar konnte nicht gestartet werden:",
  "MeteoFox: avvio radar non riuscito:",
  "MeteoFox: ошибка запуска радара:",
  "MeteoFox: помилка запуску радара:",
  "MeteoFox：雷达启动失败："
 ],
 "MeteoFox: falha ao iniciar satélite:":[
  "MeteoFox: error al iniciar satélite:",
  "MeteoFox : échec du démarrage du satellite :",
  "MeteoFox: Satellit konnte nicht gestartet werden:",
  "MeteoFox: avvio satellite non riuscito:",
  "MeteoFox: ошибка запуска спутникового слоя:",
  "MeteoFox: помилка запуску супутника:",
  "MeteoFox：卫星启动失败："
 ],
 "Meteograma":[
  "Meteograma",
  "Météogramme",
  "Meteogramm",
  "Meteogramma",
  "Метеограмма",
  "Метеограма",
  "气象图"
 ],
 "Meteograma ampliado da localidade selecionada":[
  "Meteograma ampliado de la localidad seleccionada",
  "Météogramme agrandi de la localité sélectionnée",
  "Vergrößertes Meteogramm des gewählten Ortes",
  "Meteogramma ingrandito della località selezionata",
  "Увеличенная метеограмма выбранного места",
  "Збільшена метеограма вибраної місцевості",
  "所选地点的放大气象图"
 ],
 "Meteograma ampliado de Lisboa com nebulosidade, precipitação, temperatura, direção do vento, vento médio e rajadas":[
  "Meteograma ampliado de Lisboa con nubosidad, precipitación, temperatura, dirección del viento, viento medio y rachas",
  "Météogramme agrandi de Lisbonne avec nébulosité, précipitations, température, direction du vent, vent moyen et rafales",
  "Vergrößertes Meteogramm für Lissabon mit Bewölkung, Niederschlag, Temperatur, Windrichtung, mittlerem Wind und Böen",
  "Meteogramma ingrandito di Lisbona con nuvolosità, precipitazione, temperatura, direzione del vento, vento medio e raffiche",
  "Увеличенная метеограмма Лиссабона с облачностью, осадками, температурой, направлением ветра, средним ветром и порывами",
  "Збільшена метеограма Лісабона з хмарністю, опадами, температурою, напрямком і середньою швидкістю вітру та поривами",
  "里斯本放大气象图，包含云量、降水、气温、风向、平均风和阵风"
 ],
 "Meteograma indisponível:":[
  "Meteograma no disponible:",
  "Météogramme indisponible :",
  "Meteogramm nicht verfügbar:",
  "Meteogramma non disponibile:",
  "Метеограмма недоступна:",
  "Метеограма недоступна:",
  "气象图不可用："
 ],
 "Meteograma ·":[
  "Meteograma ·",
  "Météogramme ·",
  "Meteogramm ·",
  "Meteogramma ·",
  "Метеограмма ·",
  "Метеограма ·",
  "气象图 ·"
 ],
 "Meteograma · Lisboa":[
  "Meteograma · Lisboa",
  "Météogramme · Lisbonne",
  "Meteogramm · Lissabon",
  "Meteogramma · Lisbona",
  "Метеограмма · Лиссабон",
  "Метеограма · Лісабон",
  "气象图 · 里斯本"
 ],
 "Meteosat sem horários recentes confirmados. A imagem fica oculta para não apresentar uma hora errada.":[
  "Meteosat sin horarios recientes confirmados. La imagen se oculta para no mostrar una hora incorrecta.",
  "Meteosat sans horaires récents confirmés. L’image est masquée pour éviter d’afficher une heure erronée.",
  "Meteosat ohne aktuelle bestätigte Zeiten. Das Bild bleibt ausgeblendet, um keine falsche Zeit anzuzeigen.",
  "Meteosat senza orari recenti confermati. L'immagine resta nascosta per non mostrare un'ora errata.",
  "У Meteosat нет подтверждённого недавнего времени. Снимок скрыт, чтобы не отображать неверное время.",
  "Meteosat без підтверджених останніх часових відміток. Зображення приховано, щоб не показувати неправильний час.",
  "Meteosat 无近期确认时次。隐藏图像以避免显示错误时刻。"
 ],
 "Modelo":[
  "Modelo",
  "Modèle",
  "Modell",
  "Modello",
  "Модель",
  "Модель",
  "模式"
 ],
 "Moderada":[
  "Moderada",
  "Modérée",
  "Mäßig",
  "Moderata",
  "Умеренная",
  "Помірна",
  "中等"
 ],
 "Modo de satélite":[
  "Modo de satélite",
  "Mode satellite",
  "Satellitenmodus",
  "Modalità satellite",
  "Спутниковый режим",
  "Режим супутника",
  "卫星模式"
 ],
 "Modo visual IPMA: a previsão ECMWF está arquivada, mas a observação deve ser selecionada no IPMA para a mesma data e 12 UTC. Sem dados brutos não há verificação numérica automática.":[
  "Modo visual IPMA: la previsión ECMWF está archivada, pero la observación debe seleccionarse en IPMA para la misma fecha y 12 UTC. Sin datos brutos no hay verificación numérica automática.",
  "Mode visuel IPMA : la prévision ECMWF est archivée, mais l’observation doit être sélectionnée auprès de l’IPMA pour la même date à 12 UTC. Sans données brutes, aucune vérification numérique automatique.",
  "Visueller IPMA-Modus: Die ECMWF-Vorhersage ist archiviert, die Beobachtung muss jedoch bei IPMA für dasselbe Datum und 12 UTC ausgewählt werden. Ohne Rohdaten gibt es keine automatische numerische Verifikation.",
  "Modalità visiva IPMA: la previsione ECMWF è archiviata, ma l'osservazione deve essere selezionata nell'IPMA per la stessa data e 12 UTC. Senza dati grezzi non è possibile una verifica numerica automatica.",
  "Визуальный режим IPMA: прогноз ECMWF сохранён в архиве, но наблюдение нужно выбрать в IPMA на те же дату и 12 UTC. Без исходных данных нет автоматической численной проверки.",
  "Візуальний режим IPMA: прогноз ECMWF заархівовано, але спостереження потрібно вибрати в IPMA на ту саму дату й 12 UTC. Без первинних даних автоматична чисельна перевірка неможлива.",
  "IPMA 可视化模式：ECMWF 预报已存档，但必须在 IPMA 中选择相同日期及 12 UTC 的观测。无原始数据时无法进行自动数值验证。"
 ],
 "Monitorização do ambiente de carregamento de satélites":[
  "Monitorización del entorno de carga eléctrica de satélites",
  "Surveillance de l’environnement de charge électrique des satellites",
  "Überwachung der Umgebung für Satellitenaufladung",
  "Monitoraggio dell'ambiente di carica dei satelliti",
  "Мониторинг электризации спутников",
  "Моніторинг середовища електризації супутників",
  "卫星充电环境监测"
 ],
 "Monitorização solar e geomagnética":[
  "Monitorización solar y geomagnética",
  "Surveillance solaire et géomagnétique",
  "Solare und geomagnetische Überwachung",
  "Monitoraggio solare e geomagnetico",
  "Солнечный и геомагнитный мониторинг",
  "Сонячний та геомагнітний моніторинг",
  "太阳及地磁监测"
 ],
 "Monitorização solar e geomagnética · NOAA SWPC · Horas UTC":[
  "Monitorización solar y geomagnética · NOAA SWPC · Horas UTC",
  "Surveillance solaire et géomagnétique · NOAA SWPC · Heures UTC",
  "Solare und geomagnetische Überwachung · NOAA SWPC · UTC-Zeiten",
  "Monitoraggio solare e geomagnetico · NOAA SWPC · Orari UTC",
  "Солнечный и геомагнитный мониторинг · NOAA SWPC · время UTC",
  "Сонячний та геомагнітний моніторинг · NOAA SWPC · час UTC",
  "太阳及地磁监测 · NOAA SWPC · UTC 时次"
 ],
 "Monitorização solar e geomagnética · Produtos para aviação e operações com satélites":[
  "Monitorización solar y geomagnética · Productos para aviación y operaciones con satélites",
  "Surveillance solaire et géomagnétique · Produits pour l’aviation et les opérations satellitaires",
  "Solare und geomagnetische Überwachung · Produkte für die Luftfahrt und den Satellitenbetrieb",
  "Monitoraggio solare e geomagnetico · Prodotti per aviazione e operazioni satellitari",
  "Солнечный и геомагнитный мониторинг · продукты для авиации и спутниковых операций",
  "Сонячний та геомагнітний моніторинг · Продукти для авіації та супутникових операцій",
  "太阳及地磁监测 · 航空及卫星运行产品"
 ],
 "Mosaico de relevo indisponível":[
  "Mosaico de relieve no disponible",
  "Mosaïque de relief indisponible",
  "Reliefmosaik nicht verfügbar",
  "Mosaico del rilievo non disponibile",
  "Мозаика рельефа недоступна",
  "Мозаїка рельєфу недоступна",
  "地形拼接图不可用"
 ],
 "Mostrar fundos do mapa":[
  "Mostrar fondos del mapa",
  "Afficher les fonds de carte",
  "Kartenhintergründe anzeigen",
  "Mostra sfondi della mappa",
  "Показать подложки карты",
  "Показати фонові карти",
  "显示地图底图"
 ],
 "Mostrar ou ocultar boletins aeronáuticos":[
  "Mostrar u ocultar boletines aeronáuticos",
  "Afficher ou masquer les bulletins aéronautiques",
  "Luftfahrtwettermeldungen ein- oder ausblenden",
  "Mostra o nascondi bollettini aeronautici",
  "Показать или скрыть авиационные бюллетени",
  "Показати або приховати авіаційні бюлетені",
  "显示或隐藏航空气象报文"
 ],
 "Mostrar ou ocultar opções de opacidade":[
  "Mostrar u ocultar opciones de opacidad",
  "Afficher ou masquer les options d’opacité",
  "Deckkrafteinstellungen ein- oder ausblenden",
  "Mostra o nascondi opzioni di opacità",
  "Показать или скрыть параметры непрозрачности",
  "Показати або приховати параметри непрозорості",
  "显示或隐藏透明度选项"
 ],
 "Muito baixa":[
  "Muy baja",
  "Très faible",
  "Sehr niedrig",
  "Molto bassa",
  "Очень низкая",
  "Дуже низька",
  "极低"
 ],
 "Muito elevada":[
  "Muy elevada",
  "Très élevée",
  "Sehr hoch",
  "Molto elevata",
  "Очень высокая",
  "Дуже висока",
  "极高"
 ],
 "Muito reduzida":[
  "Muy reducida",
  "Très réduite",
  "Sehr gering",
  "Molto ridotta",
  "Сильно сниженная",
  "Дуже обмежена",
  "极弱"
 ],
 "Mundo":[
  "Mundo",
  "Monde",
  "Welt",
  "Mondo",
  "Мир",
  "Світ",
  "全球"
 ],
 "Mundo · ICAO":[
  "Mundo · ICAO",
  "Monde · ICAO",
  "Welt · ICAO",
  "Mondo · ICAO",
  "Мир · ICAO",
  "Світ · ICAO",
  "全球 · ICAO"
 ],
 "Médias":[
  "Medias",
  "Moyennes",
  "Mittlere",
  "Medie",
  "Средние",
  "Середні",
  "中云"
 ],
 "Médias + altas":[
  "Medias + altas",
  "Moyennes + hautes",
  "Mittlere + hohe",
  "Medie + alte",
  "Средние + высокие",
  "Середні + максимуми",
  "中云 + 高云"
 ],
 "NIL recebido:":[
  "NIL recibido:",
  "NIL reçu :",
  "NIL empfangen:",
  "NIL ricevuto:",
  "Получено NIL:",
  "Отримано NIL:",
  "已收到 NIL："
 ],
 "NOAA SWPC · índice planetário":[
  "NOAA SWPC · índice planetario",
  "NOAA SWPC · indice planétaire",
  "NOAA SWPC · planetarer Index",
  "NOAA SWPC · indice planetario",
  "NOAA SWPC · планетарный индекс",
  "NOAA SWPC · планетарний індекс",
  "NOAA SWPC · 行星指数"
 ],
 "Nas regiões insulares são apresentados os postos SYNOP identificados por código WMO; a cobertura pode ser incompleta, mesmo que existam aeródromos adicionais. Valores observados descodificados de SYNOP. — significa período não comunicado, não 0 mm. «Traços» significa precipitação inferior a 0,1 mm. A hora de cada acumulado pode diferir da última observação. Códigos e nomes de estação fornecidos pelo utilizador; algumas correspondências carecem de validação.":[
  "En las regiones insulares se muestran las estaciones SYNOP identificadas por código WMO; la cobertura puede ser incompleta, aunque existan aeródromos adicionales. Valores observados descodificados de SYNOP. — significa periodo no notificado, no 0 mm. «Trazas» significa precipitación inferior a 0,1 mm. La hora de cada acumulado puede diferir de la última observación. Códigos y nombres de estación aportados por el usuario; algunas correspondencias requieren validación.",
  "Dans les régions insulaires, les stations SYNOP identifiées par leur code WMO sont affichées ; la couverture peut être incomplète même si d’autres aérodromes existent. Valeurs observées décodées de SYNOP. — signifie période non communiquée, et non 0 mm. « Traces » signifie précipitations inférieures à 0,1 mm. L’heure de chaque cumul peut différer de la dernière observation. Codes et noms de stations fournis par l’utilisateur ; certaines correspondances restent à valider.",
  "In den Inselregionen werden die durch WMO-Codes identifizierten SYNOP-Stationen angezeigt; die Abdeckung kann auch bei weiteren Flugplätzen unvollständig sein. Beobachtungswerte sind aus SYNOP dekodiert. — bedeutet nicht gemeldeter Zeitraum, nicht 0 mm. „Spuren“ bedeutet Niederschlag unter 0,1 mm. Die Zeit der jeweiligen Summe kann von der letzten Beobachtung abweichen. Stationscodes und -namen wurden vom Nutzer bereitgestellt; einige Zuordnungen müssen noch validiert werden.",
  "Nelle regioni insulari vengono mostrate le stazioni SYNOP identificate dal codice WMO; la copertura può essere incompleta, anche se esistono altri aerodromi. Valori osservati decodificati da SYNOP. — significa periodo non comunicato, non 0 mm. «Tracce» indica precipitazione inferiore a 0,1 mm. L'orario di ciascun accumulo può differire dall'ultima osservazione. Codici e nomi delle stazioni forniti dall'utente; alcune corrispondenze necessitano di convalida.",
  "В островных регионах отображаются станции SYNOP по коду WMO; покрытие может быть неполным, даже если имеются дополнительные аэродромы. Наблюдаемые значения декодированы из SYNOP. «—» означает непереданный период, а не 0 мм. «Следы» означают осадки менее 0,1 мм. Время каждой суммы осадков может отличаться от времени последнего наблюдения. Коды и названия станций предоставлены пользователем; некоторые соответствия требуют проверки.",
  "В острівних регіонах відображаються станції SYNOP, визначені за кодом WMO; покриття може бути неповним навіть за наявності додаткових аеродромів. Значення спостережень декодовані з SYNOP. — означає неповідомлений період, а не 0 mm. «Сліди» означає опади менше 0,1 mm. Час кожної суми може відрізнятися від останнього спостереження. Коди й назви станцій надані користувачем; деякі відповідності потребують перевірки.",
  "岛屿区域显示以 WMO 代码标识的 SYNOP 站点；即使存在其他机场，覆盖范围也可能不完整。由 SYNOP 解码的观测值。— 表示该时段未报告，而非 0 mm。“微量”表示降水小于 0,1 mm。各累积量时次可能不同于最新观测。站点代码和名称由用户提供；部分对应关系尚需验证。"
 ],
 "Navegação do MeteoFox":[
  "Navegación de MeteoFox",
  "Navigation MeteoFox",
  "MeteoFox-Navigation",
  "Navigazione MeteoFox",
  "Навигация MeteoFox",
  "Навігація MeteoFox",
  "MeteoFox 导航"
 ],
 "Navegação temporal UTC":[
  "Navegación temporal UTC",
  "Navigation temporelle UTC",
  "Zeitnavigation UTC",
  "Navigazione temporale UTC",
  "Навигация по времени UTC",
  "Навігація за часом UTC",
  "UTC 时间导航"
 ],
 "Navegação temporal com painel recolhido":[
  "Navegación temporal con panel contraído",
  "Navigation temporelle avec panneau replié",
  "Zeitnavigation bei eingeklapptem Fenster",
  "Navigazione temporale con pannello compresso",
  "Навигация по времени со свёрнутой панелью",
  "Навігація за часом зі згорнутою панеллю",
  "面板收起时的时间导航"
 ],
 "Navegação temporal. Mantém premido para mover":[
  "Navegación temporal. Mantén pulsado para mover",
  "Navigation temporelle. Maintenez appuyé pour déplacer",
  "Zeitnavigation. Zum Verschieben gedrückt halten",
  "Navigazione temporale. Tieni premuto per spostare",
  "Навигация по времени. Удерживайте для перемещения",
  "Навігація за часом. Утримуйте для переміщення",
  "时间导航。按住即可移动"
 ],
 "Nebulosidade":[
  "Nubosidad",
  "Nébulosité",
  "Bewölkung",
  "Nuvolosità",
  "Облачность",
  "Хмарність",
  "云量"
 ],
 "Nebulosidade RGB":[
  "Nubosidad RGB",
  "Nébulosité RGB",
  "RGB-Bewölkung",
  "Nuvolosità RGB",
  "Облачность RGB",
  "Хмарність RGB",
  "RGB 云量"
 ],
 "Nenhum aeródromo corresponde à pesquisa ou à região selecionada.":[
  "Ningún aeródromo coincide con la búsqueda o región seleccionada.",
  "Aucun aérodrome ne correspond à la recherche ou à la région sélectionnée.",
  "Kein Flugplatz entspricht der Suche oder der gewählten Region.",
  "Nessun aerodromo corrisponde alla ricerca o alla regione selezionata.",
  "Ни один аэродром не соответствует запросу или выбранному региону.",
  "Жоден аеродром не відповідає пошуку або вибраному регіону.",
  "没有与搜索词或所选区域匹配的机场。"
 ],
 "Nenhum modelo disponível":[
  "Ningún modelo disponible",
  "Aucun modèle disponible",
  "Keine Modelle verfügbar",
  "Nessun modello disponibile",
  "Нет доступных моделей",
  "Немає доступних моделей",
  "无可用模式"
 ],
 "Norte":[
  "Norte",
  "Nord",
  "Norden",
  "Nord",
  "Север",
  "Північ",
  "北部"
 ],
 "Nota metodológica: comparação indicativa com previsões consultadas no momento, que podem já incorporar observações recentes; não constitui verificação histórica de um ciclo ECMWF arquivado. Dados em falta ou desatualizados ficam assinalados como «—».":[
  "Nota metodológica: comparación indicativa con previsiones consultadas en el momento, que pueden incorporar observaciones recientes; no constituye una verificación histórica de un ciclo ECMWF archivado. Los datos ausentes o desactualizados se marcan como «—».",
  "Note méthodologique : comparaison indicative avec les prévisions consultées au moment présent, qui peuvent déjà intégrer des observations récentes ; elle ne constitue pas une vérification historique d’un cycle ECMWF archivé. Les données manquantes ou obsolètes sont signalées par « — ».",
  "Methodischer Hinweis: unverbindlicher Vergleich mit aktuell abgerufenen Vorhersagen, in die möglicherweise bereits neuere Beobachtungen eingegangen sind; keine historische Verifikation eines archivierten ECMWF-Laufs. Fehlende oder veraltete Daten werden mit „—“ gekennzeichnet.",
  "Nota metodologica: confronto indicativo con le previsioni consultate al momento, che possono già incorporare osservazioni recenti; non costituisce una verifica storica di un ciclo ECMWF archiviato. Dati mancanti o non aggiornati sono indicati con «—».",
  "Методическое примечание: ориентировочное сравнение с прогнозами, полученными в данный момент, которые уже могут учитывать недавние наблюдения; это не историческая проверка архивного цикла ECMWF. Отсутствующие или устаревшие данные обозначаются «—».",
  "Методологічна примітка: орієнтовне порівняння з прогнозами, отриманими наразі, які можуть уже враховувати недавні спостереження; не є історичною перевіркою архівного циклу ECMWF. Відсутні чи застарілі дані позначаються «—».",
  "方法说明：与当前查询的预报进行指示性比较，这些预报可能已包含近期观测；不构成对某个归档 ECMWF 起报的历史验证。缺失或过期数据标为“—”。"
 ],
 "Nuvens":[
  "Nubes",
  "Nuages",
  "Wolken",
  "Nubi",
  "Облака",
  "Хмари",
  "云层"
 ],
 "Nuvens, precipitação, temperatura e vento ao longo do tempo":[
  "Nubes, precipitación, temperatura y viento a lo largo del tiempo",
  "Nuages, précipitations, température et vent au fil du temps",
  "Wolken, Niederschlag, Temperatur und Wind im Zeitverlauf",
  "Nubi, precipitazioni, temperatura e vento nel tempo",
  "Облака, осадки, температура и ветер по времени",
  "Хмари, опади, температура і вітер у часі",
  "云层、降水、气温和风随时间的变化"
 ],
 "Não constitui aviso meteorológico.":[
  "No constituye un aviso meteorológico.",
  "Ne constitue pas une vigilance météorologique.",
  "Keine Wetterwarnung.",
  "Non costituisce un avviso meteorologico.",
  "Не является метеорологическим предупреждением.",
  "Не є метеорологічним попередженням.",
  "不构成气象预警。"
 ],
 "Não existem dados":[
  "No hay datos",
  "Aucune donnée disponible",
  "Keine Daten vorhanden",
  "Non ci sono dati",
  "Нет данных",
  "Немає даних",
  "无数据"
 ],
 "Não favorecida pelo perfil":[
  "No favorecida por el perfil",
  "Non favorisée par le profil",
  "Durch das Profil nicht begünstigt",
  "Non favorita dal profilo",
  "Профиль не благоприятствует",
  "Профіль не сприяє",
  "廓线不利于发生"
 ],
 "Não foi possível apresentar as observações SYNOP:":[
  "No se pudieron mostrar las observaciones SYNOP:",
  "Impossible d’afficher les observations SYNOP :",
  "SYNOP-Beobachtungen konnten nicht angezeigt werden:",
  "Impossibile mostrare le osservazioni SYNOP:",
  "Не удалось отобразить наблюдения SYNOP:",
  "Не вдалося показати спостереження SYNOP:",
  "无法显示 SYNOP 观测："
 ],
 "Não foi possível carregar as cartas ECMWF.":[
  "No se pudieron cargar los mapas ECMWF.",
  "Impossible de charger les cartes ECMWF.",
  "ECMWF-Karten konnten nicht geladen werden.",
  "Impossibile caricare le carte ECMWF.",
  "Не удалось загрузить карты ECMWF.",
  "Не вдалося завантажити карти ECMWF.",
  "无法加载 ECMWF 图表。"
 ],
 "Não foi possível carregar os avisos.":[
  "No se pudieron cargar los avisos.",
  "Impossible de charger les vigilances.",
  "Warnungen konnten nicht geladen werden.",
  "Impossibile caricare gli avvisi.",
  "Не удалось загрузить предупреждения.",
  "Не вдалося завантажити попередження.",
  "无法加载预警。"
 ],
 "Não foi possível consultar os boletins:":[
  "No se pudieron consultar los boletines:",
  "Impossible de consulter les bulletins :",
  "Meldungen konnten nicht abgerufen werden:",
  "Impossibile consultare i bollettini:",
  "Не удалось запросить бюллетени:",
  "Не вдалося отримати бюлетені:",
  "无法查询报文："
 ],
 "Não foi possível consultar os dados horários do GitHub:":[
  "No se pudieron consultar los datos horarios de GitHub:",
  "Impossible de consulter les données horaires de GitHub :",
  "Stundendaten von GitHub konnten nicht abgerufen werden:",
  "Impossibile consultare i dati orari di GitHub:",
  "Не удалось запросить часовые данные GitHub:",
  "Не вдалося отримати погодинні дані з GitHub:",
  "无法查询 GitHub 逐小时数据："
 ],
 "Não foi possível obter a comparação:":[
  "No se pudo obtener la comparación:",
  "Impossible d’obtenir la comparaison :",
  "Vergleich konnte nicht abgerufen werden:",
  "Impossibile ottenere il confronto:",
  "Не удалось получить сравнение:",
  "Не вдалося отримати порівняння:",
  "无法获取比较结果："
 ],
 "Não foi possível obter a lista de alertas NOAA. Consulta a fonte oficial.":[
  "No se pudo obtener la lista de alertas NOAA. Consulta la fuente oficial.",
  "Impossible d’obtenir la liste des alertes NOAA. Consultez la source officielle.",
  "NOAA-Meldungsliste konnte nicht abgerufen werden. Offizielle Quelle prüfen.",
  "Impossibile ottenere l'elenco delle allerte NOAA. Consulta la fonte ufficiale.",
  "Не удалось получить список оповещений NOAA. См. официальный источник.",
  "Не вдалося отримати список сповіщень NOAA. Див. офіційне джерело.",
  "无法获取 NOAA 警报列表。请查阅官方来源。"
 ],
 "Não há parâmetros suficientes para uma interpretação integrada.":[
  "No hay parámetros suficientes para una interpretación integrada.",
  "Paramètres insuffisants pour une interprétation intégrée.",
  "Für eine integrierte Interpretation fehlen ausreichende Parameter.",
  "Non ci sono parametri sufficienti per un'interpretazione integrata.",
  "Недостаточно параметров для комплексной интерпретации.",
  "Недостатньо параметрів для комплексної інтерпретації.",
  "参数不足，无法进行综合解读。"
 ],
 "Níveis ou prazos Skew-T incompletos":[
  "Niveles o plazos Skew-T incompletos",
  "Niveaux ou échéances Skew-T incomplets",
  "Unvollständige Skew-T-Niveaus oder Vorhersagezeitpunkte",
  "Livelli o scadenze Skew-T incompleti",
  "Неполные уровни или сроки Skew-T",
  "Неповні рівні або строки Skew-T",
  "Skew-T 层次或预报时效不完整"
 ],
 "Nível":[
  "Nivel",
  "Niveau",
  "Niveau",
  "Livello",
  "Уровень",
  "Рівень",
  "层次"
 ],
 "OGIMET · referência":[
  "OGIMET · referencia",
  "OGIMET · référence",
  "OGIMET · Referenz",
  "OGIMET · riferimento",
  "OGIMET · справочно",
  "OGIMET · джерело",
  "OGIMET · 参考"
 ],
 "Observado":[
  "Observado",
  "Observé",
  "Beobachtet",
  "Osservato",
  "Наблюдаемое",
  "Спостережено",
  "观测值"
 ],
 "Observação":[
  "Observación",
  "Observation",
  "Beobachtung",
  "Osservazione",
  "Наблюдение",
  "Спостереження",
  "观测"
 ],
 "Observação TEMP FM35":[
  "Observación TEMP FM35",
  "Observation TEMP FM35",
  "Beobachtung TEMP FM35",
  "Osservazione TEMP FM35",
  "Наблюдение TEMP FM35",
  "Спостереження TEMP FM35",
  "TEMP FM35 观测"
 ],
 "Observação TEMP FM35 · WMO 08579":[
  "Observación TEMP FM35 · WMO 08579",
  "Observation TEMP FM35 · WMO 08579",
  "Beobachtung TEMP FM35 · WMO 08579",
  "Osservazione TEMP FM35 · WMO 08579",
  "Наблюдение TEMP FM35 · WMO 08579",
  "Спостереження TEMP FM35 · WMO 08579",
  "TEMP FM35 观测 · WMO 08579"
 ],
 "Observação real TEMP FM35":[
  "Observación real TEMP FM35",
  "Observation réelle TEMP FM35",
  "Reale Beobachtung TEMP FM35",
  "Osservazione reale TEMP FM35",
  "Фактическое наблюдение TEMP FM35",
  "Фактичне спостереження TEMP FM35",
  "TEMP FM35 实测"
 ],
 "Observação real de Lisboa 12Z":[
  "Observación real de Lisboa 12Z",
  "Observation réelle de Lisbonne 12Z",
  "Reale Beobachtung für Lissabon 12Z",
  "Osservazione reale di Lisbona 12Z",
  "Фактическое наблюдение Лиссабона 12Z",
  "Фактичне спостереження Лісабона 12Z",
  "里斯本 12Z 实测"
 ],
 "Observação real de Lisboa 12Z · University of Wyoming, TEMP FM35. Ponto de orvalho derivado de temperatura e humidade relativa; índices recalculados pelo motor experimental MeteoFox. Não são índices oficiais da estação.":[
  "Observación real de Lisboa 12Z · University of Wyoming, TEMP FM35. Punto de rocío derivado de temperatura y humedad relativa; índices recalculados por el motor experimental MeteoFox. No son índices oficiales de la estación.",
  "Observation réelle de Lisbonne 12Z · University of Wyoming, TEMP FM35. Point de rosée dérivé de la température et de l’humidité relative ; indices recalculés par le moteur expérimental MeteoFox. Ce ne sont pas des indices officiels de la station.",
  "Reale Beobachtung für Lissabon 12Z · University of Wyoming, TEMP FM35. Taupunkt aus Temperatur und relativer Luftfeuchte abgeleitet; Indizes mit der experimentellen MeteoFox-Engine neu berechnet. Es handelt sich nicht um offizielle Stationsindizes.",
  "Osservazione reale di Lisbona 12Z · University of Wyoming, TEMP FM35. Punto di rugiada derivato da temperatura e umidità relativa; indici ricalcolati dal motore sperimentale MeteoFox. Non sono indici ufficiali della stazione.",
  "Фактическое наблюдение Лиссабона 12Z · University of Wyoming, TEMP FM35. Точка росы получена из температуры и относительной влажности; индексы пересчитаны экспериментальным механизмом MeteoFox. Это не официальные индексы станции.",
  "Фактичне спостереження Лісабона 12Z · University of Wyoming, TEMP FM35. Точка роси отримана з температури й відносної вологості; індекси перераховано експериментальним модулем MeteoFox. Це не офіційні індекси станції.",
  "里斯本 12Z 实测 · University of Wyoming，TEMP FM35。露点由气温和相对湿度推导；指数由 MeteoFox 实验引擎重新计算，并非站点官方指数。"
 ],
 "Observação · tefigramas oficiais IPMA":[
  "Observación · tefigramas oficiales IPMA",
  "Observation · téphigrammes officiels IPMA",
  "Beobachtung · offizielle IPMA-Tephigramme",
  "Osservazione · tefigrammi ufficiali IPMA",
  "Наблюдение · официальные тефиграммы IPMA",
  "Спостереження · офіційні тефіграми IPMA",
  "观测 · IPMA 官方温熵图"
 ],
 "Opacidade":[
  "Opacidad",
  "Opacité",
  "Deckkraft",
  "Opacità",
  "Непрозрачность",
  "Непрозорість",
  "不透明度"
 ],
 "Opacidade das camadas":[
  "Opacidad de las capas",
  "Opacité des couches",
  "Deckkraft der Ebenen",
  "Opacità degli strati",
  "Непрозрачность слоёв",
  "Непрозорість шарів",
  "图层不透明度"
 ],
 "Organização convectiva":[
  "Organización convectiva",
  "Organisation convective",
  "Konvektive Organisation",
  "Organizzazione convettiva",
  "Организация конвекции",
  "Організація конвекції",
  "对流组织性"
 ],
 "Os avisos ICAO SWX são a referência para impactos aeronáuticos. Os indicadores NOAA apresentados acima são":[
  "Los avisos ICAO SWX son la referencia para impactos aeronáuticos. Los indicadores NOAA mostrados arriba son",
  "Les avis SWX de l’ICAO sont la référence pour les impacts aéronautiques. Les indicateurs NOAA présentés ci-dessus sont",
  "ICAO-SWX-Warnungen sind die Referenz für Auswirkungen auf die Luftfahrt. Die oben dargestellten NOAA-Indikatoren sind",
  "Gli avvisi ICAO SWX sono il riferimento per gli impatti aeronautici. Gli indicatori NOAA mostrati sopra sono",
  "Предупреждения ICAO SWX — источник информации о воздействии на авиацию. Приведённые выше показатели NOAA являются",
  "Попередження ICAO SWX є джерелом інформації про авіаційні наслідки. Наведені вище індикатори NOAA є",
  "ICAO SWX 警报是航空影响的参考依据。上方显示的 NOAA 指标为"
 ],
 "Os indicadores são recolhidos de produtos públicos NOAA SWPC e podem sofrer atrasos ou indisponibilidade. As mensagens e decisões operacionais devem ser verificadas nas fontes oficiais. Valores ausentes são apresentados como «—», nunca substituídos por dados simulados.":[
  "Los indicadores se recopilan de productos públicos NOAA SWPC y pueden sufrir retrasos o indisponibilidad. Los mensajes y decisiones operacionales deben verificarse en las fuentes oficiales. Los valores ausentes se muestran como «—», nunca se sustituyen por datos simulados.",
  "Les indicateurs proviennent de produits publics NOAA SWPC et peuvent subir des retards ou des indisponibilités. Les messages et décisions opérationnels doivent être vérifiés auprès des sources officielles. Les valeurs manquantes sont représentées par « — », jamais remplacées par des données simulées.",
  "Die Indikatoren stammen aus öffentlichen NOAA-SWPC-Produkten und können verzögert oder nicht verfügbar sein. Operationelle Meldungen und Entscheidungen sind anhand offizieller Quellen zu prüfen. Fehlende Werte werden als „—“ dargestellt und niemals durch simulierte Daten ersetzt.",
  "Gli indicatori sono raccolti da prodotti pubblici NOAA SWPC e possono subire ritardi o risultare non disponibili. I messaggi e le decisioni operative devono essere verificati nelle fonti ufficiali. I valori assenti sono indicati con «—», mai sostituiti da dati simulati.",
  "Показатели собираются из общедоступных продуктов NOAA SWPC и могут задерживаться или быть недоступными. Оперативные сообщения и решения необходимо проверять по официальным источникам. Отсутствующие значения отображаются как «—» и никогда не заменяются смоделированными данными.",
  "Індикатори збираються з відкритих продуктів NOAA SWPC та можуть затримуватися або бути недоступними. Повідомлення та оперативні рішення слід перевіряти за офіційними джерелами. Відсутні значення показуються як «—», їх ніколи не замінюють змодельованими даними.",
  "指标取自公开 NOAA SWPC 产品，可能延迟或不可用。运行消息和决策必须通过官方来源核实。缺失值显示为“—”，绝不用模拟数据替代。"
 ],
 "Os marcadores representam apenas estações com localização conhecida. A tabela abaixo mantém todas as estações, incluindo as que ainda não têm coordenadas verificadas. «Traços» não é igual a zero; horas UTC do período indicadas ao clicar.":[
  "Los marcadores representan solo estaciones con ubicación conocida. La tabla inferior mantiene todas las estaciones, incluidas las que aún no tienen coordenadas verificadas. «Trazas» no equivale a cero; las horas UTC del periodo se indican al pulsar.",
  "Les marqueurs ne représentent que les stations dont la localisation est connue. Le tableau ci-dessous conserve toutes les stations, y compris celles dont les coordonnées n’ont pas encore été vérifiées. « Traces » n’est pas égal à zéro ; heures UTC de la période indiquées au clic.",
  "Die Markierungen zeigen nur Stationen mit bekanntem Standort. In der folgenden Tabelle bleiben alle Stationen erhalten, auch solche ohne überprüfte Koordinaten. „Spuren“ sind nicht gleich null; die UTC-Zeiten des Zeitraums werden beim Anklicken angezeigt.",
  "I marcatori rappresentano solo le stazioni con posizione nota. La tabella sottostante mantiene tutte le stazioni, comprese quelle che non hanno ancora coordinate verificate. «Tracce» non equivale a zero; cliccando vengono indicati gli orari UTC del periodo.",
  "Маркеры обозначают только станции с известным местоположением. В таблице ниже сохранены все станции, включая станции с ещё не проверенными координатами. «Следы» не равны нулю; время UTC периода отображается при нажатии.",
  "Маркери представляють лише станції з відомим розташуванням. Таблиця нижче містить усі станції, включно з тими, чиї координати ще не підтверджені. «Сліди» не дорівнюють нулю; при натисканні зазначається час UTC періоду.",
  "标记仅代表已知位置的站点。下方表格保留所有站点，包括坐标尚未经验证的站点。“微量”不等于零；点击可查看时段 UTC 时次。"
 ],
 "PORTUGAL · CENTRO DE ANÁLISE METEOROLÓGICA":[
  "PORTUGAL · CENTRO DE ANÁLISIS METEOROLÓGICO",
  "PORTUGAL · CENTRE D’ANALYSE MÉTÉOROLOGIQUE",
  "PORTUGAL · METEOROLOGISCHES ANALYSEZENTRUM",
  "PORTOGALLO · CENTRO DI ANALISI METEOROLOGICA",
  "ПОРТУГАЛИЯ · ЦЕНТР МЕТЕОРОЛОГИЧЕСКОГО АНАЛИЗА",
  "ПОРТУГАЛІЯ · ЦЕНТР МЕТЕОРОЛОГІЧНОГО АНАЛІЗУ",
  "葡萄牙 · 气象分析中心"
 ],
 "PT e Ilhas":[
  "PT e islas",
  "PT et îles",
  "PT und Inseln",
  "PT e isole",
  "Португалия и острова",
  "PT та острови",
  "PT 和岛屿"
 ],
 "Parar vento":[
  "Detener viento",
  "Arrêter le vent",
  "Wind stoppen",
  "Ferma vento",
  "Остановить анимацию ветра",
  "Зупинити анімацію вітру",
  "停止风场动画"
 ],
 "Parcela de superfície":[
  "Parcela de superficie",
  "Parcelle de surface",
  "Luftpaket am Boden",
  "Parcella di superficie",
  "Приземная частица воздуха",
  "Приземна частинка",
  "地面气块"
 ],
 "Parâmetros de análise":[
  "Parámetros de análisis",
  "Paramètres d’analyse",
  "Analyseparameter",
  "Parametri di analisi",
  "Параметры анализа",
  "Параметри аналізу",
  "分析参数"
 ],
 "Passagem OCA indisponível":[
  "Pasada OCA no disponible",
  "Passage OCA indisponible",
  "OCA-Überflug nicht verfügbar",
  "Passaggio OCA non disponibile",
  "Проход OCA недоступен",
  "Прохід OCA недоступний",
  "OCA 过境不可用"
 ],
 "Passo anterior":[
  "Paso anterior",
  "Étape précédente",
  "Vorheriger Schritt",
  "Passo precedente",
  "Предыдущий шаг",
  "Попередній крок",
  "上一步"
 ],
 "Passo seguinte":[
  "Paso siguiente",
  "Étape suivante",
  "Nächster Schritt",
  "Passo successivo",
  "Следующий шаг",
  "Наступний крок",
  "下一步"
 ],
 "Pausar":[
  "Pausar",
  "Pause",
  "Pause",
  "Pausa",
  "Пауза",
  "Пауза",
  "暂停"
 ],
 "Perfil com vento insuficiente para apresentação comparável":[
  "Perfil con viento insuficiente para una presentación comparable",
  "Profil de vent insuffisant pour une présentation comparable",
  "Profil mit unzureichenden Winddaten für vergleichbare Darstellung",
  "Profilo del vento insufficiente per una rappresentazione comparabile",
  "Недостаточно данных профиля ветра для сравнения",
  "Недостатній профіль вітру для порівнянного відображення",
  "廓线风场数据不足，无法进行可比显示"
 ],
 "Perfil indisponível:":[
  "Perfil no disponible:",
  "Profil indisponible :",
  "Profil nicht verfügbar:",
  "Profilo non disponibile:",
  "Профиль недоступен:",
  "Профіль недоступний:",
  "廓线不可用："
 ],
 "Perfil não cobre 6 km: parâmetros dependentes dessa camada indisponíveis.":[
  "El perfil no cubre 6 km: parámetros dependientes de esa capa no disponibles.",
  "Le profil ne couvre pas 6 km : paramètres dépendant de cette couche indisponibles.",
  "Profil reicht nicht bis 6 km: schichtabhängige Parameter nicht verfügbar.",
  "Il profilo non copre 6 km: parametri dipendenti da questo strato non disponibili.",
  "Профиль не охватывает 6 км: параметры, зависящие от этого слоя, недоступны.",
  "Профіль не охоплює 6 km: параметри, залежні від цього шару, недоступні.",
  "廓线未达到 6 km：依赖该层的参数不可用。"
 ],
 "Perfil vertical insuficiente":[
  "Perfil vertical insuficiente",
  "Profil vertical insuffisant",
  "Unzureichendes Vertikalprofil",
  "Profilo verticale insufficiente",
  "Недостаточный вертикальный профиль",
  "Недостатній вертикальний профіль",
  "垂直廓线不足"
 ],
 "Período UTC:":[
  "Periodo UTC:",
  "Période UTC :",
  "Zeitraum UTC:",
  "Periodo UTC:",
  "Период UTC:",
  "Період UTC:",
  "UTC 时段："
 ],
 "Período de precipitação":[
  "Periodo de precipitación",
  "Période de précipitations",
  "Niederschlagszeitraum",
  "Periodo di precipitazione",
  "Период осадков",
  "Період опадів",
  "降水时段"
 ],
 "Períodos ECMWF incompletos para esta localidade:":[
  "Periodos ECMWF incompletos para esta localidad:",
  "Périodes ECMWF incomplètes pour cette localité :",
  "Unvollständige ECMWF-Vorhersagezeitpunkte für diesen Ort:",
  "Periodi ECMWF incompleti per questa località:",
  "Неполные периоды ECMWF для этого места:",
  "Неповні періоди ECMWF для цієї місцевості:",
  "该地点的 ECMWF 时段不完整："
 ],
 "Pesquisa mundial":[
  "Búsqueda mundial",
  "Recherche mondiale",
  "Weltweite Suche",
  "Ricerca mondiale",
  "Глобальный поиск",
  "Світовий пошук",
  "全球搜索"
 ],
 "Pesquisa mundial · boletins ICAO":[
  "Búsqueda mundial · boletines ICAO",
  "Recherche mondiale · bulletins ICAO",
  "Weltweite Suche · ICAO-Meldungen",
  "Ricerca mondiale · bollettini ICAO",
  "Глобальный поиск · бюллетени ICAO",
  "Світовий пошук · бюлетені ICAO",
  "全球搜索 · ICAO 报文"
 ],
 "Pesquisar aeródromo":[
  "Buscar aeródromo",
  "Rechercher un aérodrome",
  "Flugplatz suchen",
  "Cerca aerodromo",
  "Поиск аэродрома",
  "Шукати аеродром",
  "搜索机场"
 ],
 "Planeado":[
  "Previsto",
  "Prévu",
  "Geplant",
  "Programmato",
  "Запланировано",
  "Заплановано",
  "计划中"
 ],
 "Ponto de orvalho calculado a partir da humidade relativa":[
  "Punto de rocío calculado a partir de la humedad relativa",
  "Point de rosée calculé à partir de l’humidité relative",
  "Taupunkt aus relativer Luftfeuchte berechnet",
  "Punto di rugiada calcolato dall'umidità relativa",
  "Точка росы рассчитана по относительной влажности",
  "Точка роси, розрахована з відносної вологості",
  "根据相对湿度计算的露点"
 ],
 "Por carregar":[
  "Pendiente de carga",
  "À charger",
  "Noch nicht geladen",
  "Da caricare",
  "Ожидает загрузки",
  "Очікує завантаження",
  "待加载"
 ],
 "Por consultar":[
  "Pendiente de consulta",
  "À consulter",
  "Noch nicht abgefragt",
  "Da consultare",
  "Ожидает запроса",
  "Очікує запиту",
  "待查询"
 ],
 "Portugal continental":[
  "Portugal continental",
  "Portugal continental",
  "Portugiesisches Festland",
  "Portogallo continentale",
  "Материковая Португалия",
  "Материкова Португалія",
  "葡萄牙大陆"
 ],
 "Portugal continental e Atlântico próximo":[
  "Portugal continental y Atlántico próximo",
  "Portugal continental et Atlantique proche",
  "Portugiesisches Festland und angrenzender Atlantik",
  "Portogallo continentale e Atlantico vicino",
  "Материковая Португалия и прилегающая Атлантика",
  "Материкова Португалія та прилегла Атлантика",
  "葡萄牙大陆及邻近大西洋"
 ],
 "Portugal continental e Atlântico próximo · 16°W a 6°W · resolução 0,1°":[
  "Portugal continental y Atlántico próximo · 16°W a 6°W · resolución 0,1°",
  "Portugal continental et Atlantique proche · 16°W à 6°W · résolution 0,1°",
  "Portugiesisches Festland und angrenzender Atlantik · 16°W bis 6°W · Auflösung 0,1°",
  "Portogallo continentale e Atlantico vicino · da 16°W a 6°W · risoluzione 0,1°",
  "Материковая Португалия и прилегающая Атлантика · 16°W–6°W · разрешение 0,1°",
  "Материкова Португалія та прилегла Атлантика · 16°W до 6°W · роздільна здатність 0,1°",
  "葡萄牙大陆及邻近大西洋 · 16°W 至 6°W · 分辨率 0,1°"
 ],
 "Portugal continental, Madeira e Açores":[
  "Portugal continental, Madeira y Azores",
  "Portugal continental, Madère et Açores",
  "Portugiesisches Festland, Madeira und Azoren",
  "Portogallo continentale, Madeira e Azzorre",
  "Материковая Португалия, Мадейра и Азорские острова",
  "Материкова Португалія, Мадейра й Азорські острови",
  "葡萄牙大陆、马德拉和亚速尔群岛"
 ],
 "Portugal e Ilhas":[
  "Portugal e islas",
  "Portugal et îles",
  "Portugal und Inseln",
  "Portogallo e isole",
  "Португалия и острова",
  "Португалія та острови",
  "葡萄牙和岛屿"
 ],
 "Portugal: METAR e SPECI do OGIMET e NOAA, TAF da NOAA.":[
  "Portugal: METAR y SPECI de OGIMET y NOAA, TAF de NOAA.",
  "Portugal : METAR et SPECI d’OGIMET et NOAA, TAF de NOAA.",
  "Portugal: METAR und SPECI von OGIMET und NOAA, TAF von NOAA.",
  "Portogallo: METAR e SPECI da OGIMET e NOAA, TAF da NOAA.",
  "Португалия: METAR и SPECI из OGIMET и NOAA, TAF из NOAA.",
  "Португалія: METAR і SPECI від OGIMET і NOAA, TAF від NOAA.",
  "葡萄牙：METAR 和 SPECI 来自 OGIMET 及 NOAA，TAF 来自 NOAA。"
 ],
 "Potencial CB":[
  "Potencial CB",
  "Potentiel CB",
  "CB-Potenzial",
  "Potenziale CB",
  "Потенциал CB",
  "Потенціал CB",
  "CB 潜势"
 ],
 "Potencial CB não conclusivo":[
  "Potencial CB no concluyente",
  "Potentiel CB non concluant",
  "CB-Potenzial nicht eindeutig",
  "Potenziale CB non conclusivo",
  "Потенциал CB не определён",
  "Потенціал CB не визначено однозначно",
  "CB 潜势不确定"
 ],
 "Potencial CB · base":[
  "Potencial CB · base",
  "Potentiel CB · base",
  "CB-Potenzial · Basis",
  "Potenziale CB · base",
  "Потенциал CB · нижняя граница",
  "Потенціал CB · основа",
  "CB 潜势 · 云底"
 ],
 "Potencial TCU":[
  "Potencial TCU",
  "Potentiel TCU",
  "TCU-Potenzial",
  "Potenziale TCU",
  "Потенциал TCU",
  "Потенціал TCU",
  "TCU 潜势"
 ],
 "Potencial TCU não conclusivo":[
  "Potencial TCU no concluyente",
  "Potentiel TCU non concluant",
  "TCU-Potenzial nicht eindeutig",
  "Potenziale TCU non conclusivo",
  "Потенциал TCU не определён",
  "Потенціал TCU не визначено однозначно",
  "TCU 潜势不确定"
 ],
 "Potencial TCU · base":[
  "Potencial TCU · base",
  "Potentiel TCU · base",
  "TCU-Potenzial · Basis",
  "Potenziale TCU · base",
  "Потенциал TCU · нижняя граница",
  "Потенціал TCU · основа",
  "TCU 潜势 · 云底"
 ],
 "Potencial de convecção profunda (ver CB)":[
  "Potencial de convección profunda (ver CB)",
  "Potentiel de convection profonde (voir CB)",
  "Potenzial hochreichender Konvektion (siehe CB)",
  "Potenziale di convezione profonda (vedi CB)",
  "Потенциал глубокой конвекции (см. CB)",
  "Потенціал глибокої конвекції (див. CB)",
  "深对流潜势（参见 CB）"
 ],
 "Potencial de organização moderado":[
  "Potencial de organización moderado",
  "Potentiel d’organisation modéré",
  "Mäßiges Organisationspotenzial",
  "Potenziale di organizzazione moderato",
  "Умеренный потенциал организации",
  "Помірний потенціал організації",
  "中等组织化潜势"
 ],
 "Prazo VIS inválido":[
  "Plazo VIS no válido",
  "Échéance VIS invalide",
  "Ungültiger VIS-Zeitpunkt",
  "Scadenza VIS non valida",
  "Недействительный срок VIS",
  "Недійсний строк VIS",
  "VIS 时效无效"
 ],
 "Prazo anterior":[
  "Plazo anterior",
  "Échéance précédente",
  "Vorheriger Vorhersageschritt",
  "Scadenza precedente",
  "Предыдущий срок прогноза",
  "Попередній строк",
  "上一预报时效"
 ],
 "Prazo comum da chuva e rajadas":[
  "Plazo común de lluvia y rachas",
  "Échéance commune de pluie et rafales",
  "Gemeinsamer Vorhersagezeitpunkt für Regen und Böen",
  "Scadenza comune di pioggia e raffiche",
  "Общий срок дождя и порывов ветра",
  "Спільний строк прогнозу дощу й поривів",
  "降雨和阵风的共同有效时段"
 ],
 "Prazo de previsão":[
  "Plazo de previsión",
  "Échéance de prévision",
  "Vorhersagezeitpunkt",
  "Scadenza della previsione",
  "Срок прогноза",
  "Строк прогнозу",
  "预报时效"
 ],
 "Prazo de previsão Skew-T":[
  "Plazo de previsión Skew-T",
  "Échéance de prévision Skew-T",
  "Skew-T-Vorhersagezeitpunkt",
  "Scadenza della previsione Skew-T",
  "Срок прогноза Skew-T",
  "Строк прогнозу Skew-T",
  "Skew-T 预报时效"
 ],
 "Prazo seguinte":[
  "Plazo siguiente",
  "Échéance suivante",
  "Nächster Vorhersageschritt",
  "Scadenza successiva",
  "Следующий срок прогноза",
  "Наступний строк",
  "下一预报时效"
 ],
 "Precipitação":[
  "Precipitación",
  "Précipitations",
  "Niederschlag",
  "Precipitazione",
  "Осадки",
  "Опади",
  "降水"
 ],
 "Precipitação (mm)":[
  "Precipitación (mm)",
  "Précipitations (mm)",
  "Niederschlag (mm)",
  "Precipitazione (mm)",
  "Осадки (мм)",
  "Опади (mm)",
  "降水 (mm)"
 ],
 "Precipitação acumulada em 3 h":[
  "Precipitación acumulada en 3 h",
  "Précipitations cumulées en 3 h",
  "In 3 h akkumulierter Niederschlag",
  "Precipitazione accumulata in 3 h",
  "Сумма осадков за 3 ч",
  "Сума опадів за 3 h",
  "3 h 累积降水"
 ],
 "Precipitação acumulada em 3 h · mm":[
  "Precipitación acumulada en 3 h · mm",
  "Précipitations cumulées en 3 h · mm",
  "In 3 h akkumulierter Niederschlag · mm",
  "Precipitazione accumulata in 3 h · mm",
  "Сумма осадков за 3 ч · мм",
  "Сума опадів за 3 h · mm",
  "3 h 累积降水 · mm"
 ],
 "Precipitação horária":[
  "Precipitación horaria",
  "Précipitations horaires",
  "Stündlicher Niederschlag",
  "Precipitazione oraria",
  "Часовые осадки",
  "Погодинні опади",
  "逐小时降水"
 ],
 "Precipitação horária · mm":[
  "Precipitación horaria · mm",
  "Précipitations horaires · mm",
  "Stündlicher Niederschlag · mm",
  "Precipitazione oraria · mm",
  "Часовые осадки · мм",
  "Погодинні опади · mm",
  "逐小时降水 · mm"
 ],
 "Precipitação observada":[
  "Precipitación observada",
  "Précipitations observées",
  "Beobachteter Niederschlag",
  "Precipitazione osservata",
  "Наблюдаемые осадки",
  "Спостережені опади",
  "观测降水"
 ],
 "Precipitação observada · SYNOP":[
  "Precipitación observada · SYNOP",
  "Précipitations observées · SYNOP",
  "Beobachteter Niederschlag · SYNOP",
  "Precipitazione osservata · SYNOP",
  "Наблюдаемые осадки · SYNOP",
  "Спостережені опади · SYNOP",
  "观测降水 · SYNOP"
 ],
 "Pressão MSL":[
  "Presión MSL",
  "Pression MSL",
  "MSL-Luftdruck",
  "Pressione MSL",
  "Давление MSL",
  "Тиск MSL",
  "MSL 海平面气压"
 ],
 "Pressão MSL · hPa":[
  "Presión MSL · hPa",
  "Pression MSL · hPa",
  "MSL-Luftdruck · hPa",
  "Pressione MSL · hPa",
  "Давление MSL · hPa",
  "Тиск MSL · hPa",
  "MSL 海平面气压 · hPa"
 ],
 "Previsão":[
  "Previsión",
  "Prévision",
  "Vorhersage",
  "Previsione",
  "Прогноз",
  "Прогноз",
  "预报"
 ],
 "Previsão / avisos":[
  "Previsión / avisos",
  "Prévisions / vigilances",
  "Vorhersage / Warnungen",
  "Previsione / avvisi",
  "Прогноз / предупреждения",
  "Прогноз / попередження",
  "预报 / 预警"
 ],
 "Previsão ECMWF":[
  "Previsión ECMWF",
  "Prévision ECMWF",
  "ECMWF-Vorhersage",
  "Previsione ECMWF",
  "Прогноз ECMWF",
  "Прогноз ECMWF",
  "ECMWF 预报"
 ],
 "Previsão ECMWF IFS —":[
  "Previsión ECMWF IFS —",
  "Prévision ECMWF IFS —",
  "ECMWF-IFS-Vorhersage —",
  "Previsione ECMWF IFS —",
  "Прогноз ECMWF IFS —",
  "Прогноз ECMWF IFS —",
  "ECMWF IFS 预报 —"
 ],
 "Previsão ECMWF IFS — Lisboa":[
  "Previsión ECMWF IFS — Lisboa",
  "Prévision ECMWF IFS — Lisbonne",
  "ECMWF-IFS-Vorhersage — Lissabon",
  "Previsione ECMWF IFS — Lisbona",
  "Прогноз ECMWF IFS — Лиссабон",
  "Прогноз ECMWF IFS — Лісабон",
  "ECMWF IFS 预报 — 里斯本"
 ],
 "Previsão ECMWF Lisboa 12 UTC":[
  "Previsión ECMWF Lisboa 12 UTC",
  "Prévision ECMWF Lisbonne 12 UTC",
  "ECMWF-Vorhersage Lissabon 12 UTC",
  "Previsione ECMWF Lisbona 12 UTC",
  "Прогноз ECMWF Лиссабон 12 UTC",
  "Прогноз ECMWF Лісабон 12 UTC",
  "里斯本 ECMWF 预报 12 UTC"
 ],
 "Previsão ECMWF não publicada":[
  "Previsión ECMWF no publicada",
  "Prévision ECMWF non publiée",
  "ECMWF-Vorhersage nicht veröffentlicht",
  "Previsione ECMWF non pubblicata",
  "Прогноз ECMWF не опубликован",
  "Прогноз ECMWF не опублікований",
  "ECMWF 预报未发布"
 ],
 "Previsão ECMWF · 12Z":[
  "Previsión ECMWF · 12Z",
  "Prévision ECMWF · 12Z",
  "ECMWF-Vorhersage · 12Z",
  "Previsione ECMWF · 12Z",
  "Прогноз ECMWF · 12Z",
  "Прогноз ECMWF · 12Z",
  "ECMWF 预报 · 12Z"
 ],
 "Previsão ECMWF · Lisboa 12 UTC":[
  "Previsión ECMWF · Lisboa 12 UTC",
  "Prévision ECMWF · Lisbonne 12 UTC",
  "ECMWF-Vorhersage · Lissabon 12 UTC",
  "Previsione ECMWF · Lisbona 12 UTC",
  "Прогноз ECMWF · Лиссабон 12 UTC",
  "Прогноз ECMWF · Лісабон 12 UTC",
  "ECMWF 预报 · 里斯本 12 UTC"
 ],
 "Previsão de aurora; não representa diretamente o risco para um satélite.":[
  "Previsión de aurora; no representa directamente el riesgo para un satélite.",
  "Prévision d’aurore ; ne représente pas directement le risque pour un satellite.",
  "Polarlichtvorhersage; sie bildet das Risiko für einen Satelliten nicht direkt ab.",
  "Previsione di aurora; non rappresenta direttamente il rischio per un satellite.",
  "Прогноз полярного сияния; не отражает напрямую риск для спутника.",
  "Прогноз полярного сяйва; не відображає безпосередньо ризик для супутника.",
  "极光预报；不直接代表卫星面临的风险。"
 ],
 "Próximas 12 horas · 3 h":["Próximas 12 horas · 3 h","12 prochaines heures · 3 h","Nächste 12 Stunden · 3 h","Prossime 12 ore · 3 h","Ближайшие 12 часов · 3 ч","Наступні 12 годин · 3 год","未来12小时 · 3小时"],
 "Parcial":["Parcial","Partiel","Teilweise","Parziale","Частично","Частково","部分"],
 "Previsão IFS":["Previsión IFS","Prévision IFS","IFS-Vorhersage","Previsione IFS","Прогноз IFS","Прогноз IFS","IFS 预报"],
 "Previsão diária":[
  "Previsión diaria",
  "Prévisions quotidiennes",
  "Tagesvorhersage",
  "Previsione giornaliera",
  "Суточный прогноз",
  "Щоденний прогноз",
  "逐日预报"
 ],
 "Previsão diária · 7 dias":[
  "Previsión diaria · 7 días",
  "Prévisions quotidiennes · 7 jours",
  "Tagesvorhersage · 7 Tage",
  "Previsione giornaliera · 7 giorni",
  "Суточный прогноз · 7 дней",
  "Щоденний прогноз · 7 днів",
  "逐日预报 · 7 天"
 ],
 "Previsão horária":[
  "Previsión horaria",
  "Prévisions horaires",
  "Stündliche Vorhersage",
  "Previsione oraria",
  "Почасовой прогноз",
  "Погодинний прогноз",
  "逐小时预报"
 ],
 "Previsão horária não disponível":[
  "Previsión horaria no disponible",
  "Prévisions horaires indisponibles",
  "Stündliche Vorhersage nicht verfügbar",
  "Previsione oraria non disponibile",
  "Почасовой прогноз недоступен",
  "Погодинний прогноз недоступний",
  "逐小时预报不可用"
 ],
 "Previsão horária · próximas 12 horas":[
  "Previsión horaria · próximas 12 horas",
  "Prévisions horaires · 12 prochaines heures",
  "Stündliche Vorhersage · nächste 12 Stunden",
  "Previsione oraria · prossime 12 ore",
  "Почасовой прогноз · ближайшие 12 часов",
  "Погодинний прогноз · наступні 12 годин",
  "逐小时预报 · 未来 12 小时"
 ],
 "Previsão indisponível":[
  "Previsión no disponible",
  "Prévision indisponible",
  "Vorhersage nicht verfügbar",
  "Previsione non disponibile",
  "Прогноз недоступен",
  "Прогноз недоступний",
  "预报不可用"
 ],
 "Previsão temporariamente indisponível:":[
  "Previsión temporalmente no disponible:",
  "Prévision momentanément indisponible :",
  "Vorhersage vorübergehend nicht verfügbar:",
  "Previsione temporaneamente non disponibile:",
  "Прогноз временно недоступен:",
  "Прогноз тимчасово недоступний:",
  "预报暂不可用："
 ],
 "Privacidade":[
  "Privacidad",
  "Confidentialité",
  "Datenschutz",
  "Privacy",
  "Конфиденциальность",
  "Конфіденційність",
  "隐私"
 ],
 "Produto observacional/modelado; consultar legenda, validade e cobertura na fonte oficial.":[
  "Producto observacional/modelado; consultar leyenda, validez y cobertura en la fuente oficial.",
  "Produit d’observation/modélisé ; consultez la légende, la validité et la couverture auprès de la source officielle.",
  "Beobachtungs-/Modellprodukt; Legende, Gültigkeit und Abdeckung in der offiziellen Quelle prüfen.",
  "Prodotto osservativo/modellato; consultare legenda, validità e copertura nella fonte ufficiale.",
  "Продукт наблюдений/моделирования; см. легенду, срок действия и покрытие в официальном источнике.",
  "Продукт спостережень/моделювання; перевірте легенду, час дії та покриття в офіційному джерелі.",
  "观测/模式产品；请在官方来源查阅图例、有效期和覆盖范围。"
 ],
 "Produto oficial e interpretação":[
  "Producto oficial e interpretación",
  "Produit officiel et interprétation",
  "Offizielles Produkt und Interpretation",
  "Prodotto ufficiale e interpretazione",
  "Официальный продукт и интерпретация",
  "Офіційний продукт та інтерпретація",
  "官方产品及解读"
 ],
 "Produtos":[
  "Productos",
  "Produits",
  "Produkte",
  "Prodotti",
  "Продукты",
  "Продукти",
  "产品"
 ],
 "Produtos ECMWF: chuva e rajadas":[
  "Productos ECMWF: lluvia y rachas",
  "Produits ECMWF : pluie et rafales",
  "ECMWF-Produkte: Regen und Böen",
  "Prodotti ECMWF: pioggia e raffiche",
  "Продукты ECMWF: дождь и порывы ветра",
  "Продукти ECMWF: дощ і пориви",
  "ECMWF 产品：降雨和阵风"
 ],
 "Produtos de previsão":[
  "Productos de previsión",
  "Produits de prévision",
  "Vorhersageprodukte",
  "Prodotti di previsione",
  "Прогнозные продукты",
  "Прогнозні продукти",
  "预报产品"
 ],
 "Produtos especializados para GEO, LEO e radiação espacial":[
  "Productos especializados para GEO, LEO y radiación espacial",
  "Produits spécialisés pour GEO, LEO et le rayonnement spatial",
  "Spezialisierte Produkte für GEO, LEO und Weltraumstrahlung",
  "Prodotti specializzati per GEO, LEO e radiazioni spaziali",
  "Специализированные продукты для GEO, LEO и космической радиации",
  "Спеціалізовані продукти для GEO, LEO та космічного випромінювання",
  "GEO、LEO 和空间辐射专用产品"
 ],
 "Produtos para aviação e operações com satélites":[
  "Productos para aviación y operaciones con satélites",
  "Produits pour l’aviation et les opérations satellitaires",
  "Produkte für Luftfahrt und Satellitenbetrieb",
  "Prodotti per aviazione e operazioni satellitari",
  "Продукты для авиации и спутниковых операций",
  "Продукти для авіації та супутникових операцій",
  "航空和卫星运行产品"
 ],
 "Profundidade LFC–EL":[
  "Profundidad LFC–EL",
  "Profondeur LFC–EL",
  "LFC–EL-Schichtdicke",
  "Profondità LFC–EL",
  "Глубина LFC–EL",
  "Глибина LFC–EL",
  "LFC–EL 深度"
 ],
 "Próximas 48 horas":[
  "Próximas 48 horas",
  "48 prochaines heures",
  "Nächste 48 Stunden",
  "Prossime 48 ore",
  "Ближайшие 48 часов",
  "Наступні 48 годин",
  "未来 48 小时"
 ],
 "Próximas 48 horas · intervalos de 1 hora. Seleciona uma barra para consultar a hora de início. Arrasta a etiqueta azul para alterar a hora selecionada.":[
  "Próximas 48 horas · intervalos de 1 hora. Selecciona una barra para consultar la hora de inicio. Arrastra la etiqueta azul para cambiar la hora seleccionada.",
  "48 prochaines heures · intervalles de 1 heure. Sélectionnez une barre pour consulter l’heure de début. Faites glisser l’étiquette bleue pour modifier l’heure sélectionnée.",
  "Nächste 48 Stunden · Intervalle von 1 Stunde. Wähle einen Balken, um die Startzeit abzurufen. Ziehe die blaue Markierung, um die gewählte Zeit zu ändern.",
  "Prossime 48 ore · intervalli di 1 ora. Seleziona una barra per consultare l'ora di inizio. Trascina l'etichetta blu per cambiare l'orario selezionato.",
  "Ближайшие 48 часов · интервалы по 1 часу. Выберите полосу, чтобы посмотреть время начала. Перетащите синюю метку, чтобы изменить выбранное время.",
  "Наступні 48 годин · інтервали по 1 годині. Виберіть смужку, щоб переглянути час початку. Перетягніть синю мітку, щоб змінити вибраний час.",
  "未来 48 小时 · 以 1 小时间隔显示。选择条柱查看起始时间。拖动蓝色标签以更改所选时刻。"
 ],
 "Página oficial de tefigramas IPMA":[
  "Página oficial de tefigramas IPMA",
  "Page officielle des téphigrammes IPMA",
  "Offizielle IPMA-Tephigrammseite",
  "Pagina ufficiale dei tefigrammi IPMA",
  "Официальная страница тефиграмм IPMA",
  "Офіційна сторінка тефіграм IPMA",
  "IPMA 官方温熵图页面"
 ],
 "Qualidade: análise parcial; indisponível:":[
  "Calidad: análisis parcial; no disponible:",
  "Qualité : analyse partielle ; indisponible :",
  "Qualität: Teilanalyse; nicht verfügbar:",
  "Qualità: analisi parziale; non disponibile:",
  "Качество: частичный анализ; недоступно:",
  "Якість: частковий аналіз; недоступно:",
  "质量：部分分析；不可用："
 ],
 "Qualidade: parâmetros principais disponíveis; alturas AGL aproximadas e níveis isobáricos limitados.":[
  "Calidad: parámetros principales disponibles; alturas AGL aproximadas y niveles isobáricos limitados.",
  "Qualité : paramètres principaux disponibles ; hauteurs AGL approximatives et niveaux isobariques limités.",
  "Qualität: Hauptparameter verfügbar; angenäherte AGL-Höhen und begrenzte isobare Niveaus.",
  "Qualità: parametri principali disponibili; altezze AGL approssimative e livelli isobarici limitati.",
  "Качество: основные параметры доступны; приблизительные высоты AGL и ограниченные изобарические уровни.",
  "Якість: головні параметри доступні; приблизні висоти AGL та обмежені ізобаричні рівні.",
  "质量：主要参数可用；AGL 高度为近似值，等压层有限。"
 ],
 "R: radio blackouts":[
  "R: apagones de radio",
  "R : coupures radio",
  "R: Funkausfälle",
  "R: blackout radio",
  "R: нарушения радиосвязи",
  "R: згасання радіозв’язку",
  "R：无线电中断"
 ],
 "Radar de precipitação":[
  "Radar de precipitación",
  "Radar des précipitations",
  "Niederschlagsradar",
  "Radar delle precipitazioni",
  "Радар осадков",
  "Радар опадів",
  "降水雷达"
 ],
 "Radar indisponível:":[
  "Radar no disponible:",
  "Radar indisponible :",
  "Radar nicht verfügbar:",
  "Radar non disponibile:",
  "Радар недоступен:",
  "Радар недоступний:",
  "雷达不可用："
 ],
 "Radar: ligado":[
  "Radar: activado",
  "Radar : activé",
  "Radar: an",
  "Radar: attivo",
  "Радар: включён",
  "Радар: увімкнено",
  "雷达：已开启"
 ],
 "Radiação solar e operações em altitude":[
  "Radiación solar y operaciones en altitud",
  "Rayonnement solaire et opérations en altitude",
  "Solare Strahlung und Höhenbetrieb",
  "Radiazione solare e operazioni in quota",
  "Солнечная радиация и операции на высоте",
  "Сонячне випромінювання й операції на великих висотах",
  "太阳辐射和高空运行"
 ],
 "Radiossondagem observada":[
  "Radiosondeo observado",
  "Radiosondage observé",
  "Beobachtete Radiosondierung",
  "Radiosondaggio osservato",
  "Наблюдаемое радиозондирование",
  "Спостережене радіозондування",
  "实测探空"
 ],
 "Radiossondagem observada · Lisboa 08579 · 12Z":[
  "Radiosondeo observado · Lisboa 08579 · 12Z",
  "Radiosondage observé · Lisbonne 08579 · 12Z",
  "Beobachtete Radiosondierung · Lissabon 08579 · 12Z",
  "Radiosondaggio osservato · Lisbona 08579 · 12Z",
  "Наблюдаемое радиозондирование · Лиссабон 08579 · 12Z",
  "Спостережене радіозондування · Лісабон 08579 · 12Z",
  "实测探空 · 里斯本 08579 · 12Z"
 ],
 "RainViewer indisponível":[
  "RainViewer no disponible",
  "RainViewer indisponible",
  "RainViewer nicht verfügbar",
  "RainViewer non disponibile",
  "RainViewer недоступен",
  "RainViewer недоступний",
  "RainViewer 不可用"
 ],
 "Raios X GOES":[
  "Rayos X GOES",
  "Rayons X GOES",
  "GOES-Röntgenstrahlung",
  "Raggi X GOES",
  "Рентгеновское излучение GOES",
  "Рентгенівське випромінювання GOES",
  "GOES X 射线"
 ],
 "Raios X GOES · últimas 24 horas":[
  "Rayos X GOES · últimas 24 horas",
  "Rayons X GOES · dernières 24 heures",
  "GOES-Röntgenstrahlung · letzte 24 Stunden",
  "Raggi X GOES · ultime 24 ore",
  "Рентгеновское излучение GOES · последние 24 часа",
  "Рентгенівське випромінювання GOES · останні 24 години",
  "GOES X 射线 · 最近 24 小时"
 ],
 "Rajada":[
  "Racha",
  "Rafale",
  "Böe",
  "Raffica",
  "Порыв ветра",
  "Порив",
  "阵风"
 ],
 "Rajada máxima: última 1 h":[
  "Racha máxima: última 1 h",
  "Rafale maximale : dernière 1 h",
  "Maximale Böe: letzte 1 h",
  "Raffica massima: ultima 1 h",
  "Максимальный порыв: последний 1 ч",
  "Максимальний порив: остання 1 h",
  "最大阵风：最近 1 h"
 ],
 "Rajada máxima: últimas 3 h":[
  "Racha máxima: últimas 3 h",
  "Rafale maximale : 3 dernières h",
  "Maximale Böe: letzte 3 h",
  "Raffica massima: ultime 3 h",
  "Максимальный порыв: последние 3 ч",
  "Максимальний порив: останні 3 h",
  "最大阵风：最近 3 h"
 ],
 "Rajada não reportada no METAR":[
  "Racha no notificada en el METAR",
  "Rafale non signalée dans le METAR",
  "Böe nicht im METAR gemeldet",
  "Raffica non riportata nel METAR",
  "Порыв не сообщён в METAR",
  "Порив не повідомлено в METAR",
  "METAR 中未报告阵风"
 ],
 "Rajada não reportada no METAR · não equivale a 0 kt":[
  "Racha no notificada en el METAR · no equivale a 0 kt",
  "Rafale non signalée dans le METAR · ne signifie pas 0 kt",
  "Böe nicht im METAR gemeldet · nicht gleich 0 kt",
  "Raffica non riportata nel METAR · non equivale a 0 kt",
  "Порыв не сообщён в METAR · не эквивалентен 0 kt",
  "Порив не повідомлено в METAR · не дорівнює 0 kt",
  "METAR 中未报告阵风 · 不等于 0 kt"
 ],
 "Rajada —":[
  "Racha —",
  "Rafale —",
  "Böe —",
  "Raffica —",
  "Порыв —",
  "Порив —",
  "阵风 —"
 ],
 "Rajadas":[
  "Rachas",
  "Rafales",
  "Böen",
  "Raffiche",
  "Порывы ветра",
  "Пориви",
  "阵风"
 ],
 "Rajadas (kt)":[
  "Rachas (kt)",
  "Rafales (kt)",
  "Böen (kt)",
  "Raffiche (kt)",
  "Порывы (kt)",
  "Пориви (kt)",
  "阵风 (kt)"
 ],
 "Rajadas + vento":[
  "Rachas + viento",
  "Rafales + vent",
  "Böen + Wind",
  "Raffiche + vento",
  "Порывы + ветер",
  "Пориви + вітер",
  "阵风 + 风"
 ],
 "Rajadas / vento":[
  "Rachas / viento",
  "Rafales / vent",
  "Böen / Wind",
  "Raffiche / vento",
  "Порывы / ветер",
  "Пориви / вітер",
  "阵风 / 风"
 ],
 "Rajadas máximas":[
  "Rachas máximas",
  "Rafales maximales",
  "Maximale Böen",
  "Raffiche massime",
  "Максимальные порывы",
  "Максимальні пориви",
  "最大阵风"
 ],
 "Rajadas máximas · kt":[
  "Rachas máximas · kt",
  "Rafales maximales · kt",
  "Maximale Böen · kt",
  "Raffiche massime · kt",
  "Максимальные порывы · kt",
  "Максимальні пориви · kt",
  "最大阵风 · kt"
 ],
 "Recolher fundos do mapa":[
  "Contraer fondos del mapa",
  "Replier les fonds de carte",
  "Kartenhintergründe einklappen",
  "Comprimi sfondi della mappa",
  "Свернуть подложки карты",
  "Згорнути фонові карти",
  "收起地图底图"
 ],
 "Recolher painel do mapa":[
  "Contraer panel del mapa",
  "Replier le panneau cartographique",
  "Kartenfenster einklappen",
  "Comprimi pannello della mappa",
  "Свернуть панель карты",
  "Згорнути панель карти",
  "收起地图面板"
 ],
 "Reduzida":[
  "Reducida",
  "Réduite",
  "Gering",
  "Ridotta",
  "Сниженная",
  "Обмежена",
  "较低"
 ],
 "Referência":[
  "Referencia",
  "Référence",
  "Referenz",
  "Riferimento",
  "Справочно",
  "Джерело",
  "参考"
 ],
 "Referência UTC":[
  "Referencia UTC",
  "Référence UTC",
  "Referenz UTC",
  "Riferimento UTC",
  "Опорное время UTC",
  "Орієнтир UTC",
  "UTC 参考"
 ],
 "Referências: ICAO / ESA":[
  "Referencias: ICAO / ESA",
  "Références : ICAO / ESA",
  "Referenzen: ICAO / ESA",
  "Riferimenti: ICAO / ESA",
  "Источники: ICAO / ESA",
  "Джерела: ICAO / ESA",
  "参考：ICAO / ESA"
 ],
 "Região":[
  "Región",
  "Région",
  "Region",
  "Regione",
  "Регион",
  "Регіон",
  "区域"
 ],
 "Regiões e ferramentas do mapa":[
  "Regiones y herramientas del mapa",
  "Régions et outils cartographiques",
  "Kartenregionen und -werkzeuge",
  "Regioni e strumenti della mappa",
  "Регионы и инструменты карты",
  "Регіони та інструменти карти",
  "地图区域及工具"
 ],
 "Rejeitado pelo controlo de qualidade":[
  "Rechazado por el control de calidad",
  "Rejeté par le contrôle qualité",
  "Von Qualitätskontrolle verworfen",
  "Respinto dal controllo qualità",
  "Отклонено контролем качества",
  "Відхилено контролем якості",
  "质量控制拒绝"
 ],
 "Relevo colorido":[
  "Relieve coloreado",
  "Relief coloré",
  "Farbiges Relief",
  "Rilievo a colori",
  "Цветной рельеф",
  "Кольоровий рельєф",
  "彩色地形"
 ],
 "Reportado":[
  "Notificado",
  "Signalé",
  "Gemeldet",
  "Riportato",
  "Сообщено",
  "Повідомлено",
  "已报告"
 ],
 "Reportado ·":[
  "Notificado ·",
  "Signalé ·",
  "Gemeldet ·",
  "Riportato ·",
  "Сообщено ·",
  "Повідомлено ·",
  "已报告 ·"
 ],
 "Resolução regional inválida":[
  "Resolución regional no válida",
  "Résolution régionale invalide",
  "Ungültige regionale Auflösung",
  "Risoluzione regionale non valida",
  "Неверное региональное разрешение",
  "Недійсна регіональна роздільна здатність",
  "区域分辨率无效"
 ],
 "Run e validade UTC":[
  "Ejecución y validez UTC",
  "Cycle et validité UTC",
  "Lauf und Gültigkeit UTC",
  "Corsa e validità UTC",
  "Запуск и срок действия UTC",
  "Запуск і час дії UTC",
  "起报及 UTC 有效时刻"
 ],
 "Run e validade da precipitação":[
  "Ejecución y validez de la precipitación",
  "Cycle et validité des précipitations",
  "Lauf und Gültigkeit des Niederschlags",
  "Corsa e validità della precipitazione",
  "Запуск и срок действия осадков",
  "Запуск і час дії опадів",
  "起报及降水有效时刻"
 ],
 "Run e validade da sondagem":[
  "Ejecución y validez del sondeo",
  "Cycle et validité du sondage",
  "Lauf und Gültigkeit der Sondierung",
  "Corsa e validità del sondaggio",
  "Запуск и срок действия зондирования",
  "Запуск і час дії зондування",
  "起报及探空有效时刻"
 ],
 "Run e validade das rajadas":[
  "Ejecución y validez de las rachas",
  "Cycle et validité des rafales",
  "Lauf und Gültigkeit der Böen",
  "Corsa e validità delle raffiche",
  "Запуск и срок действия порывов",
  "Запуск і час дії поривів",
  "起报及阵风有效时刻"
 ],
 "S: tempestades de radiação solar. Não confundir com as categorias MOD/SEV dos avisos ICAO.":[
  "S: tormentas de radiación solar. No confundir con las categorías MOD/SEV de los avisos ICAO.",
  "S : tempêtes de rayonnement solaire. Ne pas confondre avec les catégories MOD/SEV des avis ICAO.",
  "S: solare Strahlungsstürme. Nicht mit den MOD/SEV-Kategorien der ICAO-Warnungen verwechseln.",
  "S: tempeste di radiazione solare. Da non confondere con le categorie MOD/SEV degli avvisi ICAO.",
  "S: солнечные радиационные бури. Не путать с категориями MOD/SEV предупреждений ICAO.",
  "S: сонячні радіаційні бурі. Не плутати з категоріями MOD/SEV попереджень ICAO.",
  "S：太阳辐射暴。请勿与 ICAO 警报的 MOD/SEV 类别混淆。"
 ],
 "SCP · camadas fixas":[
  "SCP · capas fijas",
  "SCP · couches fixes",
  "SCP · feste Schichten",
  "SCP · strati fissi",
  "SCP · фиксированные слои",
  "SCP · фіксовані шари",
  "SCP · 固定层"
 ],
 "SPECI original":[
  "SPECI original",
  "SPECI original",
  "Original-SPECI",
  "SPECI originale",
  "Оригинальный SPECI",
  "Оригінальний SPECI",
  "原始 SPECI"
 ],
 "SRH 0–1 km":[
  "SRH 0–1 km",
  "SRH 0–1 km",
  "SRH 0–1 km",
  "SRH 0–1 km",
  "SRH 0–1 км",
  "SRH 0–1 km",
  "SRH 0–1 km"
 ],
 "SRH 0–3 km":[
  "SRH 0–3 km",
  "SRH 0–3 km",
  "SRH 0–3 km",
  "SRH 0–3 km",
  "SRH 0–3 км",
  "SRH 0–3 km",
  "SRH 0–3 km"
 ],
 "STP · camadas fixas":[
  "STP · capas fijas",
  "STP · couches fixes",
  "STP · feste Schichten",
  "STP · strati fissi",
  "STP · фиксированные слои",
  "STP · фіксовані шари",
  "STP · 固定层"
 ],
 "SYNOP incompleto":[
  "SYNOP incompleto",
  "SYNOP incomplet",
  "SYNOP unvollständig",
  "SYNOP incompleto",
  "Неполный SYNOP",
  "Неповний SYNOP",
  "SYNOP 不完整"
 ],
 "SYNOP indisponível":[
  "SYNOP no disponible",
  "SYNOP indisponible",
  "SYNOP nicht verfügbar",
  "SYNOP non disponibile",
  "SYNOP недоступен",
  "SYNOP недоступний",
  "SYNOP 不可用"
 ],
 "Sair do ecrã inteiro":[
  "Salir de pantalla completa",
  "Quitter le plein écran",
  "Vollbild verlassen",
  "Esci dallo schermo intero",
  "Выйти из полноэкранного режима",
  "Вийти з повноекранного режиму",
  "退出全屏"
 ],
 "Satélite":[
  "Satélite",
  "Satellite",
  "Satellit",
  "Satellite",
  "Спутник",
  "Супутник",
  "卫星"
 ],
 "Satélite / radar":[
  "Satélite / radar",
  "Satellite / radar",
  "Satellit / Radar",
  "Satellite / radar",
  "Спутник / радар",
  "Супутник / радар",
  "卫星 / 雷达"
 ],
 "Satélite VIS / FOG Auto":[
  "Satélite VIS / FOG Auto",
  "Satellite VIS / FOG Auto",
  "Satellit VIS / FOG Auto",
  "Satellite VIS / FOG Auto",
  "Спутник VIS / FOG Auto",
  "Супутник VIS / FOG Auto",
  "VIS / FOG Auto 卫星图像"
 ],
 "Satélite e Radar":[
  "Satélite y Radar",
  "Satellite et radar",
  "Satellit und Radar",
  "Satellite e radar",
  "Спутник и радар",
  "Супутник і радар",
  "卫星与雷达"
 ],
 "Satélite e Radar · visualização anterior":[
  "Satélite y Radar · visualización anterior",
  "Satellite et radar · visualisation précédente",
  "Satellit und Radar · vorherige Ansicht",
  "Satellite e radar · visualizzazione precedente",
  "Спутник и радар · предыдущий вид",
  "Супутник і радар · попередній вид",
  "卫星与雷达 · 上一视图"
 ],
 "Satélite meteorológico":[
  "Satélite meteorológico",
  "Satellite météorologique",
  "Wettersatellit",
  "Satellite meteorologico",
  "Метеорологический спутник",
  "Метеорологічний супутник",
  "气象卫星"
 ],
 "Satélite simulado":[
  "Satélite simulado",
  "Satellite simulé",
  "Simuliertes Satellitenbild",
  "Satellite simulato",
  "Смоделированный спутниковый снимок",
  "Змодельовані супутникові зображення",
  "模拟卫星图像"
 ],
 "Satélite ·":[
  "Satélite ·",
  "Satellite ·",
  "Satellit ·",
  "Satellite ·",
  "Спутник ·",
  "Супутник ·",
  "卫星 ·"
 ],
 "Se o IPMA impedir a incorporação,":[
  "Si el IPMA impide la incorporación,",
  "Si l’IPMA empêche l’intégration,",
  "Falls IPMA das Einbetten verhindert,",
  "Se IPMA impedisce l'incorporamento,",
  "Если IPMA блокирует встраивание,",
  "Якщо IPMA забороняє вбудовування,",
  "如果 IPMA 禁止嵌入，"
 ],
 "Seguinte ▶":[
  "Siguiente ▶",
  "Suivant ▶",
  "Weiter ▶",
  "Successivo ▶",
  "Следующий ▶",
  "Наступний ▶",
  "下一步 ▶"
 ],
 "Seleciona o separador para consultar os boletins.":[
  "Selecciona la pestaña para consultar los boletines.",
  "Sélectionnez l’onglet pour consulter les bulletins.",
  "Wähle die Registerkarte, um die Meldungen abzurufen.",
  "Seleziona la scheda per consultare i bollettini.",
  "Выберите вкладку для просмотра бюллетеней.",
  "Виберіть вкладку, щоб переглянути бюлетені.",
  "选择标签页查看报文。"
 ],
 "Seleciona um ponto do hodógrafo para consultar o vento e a altura estimada.":[
  "Selecciona un punto del hodógrafo para consultar el viento y la altura estimada.",
  "Sélectionnez un point de l’hodographe pour consulter le vent et la hauteur estimée.",
  "Wähle einen Punkt des Hodographen, um Wind und geschätzte Höhe abzurufen.",
  "Seleziona un punto dell'odografo per consultare vento e altezza stimata.",
  "Выберите точку годографа для просмотра ветра и оценочной высоты.",
  "Виберіть точку годографа, щоб переглянути вітер і розрахункову висоту.",
  "选择风矢端迹图上的点，查看风和估计高度。"
 ],
 "Seleciona um ponto para consultar o vento; R/L indicam os movimentos Bunkers quando disponíveis.":[
  "Selecciona un punto para consultar el viento; R/L indican los movimientos Bunkers cuando están disponibles.",
  "Sélectionnez un point pour consulter le vent ; R/L indiquent les mouvements Bunkers lorsqu’ils sont disponibles.",
  "Wähle einen Punkt, um den Wind abzurufen; R/L kennzeichnen Bunkers-Sturmbewegungen, sofern verfügbar.",
  "Seleziona un punto per consultare il vento; R/L indicano i movimenti Bunkers quando disponibili.",
  "Выберите точку для просмотра ветра; R/L обозначают движения Bunkers при их доступности.",
  "Виберіть точку, щоб переглянути вітер; R/L позначають рух Bunkers за його наявності.",
  "选择一个点查看风；R/L 表示可用的 Bunkers 移动方向。"
 ],
 "Selecionado":[
  "Seleccionado",
  "Sélectionné",
  "Ausgewählt",
  "Selezionato",
  "Выбрано",
  "Вибрано",
  "已选中"
 ],
 "Selecionar dia com previsão e observação coincidentes":[
  "Seleccionar día con previsión y observación coincidentes",
  "Sélectionner un jour où la prévision et l’observation coïncident",
  "Tag mit übereinstimmender Vorhersage und Beobachtung wählen",
  "Seleziona giorno con previsione e osservazione coincidenti",
  "Выбрать день с совпадающими прогнозом и наблюдением",
  "Вибрати день зі збігом прогнозу та спостереження",
  "选择预报与观测一致的日期"
 ],
 "Selecionar prazo do meteograma":[
  "Seleccionar plazo del meteograma",
  "Sélectionner l’échéance du météogramme",
  "Meteogramm-Zeitpunkt wählen",
  "Seleziona scadenza del meteogramma",
  "Выбрать срок метеограммы",
  "Вибрати строк метеограми",
  "选择气象图预报时效"
 ],
 "Selecionar previsão arquivada":[
  "Seleccionar previsión archivada",
  "Sélectionner la prévision archivée",
  "Archivierte Vorhersage wählen",
  "Seleziona previsione archiviata",
  "Выбрать архивный прогноз",
  "Вибрати архівний прогноз",
  "选择归档预报"
 ],
 "Sem METAR disponível":[
  "Sin METAR disponible",
  "Aucun METAR disponible",
  "Kein METAR verfügbar",
  "Nessun METAR disponibile",
  "Нет доступного METAR",
  "METAR відсутній",
  "无可用 METAR"
 ],
 "Sem TAF disponível":[
  "Sin TAF disponible",
  "Aucun TAF disponible",
  "Kein TAF verfügbar",
  "Nessun TAF disponibile",
  "Нет доступного TAF",
  "TAF відсутній",
  "无可用 TAF"
 ],
 "Sem aviso":[
  "Sin aviso",
  "Aucune vigilance",
  "Keine Warnung",
  "Nessun avviso",
  "Нет предупреждения",
  "Без попередження",
  "无预警"
 ],
 "Sem aviso ativo à hora selecionada":[
  "Sin aviso activo a la hora seleccionada",
  "Aucune vigilance active à l’heure sélectionnée",
  "Keine aktive Warnung zur gewählten Zeit",
  "Nessun avviso attivo all'ora selezionata",
  "Нет действующего предупреждения на выбранное время",
  "Немає чинних попереджень у вибраний час",
  "所选时刻无生效预警"
 ],
 "Sem avisos disponíveis.":[
  "No hay avisos disponibles.",
  "Aucune vigilance disponible.",
  "Keine Warnungen verfügbar.",
  "Nessun avviso disponibile.",
  "Нет доступных предупреждений.",
  "Немає доступних попереджень.",
  "无可用预警。"
 ],
 "Sem avisos em vigor ou planeados nas próximas 48 horas.":[
  "Sin avisos en vigor o previstos en las próximas 48 horas.",
  "Aucune vigilance en vigueur ou prévue dans les 48 prochaines heures.",
  "Keine gültigen oder geplanten Warnungen in den nächsten 48 Stunden.",
  "Nessun avviso in vigore o programmato nelle prossime 48 ore.",
  "Нет действующих или запланированных предупреждений на ближайшие 48 часов.",
  "Немає чинних або запланованих попереджень на наступні 48 годин.",
  "未来 48 小时无生效或计划预警。"
 ],
 "Sem avisos para os filtros selecionados.":[
  "Sin avisos para los filtros seleccionados.",
  "Aucune vigilance pour les filtres sélectionnés.",
  "Keine Warnungen für die ausgewählten Filter.",
  "Nessun avviso per i filtri selezionati.",
  "Нет предупреждений для выбранных фильтров.",
  "Немає попереджень за вибраними фільтрами.",
  "所选筛选条件下无预警。"
 ],
 "Sem boletins disponíveis nas últimas 24 horas.":[
  "No hay boletines disponibles en las últimas 24 horas.",
  "Aucun bulletin disponible au cours des 24 dernières heures.",
  "Keine Meldungen der letzten 24 Stunden verfügbar.",
  "Nessun bollettino disponibile nelle ultime 24 ore.",
  "Нет доступных бюллетеней за последние 24 часа.",
  "Немає доступних бюлетенів за останні 24 години.",
  "最近 24 小时无可用报文。"
 ],
 "Sem boletins disponíveis.":[
  "No hay boletines disponibles.",
  "Aucun bulletin disponible.",
  "Keine Meldungen verfügbar.",
  "Nessun bollettino disponibile.",
  "Нет доступных бюллетеней.",
  "Немає доступних бюлетенів.",
  "无可用报文。"
 ],
 "Sem dados":[
  "Sin datos",
  "Aucune donnée",
  "Keine Daten",
  "Nessun dato",
  "Нет данных",
  "Немає даних",
  "无数据"
 ],
 "Sem dados no período":[
  "Sin datos en el periodo",
  "Aucune donnée sur la période",
  "Keine Daten im Zeitraum",
  "Nessun dato nel periodo",
  "Нет данных за период",
  "Немає даних за період",
  "该时段无数据"
 ],
 "Sem dados novos":[
  "Sin datos nuevos",
  "Aucune nouvelle donnée",
  "Keine neuen Daten",
  "Nessun nuovo dato",
  "Нет новых данных",
  "Немає нових даних",
  "无新数据"
 ],
 "Sem dados novos · marcadores mantidos":[
  "Sin datos nuevos · marcadores conservados",
  "Aucune nouvelle donnée · marqueurs conservés",
  "Keine neuen Daten · Markierungen beibehalten",
  "Nessun nuovo dato · marcatori mantenuti",
  "Нет новых данных · маркеры сохранены",
  "Немає нових даних · маркери збережено",
  "无新数据 · 保留标记"
 ],
 "Sem dados recentes":[
  "Sin datos recientes",
  "Aucune donnée récente",
  "Keine aktuellen Daten",
  "Nessun dato recente",
  "Нет недавних данных",
  "Немає недавніх даних",
  "无近期数据"
 ],
 "Sem grelha publicada":[
  "Sin rejilla publicada",
  "Aucune grille publiée",
  "Kein Gitter veröffentlicht",
  "Nessuna griglia pubblicata",
  "Нет опубликованной сетки",
  "Немає опублікованої сітки",
  "无已发布网格"
 ],
 "Sem horas UTC publicadas":[
  "Sin horas UTC publicadas",
  "Aucun horaire UTC publié",
  "Keine UTC-Zeiten veröffentlicht",
  "Nessun orario UTC pubblicato",
  "Нет опубликованного времени UTC",
  "Немає опублікованого часу UTC",
  "无已发布 UTC 时次"
 ],
 "Sem imagens disponíveis":[
  "Sin imágenes disponibles",
  "Aucune image disponible",
  "Keine Bilder verfügbar",
  "Nessuna immagine disponibile",
  "Нет доступных снимков",
  "Немає доступних зображень",
  "无可用图像"
 ],
 "Sem imagens radar/Meteosat com horários UTC compatíveis. Desliga uma camada para a consultar isoladamente.":[
  "Sin imágenes radar/Meteosat con horarios UTC compatibles. Desactiva una capa para consultarla aisladamente.",
  "Aucune image radar/Meteosat avec horaires UTC compatibles. Désactivez une couche pour consulter l’autre séparément.",
  "Keine Radar-/Meteosat-Bilder mit kompatiblen UTC-Zeiten. Deaktiviere eine Ebene, um sie getrennt abzurufen.",
  "Nessuna immagine radar/Meteosat con orari UTC compatibili. Disattiva uno strato per consultarlo isolatamente.",
  "Нет снимков радара/Meteosat с совместимым временем UTC. Отключите один слой для отдельного просмотра другого.",
  "Немає зображень радара/Meteosat із сумісним часом UTC. Вимкніть один шар, щоб переглянути інший окремо.",
  "无 UTC 时次匹配的雷达/Meteosat 图像。关闭一个图层以单独查看另一个。"
 ],
 "Sem instantes disponíveis":[
  "Sin instantes disponibles",
  "Aucun instant disponible",
  "Keine Zeitpunkte verfügbar",
  "Nessun istante disponibile",
  "Нет доступных моментов времени",
  "Немає доступних часових відміток",
  "无可用时刻"
 ],
 "Sem par 12Z disponível":[
  "Sin par 12Z disponible",
  "Aucune paire 12Z disponible",
  "Kein 12Z-Paar verfügbar",
  "Nessuna coppia 12Z disponibile",
  "Нет доступной пары 12Z",
  "Немає доступної пари 12Z",
  "无可用 12Z 配对"
 ],
 "Sem passagens OCA disponíveis":[
  "Sin pasadas OCA disponibles",
  "Aucun passage OCA disponible",
  "Keine OCA-Überflüge verfügbar",
  "Nessun passaggio OCA disponibile",
  "Нет доступных проходов OCA",
  "Немає доступних проходів OCA",
  "无可用 OCA 过境"
 ],
 "Sem prazos válidos":[
  "Sin plazos válidos",
  "Aucune échéance valide",
  "Keine gültigen Vorhersagezeitpunkte",
  "Nessuna scadenza valida",
  "Нет действительных сроков",
  "Немає дійсних строків",
  "无有效预报时效"
 ],
 "Sem previsão ECMWF arquivada para as 12 UTC.":[
  "Sin previsión ECMWF archivada para las 12 UTC.",
  "Aucune prévision ECMWF archivée pour 12 UTC.",
  "Keine archivierte ECMWF-Vorhersage für 12 UTC.",
  "Nessuna previsione ECMWF archiviata per le 12 UTC.",
  "Нет архивного прогноза ECMWF на 12 UTC.",
  "Немає архівного прогнозу ECMWF на 12 UTC.",
  "无 12 UTC 的 ECMWF 归档预报。"
 ],
 "Sem sequência recente confirmada":[
  "Sin secuencia reciente confirmada",
  "Aucune séquence récente confirmée",
  "Keine aktuelle Sequenz bestätigt",
  "Nessuna sequenza recente confermata",
  "Нет подтверждённой недавней последовательности",
  "Немає підтвердженої недавньої послідовності",
  "无经确认的近期序列"
 ],
 "Sem série disponível nesta fonte; consultar produto oficial.":[
  "Sin serie disponible en esta fuente; consultar producto oficial.",
  "Aucune série disponible auprès de cette source ; consulter le produit officiel.",
  "Keine Reihe in dieser Quelle verfügbar; offizielles Produkt konsultieren.",
  "Nessuna serie disponibile da questa fonte; consultare il prodotto ufficiale.",
  "Нет ряда в этом источнике; см. официальный продукт.",
  "Немає доступного ряду в цьому джерелі; див. офіційний продукт.",
  "此来源无可用序列；请查阅官方产品。"
 ],
 "Sem vento para este prazo":[
  "Sin viento para este plazo",
  "Aucune donnée de vent pour cette échéance",
  "Kein Wind für diesen Vorhersagezeitpunkt",
  "Nessun dato vento per questa scadenza",
  "Нет данных ветра на этот срок",
  "Немає даних вітру для цього строку",
  "该预报时效无风场"
 ],
 "Sensação":[
  "Sensación térmica",
  "Ressenti",
  "Gefühlte Temperatur",
  "Percepita",
  "Ощущается как",
  "Відчувається",
  "体感温度"
 ],
 "Sensação —":[
  "Sensación térmica —",
  "Ressenti —",
  "Gefühlte Temperatur —",
  "Percepita —",
  "Ощущается как —",
  "Відчувається —",
  "体感温度 —"
 ],
 "Skew-T + Hodógrafo":[
  "Skew-T + Hodógrafo",
  "Skew-T + Hodographe",
  "Skew-T + Hodograph",
  "Skew-T + Odografo",
  "Skew-T + годограф",
  "Skew-T + Годограф",
  "Skew-T + 风矢端迹图"
 ],
 "Skew-T / log-P":[
  "Skew-T / log-P",
  "Skew-T / log-P",
  "Skew-T / log-P",
  "Skew-T / log-P",
  "Skew-T / log-P",
  "Skew-T / log-P",
  "Skew-T / log-P"
 ],
 "Skew-T e hodógrafo ECMWF para Lisboa, Porto e Beja":[
  "Skew-T y hodógrafo ECMWF para Lisboa, Oporto y Beja",
  "Skew-T et hodographe ECMWF pour Lisbonne, Porto et Beja",
  "ECMWF-Skew-T und -Hodograph für Lissabon, Porto und Beja",
  "Skew-T e odografo ECMWF per Lisbona, Porto e Beja",
  "Skew-T и годограф ECMWF для Лиссабона, Порту и Бежи",
  "Skew-T і годограф ECMWF для Лісабона, Порту й Бежі",
  "里斯本、波尔图和贝雅的 ECMWF Skew-T 及风矢端迹图"
 ],
 "Skew-T observado Lisboa às 12 UTC":[
  "Skew-T observado Lisboa a las 12 UTC",
  "Skew-T observé à Lisbonne à 12 UTC",
  "Beobachteter Skew-T Lissabon um 12 UTC",
  "Skew-T osservato Lisbona alle 12 UTC",
  "Наблюдаемый Skew-T Лиссабона на 12 UTC",
  "Спостережений Skew-T Лісабон на 12 UTC",
  "里斯本 12 UTC 实测 Skew-T"
 ],
 "Skew-T previsto ECMWF Lisboa às 12 UTC":[
  "Skew-T previsto ECMWF Lisboa a las 12 UTC",
  "Skew-T prévu ECMWF Lisbonne à 12 UTC",
  "ECMWF-prognostizierter Skew-T Lissabon um 12 UTC",
  "Skew-T previsto ECMWF Lisbona alle 12 UTC",
  "Прогнозный Skew-T ECMWF для Лиссабона на 12 UTC",
  "Прогнозований Skew-T ECMWF Лісабон на 12 UTC",
  "里斯本 12 UTC ECMWF 预报 Skew-T"
 ],
 "Skew-T: Porto, Lisboa e Beja":[
  "Skew-T: Oporto, Lisboa y Beja",
  "Skew-T : Porto, Lisbonne et Beja",
  "Skew-T: Porto, Lissabon und Beja",
  "Skew-T: Porto, Lisbona e Beja",
  "Skew-T: Порту, Лиссабон и Бежа",
  "Skew-T: Порту, Лісабон і Бежа",
  "Skew-T：波尔图、里斯本和贝雅"
 ],
 "Skew-T: Porto, Lisboa e Beja · previsão ECMWF IFS Open Data.":[
  "Skew-T: Oporto, Lisboa y Beja · previsión ECMWF IFS Open Data.",
  "Skew-T : Porto, Lisbonne et Beja · prévision ECMWF IFS Open Data.",
  "Skew-T: Porto, Lissabon und Beja · Vorhersage ECMWF IFS Open Data.",
  "Skew-T: Porto, Lisbona e Beja · previsione ECMWF IFS Open Data.",
  "Skew-T: Порту, Лиссабон и Бежа · прогноз ECMWF IFS Open Data.",
  "Skew-T: Порту, Лісабон і Бежа · прогноз ECMWF IFS Open Data.",
  "Skew-T：波尔图、里斯本和贝雅 · ECMWF IFS Open Data 预报。"
 ],
 "Sondagens incompletas":[
  "Sondeos incompletos",
  "Sondages incomplets",
  "Sondierungen unvollständig",
  "Sondaggi incompleti",
  "Неполные зондирования",
  "Неповні зондування",
  "探空不完整"
 ],
 "Sondagens previstas":[
  "Sondeos previstos",
  "Sondages prévus",
  "Prognosesondierungen",
  "Sondaggi previsti",
  "Прогнозные зондирования",
  "Прогнозні зондування",
  "预报探空"
 ],
 "Suspeito":[
  "Sospechoso",
  "Suspect",
  "Verdächtig",
  "Sospetto",
  "Подозрительные данные",
  "Підозрілий",
  "可疑"
 ],
 "Série temporal de raios X GOES":[
  "Serie temporal de rayos X GOES",
  "Série temporelle des rayons X GOES",
  "GOES-Röntgenstrahlungszeitreihe",
  "Serie temporale dei raggi X GOES",
  "Временной ряд рентгеновского излучения GOES",
  "Часовий ряд рентгенівського випромінювання GOES",
  "GOES X 射线时间序列"
 ],
 "Síntese":[
  "Síntesis",
  "Synthèse",
  "Übersicht",
  "Sintesi",
  "Сводка",
  "Огляд",
  "综述"
 ],
 "Síntese determinística do perfil, não uma previsão de ocorrência. Não avalia forçamento, convergência ou iniciação convectiva.":[
  "Síntesis determinista del perfil, no una previsión de ocurrencia. No evalúa forzamiento, convergencia ni iniciación convectiva.",
  "Synthèse déterministe du profil, pas une prévision d’occurrence. N’évalue ni le forçage, ni la convergence, ni l’initiation convective.",
  "Deterministische Profilübersicht, keine Ereignisvorhersage. Hebungsantrieb, Konvergenz und konvektive Auslösung werden nicht bewertet.",
  "Sintesi deterministica del profilo, non una previsione di occorrenza. Non valuta forzante, convergenza o innesco convettivo.",
  "Детерминированная сводка профиля, а не прогноз возникновения явлений. Не оценивает вынуждающие факторы, конвергенцию или инициацию конвекции.",
  "Детермінований огляд профілю, а не прогноз виникнення явища. Не оцінює форсування, конвергенцію або ініціацію конвекції.",
  "廓线的确定性综述，并非发生预报。不评估强迫条件、辐合或对流触发。"
 ],
 "TAF NOAA, recolhidos pelo MeteoFox":[
  "TAF NOAA, recopilados por MeteoFox",
  "TAF NOAA, recueillis par MeteoFox",
  "TAF NOAA, von MeteoFox gesammelt",
  "TAF NOAA, raccolti da MeteoFox",
  "TAF NOAA, полученные MeteoFox",
  "TAF NOAA, зібрані MeteoFox",
  "TAF NOAA，由 MeteoFox 收集"
 ],
 "TAF original":[
  "TAF original",
  "TAF original",
  "Original-TAF",
  "TAF originale",
  "Оригинальный TAF",
  "Оригінальний TAF",
  "原始 TAF"
 ],
 "TAF: sem dados / falha":[
  "TAF: sin datos / error",
  "TAF : aucune donnée / échec",
  "TAF: keine Daten / Fehler",
  "TAF: nessun dato / errore",
  "TAF: нет данных / ошибка",
  "TAF: немає даних / помилка",
  "TAF：无数据 / 失败"
 ],
 "TCU · potencial previsto · ft AGL (hPa)":[
  "TCU · potencial previsto · ft AGL (hPa)",
  "TCU · potentiel prévu · ft AGL (hPa)",
  "TCU · vorhergesagtes Potenzial · ft AGL (hPa)",
  "TCU · potenziale previsto · ft AGL (hPa)",
  "TCU · прогнозный потенциал · ft AGL (hPa)",
  "TCU · прогнозований потенціал · ft AGL (hPa)",
  "TCU · 预报潜势 · ft AGL (hPa)"
 ],
 "Tabela detalhada de todos os avisos importados":[
  "Tabla detallada de todos los avisos importados",
  "Tableau détaillé de tous les avis importés",
  "Detaillierte Tabelle aller importierten Warnungen",
  "Tabella dettagliata di tutti gli avvisi importati",
  "Подробная таблица всех импортированных предупреждений",
  "Докладна таблиця всіх імпортованих попереджень",
  "所有导入预警的详细表格"
 ],
 "Tabelas de cores METAR e categorias de voo":[
  "Tablas de colores METAR y categorías de vuelo",
  "Tableaux de couleurs METAR et catégories de vol",
  "METAR-Farbskalen und Flugwetterkategorien",
  "Tabelle dei colori METAR e categorie di volo",
  "Цветовые таблицы METAR и категории полёта",
  "Таблиці кольорів METAR і категорій польоту",
  "METAR 色标及飞行类别表"
 ],
 "Temperatura":[
  "Temperatura",
  "Température",
  "Temperatur",
  "Temperatura",
  "Температура",
  "Температура",
  "气温"
 ],
 "Temperatura (°C)":[
  "Temperatura (°C)",
  "Température (°C)",
  "Temperatur (°C)",
  "Temperatura (°C)",
  "Температура (°C)",
  "Температура (°C)",
  "气温 (°C)"
 ],
 "Temperatura a 2 m":[
  "Temperatura a 2 m",
  "Température à 2 m",
  "Temperatur in 2 m Höhe",
  "Temperatura a 2 m",
  "Температура на высоте 2 м",
  "Температура на висоті 2 m",
  "2 m 气温"
 ],
 "Temperatura a 2 m · °C":[
  "Temperatura a 2 m · °C",
  "Température à 2 m · °C",
  "Temperatur in 2 m Höhe · °C",
  "Temperatura a 2 m · °C",
  "Температура на высоте 2 м · °C",
  "Температура на висоті 2 m · °C",
  "2 m 气温 · °C"
 ],
 "Temperatura atual":[
  "Temperatura actual",
  "Température actuelle",
  "Aktuelle Temperatur",
  "Temperatura attuale",
  "Текущая температура",
  "Поточна температура",
  "当前气温"
 ],
 "Temperatura máxima":[
  "Temperatura máxima",
  "Température maximale",
  "Höchsttemperatur",
  "Temperatura massima",
  "Максимальная температура",
  "Максимальна температура",
  "最高气温"
 ],
 "Temperatura máxima (°C)":[
  "Temperatura máxima (°C)",
  "Température maximale (°C)",
  "Höchsttemperatur (°C)",
  "Temperatura massima (°C)",
  "Максимальная температура (°C)",
  "Максимальна температура (°C)",
  "最高气温 (°C)"
 ],
 "Temperatura mínima":[
  "Temperatura mínima",
  "Température minimale",
  "Tiefsttemperatur",
  "Temperatura minima",
  "Минимальная температура",
  "Мінімальна температура",
  "最低气温"
 ],
 "Temperatura mínima (°C)":[
  "Temperatura mínima (°C)",
  "Température minimale (°C)",
  "Tiefsttemperatur (°C)",
  "Temperatura minima (°C)",
  "Минимальная температура (°C)",
  "Мінімальна температура (°C)",
  "最低气温 (°C)"
 ],
 "Temperatura °C":[
  "Temperatura °C",
  "Température °C",
  "Temperatur °C",
  "Temperatura °C",
  "Температура °C",
  "Температура °C",
  "气温 °C"
 ],
 "Temperatura °C · linhas inclinadas: isotérmicas":[
  "Temperatura °C · líneas inclinadas: isotermas",
  "Température °C · lignes inclinées : isothermes",
  "Temperatur °C · geneigte Linien: Isothermen",
  "Temperatura °C · linee inclinate: isoterme",
  "Температура °C · наклонные линии: изотермы",
  "Температура °C · похилі лінії: ізотерми",
  "气温 °C · 斜线：等温线"
 ],
 "Tempestades geomagnéticas":[
  "Tormentas geomagnéticas",
  "Tempêtes géomagnétiques",
  "Geomagnetische Stürme",
  "Tempeste geomagnetiche",
  "Геомагнитные бури",
  "Геомагнітні бурі",
  "地磁暴"
 ],
 "Tempo frio":[
  "Tiempo frío",
  "Temps froid",
  "Kaltes Wetter",
  "Freddo",
  "Холодная погода",
  "Холодна погода",
  "寒冷天气"
 ],
 "Tempo quente":[
  "Tiempo cálido",
  "Temps chaud",
  "Heißes Wetter",
  "Caldo",
  "Жаркая погода",
  "Спекотна погода",
  "炎热天气"
 ],
 "Termodinâmica":[
  "Termodinámica",
  "Thermodynamique",
  "Thermodynamik",
  "Termodinamica",
  "Термодинамика",
  "Термодинаміка",
  "热力学"
 ],
 "Termodinâmica MetPy indisponível:":[
  "Termodinámica MetPy no disponible:",
  "Thermodynamique MetPy indisponible :",
  "MetPy-Thermodynamik nicht verfügbar:",
  "Termodinamica MetPy non disponibile:",
  "Термодинамика MetPy недоступна:",
  "Термодинаміка MetPy недоступна:",
  "MetPy 热力学不可用："
 ],
 "Termodinâmica convectiva":[
  "Termodinámica convectiva",
  "Thermodynamique convective",
  "Konvektive Thermodynamik",
  "Termodinamica convettiva",
  "Термодинамика конвекции",
  "Термодинаміка конвекції",
  "对流热力学"
 ],
 "Termodinâmica convectiva experimental":[
  "Termodinámica convectiva experimental",
  "Thermodynamique convective expérimentale",
  "Experimentelle konvektive Thermodynamik",
  "Termodinamica convettiva sperimentale",
  "Экспериментальная термодинамика конвекции",
  "Експериментальна термодинаміка конвекції",
  "实验性对流热力学"
 ],
 "Termodinâmica convectiva · MetPy / ECMWF":[
  "Termodinámica convectiva · MetPy / ECMWF",
  "Thermodynamique convective · MetPy / ECMWF",
  "Konvektive Thermodynamik · MetPy / ECMWF",
  "Termodinamica convettiva · MetPy / ECMWF",
  "Термодинамика конвекции · MetPy / ECMWF",
  "Термодинаміка конвекції · MetPy / ECMWF",
  "对流热力学 · MetPy / ECMWF"
 ],
 "Termos":[
  "Términos",
  "Conditions",
  "Nutzungsbedingungen",
  "Termini",
  "Условия",
  "Умови",
  "条款"
 ],
 "Teto":[
  "Techo",
  "Plafond",
  "Hauptwolkenuntergrenze",
  "Ceiling",
  "Высота нижней границы облаков",
  "Нижня межа хмар",
  "云幕高"
 ],
 "Teto indeterminado (VV/// ou nuvens sem altura)":[
  "Techo indeterminado (VV/// o nubes sin altura)",
  "Plafond indéterminé (VV/// ou nuages sans hauteur indiquée)",
  "Hauptwolkenuntergrenze unbestimmt (VV/// oder Wolken ohne Höhenangabe)",
  "Ceiling indeterminato (VV/// o nubi senza altezza)",
  "Высота нижней границы облаков не определена (VV/// или облака без указанной высоты)",
  "Нижня межа хмар не визначена (VV/// або хмари без висоти)",
  "云幕高不确定（VV/// 或云层无高度）"
 ],
 "Teto:":[
  "Techo:",
  "Plafond :",
  "Hauptwolkenuntergrenze:",
  "Ceiling:",
  "Высота нижней границы облаков:",
  "Нижня межа хмар:",
  "云幕高："
 ],
 "Tipo":[
  "Tipo",
  "Type",
  "Typ",
  "Tipo",
  "Тип",
  "Тип",
  "类型"
 ],
 "Todas as estações":[
  "Todas las estaciones",
  "Toutes les stations",
  "Alle Stationen",
  "Tutte le stazioni",
  "Все станции",
  "Усі станції",
  "所有站点"
 ],
 "Todas as estações ·":[
  "Todas las estaciones ·",
  "Toutes les stations ·",
  "Alle Stationen ·",
  "Tutte le stazioni ·",
  "Все станции ·",
  "Усі станції ·",
  "所有站点 ·"
 ],
 "Todas as unidades":[
  "Todas las unidades",
  "Toutes les unités",
  "Alle Einheiten",
  "Tutte le unità",
  "Все единицы",
  "Усі підрозділи",
  "所有单位"
 ],
 "Todos":[
  "Todos",
  "Tous",
  "Alle",
  "Tutti",
  "Все",
  "Усі",
  "全部"
 ],
 "Todos os níveis":[
  "Todos los niveles",
  "Tous les niveaux",
  "Alle Niveaus",
  "Tutti i livelli",
  "Все уровни",
  "Усі рівні",
  "所有层次"
 ],
 "Topo termodinâmico":[
  "Tope termodinámico",
  "Sommet thermodynamique",
  "Thermodynamische Obergrenze",
  "Sommità termodinamica",
  "Термодинамическая верхняя граница",
  "Термодинамічна вершина",
  "热力学顶高"
 ],
 "Topográfico":[
  "Topográfico",
  "Topographique",
  "Topografisch",
  "Topografico",
  "Топографический",
  "Топографічна",
  "地形"
 ],
 "Traços":[
  "Trazas",
  "Traces",
  "Spuren",
  "Tracce",
  "Следы",
  "Сліди",
  "微量"
 ],
 "Três níveis":[
  "Tres niveles",
  "Trois niveaux",
  "Drei Niveaus",
  "Tre livelli",
  "Три уровня",
  "Три рівні",
  "三个层次"
 ],
 "UTC · Chuva":[
  "UTC · Lluvia",
  "UTC · Pluie",
  "UTC · Regen",
  "UTC · Pioggia",
  "UTC · Дождь",
  "UTC · Дощ",
  "UTC · 降雨"
 ],
 "UTC · Осадки":[
  "UTC · Precipitación",
  "UTC · Précipitations",
  "UTC · Niederschlag",
  "UTC · Precipitazioni",
  "UTC · Осадки",
  "UTC · Опади",
  "UTC · 降水"
 ],
 "UTC. Camada média 100 hPa; parcela mais instável pesquisada até 300 hPa. Níveis isobáricos limitados; análise experimental, não aviso meteorológico.":[
  "UTC. Capa media 100 hPa; parcela más inestable buscada hasta 300 hPa. Niveles isobáricos limitados; análisis experimental, no aviso meteorológico.",
  "UTC. Couche moyenne 100 hPa ; parcelle la plus instable recherchée jusqu’à 300 hPa. Niveaux isobariques limités ; analyse expérimentale, pas une vigilance météorologique.",
  "UTC. Über 100 hPa gemittelte Schicht; Suche nach instabilstem Luftpaket bis 300 hPa. Begrenzte isobare Niveaus; experimentelle Analyse, keine Wetterwarnung.",
  "UTC. Strato medio 100 hPa; ricerca della parcella più instabile fino a 300 hPa. Livelli isobarici limitati; analisi sperimentale, non avviso meteorologico.",
  "UTC. Усреднённый слой 100 hPa; наиболее неустойчивая частица воздуха ищется в слое до 300 hPa. Ограниченные изобарические уровни; экспериментальный анализ, а не метеорологическое предупреждение.",
  "UTC. Усереднений шар 100 hPa; пошук найбільш нестійкої частинки до 300 hPa. Обмежені ізобаричні рівні; експериментальний аналіз, не метеорологічне попередження.",
  "UTC。100 hPa 平均层；在最低 300 hPa 内搜索最不稳定气块。等压层有限；实验性分析，并非气象预警。"
 ],
 "Unidade":[
  "Unidad",
  "Unité",
  "Einheit",
  "Unità",
  "Единица",
  "Підрозділ",
  "单位"
 ],
 "University of Wyoming, TEMP FM35. Ponto de orvalho derivado de temperatura e humidade relativa; índices recalculados pelo motor experimental MeteoFox. Não são índices oficiais da estação.":[
  "University of Wyoming, TEMP FM35. Punto de rocío derivado de temperatura y humedad relativa; índices recalculados por el motor experimental MeteoFox. No son índices oficiales de la estación.",
  "University of Wyoming, TEMP FM35. Point de rosée dérivé de la température et de l’humidité relative ; indices recalculés par le moteur expérimental MeteoFox. Ce ne sont pas des indices officiels de la station.",
  "University of Wyoming, TEMP FM35. Taupunkt aus Temperatur und relativer Luftfeuchte abgeleitet; Indizes mit der experimentellen MeteoFox-Engine neu berechnet. Es handelt sich nicht um offizielle Stationsindizes.",
  "University of Wyoming, TEMP FM35. Punto di rugiada derivato da temperatura e umidità relativa; indici ricalcolati dal motore sperimentale MeteoFox. Non sono indici ufficiali della stazione.",
  "University of Wyoming, TEMP FM35. Точка росы получена из температуры и относительной влажности; индексы пересчитаны экспериментальным механизмом MeteoFox. Это не официальные индексы станции.",
  "University of Wyoming, TEMP FM35. Точка роси отримана з температури й відносної вологості; індекси перераховано експериментальним модулем MeteoFox. Це не офіційні індекси станції.",
  "University of Wyoming，TEMP FM35。露点由气温和相对湿度推导；指数由 MeteoFox 实验引擎重新计算，并非站点官方指数。"
 ],
 "VENTO (kt)":[
  "VIENTO (kt)",
  "VENT (kt)",
  "WIND (kt)",
  "VENTO (kt)",
  "ВЕТЕР (kt)",
  "ВІТЕР (kt)",
  "风 (kt)"
 ],
 "VIS / GeoColour":[
  "VIS / GeoColour",
  "VIS / GeoColour",
  "VIS / GeoColour",
  "VIS / GeoColour",
  "VIS / GeoColour",
  "VIS / GeoColour",
  "VIS / GeoColour"
 ],
 "VIS indisponível":[
  "VIS no disponible",
  "VIS indisponible",
  "VIS nicht verfügbar",
  "VIS non disponibile",
  "VIS недоступен",
  "VIS недоступний",
  "VIS 不可用"
 ],
 "Validade 12Z inválida":[
  "Validez 12Z no válida",
  "Validité 12Z invalide",
  "Ungültige 12Z-Gültigkeit",
  "Validità 12Z non valida",
  "Недействительный срок 12Z",
  "Недійсний час дії 12Z",
  "12Z 有效时刻无效"
 ],
 "Validade dos avisos:":[
  "Validez de los avisos:",
  "Validité des vigilances :",
  "Gültigkeit der Warnungen:",
  "Validità degli avvisi:",
  "Срок действия предупреждений:",
  "Термін дії попереджень:",
  "预警有效期："
 ],
 "Validade observada (UTC)":[
  "Validez observada (UTC)",
  "Validité observée (UTC)",
  "Beobachtungszeit (UTC)",
  "Validità osservata (UTC)",
  "Срок наблюдения (UTC)",
  "Час спостереження (UTC)",
  "观测有效时刻 (UTC)"
 ],
 "Valor ECMWF inválido:":[
  "Valor ECMWF no válido:",
  "Valeur ECMWF invalide :",
  "Ungültiger ECMWF-Wert:",
  "Valore ECMWF non valido:",
  "Недопустимое значение ECMWF:",
  "Недійсне значення ECMWF:",
  "ECMWF 数值无效："
 ],
 "Valência":[
  "Valencia",
  "Valence",
  "Valencia",
  "Valencia",
  "Валенсия",
  "Валенсія",
  "瓦伦西亚"
 ],
 "Valência · Валенсия":[
  "Valencia",
  "Valence · Валенсия",
  "Valencia · Валенсия",
  "Valencia",
  "Валенсия",
  "Валенсія",
  "瓦伦西亚"
 ],
 "Variável":[
  "Variable",
  "Variable",
  "Variable",
  "Variabile",
  "Параметр",
  "Параметр",
  "变量"
 ],
 "Velocidade":[
  "Velocidad",
  "Vitesse",
  "Geschwindigkeit",
  "Velocità",
  "Скорость",
  "Швидкість",
  "速度"
 ],
 "Velocidade da animação:":[
  "Velocidad de la animación:",
  "Vitesse de l’animation :",
  "Animationsgeschwindigkeit:",
  "Velocità dell'animazione:",
  "Скорость анимации:",
  "Швидкість анімації:",
  "动画速度："
 ],
 "Velocidade da animação: 1 vez":[
  "Velocidad de la animación: 1 vez",
  "Vitesse de l’animation : 1 fois",
  "Animationsgeschwindigkeit: 1-fach",
  "Velocità dell'animazione: 1 volta",
  "Скорость анимации: 1×",
  "Швидкість анімації: 1 раз",
  "动画速度：1 倍"
 ],
 "Velocidade · km/s":[
  "Velocidad · km/s",
  "Vitesse · km/s",
  "Geschwindigkeit · km/s",
  "Velocità · km/s",
  "Скорость · км/с",
  "Швидкість · km/s",
  "速度 · km/s"
 ],
 "Velocidade:":[
  "Velocidad:",
  "Vitesse :",
  "Geschwindigkeit:",
  "Velocità:",
  "Скорость:",
  "Швидкість:",
  "速度："
 ],
 "Velocidade: 1×":[
  "Velocidad: 1×",
  "Vitesse : 1×",
  "Geschwindigkeit: 1×",
  "Velocità: 1×",
  "Скорость: 1×",
  "Швидкість: 1×",
  "速度：1×"
 ],
 "Vento":[
  "Viento",
  "Vent",
  "Wind",
  "Vento",
  "Ветер",
  "Вітер",
  "风"
 ],
 "Vento a":[
  "Viento a",
  "Vent à",
  "Wind in",
  "Vento a",
  "Ветер на высоте",
  "Вітер на",
  "风，高度为"
 ],
 "Vento a 10 m":[
  "Viento a 10 m",
  "Vent à 10 m",
  "Wind in 10 m Höhe",
  "Vento a 10 m",
  "Ветер на высоте 10 м",
  "Вітер на висоті 10 m",
  "10 m 风"
 ],
 "Vento a 10 m · kt":[
  "Viento a 10 m · kt",
  "Vent à 10 m · kt",
  "Wind in 10 m Höhe · kt",
  "Vento a 10 m · kt",
  "Ветер на высоте 10 м · kt",
  "Вітер на висоті 10 m · kt",
  "10 m 风 · kt"
 ],
 "Vento em kt":[
  "Viento en kt",
  "Vent en kt",
  "Wind in kt",
  "Vento in kt",
  "Ветер в kt",
  "Вітер у kt",
  "风，单位 kt"
 ],
 "Vento em kt · eixos U/V · níveis de pressão, não camadas de altitude fixa":[
  "Viento en kt · ejes U/V · niveles de presión, no capas de altitud fija",
  "Vent en kt · axes U/V · niveaux de pression, pas des couches d’altitude fixe",
  "Wind in kt · U/V-Achsen · Druckniveaus, keine festen Höhenschichten",
  "Vento in kt · assi U/V · livelli di pressione, non strati di altitudine fissa",
  "Ветер в kt · оси U/V · уровни давления, а не слои фиксированной высоты",
  "Вітер у kt · осі U/V · рівні тиску, а не фіксовані висотні шари",
  "风，单位 kt · U/V 轴 · 气压层，并非固定高度层"
 ],
 "Vento indisponível":[
  "Viento no disponible",
  "Vent indisponible",
  "Wind nicht verfügbar",
  "Vento non disponibile",
  "Ветер недоступен",
  "Вітер недоступний",
  "风场不可用"
 ],
 "Vento médio":[
  "Viento medio",
  "Vent moyen",
  "Mittlerer Wind",
  "Vento medio",
  "Средний ветер",
  "Середній вітер",
  "平均风"
 ],
 "Vento médio (kt)":[
  "Viento medio (kt)",
  "Vent moyen (kt)",
  "Mittlerer Wind (kt)",
  "Vento medio (kt)",
  "Средний ветер (kt)",
  "Середній вітер (kt)",
  "平均风 (kt)"
 ],
 "Vento médio ·":[
  "Viento medio ·",
  "Vent moyen ·",
  "Mittlerer Wind ·",
  "Vento medio ·",
  "Средний ветер ·",
  "Середній вітер ·",
  "平均风 ·"
 ],
 "Vento perto da superfície insuficiente":[
  "Viento cerca de superficie insuficiente",
  "Vent proche de la surface insuffisant",
  "Unzureichende Winddaten in Bodennähe",
  "Vento vicino alla superficie insufficiente",
  "Недостаточно данных приземного ветра",
  "Недостатньо даних приземного вітру",
  "近地面风场不足"
 ],
 "Vento solar":[
  "Viento solar",
  "Vent solaire",
  "Sonnenwind",
  "Vento solare",
  "Солнечный ветер",
  "сонячний вітер",
  "太阳风"
 ],
 "Vento solar propagado":[
  "Viento solar propagado",
  "Vent solaire propagé",
  "Propagierter Sonnenwind",
  "Vento solare propagato",
  "Распространяющийся солнечный ветер",
  "Поширений сонячний вітер",
  "传播至地球的太阳风"
 ],
 "Vento solar propagado · série NOAA da última hora (UTC)":[
  "Viento solar propagado · serie NOAA de la última hora (UTC)",
  "Vent solaire propagé · série NOAA de la dernière heure (UTC)",
  "Propagierter Sonnenwind · NOAA-Reihe der letzten Stunde (UTC)",
  "Vento solare propagato · serie NOAA dell'ultima ora (UTC)",
  "Распространяющийся солнечный ветер · ряд NOAA за последний час (UTC)",
  "Поширений сонячний вітер · ряд NOAA за останню годину (UTC)",
  "传播至地球的太阳风 · NOAA 最近一小时序列 (UTC)"
 ],
 "Vento solar · histórico recente":[
  "Viento solar · historial reciente",
  "Vent solaire · historique récent",
  "Sonnenwind · jüngster Verlauf",
  "Vento solare · storico recente",
  "Солнечный ветер · недавняя история",
  "Сонячний вітер · недавня історія",
  "太阳风 · 近期历史"
 ],
 "Vento: direção de origem e velocidade (kt) por nível":[
  "Viento: dirección de origen y velocidad (kt) por nivel",
  "Vent : direction d’origine et vitesse (kt) par niveau",
  "Wind: Herkunftsrichtung und Geschwindigkeit (kt) je Niveau",
  "Vento: direzione di provenienza e velocità (kt) per livello",
  "Ветер: направление, откуда дует, и скорость (kt) по уровням",
  "Вітер: напрямок звідки дме та швидкість (kt) за рівнями",
  "风：各层来向和速度 (kt)"
 ],
 "Ventos insuficientes para o hodógrafo":[
  "Vientos insuficientes para el hodógrafo",
  "Données de vent insuffisantes pour l’hodographe",
  "Unzureichende Winddaten für den Hodographen",
  "Venti insufficienti per l'odografo",
  "Недостаточно данных ветра для годографа",
  "Недостатньо даних вітру для годографа",
  "风数据不足，无法绘制风矢端迹图"
 ],
 "Visibilidade":[
  "Visibilidad",
  "Visibilité",
  "Sichtweite",
  "Visibilità",
  "Видимость",
  "Видимість",
  "能见度"
 ],
 "Visibilidade ou informação de nebulosidade ausente/não reconhecida":[
  "Visibilidad o información de nubosidad ausente/no reconocida",
  "Information sur la visibilité ou la nébulosité absente/non reconnue",
  "Fehlende/nicht erkannte Sichtweiten- oder Bewölkungsangaben",
  "Visibilità o informazioni di nuvolosità assenti/non riconosciute",
  "Данные о видимости или облачности отсутствуют/не распознаны",
  "Відсутня/нерозпізнана видимість або інформація про хмарність",
  "能见度或云量信息缺失/无法识别"
 ],
 "Visibilidade:":[
  "Visibilidad:",
  "Visibilité :",
  "Sichtweite:",
  "Visibilità:",
  "Видимость:",
  "Видимість:",
  "能见度："
 ],
 "Visualização anterior mantida durante a validação. No mapa grande podes combinar satélite, radar e METAR.":[
  "Visualización anterior conservada durante la validación. En el mapa grande puedes combinar satélite, radar y METAR.",
  "Visualisation précédente conservée pendant la validation. Sur la grande carte, vous pouvez combiner satellite, radar et METAR.",
  "Vorherige Ansicht während der Validierung beibehalten. In der großen Karte lassen sich Satellit, Radar und METAR kombinieren.",
  "Visualizzazione precedente mantenuta durante la convalida. Nella mappa a schermo intero puoi combinare satellite, radar e METAR.",
  "Во время проверки сохранён предыдущий вид. На большой карте можно совместить спутник, радар и METAR.",
  "Попередній вид збережено під час перевірки. На великій карті можна поєднати супутник, радар і METAR.",
  "验证期间保留上一视图。在大型地图中可以叠加卫星、雷达和 METAR。"
 ],
 "Visualização de nebulosidade e evolução das massas de nuvens sobre Portugal":[
  "Visualización de nubosidad y evolución de las masas de nubes sobre Portugal",
  "Visualisation de la nébulosité et de l’évolution des masses nuageuses sur le Portugal",
  "Darstellung der Bewölkung und Entwicklung der Wolkenmassen über Portugal",
  "Visualizzazione della nuvolosità e dell'evoluzione delle masse nuvolose sul Portogallo",
  "Визуализация облачности и движения облачных масс над Португалией",
  "Відображення хмарності та розвитку хмарних мас над Португалією",
  "显示葡萄牙上空的云量及云团演变"
 ],
 "Voltar ao MeteoFox":[
  "Volver a MeteoFox",
  "Retour à MeteoFox",
  "Zurück zu MeteoFox",
  "Torna a MeteoFox",
  "Вернуться в MeteoFox",
  "Повернутися до MeteoFox",
  "返回 MeteoFox"
 ],
 "Voltar ao MeteoFox · Produtos":[
  "Volver a MeteoFox · Productos",
  "Retour à MeteoFox · Produits",
  "Zurück zu MeteoFox · Produkte",
  "Torna a MeteoFox · Prodotti",
  "Вернуться в MeteoFox · Продукты",
  "Повернутися до MeteoFox · Продукти",
  "返回 MeteoFox · 产品"
 ],
 "Voltar à página principal do MeteoFox":[
  "Volver a la página principal de MeteoFox",
  "Retour à la page d’accueil de MeteoFox",
  "Zurück zur MeteoFox-Hauptseite",
  "Torna alla pagina principale di MeteoFox",
  "Вернуться на главную страницу MeteoFox",
  "Повернутися на головну сторінку MeteoFox",
  "返回 MeteoFox 主页"
 ],
 "Voo:":[
  "Vuelo:",
  "Vol :",
  "Flugwetter:",
  "Volo:",
  "Полёт:",
  "Політ:",
  "飞行："
 ],
 "Válido até":[
  "Válido hasta",
  "Valide jusqu’à",
  "Gültig bis",
  "Valido fino a",
  "Действует до",
  "Дійсний до",
  "有效至"
 ],
 "Windy · camada de satélite":[
  "Windy · capa de satélite",
  "Windy · couche satellite",
  "Windy · Satellitenebene",
  "Windy · strato satellitare",
  "Windy · спутниковый слой",
  "Windy · супутниковий шар",
  "Windy · 卫星图层"
 ],
 "a 2 metros":[
  "a 2 metros",
  "à 2 mètres",
  "in 2 Metern Höhe",
  "a 2 metri",
  "на высоте 2 метров",
  "на висоті 2 метри",
  "2 米高度"
 ],
 "a aguardar METAR":[
  "esperando METAR",
  "en attente du METAR",
  "warte auf METAR",
  "in attesa di METAR",
  "ожидание METAR",
  "очікування METAR",
  "等待 METAR"
 ],
 "a aguardar boletins":[
  "esperando boletines",
  "en attente des bulletins",
  "warte auf Meldungen",
  "in attesa dei bollettini",
  "ожидание бюллетеней",
  "очікування бюлетенів",
  "等待报文"
 ],
 "a verificar ligação.":[
  "comprobando conexión.",
  "vérification de la connexion.",
  "Verbindung wird geprüft.",
  "verifica della connessione.",
  "проверка подключения.",
  "перевірка з’єднання.",
  "正在检查连接。"
 ],
 "abrir o tefigrama no IPMA":[
  "abrir el tefigrama en IPMA",
  "ouvrir le téphigramme sur IPMA",
  "Tephigramm bei IPMA öffnen",
  "apri il tefigramma su IPMA",
  "открыть тефиграмму в IPMA",
  "відкрити тефіграму в IPMA",
  "在 IPMA 中打开温熵图"
 ],
 "absorção HF":[
  "absorción HF",
  "absorption HF",
  "HF-Absorption",
  "assorbimento HF",
  "поглощение КВ",
  "поглинання HF",
  "HF 吸收"
 ],
 "aeródromo":[
  "aeródromo",
  "aérodrome",
  "Flugplatz",
  "aerodromo",
  "аэродром",
  "аеродром",
  "机场"
 ],
 "aeródromos":[
  "aeródromos",
  "aérodromes",
  "Flugplätze",
  "aerodromi",
  "аэродромы",
  "аеродроми",
  "机场"
 ],
 "aeródromos no mapa":[
  "aeródromos en el mapa",
  "aérodromes sur la carte",
  "Flugplätze auf der Karte",
  "aerodromi sulla mappa",
  "аэродромы на карте",
  "аеродроми на карті",
  "地图上的机场"
 ],
 "aeródromos no mapa ·":[
  "aeródromos en el mapa ·",
  "aérodromes sur la carte ·",
  "Flugplätze auf der Karte ·",
  "aerodromi sulla mappa ·",
  "аэродромы на карте ·",
  "аеродроми на карті ·",
  "地图上的机场 ·"
 ],
 "aeródromos ·":[
  "aeródromos ·",
  "aérodromes ·",
  "Flugplätze ·",
  "aerodromi ·",
  "аэродромы ·",
  "аеродроми ·",
  "机场 ·"
 ],
 "alturas AGL aproximadas (integração hipsométrica). Shear vetorial em kt; SRH com movimento Bunkers à direita. Direção de deslocação da tempestade (para onde vai).":[
  "alturas AGL aproximadas (integración hipsométrica). Cizalladura vectorial en kt; SRH con movimiento Bunkers a la derecha. Dirección de desplazamiento de la tormenta (hacia donde va).",
  "hauteurs AGL approximatives (intégration hypsométrique). Cisaillement vectoriel en kt ; SRH avec mouvement Bunkers à droite. Direction de déplacement de l’orage (vers laquelle il se dirige).",
  "angenäherte AGL-Höhen (hypsometrische Integration). Vektorielle Windscherung in kt; SRH mit rechtsziehender Bunkers-Sturmbewegung. Zugrichtung des Gewitters (wohin es zieht).",
  "altezze AGL approssimative (integrazione ipsometrica). Shear vettoriale in kt; SRH con movimento Bunkers a destra. Direzione di spostamento del temporale (verso dove si dirige).",
  "приблизительные высоты AGL (гипсометрическое интегрирование). Векторный сдвиг ветра в kt; SRH с правым движением Bunkers. Направление движения грозы (куда она движется).",
  "приблизні висоти AGL (гіпсометричне інтегрування). Векторний зсув вітру в kt; SRH із рухом Bunkers праворуч. Напрямок переміщення грози (куди рухається).",
  "近似 AGL 高度（测高积分）。矢量风切变单位为 kt；SRH 采用 Bunkers 右移计算。风暴移动方向（去向）。"
 ],
 "amostras":[
  "muestras",
  "échantillons",
  "Stichproben",
  "campioni",
  "образцы",
  "зразки",
  "样本"
 ],
 "amostras · valores de fonte NOAA":[
  "muestras · valores de fuente NOAA",
  "échantillons · valeurs de source NOAA",
  "Stichproben · NOAA-Quellwerte",
  "campioni · valori da NOAA",
  "образцы · значения из источника NOAA",
  "зразки · значення з джерела NOAA",
  "样本 · NOAA 来源数值"
 ],
 "animação temporal":[
  "animación temporal",
  "animation temporelle",
  "zeitliche Animation",
  "animazione temporale",
  "анимация по времени",
  "анімація в часі",
  "时间动画"
 ],
 "associações":[
  "asociaciones",
  "associations",
  "Zuordnungen",
  "associazioni",
  "соответствия",
  "асоціації",
  "关联"
 ],
 "atividade elétrica observada":[
  "actividad eléctrica observada",
  "activité électrique observée",
  "beobachtete elektrische Aktivität",
  "attività elettrica osservata",
  "наблюдаемая электрическая активность",
  "спостережена електрична активність",
  "观测闪电活动"
 ],
 "boletins ICAO":[
  "boletines ICAO",
  "bulletins ICAO",
  "ICAO-Meldungen",
  "bollettini ICAO",
  "бюллетени ICAO",
  "бюлетені ICAO",
  "ICAO 报文"
 ],
 "boletins consultados":[
  "boletines consultados",
  "bulletins consultés",
  "abgerufene Meldungen",
  "bollettini consultati",
  "запрошенные бюллетени",
  "переглянуті бюлетені",
  "已查询报文"
 ],
 "camada de satélite":[
  "capa de satélite",
  "couche satellite",
  "Satellitenebene",
  "strato satellitare",
  "спутниковый слой",
  "супутниковий шар",
  "卫星图层"
 ],
 "camadas fixas":[
  "capas fijas",
  "couches fixes",
  "feste Schichten",
  "strati fissi",
  "фиксированные слои",
  "фіксовані шари",
  "固定层"
 ],
 "campo ausente":[
  "campo ausente",
  "champ manquant",
  "fehlendes Feld",
  "campo assente",
  "поле отсутствует",
  "відсутнє поле",
  "缺少字段"
 ],
 "ciclo não indicado pela API":[
  "ciclo no indicado por la API",
  "cycle non indiqué par l’API",
  "Lauf nicht von der API angegeben",
  "ciclo non indicato dall'API",
  "цикл не указан API",
  "цикл не вказано API",
  "API 未注明起报"
 ],
 "cinemática estimada":[
  "cinemática estimada",
  "cinématique estimée",
  "geschätzte Kinematik",
  "cinematica stimata",
  "оценочная кинематика",
  "розрахункова кінематика",
  "估计运动学参数"
 ],
 "classificação indicativa":[
  "clasificación indicativa",
  "classification indicative",
  "indikative Klassifizierung",
  "classificazione indicativa",
  "ориентировочная классификация",
  "орієнтовна класифікація",
  "指示性分类"
 ],
 "clicar para ampliar":[
  "pulsar para ampliar",
  "cliquer pour agrandir",
  "zum Vergrößern klicken",
  "clicca per ingrandire",
  "нажмите для увеличения",
  "натисніть, щоб збільшити",
  "点击放大"
 ],
 "com dados no período":[
  "con datos en el periodo",
  "avec données sur la période",
  "mit Daten im Zeitraum",
  "con dati nel periodo",
  "с данными за период",
  "з даними за період",
  "时段内有数据"
 ],
 "com dados no período ·":[
  "con datos en el periodo ·",
  "avec données sur la période ·",
  "mit Daten im Zeitraum ·",
  "con dati nel periodo ·",
  "с данными за период ·",
  "з даними за період ·",
  "时段内有数据 ·"
 ],
 "comparação meteorológica":[
  "comparación meteorológica",
  "comparaison météorologique",
  "meteorologischer Vergleich",
  "confronto meteorologico",
  "метеорологическое сравнение",
  "метеорологічне порівняння",
  "气象比较"
 ],
 "consulta":[
  "consulta",
  "consultation",
  "Abfrage",
  "consultazione",
  "запрос",
  "запит",
  "查询"
 ],
 "consultar ligações oficiais":[
  "consultar enlaces oficiales",
  "consulter les liens officiels",
  "offizielle Links prüfen",
  "consultare i collegamenti ufficiali",
  "см. официальные ссылки",
  "переглянути офіційні посилання",
  "查阅官方链接"
 ],
 "contexto de monitorização":[
  "contexto de monitorización",
  "contexte de surveillance",
  "Überwachungskontext",
  "contesto di monitoraggio",
  "контекст мониторинга",
  "контекст моніторингу",
  "监测背景"
 ],
 "dados de observação.":[
  "datos de observación.",
  "données d’observation.",
  "Beobachtungsdaten.",
  "dati osservativi.",
  "данные наблюдений.",
  "дані спостережень.",
  "观测数据。"
 ],
 "dados recebidos":[
  "datos recibidos",
  "données reçues",
  "Daten empfangen",
  "dati ricevuti",
  "полученные данные",
  "дані отримано",
  "已接收数据"
 ],
 "disponível":[
  "disponible",
  "disponible",
  "verfügbar",
  "disponibile",
  "доступно",
  "доступно",
  "可用"
 ],
 "disponível · ciclo não indicado pela API":[
  "disponible · ciclo no indicado por la API",
  "disponible · cycle non indiqué par l’API",
  "verfügbar · Lauf nicht von API angegeben",
  "disponibile · ciclo non indicato dall'API",
  "доступно · цикл не указан API",
  "доступно · цикл не вказано API",
  "可用 · API 未注明起报"
 ],
 "eixos U/V":[
  "ejes U/V",
  "axes U/V",
  "U/V-Achsen",
  "assi U/V",
  "оси U/V",
  "осі U/V",
  "U/V 轴"
 ],
 "estações no mapa":[
  "estaciones en el mapa",
  "stations sur la carte",
  "Stationen auf der Karte",
  "stazioni sulla mappa",
  "станции на карте",
  "станції на карті",
  "地图上的站点"
 ],
 "estações no mapa ·":[
  "estaciones en el mapa ·",
  "stations sur la carte ·",
  "Stationen auf der Karte ·",
  "stazioni sulla mappa ·",
  "станции на карте ·",
  "станції на карті ·",
  "地图上的站点 ·"
 ],
 "evolução recente":[
  "evolución reciente",
  "évolution récente",
  "jüngste Entwicklung",
  "evoluzione recente",
  "недавняя динамика",
  "недавня динаміка",
  "近期演变"
 ],
 "h até":[
  "h hasta",
  "h jusqu’à",
  "h bis",
  "h fino a",
  "ч до",
  "h до",
  "h 至"
 ],
 "h · válido":[
  "h · válido",
  "h · valide",
  "h · gültig",
  "h · valido",
  "ч · действует",
  "h · дійсний",
  "h · 有效"
 ],
 "hemisfério norte":[
  "hemisferio norte",
  "hémisphère nord",
  "Nordhalbkugel",
  "emisfero nord",
  "северное полушарие",
  "північна півкуля",
  "北半球"
 ],
 "histórico recente":[
  "historial reciente",
  "historique récent",
  "jüngster Verlauf",
  "storico recente",
  "недавняя история",
  "недавня історія",
  "近期历史"
 ],
 "hora UTC indisponível":[
  "hora UTC no disponible",
  "heure UTC indisponible",
  "UTC-Zeit nicht verfügbar",
  "ora UTC non disponibile",
  "время UTC недоступно",
  "час UTC недоступний",
  "UTC 时刻不可用"
 ],
 "hora não indicada":[
  "hora no indicada",
  "heure non indiquée",
  "Uhrzeit nicht angegeben",
  "ora non indicata",
  "время не указано",
  "час не вказано",
  "未注明时刻"
 ],
 "horas":[
  "horas",
  "heures",
  "Stunden",
  "ore",
  "часов",
  "годин",
  "小时"
 ],
 "horas UTC":[
  "horas UTC",
  "heures UTC",
  "UTC-Zeiten",
  "ore UTC",
  "время UTC",
  "години UTC",
  "UTC 时次"
 ],
 "idade":[
  "antigüedad",
  "âge",
  "Alter",
  "età",
  "возраст",
  "давність",
  "数据时效"
 ],
 "imagens anteriores":[
  "imágenes anteriores",
  "images précédentes",
  "vorherige Bilder",
  "immagini precedenti",
  "предыдущие снимки",
  "попередні зображення",
  "之前的图像"
 ],
 "imagens anteriores ·":[
  "imágenes anteriores ·",
  "images précédentes ·",
  "vorherige Bilder ·",
  "immagini precedenti ·",
  "предыдущие снимки ·",
  "попередні зображення ·",
  "之前的图像 ·"
 ],
 "imagens de radar disponíveis, com hora UTC indicada.":[
  "imágenes de radar disponibles, con hora UTC indicada.",
  "images radar disponibles, avec heure UTC indiquée.",
  "Radarbilder verfügbar, mit angegebener UTC-Zeit.",
  "immagini radar disponibili, con ora UTC indicata.",
  "доступные радарные снимки с указанным временем UTC.",
  "доступні радарні зображення із зазначеним часом UTC.",
  "可用雷达图像，已注明 UTC 时刻。"
 ],
 "indisponível":[
  "no disponible",
  "indisponible",
  "nicht verfügbar",
  "non disponibile",
  "недоступно",
  "недоступно",
  "不可用"
 ],
 "intervalos de 1 hora. Seleciona uma barra para consultar a hora de início. Arrasta a etiqueta azul para alterar a hora selecionada.":[
  "intervalos de 1 hora. Selecciona una barra para consultar la hora de inicio. Arrastra la etiqueta azul para cambiar la hora seleccionada.",
  "intervalles de 1 heure. Sélectionnez une barre pour consulter l’heure de début. Faites glisser l’étiquette bleue pour modifier l’heure sélectionnée.",
  "Intervalle von 1 Stunde. Wähle einen Balken, um die Startzeit abzurufen. Ziehe die blaue Markierung, um die gewählte Zeit zu ändern.",
  "intervalli di 1 ora. Seleziona una barra per consultare l'ora di inizio. Trascina l'etichetta blu per cambiare l'orario selezionato.",
  "интервалы по 1 часу. Выберите полосу для просмотра времени начала. Перетащите синюю метку, чтобы изменить выбранное время.",
  "інтервали по 1 годині. Виберіть смужку, щоб переглянути час початку. Перетягніть синю мітку, щоб змінити вибраний час.",
  "以 1 小时间隔显示。选择条柱查看起始时间。拖动蓝色标签以更改所选时刻。"
 ],
 "kt · Nuvens":[
  "kt · Nubes",
  "kt · Nuages",
  "kt · Wolken",
  "kt · Nubi",
  "kt · Облака",
  "kt · Хмари",
  "kt · 云层"
 ],
 "kt · Precipitação":[
  "kt · Precipitación",
  "kt · Précipitations",
  "kt · Niederschlag",
  "kt · Precipitazione",
  "kt · Осадки",
  "kt · Опади",
  "kt · 降水"
 ],
 "kt · Rajada":[
  "kt · Racha",
  "kt · Rafale",
  "kt · Böe",
  "kt · Raffica",
  "kt · Порыв",
  "kt · Порив",
  "kt · 阵风"
 ],
 "kt · Rajadas":[
  "kt · Rachas",
  "kt · Rafales",
  "kt · Böen",
  "kt · Raffiche",
  "kt · Порывы",
  "kt · Пориви",
  "kt · 阵风"
 ],
 "kt · precipitação prevista nos próximos 7 dias:":[
  "kt · precipitación prevista en los próximos 7 días:",
  "kt · précipitations prévues dans les 7 prochains jours :",
  "kt · vorhergesagter Niederschlag in den nächsten 7 Tagen:",
  "kt · precipitazione prevista nei prossimi 7 giorni:",
  "kt · прогнозные осадки на ближайшие 7 дней:",
  "kt · прогнозовані опади за наступні 7 днів:",
  "kt · 未来 7 天的预报降水："
 ],
 "licença CC BY 4.0. Produto experimental: os dados são gerados e validados por um processo separado. Se a atualização falhar, o portal principal mantém-se independente.":[
  "licencia CC BY 4.0. Producto experimental: los datos se generan y validan mediante un proceso independiente. Si falla la actualización, el portal principal se mantiene independiente.",
  "licence CC BY 4.0. Produit expérimental : données générées et validées par un processus séparé. Si la mise à jour échoue, le portail principal reste indépendant.",
  "Lizenz CC BY 4.0. Experimentelles Produkt: Die Daten werden in einem separaten Prozess erzeugt und validiert. Bei fehlgeschlagener Aktualisierung bleibt das Hauptportal unabhängig.",
  "licenza CC BY 4.0. Prodotto sperimentale: i dati vengono generati e convalidati da un processo separato. Se l'aggiornamento fallisce, il portale principale rimane indipendente.",
  "лицензия CC BY 4.0. Экспериментальный продукт: данные создаются и проверяются отдельным процессом. Если обновление не удаётся, основной портал остаётся независимым.",
  "ліцензія CC BY 4.0. Експериментальний продукт: дані генеруються та перевіряються окремим процесом. Якщо оновлення не вдасться, основний портал залишається незалежним.",
  "CC BY 4.0 许可证。实验性产品：数据通过独立流程生成和验证。如更新失败，主门户仍保持独立。"
 ],
 "linhas inclinadas: isotérmicas":[
  "líneas inclinadas: isotermas",
  "lignes inclinées : isothermes",
  "geneigte Linien: Isothermen",
  "linee inclinate: isoterme",
  "наклонные линии: изотермы",
  "похилі лінії: ізотерми",
  "斜线：等温线"
 ],
 "m de altitude":[
  "m de altitud",
  "m d’altitude",
  "m Höhe",
  "m di altitudine",
  "м высоты",
  "m висоти",
  "m 海拔"
 ],
 "marcadores mantidos":[
  "marcadores conservados",
  "marqueurs conservés",
  "Markierungen beibehalten",
  "marcatori mantenuti",
  "маркеры сохранены",
  "маркери збережено",
  "标记已保留"
 ],
 "mensagens recentes":[
  "mensajes recientes",
  "messages récents",
  "aktuelle Nachrichten",
  "messaggi recenti",
  "недавние сообщения",
  "недавні повідомлення",
  "近期消息"
 ],
 "mm/3h · Temperatura":[
  "mm/3h · Temperatura",
  "mm/3h · Température",
  "mm/3h · Temperatur",
  "mm/3h · Temperatura",
  "мм/3ч · Температура",
  "mm/3h · Температура",
  "mm/3h · 气温"
 ],
 "média":[
  "media",
  "moyenne",
  "Mittelwert",
  "media",
  "средняя",
  "середнє",
  "平均"
 ],
 "média do vento":[
  "media del viento",
  "vent moyen",
  "mittlerer Wind",
  "media del vento",
  "средний ветер",
  "середній вітер",
  "平均风"
 ],
 "não equivale a 0 kt":[
  "no equivale a 0 kt",
  "ne signifie pas 0 kt",
  "nicht gleich 0 kt",
  "non equivale a 0 kt",
  "не эквивалентно 0 kt",
  "не дорівнює 0 kt",
  "不等于 0 kt"
 ],
 "não indicada":[
  "no indicada",
  "non indiquée",
  "nicht angegeben",
  "non indicata",
  "не указана",
  "не вказано",
  "未注明"
 ],
 "níveis brutos selecionados":[
  "niveles brutos seleccionados",
  "niveaux bruts sélectionnés",
  "ausgewählte Rohniveaus",
  "livelli grezzi selezionati",
  "выбранные исходные уровни",
  "вибрані первинні рівні",
  "所选原始层次"
 ],
 "níveis brutos selecionados · válido":[
  "niveles brutos seleccionados · válido",
  "niveaux bruts sélectionnés · valide",
  "ausgewählte Rohniveaus · gültig",
  "livelli grezzi selezionati · valido",
  "выбранные исходные уровни · действует",
  "вибрані первинні рівні · дійсний",
  "所选原始层次 · 有效"
 ],
 "níveis de pressão, não camadas de altitude fixa":[
  "niveles de presión, no capas de altitud fija",
  "niveaux de pression, pas des couches d’altitude fixe",
  "Druckniveaus, keine festen Höhenschichten",
  "livelli di pressione, non strati di altitudine fissa",
  "уровни давления, а не слои фиксированной высоты",
  "рівні тиску, а не фіксовані висотні шари",
  "气压层，并非固定高度层"
 ],
 "para":[
  "para",
  "pour",
  "für",
  "per",
  "для",
  "для",
  "至"
 ],
 "potencial previsto":[
  "potencial previsto",
  "potentiel prévu",
  "vorhergesagtes Potenzial",
  "potenziale previsto",
  "прогнозный потенциал",
  "прогнозований потенціал",
  "预报潜势"
 ],
 "precipitação prevista nos próximos 7 dias:":[
  "precipitación prevista en los próximos 7 días:",
  "précipitations prévues dans les 7 prochains jours :",
  "vorhergesagter Niederschlag in den nächsten 7 Tagen:",
  "precipitazione prevista nei prossimi 7 giorni:",
  "прогнозные осадки на ближайшие 7 дней:",
  "прогнозовані опади за наступні 7 днів:",
  "未来 7 天的预报降水："
 ],
 "previsão":[
  "previsión",
  "prévision",
  "Vorhersage",
  "previsione",
  "прогноз",
  "прогноз",
  "预报"
 ],
 "previsão ECMWF IFS Open Data.":[
  "previsión ECMWF IFS Open Data.",
  "prévision ECMWF IFS Open Data.",
  "Vorhersage ECMWF IFS Open Data.",
  "previsione ECMWF IFS Open Data.",
  "прогноз ECMWF IFS Open Data.",
  "прогноз ECMWF IFS Open Data.",
  "ECMWF IFS Open Data 预报。"
 ],
 "próximas 12 horas":[
  "próximas 12 horas",
  "12 prochaines heures",
  "nächste 12 Stunden",
  "prossime 12 ore",
  "ближайшие 12 часов",
  "наступні 12 годин",
  "未来 12 小时"
 ],
 "próximos 3 dias":[
  "próximos 3 días",
  "3 prochains jours",
  "nächste 3 Tage",
  "prossimi 3 giorni",
  "ближайшие 3 дня",
  "наступні 3 дні",
  "未来 3 天"
 ],
 "referência":[
  "referencia",
  "référence",
  "Referenz",
  "riferimento",
  "справочно",
  "джерело",
  "参考"
 ],
 "resolução 0,1°":[
  "resolución 0,1°",
  "résolution 0,1°",
  "Auflösung 0,1°",
  "risoluzione 0,1°",
  "разрешение 0,1°",
  "роздільна здатність 0,1°",
  "分辨率 0,1°"
 ],
 "sem dados":[
  "sin datos",
  "aucune donnée",
  "keine Daten",
  "nessun dato",
  "нет данных",
  "немає даних",
  "无数据"
 ],
 "sem dados / falha":[
  "sin datos / error",
  "aucune donnée / échec",
  "keine Daten / Fehler",
  "nessun dato / errore",
  "нет данных / ошибка",
  "немає даних / помилка",
  "无数据 / 失败"
 ],
 "sem horários mais recentes confirmados":[
  "sin horarios más recientes confirmados",
  "sans horaires plus récents confirmés",
  "keine neueren bestätigten Zeiten",
  "nessun orario più recente confermato",
  "более позднее время не подтверждено",
  "новіший час не підтверджено",
  "无更新的经确认时次"
 ],
 "sem localização":[
  "sin ubicación",
  "sans localisation",
  "ohne Standort",
  "senza posizione",
  "без местоположения",
  "без місцезнаходження",
  "无位置"
 ],
 "sem registo":[
  "sin registro",
  "sans enregistrement",
  "keine Aufzeichnung",
  "nessuna registrazione",
  "нет записи",
  "без запису",
  "无记录"
 ],
 "sem teto limitativo reportado":[
  "sin techo limitativo notificado",
  "sans plafond limitatif signalé",
  "keine begrenzende Hauptwolkenuntergrenze gemeldet",
  "nessun ceiling limitante riportato",
  "ограничивающая нижняя граница облаков не сообщена",
  "немає повідомленої обмежувальної нижньої межі хмар",
  "未报告限制性云幕高"
 ],
 "sem validade comum":[
  "sin validez común",
  "sans validité commune",
  "keine gemeinsame Gültigkeit",
  "senza validità comune",
  "нет общего срока действия",
  "без спільного часу дії",
  "无共同有效时刻"
 ],
 "sondagens previstas, não observadas":[
  "sondeos previstos, no observados",
  "sondages prévus, non observés",
  "Prognosesondierungen, keine Beobachtungen",
  "sondaggi previsti, non osservati",
  "прогнозные, а не наблюдаемые зондирования",
  "прогнозні, а не спостережені зондування",
  "预报探空，非观测探空"
 ],
 "série NOAA da última hora (UTC)":[
  "serie NOAA de la última hora (UTC)",
  "série NOAA de la dernière heure (UTC)",
  "NOAA-Reihe der letzten Stunde (UTC)",
  "serie NOAA dell'ultima ora (UTC)",
  "ряд NOAA за последний час (UTC)",
  "ряд NOAA за останню годину (UTC)",
  "NOAA 最近一小时序列 (UTC)"
 ],
 "tefigramas oficiais IPMA":[
  "tefigramas oficiales IPMA",
  "téphigrammes officiels IPMA",
  "offizielle IPMA-Tephigramme",
  "tefigrammi ufficiali IPMA",
  "официальные тефиграммы IPMA",
  "офіційні тефіграми IPMA",
  "IPMA 官方温熵图"
 ],
 "tentativa":[
  "intento",
  "tentative",
  "Versuch",
  "tentativo",
  "попытка",
  "спроба",
  "尝试"
 ],
 "toca no mapa":[
  "toca el mapa",
  "touchez la carte",
  "Karte antippen",
  "tocca la mappa",
  "нажмите на карту",
  "торкніться карти",
  "点击地图"
 ],
 "unidades":[
  "unidades",
  "unités",
  "Einheiten",
  "unità",
  "единицы",
  "підрозділи",
  "单位"
 ],
 "validade UTC a confirmar":[
  "validez UTC por confirmar",
  "validité UTC à confirmer",
  "UTC-Gültigkeit noch zu bestätigen",
  "validità UTC da confermare",
  "срок действия UTC не подтверждён",
  "час дії UTC потребує підтвердження",
  "UTC 有效时刻待确认"
 ],
 "valor previsto para a hora atual":[
  "valor previsto para la hora actual",
  "valeur prévue pour l’heure actuelle",
  "Vorhersagewert für die aktuelle Stunde",
  "valore previsto per l'ora attuale",
  "прогнозное значение на текущий час",
  "прогнозоване значення на поточну годину",
  "当前小时的预报值"
 ],
 "valores de fonte NOAA":[
  "valores de fuente NOAA",
  "valeurs de source NOAA",
  "NOAA-Quellwerte",
  "valori da NOAA",
  "значения из источника NOAA",
  "значення з джерела NOAA",
  "NOAA 来源数值"
 ],
 "vento":[
  "viento",
  "vent",
  "Wind",
  "vento",
  "ветер",
  "вітер",
  "风"
 ],
 "vento observado (kt)":[
  "viento observado (kt)",
  "vent observé (kt)",
  "beobachteter Wind (kt)",
  "vento osservato (kt)",
  "наблюдаемый ветер (kt)",
  "спостережений вітер (kt)",
  "观测风 (kt)"
 ],
 "vento previsto (kt)":[
  "viento previsto (kt)",
  "vent prévu (kt)",
  "vorhergesagter Wind (kt)",
  "vento previsto (kt)",
  "прогнозный ветер (kt)",
  "прогнозований вітер (kt)",
  "预报风 (kt)"
 ],
 "verificar fontes":[
  "comprobar fuentes",
  "vérifier les sources",
  "Quellen prüfen",
  "verificare le fonti",
  "проверьте источники",
  "перевірити джерела",
  "核对来源"
 ],
 "verificar manualmente a mesma data no IPMA":[
  "comprobar manualmente la misma fecha en IPMA",
  "vérifier manuellement la même date sur IPMA",
  "dasselbe Datum bei IPMA manuell prüfen",
  "verificare manualmente la stessa data su IPMA",
  "вручную проверьте ту же дату в IPMA",
  "перевірити ту саму дату вручну в IPMA",
  "在 IPMA 中手动核对相同日期"
 ],
 "vezes":[
  "veces",
  "fois",
  "Mal",
  "volte",
  "раз",
  "разів",
  "倍"
 ],
 "visualização anterior":[
  "visualización anterior",
  "visualisation précédente",
  "vorherige Ansicht",
  "visualizzazione precedente",
  "предыдущий вид",
  "попередній вид",
  "上一视图"
 ],
 "válido":[
  "válido",
  "valide",
  "gültig",
  "valido",
  "действует",
  "дійсний",
  "有效"
 ],
 "válido —":[
  "válido —",
  "valide —",
  "gültig —",
  "valido —",
  "действует —",
  "дійсний —",
  "有效 —"
 ],
 "| Indisponível:":[
  "| No disponible:",
  "| Indisponible :",
  "| Nicht verfügbar:",
  "| Non disponibile:",
  "| Недоступно:",
  "| Недоступно:",
  "| 不可用："
 ],
 "| TAF: sem dados / falha":[
  "| TAF: sin datos / error",
  "| TAF : aucune donnée / échec",
  "| TAF: keine Daten / Fehler",
  "| TAF: nessun dato / errore",
  "| TAF: нет данных / ошибка",
  "| TAF: немає даних / помилка",
  "| TAF：无数据 / 失败"
 ],
 "° (de onde sopra)":[
  "° (desde donde sopla)",
  "° (d’où il souffle)",
  "° (woher er weht)",
  "° (da dove soffia)",
  "° (откуда дует)",
  "° (звідки дме)",
  "°（来向）"
 ],
 "° (para onde vai) /":[
  "° (hacia donde va) /",
  "° (vers où il se dirige) /",
  "° (wohin er zieht) /",
  "° (verso dove va) /",
  "° (куда направлен) /",
  "° (куди рухається) /",
  "°（去向） /"
 ],
 "° до":[
  "° hasta",
  "° à",
  "° bis",
  "° fino a",
  "° до",
  "° до",
  "° 至"
 ],
 "°C · Vento":[
  "°C · Viento",
  "°C · Vent",
  "°C · Wind",
  "°C · Vento",
  "°C · Ветер",
  "°C · Вітер",
  "°C · 风"
 ],
 "°C · vento":[
  "°C · viento",
  "°C · vent",
  "°C · Wind",
  "°C · vento",
  "°C · ветер",
  "°C · вітер",
  "°C · 风"
 ],
 "°C · Ветер":[
  "°C · Viento",
  "°C · Vent",
  "°C · Wind",
  "°C · Vento",
  "°C · Ветер",
  "°C · Вітер",
  "°C · 风"
 ],
 "°C · ветер":[
  "°C · viento",
  "°C · vent",
  "°C · Wind",
  "°C · vento",
  "°C · ветер",
  "°C · вітер",
  "°C · 风"
 ],
 "· 10 min (áreas)":[
  "· 10 min (áreas)",
  "· 10 min (zones)",
  "· 10 min (Gebiete)",
  "· 10 min (aree)",
  "· 10 мин (районы)",
  "· 10 min (зони)",
  "· 10 min（区域）"
 ],
 "· A cobertura depende da NOAA":[
  "· La cobertura depende de NOAA",
  "· La couverture dépend de la NOAA",
  "· Abdeckung hängt von NOAA ab",
  "· La copertura dipende da NOAA",
  "· Покрытие зависит от NOAA",
  "· Покриття залежить від NOAA",
  "· 覆盖范围取决于 NOAA"
 ],
 "· A consultar previsão ECMWF…":[
  "· Consultando previsión ECMWF…",
  "· Consultation de la prévision ECMWF…",
  "· ECMWF-Vorhersage wird abgefragt…",
  "· Consultazione previsione ECMWF…",
  "· Запрос прогноза ECMWF…",
  "· Запит прогнозу ECMWF…",
  "· 正在查询 ECMWF 预报…"
 ],
 "· Agora":[
  "· Ahora",
  "· Maintenant",
  "· Jetzt",
  "· Ora",
  "· Сейчас",
  "· Зараз",
  "· 现在"
 ],
 "· As imagens Meteosat animadas estão disponíveis apenas no mapa em grande, para manter esta página leve.":[
  "· Las imágenes animadas Meteosat solo están disponibles en el mapa en grande, para mantener esta página ligera.",
  "· Les images Meteosat animées ne sont disponibles que sur la grande carte, afin de garder cette page légère.",
  "· Animierte Meteosat-Bilder sind nur in der großen Karte verfügbar, damit diese Seite schlank bleibt.",
  "· Le immagini Meteosat animate sono disponibili solo nella mappa a schermo intero, per mantenere leggera questa pagina.",
  "· Анимированные снимки Meteosat доступны только на большой карте, чтобы не перегружать эту страницу.",
  "· Анімовані зображення Meteosat доступні лише на великій карті, щоб не перевантажувати цю сторінку.",
  "· 为保持本页面轻量，Meteosat 动画图像仅在大型地图中提供。"
 ],
 "· Avisos meteorológicos":[
  "· Avisos meteorológicos",
  "· Vigilances météorologiques",
  "· Wetterwarnungen",
  "· Avvisi meteorologici",
  "· Метеорологические предупреждения",
  "· Метеорологічні попередження",
  "· 气象预警"
 ],
 "· Consulta":[
  "· Consulta",
  "· Consultation",
  "· Abfrage",
  "· Consultazione",
  "· Запрос",
  "· Запит",
  "· 查询"
 ],
 "· Consulta mundial":[
  "· Consulta mundial",
  "· Consultation mondiale",
  "· Weltweite Abfrage",
  "· Consultazione mondiale",
  "· Глобальный запрос",
  "· Світовий запит",
  "· 全球查询"
 ],
 "· ECMWF IFS 0,25° / Open-Meteo · время UTC · нажмите для увеличения":[
  "· ECMWF IFS 0,25° / Open-Meteo · hora UTC · pulsar para ampliar",
  "· ECMWF IFS 0,25° / Open-Meteo · heure UTC · cliquer pour agrandir",
  "· ECMWF IFS 0,25° / Open-Meteo · UTC-Zeit · zum Vergrößern klicken",
  "· ECMWF IFS 0,25° / Open-Meteo · ora UTC · clicca per ingrandire",
  "· ECMWF IFS 0,25° / Open-Meteo · время UTC · нажмите для увеличения",
  "· ECMWF IFS 0,25° / Open-Meteo · час UTC · натисніть, щоб збільшити",
  "· ECMWF IFS 0,25° / Open-Meteo · UTC 时刻 · 点击放大"
 ],
 "· ECMWF IFS 0,25° via Open-Meteo · horas UTC · clicar para ampliar":[
  "· ECMWF IFS 0,25° vía Open-Meteo · horas UTC · pulsar para ampliar",
  "· ECMWF IFS 0,25° via Open-Meteo · heures UTC · cliquer pour agrandir",
  "· ECMWF IFS 0,25° über Open-Meteo · UTC-Zeiten · zum Vergrößern klicken",
  "· ECMWF IFS 0,25° tramite Open-Meteo · orari UTC · clicca per ingrandire",
  "· ECMWF IFS 0,25° через Open-Meteo · время UTC · нажмите для увеличения",
  "· ECMWF IFS 0,25° через Open-Meteo · час UTC · натисніть, щоб збільшити",
  "· ECMWF IFS 0,25° 通过 Open-Meteo · UTC 时次 · 点击放大"
 ],
 "· Elevação":[
  "· Elevación",
  "· Altitude",
  "· Geländehöhe",
  "· Elevazione",
  "· Высота",
  "· Висота",
  "· 海拔"
 ],
 "· Estilo ©":[
  "· Estilo ©",
  "· Style ©",
  "· Stil ©",
  "· Stile ©",
  "· Стиль ©",
  "· Стиль ©",
  "· 样式 ©"
 ],
 "· Meteograma indisponível:":[
  "· Meteograma no disponible:",
  "· Météogramme indisponible :",
  "· Meteogramm nicht verfügbar:",
  "· Meteogramma non disponibile:",
  "· Метеограмма недоступна:",
  "· Метеограма недоступна:",
  "· 气象图不可用："
 ],
 "· Selecionado":[
  "· Seleccionado",
  "· Sélectionné",
  "· Ausgewählt",
  "· Selezionato",
  "· Выбрано",
  "· Вибрано",
  "· 已选中"
 ],
 "· Teto:":[
  "· Techo:",
  "· Plafond :",
  "· Hauptwolkenuntergrenze:",
  "· Ceiling:",
  "· Высота нижней границы облаков:",
  "· Нижня межа хмар:",
  "· 云幕高："
 ],
 "· consulta":[
  "· consulta",
  "· consultation",
  "· Abfrage",
  "· consultazione",
  "· запрос",
  "· запит",
  "· 查询"
 ],
 "· idade":[
  "· antigüedad",
  "· âge",
  "· Alter",
  "· età",
  "· возраст",
  "· давність",
  "· 数据时效"
 ],
 "· tentativa":[
  "· intento",
  "· tentative",
  "· Versuch",
  "· tentativo",
  "· попытка",
  "· спроба",
  "· 尝试"
 ],
 "· unidades":[
  "· unidades",
  "· unités",
  "· Einheiten",
  "· unità",
  "· единицы",
  "· підрозділи",
  "· 单位"
 ],
 "· verificar manualmente a mesma data no IPMA":[
  "· comprobar manualmente la misma fecha en IPMA",
  "· vérifier manuellement la même date sur IPMA",
  "· dasselbe Datum bei IPMA manuell prüfen",
  "· verificare manualmente la stessa data su IPMA",
  "· вручную проверьте ту же дату в IPMA",
  "· перевірити ту саму дату вручну в IPMA",
  "· 在 IPMA 中手动核对相同日期"
 ],
 "· válido":[
  "· válido",
  "· valide",
  "· gültig",
  "· valido",
  "· действует",
  "· дійсний",
  "· 有效"
 ],
 "· Última publicação:":[
  "· Última publicación:",
  "· Dernière publication :",
  "· Letzte Veröffentlichung:",
  "· Ultima pubblicazione:",
  "· Последняя публикация:",
  "· Остання публікація:",
  "· 最后发布："
 ],
 "· último METAR válido preservado":[
  "· último METAR válido conservado",
  "· dernier METAR valide conservé",
  "· letztes gültiges METAR beibehalten",
  "· ultimo METAR valido conservato",
  "· сохранён последний действительный METAR",
  "· останній дійсний METAR збережено",
  "· 已保留最后有效的 METAR"
 ],
 "· Загрузка прогноза ECMWF…":[
  "· Cargando previsión ECMWF…",
  "· Chargement de la prévision ECMWF…",
  "· ECMWF-Vorhersage wird geladen…",
  "· Caricamento previsione ECMWF…",
  "· Загрузка прогноза ECMWF…",
  "· Завантаження прогнозу ECMWF…",
  "· 正在加载 ECMWF 预报…"
 ],
 "· Метеограмма недоступна:":[
  "· Meteograma no disponible:",
  "· Météogramme indisponible :",
  "· Meteogramm nicht verfügbar:",
  "· Meteogramma non disponibile:",
  "· Метеограмма недоступна:",
  "· Метеограма недоступна:",
  "· 气象图不可用："
 ],
 "Área operacional":[
  "Área operacional",
  "Zone opérationnelle",
  "Operationsgebiet",
  "Area operativa",
  "Район операций",
  "Операційна зона",
  "运行区域"
 ],
 "Índice Kp":[
  "Índice Kp",
  "Indice Kp",
  "Kp-Index",
  "Indice Kp",
  "Индекс Kp",
  "Індекс Kp",
  "Kp 指数"
 ],
 "Índice OCA inválido":[
  "Índice OCA no válido",
  "Indice OCA invalide",
  "Ungültiger OCA-Index",
  "Indice OCA non valido",
  "Недействительный индекс OCA",
  "Недійсний індекс OCA",
  "OCA 指数无效"
 ],
 "Índices compostos de convecção severa":[
  "Índices compuestos de convección severa",
  "Indices composites de convection sévère",
  "Zusammengesetzte Indizes für schwere Konvektion",
  "Indici compositi di convezione intensa",
  "Составные индексы опасной конвекции",
  "Комплексні індекси сильної конвекції",
  "强对流综合指数"
 ],
 "Índices compostos experimentais":[
  "Índices compuestos experimentales",
  "Indices composites expérimentaux",
  "Experimentelle zusammengesetzte Indizes",
  "Indici compositi sperimentali",
  "Экспериментальные составные индексы",
  "Експериментальні комплексні індекси",
  "实验性综合指数"
 ],
 "Índices experimentais de camadas fixas: SCP = MUCAPE × SRH 0–3 km × shear 0–6 km; STP = MLCAPE × SRH 0–1 km × shear 0–6 km × ML-LCL (AGL) × MLCIN, com normalizações e limites próprios. Shear convertido de kt para m/s; LCL em metros AGL aproximados. Não são índices de camada efetiva nem previsões determinísticas de supercélulas/tornados. — indica dados insuficientes.":[
  "Índices experimentales de capas fijas: SCP = MUCAPE × SRH 0–3 km × cizalladura 0–6 km; STP = MLCAPE × SRH 0–1 km × cizalladura 0–6 km × ML-LCL (AGL) × MLCIN, con normalizaciones y límites propios. Cizalladura convertida de kt a m/s; LCL en metros AGL aproximados. No son índices de capa efectiva ni previsiones deterministas de supercélulas/tornados. — indica datos insuficientes.",
  "Indices expérimentaux de couches fixes : SCP = MUCAPE × SRH 0–3 km × cisaillement 0–6 km ; STP = MLCAPE × SRH 0–1 km × cisaillement 0–6 km × ML-LCL (AGL) × MLCIN, avec leurs normalisations et limites propres. Cisaillement converti de kt en m/s ; LCL en mètres AGL approximatifs. Ce ne sont ni des indices de couche effective ni des prévisions déterministes de supercellules/tornades. — indique des données insuffisantes.",
  "Experimentelle Indizes fester Schichten: SCP = MUCAPE × SRH 0–3 km × Windscherung 0–6 km; STP = MLCAPE × SRH 0–1 km × Windscherung 0–6 km × ML-LCL (AGL) × MLCIN, mit eigenen Normalisierungen und Grenzen. Windscherung von kt in m/s umgerechnet; LCL in angenäherten Metern AGL. Keine Indizes effektiver Schichten und keine deterministischen Vorhersagen von Superzellen/Tornados. — kennzeichnet unzureichende Daten.",
  "Indici sperimentali a strati fissi: SCP = MUCAPE × SRH 0–3 km × shear 0–6 km; STP = MLCAPE × SRH 0–1 km × shear 0–6 km × ML-LCL (AGL) × MLCIN, con normalizzazioni e limiti propri. Shear convertito da kt a m/s; LCL in metri AGL approssimativi. Non sono indici di strato effettivo né previsioni deterministiche di supercelle/tornado. — indica dati insufficienti.",
  "Экспериментальные индексы фиксированных слоёв: SCP = MUCAPE × SRH 0–3 km × сдвиг ветра 0–6 km; STP = MLCAPE × SRH 0–1 km × сдвиг ветра 0–6 km × ML-LCL (AGL) × MLCIN, с собственными нормировками и ограничениями. Сдвиг ветра переведён из kt в m/s; LCL в приблизительных метрах AGL. Это не индексы эффективных слоёв и не детерминированные прогнозы суперячеек/торнадо. «—» означает недостаточные данные.",
  "Експериментальні індекси фіксованих шарів: SCP = MUCAPE × SRH 0–3 km × зсув вітру 0–6 km; STP = MLCAPE × SRH 0–1 km × зсув вітру 0–6 km × ML-LCL (AGL) × MLCIN, із власними нормуваннями та обмеженнями. Зсув вітру перетворено з kt у m/s; LCL у приблизних метрах AGL. Це не індекси ефективного шару й не детерміновані прогнози суперкомірок/торнадо. — означає недостатньо даних.",
  "固定层实验性指数：SCP = MUCAPE × SRH 0–3 km × 风切变 0–6 km；STP = MLCAPE × SRH 0–1 km × 风切变 0–6 km × ML-LCL (AGL) × MLCIN，采用各自的归一化与限制。风切变由 kt 转换为 m/s；LCL 为近似 AGL 米数。并非有效层指数，也不是超级单体或龙卷风的确定性预报。— 表示数据不足。"
 ],
 "Índices indisponíveis para esta cidade e validade; perfil insuficiente ou cálculo não concluído.":[
  "Índices no disponibles para esta ciudad y validez; perfil insuficiente o cálculo no concluido.",
  "Indices indisponibles pour cette ville et cette validité ; profil insuffisant ou calcul inachevé.",
  "Indizes für diese Stadt und Gültigkeit nicht verfügbar; unzureichendes Profil oder Berechnung nicht abgeschlossen.",
  "Indici non disponibili per questa città e validità; profilo insufficiente o calcolo non completato.",
  "Индексы недоступны для этого города и срока; недостаточный профиль или расчёт не завершён.",
  "Індекси недоступні для цього міста й часу дії; недостатній профіль або розрахунок не завершено.",
  "该城市及有效时刻的指数不可用；廓线不足或计算未完成。"
 ],
 "Índices indisponíveis: dados MetPy não publicados ou execução ECMWF diferente. Não são reutilizados valores de outro ciclo.":[
  "Índices no disponibles: datos MetPy no publicados o ejecución ECMWF diferente. No se reutilizan valores de otro ciclo.",
  "Indices indisponibles : données MetPy non publiées ou cycle ECMWF différent. Les valeurs d’un autre cycle ne sont pas réutilisées.",
  "Indizes nicht verfügbar: MetPy-Daten nicht veröffentlicht oder anderer ECMWF-Lauf. Werte aus anderen Läufen werden nicht wiederverwendet.",
  "Indici non disponibili: dati MetPy non pubblicati o corsa ECMWF diversa. Non vengono riutilizzati valori di un altro ciclo.",
  "Индексы недоступны: данные MetPy не опубликованы или другой запуск ECMWF. Значения из другого цикла не используются повторно.",
  "Індекси недоступні: дані MetPy не опубліковані або інший запуск ECMWF. Значення з іншого циклу не використовуються.",
  "指数不可用：MetPy 数据未发布或 ECMWF 起报不同。不重复使用其他起报的数值。"
 ],
 "Índices termodinâmicos":[
  "Índices termodinámicos",
  "Indices thermodynamiques",
  "Thermodynamische Indizes",
  "Indici termodinamici",
  "Термодинамические индексы",
  "Термодинамічні індекси",
  "热力学指数"
 ],
 "Última imagem":[
  "Última imagen",
  "Dernière image",
  "Letztes Bild",
  "Ultima immagine",
  "Последний снимок",
  "Останнє зображення",
  "最新图像"
 ],
 "Última mensagem:":[
  "Último mensaje:",
  "Dernier message :",
  "Letzte Nachricht:",
  "Ultimo messaggio:",
  "Последнее сообщение:",
  "Останнє повідомлення:",
  "最新消息："
 ],
 "Última observação UTC":[
  "Última observación UTC",
  "Dernière observation UTC",
  "Letzte Beobachtung UTC",
  "Ultima osservazione UTC",
  "Последнее наблюдение UTC",
  "Останнє спостереження UTC",
  "最新观测 UTC"
 ],
 "Última publicação:":[
  "Última publicación:",
  "Dernière publication :",
  "Letzte Veröffentlichung:",
  "Ultima pubblicazione:",
  "Последняя публикация:",
  "Остання публікація:",
  "最后发布："
 ],
 "Última recolha:":[
  "Última recopilación:",
  "Dernière collecte :",
  "Letzter Abruf:",
  "Ultima raccolta:",
  "Последний сбор данных:",
  "Останній збір:",
  "最后收集："
 ],
 "Últimos avisos guardados":[
  "Últimos avisos guardados",
  "Derniers avis enregistrés",
  "Zuletzt gespeicherte Warnungen",
  "Ultimi avvisi salvati",
  "Последние сохранённые предупреждения",
  "Останні збережені попередження",
  "最后保存的预警"
 ],
 "Últimos avisos guardados · a verificar ligação.":[
  "Últimos avisos guardados · comprobando conexión.",
  "Derniers avis enregistrés · vérification de la connexion.",
  "Zuletzt gespeicherte Warnungen · Verbindung wird geprüft.",
  "Ultimi avvisi salvati · verifica della connessione.",
  "Последние сохранённые предупреждения · проверка подключения.",
  "Останні збережені попередження · перевірка з’єднання.",
  "最后保存的预警 · 正在检查连接。"
 ],
 "índice":[
  "índice",
  "indice",
  "Index",
  "indice",
  "индекс",
  "індекс",
  "指数"
 ],
 "índice planetário":[
  "índice planetario",
  "indice planétaire",
  "planetarer Index",
  "indice planetario",
  "планетарный индекс",
  "планетарний індекс",
  "行星指数"
 ],
 "últimas 24 horas":[
  "últimas 24 horas",
  "dernières 24 heures",
  "letzte 24 Stunden",
  "ultime 24 ore",
  "последние 24 часа",
  "останні 24 години",
  "最近 24 小时"
 ],
 "último METAR válido preservado":[
  "último METAR válido conservado",
  "dernier METAR valide conservé",
  "letztes gültiges METAR beibehalten",
  "ultimo METAR valido conservato",
  "сохранён последний действительный METAR",
  "останній дійсний METAR збережено",
  "已保留最后有效的 METAR"
 ],
 "último valor":[
  "último valor",
  "dernière valeur",
  "letzter Wert",
  "ultimo valore",
  "последнее значение",
  "останнє значення",
  "最新值"
 ],
 "últimos dados conservados":[
  "últimos datos conservados",
  "dernières données conservées",
  "zuletzt beibehaltene Daten",
  "ultimi dati conservati",
  "последние сохранённые данные",
  "останні збережені дані",
  "保留最后的数据"
 ],
 "Автоматическая расшифровка для этого бюллетеня недоступна.":[
  "La descodificación automática de este boletín no está disponible.",
  "Le décodage automatique n’est pas disponible pour ce bulletin.",
  "Automatische Dekodierung dieser Meldung nicht verfügbar.",
  "La decodifica automatica di questo bollettino non è disponibile.",
  "Автоматическая расшифровка для этого бюллетеня недоступна.",
  "Автоматичне декодування цього бюлетеня недоступне.",
  "此报文不可自动解码。"
 ],
 "Автоматическая расшифровка на русском языке. Для полётов используйте официальные сообщения.":[
  "Descodificación automática en ruso. Para vuelos, utiliza los mensajes oficiales.",
  "Décodage automatique en russe. Pour les vols, utilisez les bulletins officiels.",
  "Automatische Dekodierung auf Russisch. Für Flüge offizielle Meldungen verwenden.",
  "Decodifica automatica in lingua russa. Per i voli utilizzare i messaggi ufficiali.",
  "Автоматическая расшифровка на русском языке. Для полётов используйте официальные сообщения.",
  "Автоматичне декодування російською мовою. Для польотів користуйтеся офіційними повідомленнями.",
  "俄语自动解码。飞行请使用官方报文。"
 ],
 "Аэропорт Валенсии":[
  "Aeropuerto de Valencia",
  "Aéroport de Valence",
  "Flughafen Valencia",
  "Aeroporto di Valencia",
  "Аэропорт Валенсии",
  "Аеропорт Валенсії",
  "瓦伦西亚机场"
 ],
 "Бюллетень пока недоступен.":[
  "El boletín aún no está disponible.",
  "Le bulletin n’est pas encore disponible.",
  "Die Meldung ist noch nicht verfügbar.",
  "Il bollettino non è ancora disponibile.",
  "Бюллетень пока недоступен.",
  "Бюлетень поки недоступний.",
  "报文暂不可用。"
 ],
 "Валенсия":[
  "Valencia",
  "Valence",
  "Valencia",
  "Valencia",
  "Валенсия",
  "Валенсія",
  "瓦伦西亚"
 ],
 "Валенсия / Манисес":[
  "Valencia / Manises",
  "Valence / Manises",
  "Valencia / Manises",
  "Valencia / Manises",
  "Валенсия / Манисес",
  "Валенсія / Манісес",
  "瓦伦西亚 / 马尼塞斯"
 ],
 "Валенсия / аэропорт Валенсии":[
  "Valencia / aeropuerto de Valencia",
  "Valence / aéroport de Valence",
  "Valencia / Flughafen Valencia",
  "Valencia / Aeroporto di Valencia",
  "Валенсия / аэропорт Валенсии",
  "Валенсія / аеропорт Валенсії",
  "瓦伦西亚 / 瓦伦西亚机场"
 ],
 "Вероятность следующих условий: 30%":[
  "Probabilidad de las siguientes condiciones: 30%",
  "Probabilité des conditions suivantes : 30%",
  "Wahrscheinlichkeit der folgenden Bedingungen: 30%",
  "Probabilità delle seguenti condizioni: 30%",
  "Вероятность следующих условий: 30%",
  "Ймовірність таких умов: 30%",
  "下列条件的概率：30%"
 ],
 "Вероятность следующих условий: 40%":[
  "Probabilidad de las siguientes condiciones: 40%",
  "Probabilité des conditions suivantes : 40%",
  "Wahrscheinlichkeit der folgenden Bedingungen: 40%",
  "Probabilità delle seguenti condizioni: 40%",
  "Вероятность следующих условий: 40%",
  "Ймовірність таких умов: 40%",
  "下列条件的概率：40%"
 ],
 "Вертикальная видимость не определена":[
  "Visibilidad vertical no determinada",
  "Visibilité verticale non définie",
  "Vertikalsicht nicht bestimmt",
  "Visibilità verticale non definita",
  "Вертикальная видимость не определена",
  "Вертикальну видимість не визначено",
  "垂直能见度未确定"
 ],
 "Ветер":[
  "Viento",
  "Vent",
  "Wind",
  "Vento",
  "Ветер",
  "Вітер",
  "风"
 ],
 "Ветер (км/ч)":[
  "Viento (km/h)",
  "Vent (km/h)",
  "Wind (km/h)",
  "Vento (km/h)",
  "Ветер (км/ч)",
  "Вітер (км/год)",
  "风 (km/h)"
 ],
 "Ветер:":[
  "Viento:",
  "Vent :",
  "Wind:",
  "Vento:",
  "Ветер:",
  "Вітер:",
  "风："
 ],
 "Видимость не менее 10 км, существенная погода и значимая облачность отсутствуют (CAVOK)":[
  "Visibilidad de al menos 10 km, sin fenómenos meteorológicos ni nubosidad significativa (CAVOK)",
  "Visibilité d’au moins 10 km, sans temps significatif ni nébulosité significative (CAVOK)",
  "Sichtweite mindestens 10 km, kein signifikantes Wetter und keine signifikante Bewölkung (CAVOK)",
  "Visibilità di almeno 10 km, assenza di fenomeni meteorologici significativi e di nubi significative (CAVOK)",
  "Видимость не менее 10 км, существенная погода и значимая облачность отсутствуют (CAVOK)",
  "Видимість щонайменше 10 км, значущі погодні явища та істотна хмарність відсутні (CAVOK)",
  "能见度至少 10 km，无显著天气及显著云量 (CAVOK)"
 ],
 "Временные изменения погоды":[
  "Cambios temporales del tiempo",
  "Changements temporaires du temps",
  "Vorübergehende Wetteränderungen",
  "Cambiamenti meteorologici temporanei",
  "Временные изменения погоды",
  "Тимчасові зміни погоди",
  "天气暂时变化"
 ],
 "Время UTC":[
  "Hora UTC",
  "Heure UTC",
  "UTC-Zeit",
  "Ora UTC",
  "Время UTC",
  "Час UTC",
  "UTC 时刻"
 ],
 "Время выпуска:":[
  "Hora de emisión:",
  "Heure d’émission :",
  "Ausgabezeit:",
  "Ora di emissione:",
  "Время выпуска:",
  "Час випуску:",
  "发布时间："
 ],
 "Выбрать срок прогноза":[
  "Seleccionar plazo de previsión",
  "Sélectionner l’échéance de prévision",
  "Vorhersagezeitpunkt wählen",
  "Seleziona scadenza della previsione",
  "Выбрать срок прогноза",
  "Вибрати строк прогнозу",
  "选择预报时效"
 ],
 "Горизонтальная видимость:":[
  "Visibilidad horizontal:",
  "Visibilité horizontale :",
  "Horizontale Sichtweite:",
  "Visibilità orizzontale:",
  "Горизонтальная видимость:",
  "Горизонтальна видимість:",
  "水平能见度："
 ],
 "Горизонтальная видимость: 10 км или более":[
  "Visibilidad horizontal: 10 km o más",
  "Visibilité horizontale : 10 km ou plus",
  "Horizontale Sichtweite: 10 km oder mehr",
  "Visibilità orizzontale: 10 km o più",
  "Горизонтальная видимость: 10 км или более",
  "Горизонтальна видимість: 10 км або більше",
  "水平能见度：10 km 或以上"
 ],
 "Давление QNH:":[
  "Presión QNH:",
  "Pression QNH :",
  "QNH-Druck:",
  "Pressione QNH:",
  "Давление QNH:",
  "Тиск QNH:",
  "QNH 气压："
 ],
 "Давление:":[
  "Presión:",
  "Pression :",
  "Luftdruck:",
  "Pressione:",
  "Давление:",
  "Тиск:",
  "气压："
 ],
 "Дополнительные замечания станции":[
  "Observaciones adicionales de la estación",
  "Remarques supplémentaires de la station",
  "Zusätzliche Stationshinweise",
  "Note aggiuntive della stazione",
  "Дополнительные замечания станции",
  "Додаткові примітки станції",
  "站点补充说明"
 ],
 "Ед.":[
  "Unidad",
  "Unité",
  "Einheit",
  "Unità",
  "Ед.",
  "Од.",
  "单位"
 ],
 "Загрузка прогноза ECMWF…":[
  "Cargando previsión ECMWF…",
  "Chargement de la prévision ECMWF…",
  "ECMWF-Vorhersage wird geladen…",
  "Caricamento previsione ECMWF…",
  "Загрузка прогноза ECMWF…",
  "Завантаження прогнозу ECMWF…",
  "正在加载 ECMWF 预报…"
 ],
 "Загрузка прогноза и наблюдений METAR/SYNOP…":[
  "Cargando previsión y observaciones METAR/SYNOP…",
  "Chargement de la prévision et des observations METAR/SYNOP…",
  "Vorhersage und METAR/SYNOP-Beobachtungen werden geladen…",
  "Caricamento previsione e osservazioni METAR/SYNOP…",
  "Загрузка прогноза и наблюдений METAR/SYNOP…",
  "Завантаження прогнозу та спостережень METAR/SYNOP…",
  "正在加载预报和 METAR/SYNOP 观测…"
 ],
 "Закрыть метеограмму":[
  "Cerrar meteograma",
  "Fermer le météogramme",
  "Meteogramm schließen",
  "Chiudi meteogramma",
  "Закрыть метеограмму",
  "Закрити метеограму",
  "关闭气象图"
 ],
 "Значимой облачности нет":[
  "No hay nubosidad significativa",
  "Pas de nébulosité significative",
  "Keine signifikante Bewölkung",
  "Nessuna nuvolosità significativa",
  "Значимой облачности нет",
  "Значуща хмарність відсутня",
  "无显著云量"
 ],
 "Значимые погодные явления прекратятся":[
  "Los fenómenos meteorológicos significativos cesarán",
  "Les phénomènes météorologiques significatifs cesseront",
  "Signifikante Wettererscheinungen enden",
  "I fenomeni meteorologici significativi cesseranno",
  "Значимые погодные явления прекратятся",
  "Значущі погодні явища припиняться",
  "显著天气现象将结束"
 ],
 "Изменение направления ветра: от":[
  "Cambio de dirección del viento: de",
  "Changement de direction du vent : de",
  "Änderung der Windrichtung: von",
  "Variazione della direzione del vento: da",
  "Изменение направления ветра: от",
  "Зміна напрямку вітру: від",
  "风向变化：从"
 ],
 "Изменение прогноза с":[
  "Cambio de previsión desde",
  "Changement de prévision à partir de",
  "Vorhersageänderung ab",
  "Variazione della previsione da",
  "Изменение прогноза с",
  "Зміна прогнозу з",
  "预报变化自"
 ],
 "Источник":[
  "Fuente",
  "Source",
  "Quelle",
  "Fonte",
  "Источник",
  "Джерело",
  "来源"
 ],
 "Метеограмма":[
  "Meteograma",
  "Météogramme",
  "Meteogramm",
  "Meteogramma",
  "Метеограмма",
  "Метеограма",
  "气象图"
 ],
 "Метеограмма ·":[
  "Meteograma ·",
  "Météogramme ·",
  "Meteogramm ·",
  "Meteogramma ·",
  "Метеограмма ·",
  "Метеограма ·",
  "气象图 ·"
 ],
 "Метеограмма недоступна:":[
  "Meteograma no disponible:",
  "Météogramme indisponible :",
  "Meteogramm nicht verfügbar:",
  "Meteogramma non disponibile:",
  "Метеограмма недоступна:",
  "Метеограма недоступна:",
  "气象图不可用："
 ],
 "Методология: ориентировочное сопоставление с текущим прогнозом, не архивная проверка отдельного цикла ECMWF. Пропущенные или устаревшие данные показаны знаком «—».":[
  "Metodología: comparación indicativa con la previsión actual, no verificación histórica de un ciclo ECMWF archivado. Los datos ausentes o desactualizados se muestran con el símbolo «—».",
  "Méthodologie : comparaison indicative avec la prévision actuelle, et non vérification archivistique d’un cycle ECMWF particulier. Les données manquantes ou obsolètes sont représentées par « — ».",
  "Methodik: unverbindlicher Vergleich mit aktueller Vorhersage, keine Archivverifikation eines einzelnen ECMWF-Laufs. Fehlende oder veraltete Daten werden mit „—“ gekennzeichnet.",
  "Metodologia: confronto indicativo con la previsione attuale, non verifica archivistica di un singolo ciclo ECMWF. Dati mancanti o non aggiornati sono indicati con «—».",
  "Методология: ориентировочное сопоставление с текущим прогнозом, не архивная проверка отдельного цикла ECMWF. Пропущенные или устаревшие данные показаны знаком «—».",
  "Методологія: орієнтовне зіставлення з поточним прогнозом, а не архівна перевірка окремого циклу ECMWF. Пропущені або застарілі дані показано знаком «—».",
  "方法：与当前预报进行指示性比较，并非对单次 ECMWF 归档起报的验证。缺失或过期数据以“—”标记。"
 ],
 "Модель":[
  "Modelo",
  "Modèle",
  "Modell",
  "Modello",
  "Модель",
  "Модель",
  "模式"
 ],
 "Наблюдение":[
  "Observación",
  "Observation",
  "Beobachtung",
  "Osservazione",
  "Наблюдение",
  "Спостереження",
  "观测"
 ],
 "Направление ветра":[
  "Dirección del viento",
  "Direction du vent",
  "Windrichtung",
  "Direzione del vento",
  "Направление ветра",
  "Напрямок вітру",
  "风向"
 ],
 "Не удалось выполнить сравнение:":[
  "No se pudo realizar la comparación:",
  "Échec de la comparaison :",
  "Vergleich konnte nicht durchgeführt werden:",
  "Confronto non riuscito:",
  "Не удалось выполнить сравнение:",
  "Не вдалося виконати порівняння:",
  "比较失败："
 ],
 "Некоторые специализированные группы не интерпретированы; для авиационных решений необходим официальный бюллетень.":[
  "Algunos grupos especializados no se han interpretado; para tomar decisiones aeronáuticas es necesario el boletín oficial.",
  "Certains groupes spécialisés ne sont pas interprétés ; les décisions aéronautiques nécessitent le bulletin officiel.",
  "Einige spezialisierte Gruppen wurden nicht interpretiert; für Luftfahrtentscheidungen ist die offizielle Meldung erforderlich.",
  "Alcuni gruppi specializzati non sono interpretati; per le decisioni aeronautiche è necessario il bollettino ufficiale.",
  "Некоторые специализированные группы не интерпретированы; для авиационных решений необходим официальный бюллетень.",
  "Деякі спеціалізовані групи не інтерпретовано; для авіаційних рішень потрібен офіційний бюлетень.",
  "部分专业报文组未解读；航空决策需要官方报文。"
 ],
 "Нет актуального METAR":[
  "No hay METAR actual",
  "Aucun METAR actuel",
  "Kein aktuelles METAR",
  "Nessun METAR attuale",
  "Нет актуального METAR",
  "Немає актуального METAR",
  "无当前 METAR"
 ],
 "Нет сопоставимых данных SYNOP":[
  "Sin datos SYNOP comparables",
  "Aucune donnée SYNOP comparable",
  "Keine vergleichbaren SYNOP-Daten",
  "Nessun dato SYNOP comparabile",
  "Нет сопоставимых данных SYNOP",
  "Немає зіставних даних SYNOP",
  "无可比较的 SYNOP 数据"
 ],
 "ОСНОВНАЯ МОДЕЛЬ":[
  "MODELO PRINCIPAL",
  "MODÈLE PRINCIPAL",
  "HAUPTMODELL",
  "MODELLO PRINCIPALE",
  "ОСНОВНАЯ МОДЕЛЬ",
  "ОСНОВНА МОДЕЛЬ",
  "主要模式"
 ],
 "ОСНОВНАЯ МОДЕЛЬ · ECMWF IFS · Прогнозные данные.":[
  "MODELO PRINCIPAL · ECMWF IFS · Datos de previsión.",
  "MODÈLE PRINCIPAL · ECMWF IFS · Données de prévision.",
  "HAUPTMODELL · ECMWF IFS · Vorhersagedaten.",
  "MODELLO PRINCIPALE · ECMWF IFS · Dati previsionali.",
  "ОСНОВНАЯ МОДЕЛЬ · ECMWF IFS · Прогнозные данные.",
  "ОСНОВНА МОДЕЛЬ · ECMWF IFS · Дані прогнозу.",
  "主要模式 · ECMWF IFS · 预报数据。"
 ],
 "Облака:":[
  "Nubes:",
  "Nuages :",
  "Wolken:",
  "Nubi:",
  "Облака:",
  "Хмари:",
  "云层："
 ],
 "Облачность":[
  "Nubosidad",
  "Nébulosité",
  "Bewölkung",
  "Nuvolosità",
  "Облачность",
  "Хмарність",
  "云量"
 ],
 "Облачность не обнаружена автоматической системой":[
  "Nubosidad no detectada por el sistema automático",
  "Aucun nuage détecté par le système automatique",
  "Keine Bewölkung vom automatischen System erkannt",
  "Nuvolosità non rilevata dal sistema automatico",
  "Облачность не обнаружена автоматической системой",
  "Автоматична система не виявила хмарності",
  "自动系统未探测到云层"
 ],
 "Облачность, осадки, температура и ветер":[
  "Nubosidad, precipitación, temperatura y viento",
  "Nébulosité, précipitations, température et vent",
  "Bewölkung, Niederschlag, Temperatur und Wind",
  "Nuvolosità, precipitazione, temperatura e vento",
  "Облачность, осадки, температура и ветер",
  "Хмарність, опади, температура і вітер",
  "云量、降水、气温和风"
 ],
 "Обновлено":[
  "Actualizado",
  "Mis à jour",
  "Aktualisiert",
  "Aggiornato",
  "Обновлено",
  "Оновлено",
  "已更新"
 ],
 "Осадки":[
  "Precipitación",
  "Précipitations",
  "Niederschlag",
  "Precipitazione",
  "Осадки",
  "Опади",
  "降水"
 ],
 "Относительная влажность":[
  "Humedad relativa",
  "Humidité relative",
  "Relative Luftfeuchte",
  "Umidità relativa",
  "Относительная влажность",
  "Відносна вологість",
  "相对湿度"
 ],
 "Ошибка обновления":[
  "Error de actualización",
  "Erreur de mise à jour",
  "Aktualisierungsfehler",
  "Errore di aggiornamento",
  "Ошибка обновления",
  "Помилка оновлення",
  "更新错误"
 ],
 "Ощущается как":[
  "Sensación térmica",
  "Ressenti",
  "Gefühlte Temperatur",
  "Percepita come",
  "Ощущается как",
  "Відчувається як",
  "体感温度"
 ],
 "Параметр":[
  "Parámetro",
  "Paramètre",
  "Parameter",
  "Parametro",
  "Параметр",
  "Параметр",
  "参数"
 ],
 "Период прогноза: с":[
  "Periodo de previsión: desde",
  "Période de prévision : de",
  "Vorhersagezeitraum: ab",
  "Periodo di previsione: da",
  "Период прогноза: с",
  "Період прогнозу: з",
  "预报时段：从"
 ],
 "Подробная метеограмма для Валенсии":[
  "Meteograma detallado para Valencia",
  "Météogramme détaillé de Valence",
  "Detailliertes Meteogramm für Valencia",
  "Meteogramma dettagliato per Valencia",
  "Подробная метеограмма для Валенсии",
  "Докладна метеограма для Валенсії",
  "瓦伦西亚详细气象图"
 ],
 "Порывы":[
  "Rachas",
  "Rafales",
  "Böen",
  "Raffiche",
  "Порывы",
  "Пориви",
  "阵风"
 ],
 "Порывы (км/ч)":[
  "Rachas (km/h)",
  "Rafales (km/h)",
  "Böen (km/h)",
  "Raffiche (km/h)",
  "Порывы (км/ч)",
  "Пориви (км/год)",
  "阵风 (km/h)"
 ],
 "Порывы не указаны в METAR; это не означает нулевую скорость":[
  "Las rachas no se indican en el METAR; esto no significa velocidad cero",
  "Les rafales ne sont pas indiquées dans le METAR ; cela ne signifie pas une vitesse nulle",
  "Böen nicht im METAR angegeben; das bedeutet keine Windgeschwindigkeit von null",
  "Raffiche non indicate nel METAR; ciò non significa velocità zero",
  "Порывы не указаны в METAR; это не означает нулевую скорость",
  "Пориви не вказано в METAR; це не означає нульову швидкість",
  "METAR 未列出阵风；不代表风速为零"
 ],
 "Постепенное изменение условий":[
  "Cambio gradual de las condiciones",
  "Changement progressif des conditions",
  "Allmähliche Änderung der Bedingungen",
  "Variazione graduale delle condizioni",
  "Постепенное изменение условий",
  "Поступова зміна умов",
  "条件逐渐变化"
 ],
 "Почасовой прогноз":[
  "Previsión horaria",
  "Prévisions horaires",
  "Stündliche Vorhersage",
  "Previsione oraria",
  "Почасовой прогноз",
  "Погодинний прогноз",
  "逐小时预报"
 ],
 "Почасовой прогноз · ближайшие 12 часов":[
  "Previsión horaria · próximas 12 horas",
  "Prévisions horaires · 12 prochaines heures",
  "Stündliche Vorhersage · nächste 12 Stunden",
  "Previsione oraria · prossime 12 ore",
  "Почасовой прогноз · ближайшие 12 часов",
  "Погодинний прогноз · наступні 12 годин",
  "逐小时预报 · 未来 12 小时"
 ],
 "Предупреждение о сдвиге ветра":[
  "Aviso de cizalladura del viento",
  "Avertissement de cisaillement du vent",
  "Windscherungswarnung",
  "Avviso di wind shear",
  "Предупреждение о сдвиге ветра",
  "Попередження про зсув вітру",
  "风切变警报"
 ],
 "Предыдущий срок прогноза":[
  "Plazo de previsión anterior",
  "Échéance précédente",
  "Vorheriger Vorhersagezeitpunkt",
  "Scadenza precedente della previsione",
  "Предыдущий срок прогноза",
  "Попередній строк прогнозу",
  "上一预报时效"
 ],
 "Прогноз ECMWF IFS —":[
  "Previsión ECMWF IFS —",
  "Prévision ECMWF IFS —",
  "ECMWF-IFS-Vorhersage —",
  "Previsione ECMWF IFS —",
  "Прогноз ECMWF IFS —",
  "Прогноз ECMWF IFS —",
  "ECMWF IFS 预报 —"
 ],
 "Прогноз TAF недоступен.":[
  "Previsión TAF no disponible.",
  "Prévision TAF indisponible.",
  "TAF-Vorhersage nicht verfügbar.",
  "Previsione TAF non disponibile.",
  "Прогноз TAF недоступен.",
  "Прогноз TAF недоступний.",
  "TAF 预报不可用。"
 ],
 "Прогноз временно недоступен:":[
  "Previsión temporalmente no disponible:",
  "Prévision momentanément indisponible :",
  "Vorhersage vorübergehend nicht verfügbar:",
  "Previsione temporaneamente non disponibile:",
  "Прогноз временно недоступен:",
  "Прогноз тимчасово недоступний:",
  "预报暂不可用："
 ],
 "Прогноз максимальной температуры:":[
  "Previsión de temperatura máxima:",
  "Prévision de température maximale :",
  "Vorhersage der Höchsttemperatur:",
  "Previsione della temperatura massima:",
  "Прогноз максимальной температуры:",
  "Прогноз максимальної температури:",
  "最高气温预报："
 ],
 "Прогноз минимальной температуры:":[
  "Previsión de temperatura mínima:",
  "Prévision de température minimale :",
  "Vorhersage der Tiefsttemperatur:",
  "Previsione della temperatura minima:",
  "Прогноз минимальной температуры:",
  "Прогноз мінімальної температури:",
  "最低气温预报："
 ],
 "Прогноз на 7 дней":[
  "Previsión de 7 días",
  "Prévisions à 7 jours",
  "7-Tage-Vorhersage",
  "Previsione a 7 giorni",
  "Прогноз на 7 дней",
  "Прогноз на 7 днів",
  "7 天预报"
 ],
 "Прогнозные данные.":[
  "Datos de previsión.",
  "Données de prévision.",
  "Vorhersagedaten.",
  "Dati previsionali.",
  "Прогнозные данные.",
  "Дані прогнозу.",
  "预报数据。"
 ],
 "Разница":[
  "Diferencia",
  "Écart",
  "Differenz",
  "Differenza",
  "Разница",
  "Різниця",
  "差值"
 ],
 "Разница = модель минус наблюдение. Сравниваются ближайшие сроки по UTC. Порывы в METAR могут отличаться по определению от часовых порывов модели. Осадки сравниваются только за одинаковые интервалы.":[
  "Diferencia = modelo menos observación. Se comparan los plazos UTC más próximos. Las rachas en METAR pueden diferir por definición de las rachas horarias del modelo. La precipitación se compara solo en intervalos iguales.",
  "Écart = modèle moins observation. Les échéances UTC les plus proches sont comparées. Les rafales du METAR peuvent différer par définition des rafales horaires du modèle. Les précipitations ne sont comparées que pour des intervalles de durée égale.",
  "Differenz = Modell minus Beobachtung. Die nächstgelegenen UTC-Zeitpunkte werden verglichen. Böen im METAR können sich definitionsgemäß von stündlichen Modellböen unterscheiden. Niederschlag wird nur für gleich lange Intervalle verglichen.",
  "Differenza = modello meno osservazione. Vengono confrontate le scadenze UTC più vicine. Le raffiche nel METAR possono differire per definizione dalle raffiche orarie del modello. Le precipitazioni vengono confrontate solo per intervalli uguali.",
  "Разница = модель минус наблюдение. Сравниваются ближайшие сроки по UTC. Порывы в METAR могут отличаться по определению от часовых порывов модели. Осадки сравниваются только за одинаковые интервалы.",
  "Різниця = модель мінус спостереження. Порівнюються найближчі строки UTC. Пориви в METAR можуть відрізнятися за визначенням від погодинних поривів моделі. Опади порівнюються лише за однакові інтервали.",
  "差值 = 模式减观测。比较最近的 UTC 时效。METAR 阵风定义可能不同于模式的逐小时阵风。降水仅在等长区间内比较。"
 ],
 "Русская расшифровка временно недоступна.":[
  "La descodificación en ruso no está disponible temporalmente.",
  "Décodage russe momentanément indisponible.",
  "Russische Dekodierung vorübergehend nicht verfügbar.",
  "La decodifica russa è temporaneamente non disponibile.",
  "Русская расшифровка временно недоступна.",
  "Російськомовне декодування тимчасово недоступне.",
  "俄语解码暂不可用。"
 ],
 "Сводка":[
  "Síntesis",
  "Synthèse",
  "Übersicht",
  "Sintesi",
  "Сводка",
  "Огляд",
  "综述"
 ],
 "Следующий срок прогноза":[
  "Plazo de previsión siguiente",
  "Échéance suivante",
  "Nächster Vorhersagezeitpunkt",
  "Scadenza successiva della previsione",
  "Следующий срок прогноза",
  "Наступний строк прогнозу",
  "下一预报时效"
 ],
 "Средний ветер":[
  "Viento medio",
  "Vent moyen",
  "Mittlerer Wind",
  "Vento medio",
  "Средний ветер",
  "Середній вітер",
  "平均风"
 ],
 "Существенных изменений в ближайшие два часа не ожидается":[
  "No se esperan cambios significativos en las próximas dos horas",
  "Aucun changement significatif n’est prévu au cours des deux prochaines heures",
  "Keine erheblichen Änderungen in den nächsten zwei Stunden erwartet",
  "Non sono previste variazioni significative nelle prossime due ore",
  "Существенных изменений в ближайшие два часа не ожидается",
  "Значущих змін протягом наступних двох годин не очікується",
  "未来两小时预计无显著变化"
 ],
 "Текущая температура":[
  "Temperatura actual",
  "Température actuelle",
  "Aktuelle Temperatur",
  "Temperatura attuale",
  "Текущая температура",
  "Поточна температура",
  "当前气温"
 ],
 "Температура":[
  "Temperatura",
  "Température",
  "Temperatur",
  "Temperatura",
  "Температура",
  "Температура",
  "气温"
 ],
 "Температура (°C)":[
  "Temperatura (°C)",
  "Température (°C)",
  "Temperatur (°C)",
  "Temperatura (°C)",
  "Температура (°C)",
  "Температура (°C)",
  "气温 (°C)"
 ],
 "Температура воздуха:":[
  "Temperatura del aire:",
  "Température de l’air :",
  "Lufttemperatur:",
  "Temperatura dell'aria:",
  "Температура воздуха:",
  "Температура повітря:",
  "空气温度："
 ],
 "Увеличить метеограмму ECMWF":[
  "Ampliar meteograma ECMWF",
  "Agrandir le météogramme ECMWF",
  "ECMWF-Meteogramm vergrößern",
  "Ingrandisci meteogramma ECMWF",
  "Увеличить метеограмму ECMWF",
  "Збільшити метеограму ECMWF",
  "放大 ECMWF 气象图"
 ],
 "Ясное небо":[
  "Cielo despejado",
  "Ciel clair",
  "Klarer Himmel",
  "Cielo sereno",
  "Ясное небо",
  "Ясне небо",
  "晴空"
 ],
 "ближайшие 12 часов":[
  "próximas 12 horas",
  "12 prochaines heures",
  "nächste 12 Stunden",
  "prossime 12 ore",
  "ближайшие 12 часов",
  "наступні 12 годин",
  "未来 12 小时"
 ],
 "вертикальная видимость":[
  "visibilidad vertical",
  "visibilité verticale",
  "Vertikalsicht",
  "visibilità verticale",
  "вертикальная видимость",
  "вертикальна видимість",
  "垂直能见度"
 ],
 "ветер":[
  "viento",
  "vent",
  "Wind",
  "vento",
  "ветер",
  "вітер",
  "风"
 ],
 "водяные брызги":[
  "rociones de agua",
  "embruns",
  "Gischt",
  "spruzzi d'acqua",
  "водяные брызги",
  "водяні бризки",
  "水雾"
 ],
 "воронкообразное облако":[
  "nube en embudo",
  "nuage en entonnoir",
  "Trichterwolke",
  "nube a imbuto",
  "воронкообразное облако",
  "лійкоподібна хмара",
  "漏斗云"
 ],
 "время UTC":[
  "hora UTC",
  "heure UTC",
  "UTC-Zeit",
  "ora UTC",
  "время UTC",
  "час UTC",
  "UTC 时刻"
 ],
 "вулканический пепел":[
  "ceniza volcánica",
  "cendres volcaniques",
  "Vulkanasche",
  "cenere vulcanica",
  "вулканический пепел",
  "вулканічний попіл",
  "火山灰"
 ],
 "гПа":[
  "hPa",
  "hPa",
  "hPa",
  "hPa",
  "гПа",
  "гПа",
  "hPa"
 ],
 "град":[
  "granizo",
  "grêle",
  "Hagel",
  "grandine",
  "град",
  "град",
  "冰雹"
 ],
 "гроза":[
  "tormenta",
  "orage",
  "Gewitter",
  "temporale",
  "гроза",
  "гроза",
  "雷暴"
 ],
 "дождь":[
  "lluvia",
  "pluie",
  "Regen",
  "pioggia",
  "дождь",
  "дощ",
  "雨"
 ],
 "дым":[
  "humo",
  "fumée",
  "Rauch",
  "fumo",
  "дым",
  "дим",
  "烟"
 ],
 "дымка":[
  "calima",
  "brume",
  "Dunst",
  "foschia",
  "дымка",
  "серпанок",
  "霾"
 ],
 "дюйма рт. ст.":[
  "pulgadas de Hg",
  "pouces Hg",
  "Zoll Quecksilbersäule",
  "pollici di mercurio",
  "дюйма рт. ст.",
  "дюйми рт. ст.",
  "英寸汞柱"
 ],
 "значительная облачность (5–7 октантов)":[
  "nubosidad significativa (5–7 octas)",
  "nébulosité importante (5–7 octas)",
  "starke Bewölkung (5–7 Achtel)",
  "nuvolosità significativa (5–7 ottavi)",
  "значительная облачность (5–7 октантов)",
  "значна хмарність (5–7 октантів)",
  "较多云量（5–7 个八分之一）"
 ],
 "клочья":[
  "bancos",
  "lambeaux",
  "Schwaden",
  "banchi",
  "клочья",
  "клапті",
  "碎片"
 ],
 "км":[
  "km",
  "km",
  "km",
  "km",
  "км",
  "км",
  "km"
 ],
 "км/ч":[
  "km/h",
  "km/h",
  "km/h",
  "km/h",
  "км/ч",
  "км/год",
  "km/h"
 ],
 "км/ч · Облачность":[
  "km/h · Nubosidad",
  "km/h · Nébulosité",
  "km/h · Bewölkung",
  "km/h · Nuvolosità",
  "км/ч · Облачность",
  "км/год · Хмарність",
  "km/h · 云量"
 ],
 "км/ч · Порывы":[
  "km/h · Rachas",
  "km/h · Rafales",
  "km/h · Böen",
  "km/h · Raffiche",
  "км/ч · Порывы",
  "км/год · Пориви",
  "km/h · 阵风"
 ],
 "км/ч · прогноз осадков на следующие 7 дней:":[
  "km/h · precipitación prevista en los próximos 7 días:",
  "km/h · précipitations prévues dans les 7 prochains jours :",
  "km/h · vorhergesagter Niederschlag in den nächsten 7 Tagen:",
  "km/h · previsione delle precipitazioni per i prossimi 7 giorni:",
  "км/ч · прогноз осадков на следующие 7 дней:",
  "км/год · прогноз опадів на наступні 7 днів:",
  "km/h · 未来 7 天的预报降水："
 ],
 "ледяная крупа":[
  "gránulos de hielo",
  "granules de glace",
  "Eiskörner",
  "granuli di ghiaccio",
  "ледяная крупа",
  "льодяна крупа",
  "冰粒"
 ],
 "ледяные кристаллы":[
  "cristales de hielo",
  "cristaux de glace",
  "Eiskristalle",
  "cristalli di ghiaccio",
  "ледяные кристаллы",
  "льодяні кристали",
  "冰晶"
 ],
 "ливневые осадки":[
  "chubascos",
  "averses",
  "Schauer",
  "rovesci",
  "ливневые осадки",
  "зливові опади",
  "阵性降水"
 ],
 "мгла":[
  "calima",
  "brume sèche",
  "Trockener Dunst",
  "caligine",
  "мгла",
  "імла",
  "霾"
 ],
 "мелкий град":[
  "granizo pequeño",
  "petite grêle",
  "kleiner Hagel",
  "piccola grandine",
  "мелкий град",
  "дрібний град",
  "小冰雹"
 ],
 "метель":[
  "ventisca",
  "chasse-neige élevée",
  "Schneetreiben",
  "tormenta di neve",
  "метель",
  "хуртовина",
  "吹雪"
 ],
 "мин.":[
  "min.",
  "min.",
  "min.",
  "min.",
  "мин.",
  "хв.",
  "min."
 ],
 "мм":[
  "mm",
  "mm",
  "mm",
  "mm",
  "мм",
  "мм",
  "mm"
 ],
 "мм.":[
  "mm.",
  "mm.",
  "mm.",
  "mm.",
  "мм.",
  "мм.",
  "mm."
 ],
 "мм/3 ч":[
  "mm/3 h",
  "mm/3 h",
  "mm/3 h",
  "mm/3 h",
  "мм/3 ч",
  "мм/3 год",
  "mm/3 h"
 ],
 "мм/3 ч · Температура":[
  "mm/3 h · Temperatura",
  "mm/3 h · Température",
  "mm/3 h · Temperatur",
  "mm/3 h · Temperatura",
  "мм/3 ч · Температура",
  "мм/3 год · Температура",
  "mm/3 h · 气温"
 ],
 "морось":[
  "llovizna",
  "bruine",
  "Sprühregen",
  "pioviggine",
  "морось",
  "мряка",
  "毛毛雨"
 ],
 "на высоте 2 м":[
  "a 2 m de altura",
  "à 2 m de hauteur",
  "in 2 m Höhe",
  "a 2 m di altezza",
  "на высоте 2 м",
  "на висоті 2 м",
  "2 m 高度"
 ],
 "нажмите для увеличения":[
  "pulsa para ampliar",
  "cliquer pour agrandir",
  "zum Vergrößern klicken",
  "clicca per ingrandire",
  "нажмите для увеличения",
  "натисніть, щоб збільшити",
  "点击放大"
 ],
 "направление неизвестно":[
  "dirección desconocida",
  "direction inconnue",
  "Richtung unbekannt",
  "direzione sconosciuta",
  "направление неизвестно",
  "напрямок невідомий",
  "风向未知"
 ],
 "не определена":[
  "no determinada",
  "non définie",
  "nicht bestimmt",
  "non definita",
  "не определена",
  "не визначено",
  "未确定"
 ],
 "не установлена":[
  "no establecida",
  "non installée",
  "nicht festgestellt",
  "non stabilita",
  "не установлена",
  "не встановлено",
  "未确定"
 ],
 "недавние":[
  "recientes",
  "récents",
  "aktuell",
  "recenti",
  "недавние",
  "недавні",
  "近期"
 ],
 "недавно":[
  "recientemente",
  "récemment",
  "kürzlich",
  "di recente",
  "недавно",
  "нещодавно",
  "最近"
 ],
 "недоступна.":[
  "no disponible.",
  "indisponible.",
  "nicht verfügbar.",
  "non disponibile.",
  "недоступна.",
  "недоступна.",
  "不可用。"
 ],
 "незначительная облачность (1–2 октанта)":[
  "nubosidad escasa (1–2 octas)",
  "faible nébulosité (1–2 octas)",
  "geringe Bewölkung (1–2 Achtel)",
  "nuvolosità scarsa (1–2 ottavi)",
  "незначительная облачность (1–2 октанта)",
  "незначна хмарність (1–2 октанти)",
  "少量云（1–2 个八分之一）"
 ],
 "нижняя граница":[
  "límite inferior",
  "limite inférieure",
  "Untergrenze",
  "limite inferiore",
  "нижняя граница",
  "нижня межа",
  "下限"
 ],
 "низкий":[
  "bajo",
  "faible",
  "niedrig",
  "basso",
  "низкий",
  "низький",
  "低"
 ],
 "осадки неопределённого типа":[
  "precipitación de tipo indeterminado",
  "précipitations de type indéterminé",
  "Niederschlag unbekannter Art",
  "precipitazioni di tipo non specificato",
  "осадки неопределённого типа",
  "опади невизначеного типу",
  "类型未确定的降水"
 ],
 "переменное направление":[
  "dirección variable",
  "direction variable",
  "variable Richtung",
  "direzione variabile",
  "переменное направление",
  "змінний напрямок",
  "风向多变"
 ],
 "переохлаждённые осадки":[
  "precipitación subenfriada",
  "précipitations en surfusion",
  "unterkühlter Niederschlag",
  "precipitazioni sopraffuse",
  "переохлаждённые осадки",
  "переохолоджені опади",
  "过冷降水"
 ],
 "песок":[
  "arena",
  "sable",
  "Sand",
  "sabbia",
  "песок",
  "пісок",
  "沙"
 ],
 "песчаная буря":[
  "tormenta de arena",
  "tempête de sable",
  "Sandsturm",
  "tempesta di sabbia",
  "песчаная буря",
  "піщана буря",
  "沙暴"
 ],
 "поблизости":[
  "en las proximidades",
  "à proximité",
  "in der Nähe",
  "nelle vicinanze",
  "поблизости",
  "поблизу",
  "附近"
 ],
 "позёмок":[
  "ventisca baja",
  "chasse-neige basse",
  "Schneefegen",
  "neve sollevata dal vento",
  "позёмок",
  "поземок",
  "低吹雪"
 ],
 "прогноз на текущий час":[
  "previsión para la hora actual",
  "prévision pour l’heure actuelle",
  "Vorhersage für die aktuelle Stunde",
  "previsione per l'ora attuale",
  "прогноз на текущий час",
  "прогноз на поточну годину",
  "当前小时预报"
 ],
 "прогноз осадков на следующие 7 дней:":[
  "previsión de precipitación para los próximos 7 días:",
  "précipitations prévues dans les 7 prochains jours :",
  "vorhergesagter Niederschlag in den nächsten 7 Tagen:",
  "previsione delle precipitazioni per i prossimi 7 giorni:",
  "прогноз осадков на следующие 7 дней:",
  "прогноз опадів на наступні 7 днів:",
  "未来 7 天的降水预报："
 ],
 "пыль":[
  "polvo",
  "poussière",
  "Staub",
  "polvere",
  "пыль",
  "пил",
  "尘"
 ],
 "пыльная буря":[
  "tormenta de polvo",
  "tempête de poussière",
  "Staubsturm",
  "tempesta di polvere",
  "пыльная буря",
  "пилова буря",
  "尘暴"
 ],
 "пыльные вихри":[
  "remolinos de polvo",
  "tourbillons de poussière",
  "Staubwirbel",
  "vortici di polvere",
  "пыльные вихри",
  "пилові вихори",
  "尘卷风"
 ],
 "рассеянная облачность (3–4 октанта)":[
  "nubosidad dispersa (3–4 octas)",
  "nébulosité éparse (3–4 octas)",
  "aufgelockerte Bewölkung (3–4 Achtel)",
  "nuvolosità sparsa (3–4 ottavi)",
  "рассеянная облачность (3–4 октанта)",
  "розсіяна хмарність (3–4 октанти)",
  "疏云（3–4 个八分之一）"
 ],
 "сильная интенсивность":[
  "intensidad fuerte",
  "forte intensité",
  "stark",
  "intensità forte",
  "сильная интенсивность",
  "велика інтенсивність",
  "强度大"
 ],
 "слабая интенсивность":[
  "intensidad débil",
  "faible intensité",
  "schwach",
  "intensità debole",
  "слабая интенсивность",
  "слабка інтенсивність",
  "强度小"
 ],
 "снег":[
  "nieve",
  "neige",
  "Schnee",
  "neve",
  "снег",
  "сніг",
  "雪"
 ],
 "снежные зёрна":[
  "granos de nieve",
  "neige en grains",
  "Schneegriesel",
  "neve granulosa",
  "снежные зёрна",
  "снігові зерна",
  "米雪"
 ],
 "сплошная облачность (8 октантов)":[
  "cielo cubierto (8 octas)",
  "ciel couvert (8 octas)",
  "geschlossene Bewölkung (8 Achtel)",
  "cielo coperto (8 ottavi)",
  "сплошная облачность (8 октантов)",
  "суцільна хмарність (8 октантів)",
  "阴天（8 个八分之一）"
 ],
 "туман":[
  "niebla",
  "brouillard",
  "Nebel",
  "nebbia",
  "туман",
  "туман",
  "雾"
 ],
 "ч до":[
  "h hasta",
  "h jusqu’à",
  "h bis",
  "h fino a",
  "ч до",
  "год до",
  "h 至"
 ],
 "частичный":[
  "parcial",
  "partiel",
  "teilweise",
  "parziale",
  "частичный",
  "частковий",
  "部分"
 ],
 "шквал":[
  "turbonada",
  "grain",
  "Sturmböe",
  "groppo",
  "шквал",
  "шквал",
  "飑"
 ],
 "— (EL não identificado)":[
  "— (EL no identificado)",
  "— (EL non identifié)",
  "— (EL nicht bestimmt)",
  "— (EL non identificato)",
  "— (EL не определён)",
  "— (EL не визначено)",
  "— (EL 未识别)"
 ],
 "Ⅱ Pausar":[
  "Ⅱ Pausar",
  "Ⅱ Pause",
  "Ⅱ Pause",
  "Ⅱ Pausa",
  "Ⅱ Пауза",
  "Ⅱ Пауза",
  "Ⅱ 暂停"
 ],
 "← Página principal":[
  "← Página principal",
  "← Page d’accueil",
  "← Hauptseite",
  "← Pagina principale",
  "← Главная страница",
  "← Головна сторінка",
  "← 首页"
 ],
 "↻ Atualizar indicadores":[
  "↻ Actualizar indicadores",
  "↻ Actualiser les indicateurs",
  "↻ Indikatoren aktualisieren",
  "↻ Aggiorna indicatori",
  "↻ Обновить показатели",
  "↻ Оновити індикатори",
  "↻ 更新指标"
 ],
 "↻ Atualizar observações":[
  "↻ Actualizar observaciones",
  "↻ Actualiser les observations",
  "↻ Beobachtungen aktualisieren",
  "↻ Aggiorna osservazioni",
  "↻ Обновить наблюдения",
  "↻ Оновити спостереження",
  "↻ 更新观测"
 ],
 "↻ Consultar dados":[
  "↻ Consultar datos",
  "↻ Consulter les données",
  "↻ Daten abrufen",
  "↻ Consulta dati",
  "↻ Запросить данные",
  "↻ Запитати дані",
  "↻ 查询数据"
 ],
 "− Avisos":[
  "− Avisos",
  "− Vigilances",
  "− Warnungen",
  "− Avvisi",
  "− Предупреждения",
  "− Попередження",
  "− 预警"
 ],
 "≤125 J/kg e temperatura no EL ≤−20 °C. Requerem LFC e EL identificados. Base LCL e EL em ft acima do nível de partida (hPa entre parênteses). O EL não é o topo real de uma nuvem; não confirma TCU/CB. Se o EL estiver acima do limite superior do perfil, a avaliação fica inconclusiva.":[
  "≤125 J/kg y temperatura en el EL ≤−20 °C. Requieren LFC y EL identificados. Base LCL y EL en ft por encima del nivel de partida (hPa entre paréntesis). El EL no es el tope real de una nube; no confirma TCU/CB. Si el EL está por encima del límite superior del perfil, la evaluación no es concluyente.",
  "≤125 J/kg et température à l’EL ≤−20 °C. Nécessitent un LFC et un EL identifiés. Base LCL et EL en ft au-dessus du niveau de départ (hPa entre parenthèses). L’EL n’est pas le véritable sommet d’un nuage ; ne confirme pas les TCU/CB. Si l’EL se trouve au-dessus de la limite supérieure du profil, l’évaluation reste non concluante.",
  "≤125 J/kg und Temperatur am EL ≤−20 °C. LFC und EL müssen bestimmt sein. LCL-Basis und EL in ft über dem Ausgangsniveau (hPa in Klammern). Das EL ist nicht die tatsächliche Wolkenobergrenze; es bestätigt keine TCU/CB. Liegt das EL oberhalb der Profilobergrenze, ist die Beurteilung nicht eindeutig.",
  "≤125 J/kg e temperatura all'EL ≤−20 °C. Richiedono LFC ed EL identificati. Base LCL ed EL in ft sopra il livello di partenza (hPa tra parentesi). L'EL non è la vera sommità di una nube; non conferma TCU/CB. Se l'EL supera il limite superiore del profilo, la valutazione resta inconcludente.",
  "≤125 J/kg и температура на EL ≤−20 °C. Требуется определение LFC и EL. LCL и EL выражены в ft над исходным уровнем (hPa в скобках). EL не является фактической верхней границей облака и не подтверждает TCU/CB. Если EL выше верхней границы профиля, оценка остаётся неопределённой.",
  "≤125 J/kg та температура на EL ≤−20 °C. Необхідно визначити LFC та EL. Основа LCL та EL у ft над початковим рівнем (hPa у дужках). EL не є справжньою вершиною хмари; не підтверджує TCU/CB. Якщо EL вище верхньої межі профілю, оцінка непереконлива.",
  "≤125 J/kg 且 EL 温度 ≤−20 °C。必须识别 LFC 和 EL。LCL 云底和 EL 为气块起始高度以上的 ft（气压 hPa 见括号）。EL 并非实际云顶；不能确认 TCU/CB。若 EL 高于廓线上界，则评估结果不确定。"
 ],
 "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%,":[
  "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%,",
  "≤200 J/kg ; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%,",
  "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, rF ≥55%,",
  "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, UR ≥55%,",
  "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, RH ≥55%,",
  "≤200 J/kg; CB CAPE ≥500 J/kg, LFC–EL ≥5 500 m, HR ≥55%,",
  "≤200 J/kg；CB CAPE ≥500 J/kg，LFC–EL ≥5 500 m，HR ≥55%，"
 ],
 "⌁ Comparação de modelos":[
  "⌁ Comparación de modelos",
  "⌁ Comparaison des modèles",
  "⌁ Modellvergleich",
  "⌁ Confronto modelli",
  "⌁ Сравнение моделей",
  "⌁ Порівняння моделей",
  "⌁ 模式比较"
 ],
 "⏸ Pausar":[
  "⏸ Pausar",
  "⏸ Pause",
  "⏸ Pause",
  "⏸ Pausa",
  "⏸ Пауза",
  "⏸ Пауза",
  "⏸ 暂停"
 ],
 "▤ Produtos":[
  "▤ Productos",
  "▤ Produits",
  "▤ Produkte",
  "▤ Prodotti",
  "▤ Продукты",
  "▤ Продукти",
  "▤ 产品"
 ],
 "▦ Síntese":[
  "▦ Síntesis",
  "▦ Synthèse",
  "▦ Übersicht",
  "▦ Sintesi",
  "▦ Сводка",
  "▦ Огляд",
  "▦ 综述"
 ],
 "▶ Animar":[
  "▶ Animar",
  "▶ Animer",
  "▶ Animieren",
  "▶ Anima",
  "▶ Анимировать",
  "▶ Анімувати",
  "▶ 播放动画"
 ],
 "◀ Anterior":[
  "◀ Anterior",
  "◀ Précédent",
  "◀ Zurück",
  "◀ Precedente",
  "◀ Предыдущий",
  "◀ Попередній",
  "◀ 上一步"
 ],
 "◈ Precipitação SYNOP":[
  "◈ Precipitación SYNOP",
  "◈ Précipitations SYNOP",
  "◈ SYNOP-Niederschlag",
  "◈ Precipitazione SYNOP",
  "◈ Осадки SYNOP",
  "◈ Опади SYNOP",
  "◈ SYNOP 降水"
 ],
 "● Bandeira":[
  "● Bandera",
  "● Drapeau",
  "● Flagge",
  "● Bandiera",
  "● Флаг",
  "● Прапор",
  "● 旗帜"
 ],
 "● DADOS ONLINE":[
  "● DATOS EN LÍNEA",
  "● DONNÉES EN LIGNE",
  "● ONLINE-DATEN",
  "● DATI ONLINE",
  "● ДАННЫЕ ОНЛАЙН",
  "● ДАНІ ОНЛАЙН",
  "● 在线数据"
 ],
 "● DADOS ONLINE · DISPONIBILIDADE VARIÁVEL":[
  "● DATOS EN LÍNEA · DISPONIBILIDAD VARIABLE",
  "● DONNÉES EN LIGNE · DISPONIBILITÉ VARIABLE",
  "● ONLINE-DATEN · VARIABLE VERFÜGBARKEIT",
  "● DATI ONLINE · DISPONIBILITÀ VARIABILE",
  "● ДАННЫЕ ОНЛАЙН · ПЕРЕМЕННАЯ ДОСТУПНОСТЬ",
  "● ДАНІ ОНЛАЙН · ЗМІННА ДОСТУПНІСТЬ",
  "● 在线数据 · 可用性不固定"
 ],
 "● Gravoso":[
  "● Grave",
  "● Sévère",
  "● Schwerwiegend",
  "● Grave",
  "● Опасный",
  "● Серйозне",
  "● 严重"
 ],
 "● Sem aviso":[
  "● Sin aviso",
  "● Aucune vigilance",
  "● Keine Warnung",
  "● Nessun avviso",
  "● Нет предупреждения",
  "● Без попередження",
  "● 无预警"
 ],
 "● ≥ 19 685 ft":[
  "● ≥ 19 685 ft",
  "● ≥ 19 685 ft",
  "● ≥ 19 685 ft",
  "● ≥ 19 685 ft",
  "● ≥ 19 685 ft",
  "● ≥ 19 685 ft",
  "● ≥ 19 685 ft"
 ],
 "◐ Opacidade":[
  "◐ Opacidad",
  "◐ Opacité",
  "◐ Deckkraft",
  "◐ Opacità",
  "◐ Непрозрачность",
  "◐ Непрозорість",
  "◐ 不透明度"
 ],
 "◐ Opacidade ▴":[
  "◐ Opacidad ▴",
  "◐ Opacité ▴",
  "◐ Deckkraft ▴",
  "◐ Opacità ▴",
  "◐ Непрозрачность ▴",
  "◐ Непрозорість ▴",
  "◐ 不透明度 ▴"
 ],
 "☀ VIS: desligado":[
  "☀ VIS: desactivado",
  "☀ VIS : désactivé",
  "☀ VIS: aus",
  "☀ VIS: disattivato",
  "☀ VIS: выключено",
  "☀ VIS: вимкнено",
  "☀ VIS：已关闭"
 ],
 "☁ GeoColour (Fog indisponível)":[
  "☁ GeoColour (Fog no disponible)",
  "☁ GeoColour (Fog indisponible)",
  "☁ GeoColour (Fog nicht verfügbar)",
  "☁ GeoColour (Fog non disponibile)",
  "☁ GeoColour (Fog недоступен)",
  "☁ GeoColour (Fog недоступний)",
  "☁ GeoColour（Fog 不可用）"
 ],
 "☁ Satélite":[
  "☁ Satélite",
  "☁ Satellite",
  "☁ Satellit",
  "☁ Satellite",
  "☁ Спутник",
  "☁ Супутник",
  "☁ 卫星"
 ],
 "☾ RGB Fog: desligado":[
  "☾ RGB Fog: desactivado",
  "☾ RGB Fog : désactivé",
  "☾ RGB Fog: aus",
  "☾ RGB Fog: disattivato",
  "☾ RGB Fog: выключено",
  "☾ RGB Fog: вимкнено",
  "☾ RGB Fog：已关闭"
 ],
 "⚠ Avisos":[
  "⚠ Avisos",
  "⚠ Vigilances",
  "⚠ Warnungen",
  "⚠ Avvisi",
  "⚠ Предупреждения",
  "⚠ Попередження",
  "⚠ 预警"
 ],
 "⚡ Descargas:":[
  "⚡ Descargas:",
  "⚡ Foudre :",
  "⚡ Blitze:",
  "⚡ Fulmini:",
  "⚡ Молнии:",
  "⚡ Блискавки:",
  "⚡ 闪电："
 ],
 "⚡ Descargas: desligado":[
  "⚡ Descargas: desactivadas",
  "⚡ Foudre : désactivée",
  "⚡ Blitze: aus",
  "⚡ Fulmini: disattivati",
  "⚡ Молнии: выключено",
  "⚡ Блискавки: вимкнено",
  "⚡ 闪电：已关闭"
 ],
 "⚡ Descargas: ligado":[
  "⚡ Descargas: activadas",
  "⚡ Foudre : activée",
  "⚡ Blitze: an",
  "⚡ Fulmini: attivati",
  "⚡ Молнии: включено",
  "⚡ Блискавки: увімкнено",
  "⚡ 闪电：已开启"
 ],
 "⚡ Trovoada":[
  "⚡ Tormenta",
  "⚡ Orage",
  "⚡ Gewitter",
  "⚡ Temporale",
  "⚡ Гроза",
  "⚡ Гроза",
  "⚡ 雷暴"
 ],
 "⛶ Abrir mapa meteorológico em grande":[
  "⛶ Abrir mapa meteorológico en grande",
  "⛶ Ouvrir la grande carte météorologique",
  "⛶ Große Wetterkarte öffnen",
  "⛶ Apri la mappa meteorologica a schermo intero",
  "⛶ Открыть большую метеорологическую карту",
  "⛶ Відкрити велику метеокарту",
  "⛶ 打开大型气象地图"
 ],
 "⛶ Ampliar":[
  "⛶ Ampliar",
  "⛶ Agrandir",
  "⛶ Vergrößern",
  "⛶ Ingrandisci",
  "⛶ Увеличить",
  "⛶ Збільшити",
  "⛶ 放大"
 ],
 "⛶ Увеличить":[
  "⛶ Ampliar",
  "⛶ Agrandir",
  "⛶ Vergrößern",
  "⛶ Ingrandisci",
  "⛶ Увеличить",
  "⛶ Збільшити",
  "⛶ 放大"
 ],
 "✈ Aeródromos":[
  "✈ Aeródromos",
  "✈ Aérodromes",
  "✈ Flugplätze",
  "✈ Aerodromi",
  "✈ Аэродромы",
  "✈ Аеродроми",
  "✈ 机场"
 ],
 "✕ Fechar":[
  "✕ Cerrar",
  "✕ Fermer",
  "✕ Schließen",
  "✕ Chiudi",
  "✕ Закрыть",
  "✕ Закрити",
  "✕ 关闭"
 ],
 "✕ Закрыть":[
  "✕ Cerrar",
  "✕ Fermer",
  "✕ Schließen",
  "✕ Chiudi",
  "✕ Закрыть",
  "✕ Закрити",
  "✕ 关闭"
 ],
 "❄️ Neve":[
  "❄️ Nieve",
  "❄️ Neige",
  "❄️ Schnee",
  "❄️ Neve",
  "❄️ Снег",
  "❄️ Сніг",
  "❄️ 雪"
 ],
 "🌗 Abrir VIS / FOG Auto no mapa interativo":[
  "🌗 Abrir VIS / FOG Auto en el mapa interactivo",
  "🌗 Ouvrir VIS / FOG Auto sur la carte interactive",
  "🌗 VIS / FOG Auto in interaktiver Karte öffnen",
  "🌗 Apri VIS / FOG Auto sulla mappa interattiva",
  "🌗 Открыть VIS / FOG Auto на интерактивной карте",
  "🌗 Відкрити VIS / FOG Auto на інтерактивній карті",
  "🌗 在交互式地图中打开 VIS / FOG Auto"
 ],
 "🌗 Satélite VIS / FOG Auto":[
  "🌗 Satélite VIS / FOG Auto",
  "🌗 Satellite VIS / FOG Auto",
  "🌗 Satellit VIS / FOG Auto",
  "🌗 Satellite VIS / FOG Auto",
  "🌗 Спутник VIS / FOG Auto",
  "🌗 Супутник VIS / FOG Auto",
  "🌗 VIS / FOG Auto 卫星图像"
 ],
 "🌗 Satélite VIS / FOG Auto · Meteosat":[
  "🌗 Satélite VIS / FOG Auto · Meteosat",
  "🌗 Satellite VIS / FOG Auto · Meteosat",
  "🌗 Satellit VIS / FOG Auto · Meteosat",
  "🌗 Satellite VIS / FOG Auto · Meteosat",
  "🌗 Спутник VIS / FOG Auto · Meteosat",
  "🌗 Супутник VIS / FOG Auto · Meteosat",
  "🌗 VIS / FOG Auto 卫星图像 · Meteosat"
 ],
 "🌡️ Tempo quente":[
  "🌡️ Tiempo cálido",
  "🌡️ Temps chaud",
  "🌡️ Heißes Wetter",
  "🌡️ Caldo",
  "🌡️ Жаркая погода",
  "🌡️ Спекотна погода",
  "🌡️ 炎热天气"
 ],
 "🌧 Radar: desligado":[
  "🌧 Radar: desactivado",
  "🌧 Radar : désactivé",
  "🌧 Radar: aus",
  "🌧 Radar: disattivato",
  "🌧 Радар: выключен",
  "🌧 Радар: вимкнено",
  "🌧 雷达：已关闭"
 ],
 "🌨️ Granizo":[
  "🌨️ Granizo",
  "🌨️ Grêle",
  "🌨️ Hagel",
  "🌨️ Grandine",
  "🌨️ Град",
  "🌨️ Град",
  "🌨️ 冰雹"
 ],
 "💧 Chuva":[
  "💧 Lluvia",
  "💧 Pluie",
  "💧 Regen",
  "💧 Pioggia",
  "💧 Дождь",
  "💧 Дощ",
  "💧 雨"
 ],
 "💨 Vento":[
  "💨 Viento",
  "💨 Vent",
  "💨 Wind",
  "💨 Vento",
  "💨 Ветер",
  "💨 Вітер",
  "💨 风"
 ],
 "🥶 Tempo frio":[
  "🥶 Tiempo frío",
  "🥶 Temps froid",
  "🥶 Kaltes Wetter",
  "🥶 Freddo",
  "🥶 Холодная погода",
  "🥶 Холодна погода",
  "🥶 寒冷天气"
 ],
 "Tabela de cores":[
  "Tabla de colores",
  "Tableau de couleurs",
  "Farbtabelle",
  "Tabella dei colori",
  "Таблица цветов",
  "Таблиця кольорів",
  "颜色表"
 ],
 "Aeródromos · ICAO":[
  "Aeródromos · ICAO",
  "Aérodromes · ICAO",
  "Flugplätze · ICAO",
  "Aerodromi · ICAO",
  "Аэродромы · ICAO",
  "Аеродроми · ICAO",
  "机场 · ICAO"
 ],
 "Escala de cores":[
  "Escala de colores",
  "Échelle de couleurs",
  "Farbskala",
  "Scala dei colori",
  "Цветовая шкала",
  "Колірна шкала",
  "颜色标度"
 ],
 "Hora UTC · cor predominante · diagonal na transição · faixas TEMPO/PROB/INTER só quando alteram a cor. Derivado do TAF, consultar o boletim original.":[
  "Hora UTC · color predominante · diagonal en la transición · franjas TEMPO/PROB/INTER solo cuando cambia la categoría. Derivado del TAF; consultar el boletín original.",
  "Heure UTC · couleur dominante · diagonale en transition · bandes TEMPO/PROB/INTER uniquement si la catégorie change. Dérivé du TAF ; consulter le bulletin original.",
  "UTC-Stunde · vorherrschende Farbe · Diagonale beim Übergang · TEMPO/PROB/INTER-Streifen nur bei Kategorieänderung. Aus dem TAF abgeleitet; Originalmeldung beachten.",
  "Ora UTC · colore prevalente · diagonale nella transizione · fasce TEMPO/PROB/INTER solo se cambia la categoria. Derivato dal TAF; consultare il bollettino originale.",
  "Час UTC · преобладающий цвет · диагональ при переходе · полосы TEMPO/PROB/INTER только при изменении категории. На основе TAF; сверяйтесь с исходным бюллетенем.",
  "Година UTC · переважний колір · діагональ під час переходу · смуги TEMPO/PROB/INTER лише при зміні категорії. На основі TAF; звіряйтеся з оригінальним бюлетенем.",
  "UTC 小时 · 主导颜色 · 过渡期间使用斜线 · TEMPO/PROB/INTER 色带仅在类别变化时显示。根据 TAF 生成，请查阅原始报文。"
 ],
 "Tabela de previsão":[
  "Tabla de pronóstico",
  "Tableau de prévisions",
  "Vorhersagetabelle",
  "Tabella delle previsioni",
  "Таблица прогноза",
  "Таблиця прогнозу",
  "预报表"
 ],
 "Legenda":[
  "Leyenda",
  "Légende",
  "Legende",
  "Legenda",
  "Условные обозначения",
  "Умовні позначення",
  "图例"
 ],
 "TAF indisponível":[
  "TAF no disponible",
  "TAF indisponible",
  "TAF nicht verfügbar",
  "TAF non disponibile",
  "TAF недоступен",
  "TAF недоступний",
  "TAF 不可用"
 ],
 "TAF sem interpretação segura":[
  "TAF sin interpretación fiable",
  "TAF impossible à interpréter de manière fiable",
  "TAF nicht zuverlässig interpretierbar",
  "TAF non interpretabile in modo affidabile",
  "TAF невозможно надёжно интерпретировать",
  "TAF неможливо надійно інтерпретувати",
  "无法可靠解析 TAF"
 ],
 "Grupo não suportado":[
  "Grupo no compatible",
  "Groupe non pris en charge",
  "Nicht unterstützte Gruppe",
  "Gruppo non supportato",
  "Неподдерживаемая группа",
  "Непідтримувана група",
  "不支持的报文组"
 ],
 "TAF cancelado / NIL":[
  "TAF cancelado / NIL",
  "TAF annulé / NIL",
  "TAF aufgehoben / NIL",
  "TAF annullato / NIL",
  "TAF отменён / NIL",
  "TAF скасовано / NIL",
  "TAF 已取消 / NIL"
 ],
 "TAF expirado":[
  "TAF caducado",
  "TAF expiré",
  "TAF abgelaufen",
  "TAF scaduto",
  "TAF просрочен",
  "TAF прострочено",
  "TAF 已过期"
 ],
 "Emissão futura":[
  "Emisión futura",
  "Émission future",
  "Zukünftige Ausgabe",
  "Emissione futura",
  "Будущее время выпуска",
  "Майбутній час випуску",
  "未来发布时间"
 ],
 "Predominante:":[
  "Predominante:",
  "Dominante :",
  "Vorherrschend:",
  "Prevalente:",
  "Преобладающие условия:",
  "Переважні умови:",
  "主导条件："
 ],
 "ICAO inválidos:":[
  "ICAO no válidos:",
  "ICAO non valides :",
  "Ungültige ICAO:",
  "ICAO non validi:",
  "Недопустимые коды ICAO:",
  "Недійсні коди ICAO:",
  "无效 ICAO："
 ],
 "Introduz um ou vários códigos ICAO.":[
  "Introduce uno o varios códigos ICAO.",
  "Saisissez un ou plusieurs codes ICAO.",
  "Einen oder mehrere ICAO-Codes eingeben.",
  "Inserisci uno o più codici ICAO.",
  "Введите один или несколько кодов ICAO.",
  "Введіть один або кілька кодів ICAO.",
  "请输入一个或多个 ICAO 代码。"
 ],
 "Períodos horários, deslocar horizontalmente":[
  "Periodos horarios, desplazar horizontalmente",
  "Périodes horaires, défilement horizontal",
  "Stundenzeiträume, horizontal scrollen",
  "Periodi orari, scorrimento orizzontale",
  "Часовые периоды, горизонтальная прокрутка",
  "Годинні періоди, горизонтальне прокручування",
  "小时区间，水平滚动"
 ],
 "Períodos horários":[
  "Periodos horarios",
  "Périodes horaires",
  "Stundenzeiträume",
  "Periodi orari",
  "Часовые периоды",
  "Годинні періоди",
  "小时区间"
 ],
 "Previsão horária TAF UTC":[
  "Pronóstico horario TAF UTC",
  "Prévision horaire TAF UTC",
  "Stündliche TAF-Vorhersage UTC",
  "Previsione oraria TAF UTC",
  "Почасовой прогноз TAF UTC",
  "Погодинний прогноз TAF UTC",
  "TAF 小时预报 UTC"
 ],
 "Sem TAF":[
  "Sin TAF",
  "Sans TAF",
  "Kein TAF",
  "Senza TAF",
  "Нет TAF",
  "Немає TAF",
  "无 TAF"
 ],
 "TAF inválido":[
  "TAF no válido",
  "TAF non valide",
  "Ungültiger TAF",
  "TAF non valido",
  "Недействительный TAF",
  "Недійсний TAF",
  "无效 TAF"
 ],
 "Não suportado":[
  "No compatible",
  "Non pris en charge",
  "Nicht unterstützt",
  "Non supportato",
  "Не поддерживается",
  "Не підтримується",
  "不支持"
 ],
 "Fora da validade":[
  "Fuera de validez",
  "Hors validité",
  "Außerhalb der Gültigkeit",
  "Fuori validità",
  "Вне срока действия",
  "Поза строком дії",
  "超出有效期"
 ],
 "Consulta até 100 ICAO de cada vez.":[
  "Consulta hasta 100 códigos ICAO a la vez.",
  "Consultez jusqu'à 100 codes ICAO à la fois.",
  "Bis zu 100 ICAO-Codes gleichzeitig abfragen.",
  "Consulta fino a 100 codici ICAO alla volta.",
  "Запрашивайте до 100 кодов ICAO за раз.",
  "Запитуйте до 100 кодів ICAO за раз.",
  "每次最多查询 100 个 ICAO 代码。"
 ],
 "A consultar TAF…":[
  "Consultando TAF…",
  "Chargement du TAF…",
  "TAF wird geladen…",
  "Caricamento TAF…",
  "Загрузка TAF…",
  "Завантаження TAF…",
  "正在加载 TAF…"
 ],
 "↓ Descarregar app Android":[
  "↓ Descargar aplicación Android",
  "↓ Télécharger l'application Android",
  "↓ Android-App herunterladen",
  "↓ Scarica app Android",
  "↓ Скачать приложение Android",
  "↓ Завантажити застосунок Android",
  "↓ 下载 Android 应用"
 ]
};
})();
