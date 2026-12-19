(() => {
  const video = document.getElementById("visual-video");
  const hero = document.querySelector(".visual-hero");
  const masthead = document.querySelector(".visual-masthead");
  const summary = document.getElementById("overview");
  const dashboard = document.getElementById("visual-dados");
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");
  let solid;
  let reachedDashboard = false;
  let scheduled = false;

  function syncMotion() {
    if (reducedMotion.matches || solid) video.pause();
    else video.play().catch(() => {});
  }

  function syncScroll() {
    scheduled = false;
    hero.classList.toggle("is-scrolled", window.scrollY > 2);
    const heroBottom = hero.getBoundingClientRect().bottom;
    const mastheadHeight = masthead.offsetHeight;
    const nextSolid = heroBottom <= mastheadHeight + 4;
    const scrollIntoContent = Math.max(0,-heroBottom);
    const fadeStart = 16;
    const fadeDistance = 56;
    const opacity = 1 - Math.min(1,Math.max(0,(scrollIntoContent - fadeStart) / fadeDistance));
    masthead.style.setProperty("--masthead-opacity",opacity);
    masthead.classList.toggle("is-away",opacity===0);
    if (nextSolid !== solid) {
      solid = nextSolid;
      masthead.classList.toggle("is-solid", solid);
      syncMotion();
    }

    if (solid) reachedDashboard = true;
    if (window.scrollY <= 2 && reachedDashboard) {
      reachedDashboard = false;
      if (!summary.classList.contains("active")) selectTab("overview", true);
    }
  }

  window.addEventListener("scroll", () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(syncScroll);
  }, {passive: true});
  window.addEventListener("resize", syncScroll, {passive: true});
  reducedMotion.addEventListener("change", syncMotion);
  if (document.documentElement.classList.contains("visual-summary-entry")) {
    showDashboard("instant");
    document.documentElement.classList.remove("visual-summary-entry");
  }
  syncScroll();

  function showDashboard(behavior = reducedMotion.matches ? "instant" : "smooth") {
    dashboard.scrollIntoView({behavior, block: "start"});
  }

  masthead.addEventListener("click", event => {
    const tab = event.target.closest("[data-tab]");
    if (!tab) return;
    // Produtos abre o mapa noutra página, sem deslocar o portal para a Síntese.
    if (tab.dataset.tab === "precipGust" && new URLSearchParams(location.search).get("vista") !== "ecmwf") return;
    if (window.scrollY <= 2) reachedDashboard = false;
    showDashboard();
  });

  function backToOverview() {
    selectTab("overview", true);
    summary.focus({preventScroll: true});
    showDashboard("instant");
  }

  const footer = document.querySelector(".footer");
  const back = document.getElementById("portalReturn");
  back.addEventListener("click", backToOverview);
  function syncFooter() {
    back.hidden = summary.classList.contains("active");
  }
  new MutationObserver(syncFooter).observe(summary, {attributes:true, attributeFilter:["class"]});
  syncFooter();

  const warning = document.getElementById("mfWarningPreview");
  const warningFooter = footer.cloneNode(true);
  warningFooter.className = "footer visual-return";
  const warningBack = warningFooter.querySelector("button");
  warningBack.removeAttribute("id");
  warningBack.hidden = false;
  warningBack.addEventListener("click", () => {
    warning.close();
    backToOverview();
  });
  warning.append(warningFooter);
})();
