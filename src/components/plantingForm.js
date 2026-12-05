import { api } from "/lib/api.js";

function option(value, label) {
  return `<option value="${value}">${label}</option>`;
}

export function renderPlantingForm(targetId, { species = [], locations = [] } = {}) {
  const root = document.getElementById(targetId);
  if (!root) return;
  root.innerHTML = `
    <form id="planting-form">
      <div class="form-grid">
        <div class="form-field form-field--full"><label for="planting-title">Record title (optional)</label><input id="planting-title" name="title" maxlength="160"></div>
        <div class="form-field"><label for="planting-quantity">Trees planted</label><input id="planting-quantity" name="quantity" type="number" min="1" step="1" required></div>
        <div class="form-field"><label for="planting-date">Planting date</label><input id="planting-date" name="plantingDate" type="date" required></div>
        <div class="form-field"><label for="planting-species">Species (optional)</label><select id="planting-species" name="speciesId">${option("", "Select species")}${species.map((item) => option(item.id, item.name)).join("")}</select></div>
        <div class="form-field"><label for="planting-location">Location record (optional)</label><select id="planting-location" name="locationId">${option("", "Select location")}${locations.map((item) => option(item.id, item.name)).join("")}</select></div>
        <div class="form-field"><label for="planting-lat">Latitude (optional)</label><input id="planting-lat" name="latitude" type="number" min="-90" max="90" step="any"></div>
        <div class="form-field"><label for="planting-lng">Longitude (optional)</label><input id="planting-lng" name="longitude" type="number" min="-180" max="180" step="any"></div>
        <div class="form-field form-field--full"><label for="planting-site">Site name (optional)</label><input id="planting-site" name="siteName" maxlength="200"></div>
        <div class="form-field form-field--full"><label for="planting-description">Description (optional)</label><textarea id="planting-description" name="description" maxlength="5000"></textarea></div>
        <div class="form-field form-field--full"><label for="planting-evidence">Evidence notes (optional)</label><textarea id="planting-evidence" name="evidenceNotes" maxlength="5000"></textarea></div>
        <div class="form-field form-field--full"><label for="planting-photos">Evidence photo URLs (one URL per line, optional)</label><textarea id="planting-photos" name="photoUrls" maxlength="12000"></textarea></div>
      </div>
      <div class="form-actions"><button class="button" type="submit">Submit for review</button></div>
      <p class="status-line" data-form-status role="status" aria-live="polite"></p>
    </form>`;

  const form = root.querySelector("#planting-form");
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const status = form.querySelector("[data-form-status]");
    const button = form.querySelector("button[type=submit]");
    const data = Object.fromEntries(new FormData(form));
    const quantity = Number(data.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) {
      status.textContent = "Enter a positive whole-tree quantity.";
      return;
    }
    if (Boolean(data.latitude) !== Boolean(data.longitude)) {
      status.textContent = "Enter both GPS coordinates or leave both blank.";
      return;
    }
    const photoUrls = data.photoUrls.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
    if (photoUrls.some((url) => !/^https?:\/\//i.test(url))) {
      status.textContent = "Each evidence photo must be a complete HTTP or HTTPS URL.";
      return;
    }
    const payload = {
      quantity,
      plantingDate: data.plantingDate,
      photoUrls,
    };
    for (const field of ["title", "description", "siteName", "evidenceNotes", "speciesId", "locationId"]) {
      if (data[field].trim()) payload[field] = data[field].trim();
    }
    if (data.latitude && data.longitude) {
      payload.latitude = Number(data.latitude);
      payload.longitude = Number(data.longitude);
    }
    button.disabled = true;
    status.textContent = "Submitting planting record…";
    try {
      const response = await api("/plantings", { method: "POST", body: JSON.stringify(payload) });
      if (!response?.success) throw new Error(response?.message || "The record was not submitted.");
      form.reset();
      status.textContent = "Submitted successfully. The record is pending review and is not included in public totals unless separately approved and verified.";
      document.dispatchEvent(new CustomEvent("planting-record-created"));
    } catch (error) {
      status.textContent = error.message || "Unable to submit the planting record.";
      status.classList.add("notice--error");
    } finally {
      button.disabled = false;
    }
  });
}
