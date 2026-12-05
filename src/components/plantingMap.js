export function renderPlantingMap(targetId) {
  const root = document.getElementById(targetId);
  if (!root) return;
  root.innerHTML = `<section class="location-unavailable" aria-labelledby="location-data-title">
    <p class="eyebrow">Verified locations</p>
    <h2 id="location-data-title">Location map is not available yet</h2>
    <p>We only publish planting sites when the backend can confirm that each site is connected to approved, independently verified planting records. The current public locations feed does not provide that assurance, so no locations are displayed here.</p>
    <a class="text-link" href="/impact.html#verification">How planting data is verified</a>
  </section>`;
}
