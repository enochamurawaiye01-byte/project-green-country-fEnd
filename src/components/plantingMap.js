import { api } from "/lib/api.js";

const LEAFLET_CSS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
const LEAFLET_JS = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
const LEAFLET_CSS_INTEGRITY = "sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";
const LEAFLET_JS_INTEGRITY = "sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);
}

function loadLeaflet() {
  if (window.L) return Promise.resolve(window.L);
  if (window.leafletLoading) return window.leafletLoading;
  if (!document.querySelector(`link[href="${LEAFLET_CSS}"]`)) {
    const stylesheet = document.createElement("link");
    stylesheet.rel = "stylesheet";
    stylesheet.href = LEAFLET_CSS;
    stylesheet.integrity = LEAFLET_CSS_INTEGRITY;
    stylesheet.crossOrigin = "anonymous";
    document.head.append(stylesheet);
  }
  window.leafletLoading = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = LEAFLET_JS;
    script.integrity = LEAFLET_JS_INTEGRITY;
    script.crossOrigin = "anonymous";
    script.onload = () => window.L
      ? resolve(window.L)
      : reject(new Error("Map library did not initialize."));
    script.onerror = () => reject(new Error("Map library could not be loaded."));
    document.head.append(script);
  }).catch((error) => {
    window.leafletLoading = null;
    throw error;
  });
  return window.leafletLoading;
}

function markerPopup(location) {
  const area = [location.community, location.state, location.country].filter(Boolean).join(", ");
  return `<strong>${escapeHtml(location.name)}</strong>
    ${area ? `<br>${escapeHtml(area)}` : ""}
    <br>${new Intl.NumberFormat("en-NG").format(location.verifiedTrees)} verified trees
    · ${new Intl.NumberFormat("en-NG").format(location.verifiedRecords)} verified records`;
}

async function showMap(root, locations) {
  const L = await loadLeaflet();
  const mapRoot = root.querySelector("#verified-map-canvas");
  const map = L.map(mapRoot, { scrollWheelZoom: false });
  const points = locations.map((location) => [location.latitude, location.longitude]);
  const markerIcon = L.divIcon({
    className: "verified-map-marker",
    html: '<span aria-hidden="true"></span>',
    iconSize: [22, 22],
    iconAnchor: [11, 11],
  });
  L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 18,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
  locations.forEach((location) => {
    L.marker([location.latitude, location.longitude], { icon: markerIcon })
      .addTo(map)
      .bindPopup(markerPopup(location));
  });
  if (points.length === 1) map.setView(points[0], 12);
  else map.fitBounds(points, { padding: [28, 28], maxZoom: 12 });
}

export async function renderPlantingMap(targetId) {
  const root = document.getElementById(targetId);
  if (!root) return;
  root.innerHTML = `<section class="location-unavailable" aria-live="polite">
    <p class="eyebrow">Verified locations</p>
    <h2>Loading verified planting sites…</h2>
    <p>Map markers are shown only when published site coordinates match an approved, independently verified planting record.</p>
  </section>`;
  try {
    const response = await api("/locations/verified");
    if (!response?.success || !Array.isArray(response.locations)) {
      throw new Error("The verified locations service returned an unexpected response.");
    }
    if (response.locations.some((location) =>
      typeof location?.name !== "string" ||
      typeof location.latitude !== "number" ||
      !Number.isFinite(location.latitude) ||
      typeof location.longitude !== "number" ||
      !Number.isFinite(location.longitude) ||
      location.latitude < -90 ||
      location.latitude > 90 ||
      location.longitude < -180 ||
      location.longitude > 180 ||
      !Number.isSafeInteger(location.verifiedTrees) ||
      location.verifiedTrees < 0 ||
      !Number.isSafeInteger(location.verifiedRecords) ||
      location.verifiedRecords < 1
    )) {
      throw new Error("The verified locations service returned invalid map data.");
    }
    if (response.locations.length === 0) {
      root.innerHTML = `<section class="location-unavailable">
        <p class="eyebrow">Verified locations</p>
        <h2>No verified planting locations are available yet</h2>
        <p>Green markers will appear only after a public location matches coordinates on an approved, independently verified, non-test planting record.</p>
      </section>`;
      return;
    }
    root.innerHTML = `<div class="verified-map-heading">
      <div><p class="eyebrow">Verified planting sites</p><h2>Locations confirmed by field records.</h2></div>
      <p><span class="verified-map-key" aria-hidden="true"></span> Approved and independently verified</p>
    </div>
    <div id="verified-map-canvas" class="verified-map" role="application" aria-label="Map of verified planting locations"></div>
    <p class="map-attribution-note">Map tiles by <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap contributors</a>. Green markers represent only matching, verified planting records.</p>
    <div class="verified-location-list">${response.locations.map((location) => `
      <article class="verified-location-item">
        <span class="verified-map-key" aria-hidden="true"></span>
        <div><h3>${escapeHtml(location.name)}</h3>
          <p>${escapeHtml([location.community, location.state, location.country].filter(Boolean).join(", ") || "Location details not provided")}</p>
        </div>
        <strong>${new Intl.NumberFormat("en-NG").format(location.verifiedTrees)} trees</strong>
      </article>`).join("")}</div>`;
    await showMap(root, response.locations);
  } catch {
    root.innerHTML = `<section class="location-unavailable" role="status">
      <p class="eyebrow">Verified locations</p>
      <h2>Verified planting map is unavailable</h2>
      <p>We could not load location records that meet the verification rules. No coordinates or map markers are estimated or shown.</p>
      <button class="button button--small" type="button" id="retry-verified-map">Try again</button>
    </section>`;
    root.querySelector("#retry-verified-map").addEventListener("click", () => renderPlantingMap(targetId));
  }
}
