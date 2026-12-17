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
    if (!event.target.closest("[data-tab]")) return;
    if (window.scrollY <= 2) reachedDashboard = false;
    showDashboard();
  });

  function addReturn(section) {
    const footer = document.createElement("footer");
    footer.className = "visual-return";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "action";
    button.textContent = "Voltar à síntese";
    footer.append(button);
    section.append(footer);
    button.addEventListener("click", () => {
      if (section instanceof HTMLDialogElement) section.close();
      selectTab("overview", true);
      summary.focus({preventScroll: true});
      showDashboard("instant");
    });
  }

  for (const section of document.querySelectorAll(
   "#precipGust, #models, #aerodromes, #synop, #spaceWeather, #mfWarningPreview"
  )) addReturn(section);
})();
