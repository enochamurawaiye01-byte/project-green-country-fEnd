const leafMark = `<svg viewBox="0 0 32 32" fill="none" aria-hidden="true">
  <path d="M25.8 5.2C15.2 5.1 8 8.6 7.1 16.1c-.6 5.1 3.4 8.1 7.3 7 6.7-1.9 9.6-10.7 11.4-17.9Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>
  <path d="M5.5 27c3.4-6.3 7.4-10.3 14.4-15.1" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>
</svg>`;

export function brandMarkup() {
  return `<span class="brand-mark">${leafMark}</span><span>GREEN COUNTRY<small>SEMINATUM FARMS & AGRO SERVICES</small></span>`;
}

export function renderNavbar(targetId = "navbar") {
  const target = document.getElementById(targetId);
  if (!target) return;
  const current = window.location.pathname.split("/").pop() || "index.html";
  const isHome = current === "index.html";
  const links = [
    ["index.html", "Home"],
    ["impact.html", "Our Impact"],
    ["locations.html", "Planting Locations"],
    ["get-involved.html", "Get Involved"],
  ];
  target.innerHTML = `
    <a class="skip-link" href="#main-content">Skip to content</a>
    <header class="site-header${isHome ? "" : " site-header--light"}" id="site-header">
      <div class="container nav-inner">
        <a class="brand" href="/index.html" aria-label="Project Green Country home">${brandMarkup()}</a>
        <button class="nav-toggle" type="button" aria-label="Open navigation" aria-expanded="false" aria-controls="primary-navigation">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <path d="M4 7h16M4 12h16M4 17h16" stroke-linecap="round"/>
          </svg>
        </button>
        <nav class="nav-links" id="primary-navigation" aria-label="Main navigation">
          ${links.map(([href, label]) => `<a href="/${href}"${current === href ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
          <a class="button button--light nav-support" href="/get-involved.html#support">Support the Project</a>
        </nav>
      </div>
    </header>`;

  const header = target.querySelector("#site-header");
  const toggle = target.querySelector(".nav-toggle");
  const nav = target.querySelector("#primary-navigation");
  const closeMenu = () => {
    nav.classList.remove("is-open");
    header.classList.remove("menu-open");
    toggle.setAttribute("aria-expanded", "false");
    toggle.setAttribute("aria-label", "Open navigation");
  };
  toggle.addEventListener("click", () => {
    const opening = toggle.getAttribute("aria-expanded") !== "true";
    toggle.setAttribute("aria-expanded", String(opening));
    toggle.setAttribute("aria-label", opening ? "Close navigation" : "Open navigation");
    nav.classList.toggle("is-open", opening);
    header.classList.toggle("menu-open", opening);
    if (opening) nav.querySelector("a")?.focus();
  });
  nav.addEventListener("click", (event) => {
    if (event.target.closest("a")) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && nav.classList.contains("is-open")) {
      closeMenu();
      toggle.focus();
    }
  });
  const onScroll = () => {
    if (isHome) header.classList.toggle("is-scrolled", window.scrollY > 24);
  };
  window.addEventListener("scroll", onScroll, { passive: true });
  onScroll();
}
