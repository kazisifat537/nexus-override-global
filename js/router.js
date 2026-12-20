// Click-first + Hash-synced SPA Router with Scroll-Reveal Re-trigger
const VALID_ROUTES = ["home", "products", "divisions", "noa", "roadmap", "about", "contact"];
let revealObserver = null;

export function getRouteFromHash() {
  const raw = window.location.hash.replace(/^#\/?/, "").trim().toLowerCase();
  return VALID_ROUTES.includes(raw) ? raw : "home";
}

export function refreshRevealObserver() {
  if (revealObserver) revealObserver.disconnect();
  const activeView = document.querySelector(".view.active");
  if (!activeView) return;

  const targets = activeView.querySelectorAll(".reveal");
  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          revealObserver.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.08, rootMargin: "0px 0px -20px 0px" }
  );

  targets.forEach((el) => {
    el.classList.remove("visible");
    revealObserver.observe(el);
  });

  requestAnimationFrame(() => {
    targets.forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.top < window.innerHeight * 0.95) el.classList.add("visible");
    });
  });
}

export function navigateTo(route, updateHash = true) {
  const target = VALID_ROUTES.includes(route) ? route : "home";

  document.querySelectorAll(".view").forEach((section) => {
    section.classList.toggle("active", section.id === `view-${target}`);
  });

  // Highlight Products nav link when viewing a product detail page (like NOA)
  document.querySelectorAll("[data-route]").forEach((el) => {
    const r = el.dataset.route;
    const isActive = r === target || (target === "noa" && r === "products" && el.classList.contains("nav-link"));
    el.classList.toggle("active", isActive);
  });

  if (updateHash && window.location.hash !== `#/${target}`) {
    history.replaceState(null, "", `#/${target}`);
  }

  window.scrollTo({ top: 0, behavior: "instant" });
  refreshRevealObserver();
}

export function initRouter(onNavigateCallback) {
  document.addEventListener("click", (e) => {
    const trigger = e.target.closest("[data-route]");
    if (!trigger) return;
    e.preventDefault();
    const route = trigger.dataset.route;
    navigateTo(route, true);
    if (typeof onNavigateCallback === "function") onNavigateCallback(route);
  });

  window.addEventListener("hashchange", () => {
    navigateTo(getRouteFromHash(), false);
  });

  navigateTo(getRouteFromHash(), false);
}
