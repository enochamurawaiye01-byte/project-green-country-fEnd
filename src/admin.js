import { api, clearSession, getToken, getSessionUser, downloadCsv } from "/lib/api.js";
import { brandMarkup } from "/components/navbar.js";
import { renderPlantingForm } from "/components/plantingForm.js";

const ADMIN_ROLES = ["SUPER_ADMIN", "ADMIN", "PROGRAMME_MANAGER"];
const TREE_MANAGER_ROLES = ["SUPER_ADMIN", "ADMIN"];
const REVIEW_ROLES = ["SUPER_ADMIN", "ADMIN", "PROGRAMME_MANAGER", "REVIEWER"];
const REPORT_ROLES = [...REVIEW_ROLES, "REPORT_VIEWER"];
const numberFormat = new Intl.NumberFormat("en-NG");
const dateFormat = new Intl.DateTimeFormat("en-NG", { dateStyle: "medium" });

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[char]);
}

function dateLabel(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
}

function notice(container, message, type = "error") {
  container.innerHTML = `<div class="notice ${type === "error" ? "notice--error" : "notice--success"}" role="${type === "error" ? "alert" : "status"}">${escapeHtml(message)}</div>`;
}

function tableEmpty(message, colspan) {
  return `<tr><td colspan="${colspan}"><div class="empty-state">${escapeHtml(message)}</div></td></tr>`;
}

function statusBadge(status) {
  const key = String(status || "").toLowerCase();
  return `<span class="badge ${["approved", "active", "verified"].includes(key) ? `badge--${key}` : ["pending", "new"].includes(key) ? `badge--${key}` : ["rejected", "cancelled"].includes(key) ? `badge--${key}` : ""}">${escapeHtml(status || "Unknown")}</span>`;
}

function setupShell(user, page) {
  const labels = {
    index: "Overview",
    plantings: "Planting records",
    locations: "Locations",
    reports: "Reports",
    targets: "Targets",
  };
  if (TREE_MANAGER_ROLES.includes(user.role)) labels.catalogue = "Tree catalogue";
  document.body.innerHTML = `
    <header class="admin-header">
      <a class="brand admin-brand" href="/admin/index.html">${brandMarkup()}</a>
      <div class="admin-user"><span>${escapeHtml(user.fullName)} · ${escapeHtml(user.role.replaceAll("_", " "))}</span><button class="button button--outline button--small" id="logout" type="button">Sign out</button></div>
    </header>
    <div class="admin-shell">
      <aside class="admin-sidebar"><nav class="admin-nav" aria-label="Administration">
        ${Object.entries(labels).map(([key, label]) => `<a href="/admin/${key === "index" ? "index" : key}.html"${page === key ? ' aria-current="page"' : ""}>${label}</a>`).join("")}
        <a href="/index.html">View public site</a>
      </nav></aside>
      <main class="admin-main" id="admin-content"></main>
    </div>
    <dialog id="action-dialog" aria-labelledby="dialog-title">
      <form method="dialog" class="login-panel">
        <h2 id="dialog-title" style="font-size:1.55rem"></h2>
        <p id="dialog-message"></p>
        <div class="form-field" id="dialog-field" hidden><label id="dialog-label" for="dialog-input"></label><textarea id="dialog-input" maxlength="2000"></textarea></div>
        <div class="form-actions"><button class="button button--outline" value="cancel" formnovalidate>Cancel</button><button class="button" id="dialog-confirm" value="confirm">Continue</button></div>
      </form>
    </dialog>`;
  document.getElementById("logout").addEventListener("click", () => {
    clearSession();
    window.location.assign("/login.html");
  });
  return document.getElementById("admin-content");
}

function dialogAction({ title, message, label, required = false, confirmLabel = "Continue" }) {
  const dialog = document.getElementById("action-dialog");
  dialog.querySelector("#dialog-title").textContent = title;
  dialog.querySelector("#dialog-message").textContent = message;
  dialog.querySelector("#dialog-confirm").textContent = confirmLabel;
  const field = dialog.querySelector("#dialog-field");
  const input = dialog.querySelector("#dialog-input");
  field.hidden = !label;
  input.value = "";
  input.required = required;
  dialog.querySelector("#dialog-label").textContent = label || "";
  dialog.showModal();
  return new Promise((resolve) => {
    const onClose = () => {
      dialog.removeEventListener("close", onClose);
      resolve(dialog.returnValue === "confirm" ? input.value.trim() : null);
    };
    dialog.addEventListener("close", onClose);
  });
}

function pageTitle(title, detail, action = "") {
  return `<div class="admin-title"><div><p class="eyebrow">Project workspace</p><h1>${escapeHtml(title)}</h1><p>${escapeHtml(detail)}</p></div>${action}</div>`;
}

async function loadDashboard(root, user) {
  root.innerHTML = pageTitle("Project overview", "Current progress and planting record status, using available backend data.") +
    `<div id="dashboard-stats"><p class="status-line">Loading project data…</p></div>
    <section class="admin-section"><h2>Recent planting submissions</h2><div id="recent-plantings"></div></section>`;
  const statsNode = root.querySelector("#dashboard-stats");
  const recentNode = root.querySelector("#recent-plantings");
  const [statsResult, plantsResult] = await Promise.allSettled([
    api("/reports/public-stats"),
    api("/plantings"),
  ]);
  let figures = null;
  let plantings = [];
  if (statsResult.status === "fulfilled" && statsResult.value?.success) {
    const data = statsResult.value.data;
    const projectTrees = data?.projectPeriod?.verifiedApprovedTrees;
    const projectPercentage = data?.projectPeriod?.percentageCompleted;
    if (
      Number.isSafeInteger(projectTrees) &&
      projectTrees >= 0 &&
      typeof projectPercentage === "number" &&
      Number.isFinite(projectPercentage) &&
      typeof data?.targetPeriod?.startDate === "string" &&
      typeof data?.targetPeriod?.endDate === "string"
    ) {
      figures = data;
    }
  }
  if (plantsResult.status === "fulfilled" && plantsResult.value?.success) plantings = plantsResult.value.plantings || [];
  if (!figures && !plantings.length) {
    statsNode.innerHTML = `<div class="notice notice--error" role="alert">Dashboard data is currently unavailable. Confirm the API and database connection, then retry.</div><button class="button button--small" id="retry-dashboard" type="button">Retry</button>`;
    recentNode.innerHTML = `<div class="empty-state">No planting records could be loaded.</div>`;
    root.querySelector("#retry-dashboard").addEventListener("click", () => loadDashboard(root, user));
    return;
  }
  const counts = plantings.reduce((acc, item) => {
    acc[item.status] = (acc[item.status] || 0) + 1;
    return acc;
  }, {});
  const count = (value) => value === undefined ? "Unavailable" : numberFormat.format(value);
  statsNode.innerHTML = `<div class="admin-metrics">
    <div class="data-card"><strong>${figures ? count(figures.projectPeriod?.verifiedApprovedTrees) : "Unavailable"}</strong><span>Verified trees in target period</span></div>
    <div class="data-card"><strong>${count(counts.PENDING || 0)}</strong><span>Pending review</span></div>
    <div class="data-card"><strong>${count(counts.APPROVED || 0)}</strong><span>Approved records</span></div>
    <div class="data-card"><strong>${count(counts.REJECTED || 0)}</strong><span>Rejected records</span></div>
  </div>
  ${figures ? `<div class="data-card"><strong>${escapeHtml(String(figures.projectPeriod?.percentageCompleted ?? "—"))}%</strong><span>Progress toward five-million-tree target · dates ${escapeHtml(figures.targetPeriod?.startDate || "")} – ${escapeHtml(figures.targetPeriod?.endDate || "")}</span></div>` : `<div class="notice notice--error">Verified project statistics are unavailable.</div>`}
  ${plantsResult.status === "rejected" ? `<div class="notice notice--error">Planting records could not be loaded.</div>` : ""}`;
  const recent = [...plantings].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 6);
  recentNode.innerHTML = recent.length
    ? `<div class="table-wrap"><table><thead><tr><th>Planting</th><th>Trees</th><th>Date planted</th><th>Status</th></tr></thead><tbody>${recent.map((item) => `<tr><td>${escapeHtml(item.title || item.siteName || "Planting record")}<br><small>${escapeHtml(item.location?.name || item.siteName || "Location not specified")}</small></td><td>${numberFormat.format(item.quantity)}</td><td>${dateLabel(item.plantingDate)}</td><td>${statusBadge(item.status)}</td></tr>`).join("")}</tbody></table></div>`
    : `<div class="empty-state">No planting submissions are available.</div>`;
}

async function loadPlantings(root, user) {
  root.innerHTML = pageTitle("Planting records", "Review submitted activity. Approval and verification are separate steps.") +
    `<div class="notice">Only approved, independently verified, non-test records contribute to public totals.</div>
    <section class="admin-section"><h2>Submit a planting record</h2><div class="data-card" id="planting-form-container"><p class="status-line">Loading form…</p></div></section>
    <section class="admin-section"><div class="toolbar">
      <div class="form-field"><label for="planting-search">Search records</label><input id="planting-search" type="search" placeholder="Title, site, species"></div>
      <div class="form-field"><label for="planting-status">Status</label><select id="planting-status"><option value="">All statuses</option><option>PENDING</option><option>APPROVED</option><option>REJECTED</option></select></div>
    </div><div id="planting-table"><p class="status-line">Loading planting records…</p></div></section>`;
  const formRoot = root.querySelector("#planting-form-container");
  renderPlantingForm("planting-form-container");
  const tableRoot = root.querySelector("#planting-table");
  const canReview = REVIEW_ROLES.includes(user.role);
  const canMarkTest = ["SUPER_ADMIN", "ADMIN"].includes(user.role);
  let rows = [];
  async function refresh() {
    tableRoot.innerHTML = `<p class="status-line">Loading planting records…</p>`;
    try {
      const result = await api("/plantings");
      if (!result?.success || !Array.isArray(result.plantings)) throw new Error(result?.message || "Unexpected planting records response.");
      rows = result.plantings;
      renderTable();
    } catch (error) {
      tableRoot.innerHTML = `<div class="notice notice--error">${escapeHtml(error.message)}</div><button class="button button--small" id="retry-plantings" type="button">Retry</button>`;
      tableRoot.querySelector("#retry-plantings").addEventListener("click", refresh);
    }
  }
  function renderTable() {
    const search = root.querySelector("#planting-search").value.trim().toLowerCase();
    const status = root.querySelector("#planting-status").value;
    const filtered = rows.filter((item) => {
      const haystack = [item.title, item.siteName, item.species?.name, item.location?.name, item.referenceCode].join(" ").toLowerCase();
      return (!search || haystack.includes(search)) && (!status || item.status === status);
    });
    tableRoot.innerHTML = filtered.length ? `<div class="table-wrap"><table><thead><tr><th>Record</th><th>Quantity</th><th>Planting date</th><th>Submitted</th><th>Review / verification</th><th>Actions</th></tr></thead><tbody>
      ${filtered.map((item) => {
        const evidence = Array.isArray(item.photoUrls) ? item.photoUrls : [];
        const links = evidence.filter((url) => /^https?:\/\//i.test(url)).map((url, i) => `<a href="${escapeHtml(url)}" target="_blank" rel="noopener noreferrer">Evidence ${i + 1}</a>`).join("<br>");
        const actions = [];
        if (canReview && item.status === "PENDING") {
          actions.push(`<button class="button button--small" data-action="approve" data-id="${escapeHtml(item.id)}">Approve</button>`);
          actions.push(`<button class="button button--small button--outline" data-action="reject" data-id="${escapeHtml(item.id)}">Reject</button>`);
        }
        if (canReview && item.status === "APPROVED" && !item.isTestData && !item.verifiedAt && item.submittedById !== user.id && item.reviewedById !== user.id) {
          actions.push(`<button class="button button--small" data-action="verify" data-id="${escapeHtml(item.id)}">Verify</button>`);
        }
        if (canMarkTest && !item.isTestData) actions.push(`<button class="button button--small button--outline" data-action="test" data-id="${escapeHtml(item.id)}">Mark test data</button>`);
        return `<tr>
          <td><strong>${escapeHtml(item.title || item.siteName || "Planting record")}</strong><br><small>${escapeHtml(item.referenceCode || item.id)}</small><br>${escapeHtml(item.species?.name || "Species unspecified")} · ${escapeHtml(item.location?.name || item.siteName || "Location unspecified")}${links ? `<br>${links}` : ""}${item.isTestData ? '<br><span class="badge badge--cancelled">Test data</span>' : ""}</td>
          <td>${numberFormat.format(item.quantity)}</td><td>${dateLabel(item.plantingDate)}</td>
          <td>${escapeHtml(item.submittedBy?.fullName || "Staff")}<br><small>${dateLabel(item.createdAt)}</small></td>
          <td>${statusBadge(item.status)}<br>${item.verifiedAt ? `<small>Verified ${dateLabel(item.verifiedAt)}</small>` : "<small>Not verified</small>"}</td>
          <td><div class="table-actions">${actions.join("") || "—"}</div></td>
        </tr>`;
      }).join("")}</tbody></table></div>` : `<div class="empty-state">No planting records match this view.</div>`;
    tableRoot.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => handlePlantingAction(button.dataset.action, button.dataset.id)));
  }
  async function handlePlantingAction(action, id) {
    const item = rows.find((row) => row.id === id);
    if (!item) return;
    const options = action === "reject"
      ? { title: "Reject planting record", message: "This action can only review a pending record. Provide the required reason.", label: "Rejection reason", required: true, confirmLabel: "Reject record" }
      : action === "verify"
        ? { title: "Verify planting evidence", message: "Verification is independent of approval and requires notes. The submitter and approver cannot verify this record.", label: "Verification notes", required: true, confirmLabel: "Verify record" }
        : action === "test"
          ? { title: "Exclude test record", message: "This permanently marks the record as test data for public totals. Provide an audit reason.", label: "Reason", required: true, confirmLabel: "Mark as test data" }
          : { title: "Approve planting record", message: `Approve this pending record of ${numberFormat.format(item.quantity)} trees? Approval alone does not count it in public totals.`, confirmLabel: "Approve record" };
    const value = await dialogAction(options);
    if (value === null || (options.required && !value)) return;
    const route = action === "test" ? `/plantings/${encodeURIComponent(id)}/mark-test-data` : `/plantings/${encodeURIComponent(id)}/${action}`;
    const body = action === "reject" ? { rejectionReason: value } : action === "verify" ? { verificationNotes: value } : action === "test" ? { reason: value } : {};
    try {
      await api(route, { method: "PATCH", body: JSON.stringify(body) });
      notice(tableRoot, "The planting record was updated.", "success");
      await refresh();
    } catch (error) {
      notice(tableRoot, error.message);
    }
  }
  root.querySelector("#planting-search").addEventListener("input", renderTable);
  root.querySelector("#planting-status").addEventListener("change", renderTable);
  document.addEventListener("planting-record-created", refresh);
  await refresh();
}

async function loadLocations(root, user) {
  if (!ADMIN_ROLES.includes(user.role)) {
    root.innerHTML = pageTitle("Location management", "Location access is restricted.") + `<div class="notice notice--error">Your account is not authorized to manage locations.</div>`;
    return;
  }
  root.innerHTML = pageTitle("Location management", "Manage recorded site details. Public mapping remains withheld until verified planting relationships are available.") +
    `<section class="admin-section"><h2>Add a location</h2><form id="location-form" class="data-card">
      <input type="hidden" name="id">
      <div class="form-grid">
        <div class="form-field"><label for="loc-name">Location name</label><input id="loc-name" name="name" maxlength="160" required></div>
        <div class="form-field"><label for="loc-slug">URL slug</label><input id="loc-slug" name="slug" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" required></div>
        <div class="form-field"><label for="loc-community">Community</label><input id="loc-community" name="community" maxlength="160"></div>
        <div class="form-field"><label for="loc-lga">Local government</label><input id="loc-lga" name="localGovernment" maxlength="160"></div>
        <div class="form-field"><label for="loc-state">State</label><input id="loc-state" name="state" maxlength="160"></div>
        <div class="form-field"><label for="loc-country">Country</label><input id="loc-country" name="country" maxlength="160" value="Nigeria"></div>
        <div class="form-field"><label for="loc-lat">Latitude</label><input id="loc-lat" name="latitude" type="number" step="any" min="-90" max="90"></div>
        <div class="form-field"><label for="loc-lng">Longitude</label><input id="loc-lng" name="longitude" type="number" step="any" min="-180" max="180"></div>
        <div class="form-field form-field--full"><label for="loc-address">Address</label><input id="loc-address" name="address" maxlength="500"></div>
        <div class="form-field form-field--full"><label for="loc-description">Description</label><textarea id="loc-description" name="description" maxlength="5000"></textarea></div>
        <div class="form-field"><label for="loc-public">Public listing</label><select id="loc-public" name="isPublic"><option value="false">Private</option><option value="true">Public</option></select></div>
      </div>
      <div class="form-actions"><button class="button" type="submit">Save location</button><button class="button button--outline" id="location-cancel" type="button" hidden>Cancel edit</button></div>
      <p class="status-line" id="location-status" role="status" aria-live="polite"></p>
    </form></section>
    <section class="admin-section"><h2>Recorded locations</h2><div id="locations-table"><p class="status-line">Loading locations…</p></div></section>`;
  const form = root.querySelector("#location-form");
  const table = root.querySelector("#locations-table");
  const status = root.querySelector("#location-status");
  let locations = [];
  const fillForm = (location) => {
    form.elements.id.value = location?.id || "";
    for (const field of ["name", "slug", "community", "localGovernment", "state", "country", "latitude", "longitude", "address", "description"]) {
      form.elements[field].value = location?.[field] ?? "";
    }
    form.elements.isPublic.value = String(Boolean(location?.isPublic));
    form.querySelector("button[type=submit]").textContent = location ? "Update location" : "Save location";
    root.querySelector("#location-cancel").hidden = !location;
    form.scrollIntoView({ behavior: "smooth", block: "start" });
  };
  async function refresh() {
    try {
      const result = await api("/locations/manage");
      if (!result?.success || !Array.isArray(result.locations)) throw new Error("Unexpected locations response.");
      locations = result.locations;
      table.innerHTML = locations.length ? `<div class="table-wrap"><table><thead><tr><th>Name</th><th>Community / state</th><th>Coordinates</th><th>Public flag</th><th></th></tr></thead><tbody>${locations.map((item) => `<tr>
        <td><strong>${escapeHtml(item.name)}</strong><br><small>${escapeHtml(item.slug)}</small></td>
        <td>${escapeHtml([item.community, item.localGovernment, item.state, item.country].filter(Boolean).join(", ") || "—")}</td>
        <td class="coordinates">${item.latitude !== null && item.longitude !== null ? `${escapeHtml(item.latitude)}, ${escapeHtml(item.longitude)}` : "Not recorded"}</td>
        <td>${item.isPublic ? "Public" : "Private"}</td><td><button class="button button--small button--outline" data-edit="${escapeHtml(item.id)}">Edit</button></td>
      </tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No location records found.</div>`;
      table.querySelectorAll("[data-edit]").forEach((button) => button.addEventListener("click", () => fillForm(locations.find((item) => item.id === button.dataset.edit))));
    } catch (error) {
      table.innerHTML = `<div class="notice notice--error">${escapeHtml(error.message)}</div><button class="button button--small" id="retry-locations" type="button">Retry</button>`;
      table.querySelector("#retry-locations").addEventListener("click", refresh);
    }
  }
  root.querySelector("#location-cancel").addEventListener("click", () => { form.reset(); form.elements.id.value = ""; form.elements.country.value = "Nigeria"; fillForm(null); });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(form));
    if (Boolean(data.latitude) !== Boolean(data.longitude)) {
      status.textContent = "Enter both coordinates or leave both blank.";
      return;
    }
    const payload = {
      name: data.name.trim(),
      slug: data.slug.trim(),
      isPublic: data.isPublic === "true",
    };
    for (const field of ["community", "localGovernment", "state", "country", "address", "description"]) {
      if (data[field].trim()) payload[field] = data[field].trim();
    }
    if (data.latitude && data.longitude) {
      payload.latitude = Number(data.latitude);
      payload.longitude = Number(data.longitude);
    } else if (data.id) {
      payload.latitude = null;
      payload.longitude = null;
    }
    const button = form.querySelector("button[type=submit]");
    button.disabled = true;
    status.textContent = "Saving…";
    try {
      await api(data.id ? `/locations/${encodeURIComponent(data.id)}` : "/locations", {
        method: data.id ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });
      form.reset();
      form.elements.id.value = "";
      form.elements.country.value = "Nigeria";
      fillForm(null);
      status.textContent = "Location saved.";
      await refresh();
    } catch (error) {
      status.textContent = error.message;
      status.classList.add("notice--error");
    } finally {
      button.disabled = false;
    }
  });
  await refresh();
}

async function loadReports(root, user) {
  if (!REPORT_ROLES.includes(user.role)) {
    root.innerHTML = pageTitle("Reports", "Report access is restricted.") + `<div class="notice notice--error">Your account is not authorized to view reports.</div>`;
    return;
  }
  root.innerHTML = pageTitle("Verified planting reports", "Reports include approved, verified, non-test records with non-future planting dates.") +
    `<form id="report-filters" class="toolbar">
      <div class="form-field"><label for="report-from">From</label><input type="date" id="report-from" name="from"></div>
      <div class="form-field"><label for="report-to">To</label><input type="date" id="report-to" name="to"></div>
      <div class="form-field"><label for="report-group">Group by</label><select id="report-group" name="groupBy"><option value="month">Month</option><option value="day">Day</option><option value="species">Species</option><option value="location">Location</option></select></div>
      <button class="button button--small" type="submit">Apply filters</button>
      <button class="button button--small button--outline" id="export-csv" type="button">Download CSV</button>
    </form>
    <div id="report-results"><p class="status-line">Loading report…</p></div>
    <section class="admin-section"><h2>Configured targets</h2><div id="report-targets"><p class="status-line">Loading targets…</p></div></section>`;
  const form = root.querySelector("#report-filters");
  const results = root.querySelector("#report-results");
  async function refresh() {
    const params = new URLSearchParams(new FormData(form));
    results.innerHTML = `<p class="status-line">Loading verified records…</p>`;
    try {
      const data = await api(`/reports/plantings?${params}`);
      if (
        !data?.success ||
        !Number.isSafeInteger(data.totalTrees) ||
        data.totalTrees < 0 ||
        !Number.isSafeInteger(data.totalRecords) ||
        data.totalRecords < 0 ||
        !["day", "month", "species", "location"].includes(data.groupBy) ||
        !Array.isArray(data.groups) ||
        data.groups.some((group) =>
          typeof group.group !== "string" ||
          !Number.isSafeInteger(group.trees) ||
          group.trees < 0 ||
          !Number.isSafeInteger(group.records) ||
          group.records < 0
        )
      ) {
        throw new Error("The reports service returned incomplete or invalid data.");
      }
      results.innerHTML = `<div class="metric-grid"><div class="metric"><strong>${numberFormat.format(data.totalTrees)}</strong><span>Verified trees</span></div><div class="metric"><strong>${numberFormat.format(data.totalRecords)}</strong><span>Verified records</span></div><div class="metric"><strong>${escapeHtml(data.groupBy)}</strong><span>Grouping</span></div></div>
        <div class="table-wrap" style="margin-top:20px"><table><thead><tr><th>Period / group</th><th>Verified trees</th><th>Records</th></tr></thead><tbody>${data.groups.length ? data.groups.map((group) => `<tr><td>${escapeHtml(group.group)}</td><td>${numberFormat.format(group.trees)}</td><td>${numberFormat.format(group.records)}</td></tr>`).join("") : tableEmpty("No verified planting activity in this date range.", 3)}</tbody></table></div>`;
    } catch (error) {
      results.innerHTML = `<div class="notice notice--error">${escapeHtml(error.message)}</div>`;
    }
  }
  form.addEventListener("submit", (event) => { event.preventDefault(); refresh(); });
  root.querySelector("#export-csv").addEventListener("click", async () => {
    try {
      const params = new URLSearchParams();
      for (const field of ["from", "to"]) if (form.elements[field].value) params.set(field, form.elements[field].value);
      await downloadCsv(`/reports/plantings.csv?${params}`, "verified-planting-report.csv");
    } catch (error) {
      notice(results, error.message);
    }
  });
  const targetRoot = root.querySelector("#report-targets");
  try {
    const targetData = await api("/targets");
    targetRoot.innerHTML = targetData.targets?.length ? `<div class="table-wrap"><table><thead><tr><th>Target</th><th>Period</th><th>Dates</th><th>Progress</th><th>Status</th></tr></thead><tbody>${targetData.targets.map((target) => `<tr><td>${escapeHtml(target.name)}</td><td>${escapeHtml(target.period)}</td><td>${dateLabel(target.startDate)} – ${dateLabel(target.endDate)}</td><td>${numberFormat.format(target.progress?.plantedQuantity || 0)} / ${numberFormat.format(target.targetQuantity)} trees (${escapeHtml(target.progress?.percentageCompleted ?? 0)}%)</td><td>${statusBadge(target.status)}</td></tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No configured targets.</div>`;
  } catch (error) {
    targetRoot.innerHTML = `<div class="notice notice--error">${escapeHtml(error.message)}</div>`;
  }
  await refresh();
}

async function loadTargets(root, user) {
  const canManage = ADMIN_ROLES.includes(user.role);
  root.innerHTML = pageTitle("Planting targets", "Target progress uses approved, verified, non-test planting records.", canManage ? `<a class="button" href="#target-form">Create target</a>` : "") +
    `${canManage ? `<section class="admin-section" id="target-form"><h2>Create a target</h2><form id="target-create" class="data-card">
      <div class="form-grid">
        <div class="form-field"><label for="target-name">Name</label><input id="target-name" name="name" maxlength="160" required></div>
        <div class="form-field"><label for="target-period">Period</label><select id="target-period" name="period" required><option>WEEKLY</option><option>MONTHLY</option><option>YEARLY</option><option>PROGRAMME</option></select></div>
        <div class="form-field"><label for="target-quantity">Target trees</label><input id="target-quantity" name="targetQuantity" type="number" min="1" step="1" required></div>
        <div class="form-field"><label for="target-start">Start date</label><input id="target-start" name="startDate" type="date" required></div>
        <div class="form-field"><label for="target-end">End date</label><input id="target-end" name="endDate" type="date" required></div>
        <div class="form-field form-field--full"><label for="target-description">Description</label><textarea id="target-description" name="description"></textarea></div>
      </div>
      <div class="form-actions"><button class="button" type="submit">Create target</button></div><p id="target-status" class="status-line" role="status"></p>
    </form></section>` : `<div class="notice">Your role can view targets but cannot create or edit them.</div>`}
    <section class="admin-section"><h2>Configured targets</h2><div id="targets-table"><p class="status-line">Loading targets…</p></div></section>`;
  const table = root.querySelector("#targets-table");
  const canEdit = canManage;
  async function refresh() {
    try {
      const result = await api("/targets");
      table.innerHTML = result.targets?.length ? `<div class="table-wrap"><table><thead><tr><th>Target</th><th>Period</th><th>Target trees</th><th>Verified progress</th><th>Dates</th><th>Status</th>${canEdit ? "<th>Update</th>" : ""}</tr></thead><tbody>${result.targets.map((item) => `<tr>
        <td>${escapeHtml(item.name)}<br><small>${escapeHtml(item.description || "")}</small></td><td>${escapeHtml(item.period)}</td><td>${numberFormat.format(item.targetQuantity)}</td>
        <td>${numberFormat.format(item.progress?.plantedQuantity || 0)} trees · ${escapeHtml(item.progress?.percentageCompleted ?? 0)}%</td>
        <td>${dateLabel(item.startDate)} – ${dateLabel(item.endDate)}</td><td>${statusBadge(item.status)}</td>
        ${canEdit ? `<td><button class="button button--small button--outline" data-target-edit="${escapeHtml(item.id)}" ${item.status !== "ACTIVE" ? "disabled" : ""}>Edit</button></td>` : ""}
      </tr>`).join("")}</tbody></table></div>` : `<div class="empty-state">No targets have been configured.</div>`;
      if (canEdit) table.querySelectorAll("[data-target-edit]").forEach((button) => button.addEventListener("click", () => editTarget(result.targets.find((item) => item.id === button.dataset.targetEdit))));
    } catch (error) {
      table.innerHTML = `<div class="notice notice--error">${escapeHtml(error.message)}</div><button class="button button--small" id="retry-targets" type="button">Retry</button>`;
      table.querySelector("#retry-targets").addEventListener("click", refresh);
    }
  }
  async function editTarget(target) {
    const quantity = await dialogAction({ title: "Update target quantity", message: `Current target: ${numberFormat.format(target.targetQuantity)} trees. Enter the new positive whole-tree target.`, label: "Target quantity", required: true, confirmLabel: "Save target" });
    if (quantity === null) return;
    const value = Number(quantity);
    if (!Number.isInteger(value) || value <= 0) {
      notice(table, "Target quantity must be a positive whole number.");
      return;
    }
    try {
      await api(`/targets/${encodeURIComponent(target.id)}`, { method: "PATCH", body: JSON.stringify({ targetQuantity: value }) });
      await refresh();
    } catch (error) {
      notice(table, error.message);
    }
  }
  const createForm = root.querySelector("#target-create");
  if (createForm) createForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = Object.fromEntries(new FormData(createForm));
    const status = root.querySelector("#target-status");
    if (formData.endDate < formData.startDate) {
      status.textContent = "End date must be on or after start date.";
      return;
    }
    const payload = {
      name: formData.name.trim(),
      period: formData.period,
      targetQuantity: Number(formData.targetQuantity),
      startDate: formData.startDate,
      endDate: formData.endDate,
      description: formData.description.trim() || null,
    };
    try {
      await api("/targets", { method: "POST", body: JSON.stringify(payload) });
      createForm.reset();
      status.textContent = "Target created.";
      await refresh();
    } catch (error) {
      status.textContent = error.message;
    }
  });
  await refresh();
}

async function loadCatalogue(root, user) {
  if (!TREE_MANAGER_ROLES.includes(user.role)) {
    root.innerHTML = pageTitle("Tree catalogue", "Catalogue management is restricted.") +
      `<div class="notice notice--error">Only super administrators and administrators can manage tree types and prices.</div>`;
    return;
  }
  root.innerHTML = pageTitle("Tree catalogue", "Published active species appear in the public Plant a Tree section. Removed items are deactivated, never deleted, to preserve order history.") +
    `<section class="admin-section"><h2>Add a tree type</h2>
      <form id="catalogue-create" class="data-card">
        <div class="form-grid">
          <div class="form-field"><label for="tree-name">Tree name</label><input id="tree-name" name="name" maxlength="160" required></div>
          <div class="form-field"><label for="tree-scientific">Scientific name</label><input id="tree-scientific" name="scientificName" maxlength="200"></div>
          <div class="form-field form-field--full"><label for="tree-description">Description</label><textarea id="tree-description" name="description" maxlength="5000"></textarea></div>
          <div class="form-field"><label for="tree-price">Price per tree (NGN)</label><input id="tree-price" name="price" type="number" min="0.01" step="0.01" required></div>
          <div class="form-field"><label for="tree-image">Image URL (optional)</label><input id="tree-image" name="imageUrl" type="url" maxlength="2048"></div>
        </div>
        <div class="form-actions"><button class="button" type="submit">Add tree type</button></div>
        <p class="status-line" id="catalogue-create-status" role="status" aria-live="polite"></p>
      </form>
    </section>
    <section class="admin-section"><h2>Manage tree types and prices</h2>
      <div id="catalogue-list"><p class="status-line">Loading tree catalogue…</p></div>
    </section>`;
  const list = root.querySelector("#catalogue-list");
  const createForm = root.querySelector("#catalogue-create");
  const createStatus = root.querySelector("#catalogue-create-status");
  const formatPrice = (priceKobo) => new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
  }).format(priceKobo / 100);

  async function refresh() {
    list.innerHTML = `<p class="status-line">Loading tree catalogue…</p>`;
    try {
      const result = await api("/trees/admin");
      if (!result?.success || !Array.isArray(result.trees)) throw new Error("Unexpected tree catalogue response.");
      list.innerHTML = result.trees.length ? `<div class="table-wrap"><table>
        <thead><tr><th>Tree type</th><th>Price</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>${result.trees.map((tree) => `<tr>
          <td><strong>${escapeHtml(tree.name)}</strong>${tree.scientificName ? `<br><small>${escapeHtml(tree.scientificName)}</small>` : ""}</td>
          <td>${Number.isSafeInteger(tree.priceKobo) ? formatPrice(tree.priceKobo) : "Not configured"}</td>
          <td>${tree.isActive ? "Active" : "Inactive"} · ${tree.isPublished ? "Published" : "Unpublished"}</td>
          <td><div class="table-actions">
            <button class="button button--small button--outline" type="button" data-edit-tree="${escapeHtml(tree.id)}">Edit</button>
            ${tree.isActive ? `<button class="button button--small" type="button" data-publish-tree="${escapeHtml(tree.id)}" data-published="${String(tree.isPublished)}" ${!Number.isSafeInteger(tree.priceKobo) || tree.priceKobo <= 0 ? "disabled" : ""}>${tree.isPublished ? "Unpublish" : "Publish"}</button>
              <button class="button button--small button--outline" type="button" data-remove-tree="${escapeHtml(tree.id)}">Remove</button>` :
              `<button class="button button--small" type="button" data-restore-tree="${escapeHtml(tree.id)}">Restore</button>`}
          </div></td>
        </tr>`).join("")}</tbody></table></div>` :
        `<div class="empty-state">No tree types are configured. Add a verified species and price above.</div>`;
      list.querySelectorAll("[data-edit-tree]").forEach((button) => button.addEventListener("click", () => {
        const tree = result.trees.find((entry) => entry.id === button.dataset.editTree);
        const price = (tree.priceKobo / 100).toFixed(2);
        list.querySelector("#catalogue-edit")?.remove();
        const edit = document.createElement("form");
        edit.id = "catalogue-edit";
        edit.className = "data-card";
        edit.innerHTML = `<h3>Edit ${escapeHtml(tree.name)}</h3>
          <div class="form-grid">
            <div class="form-field"><label for="edit-tree-name">Tree name</label><input id="edit-tree-name" name="name" maxlength="160" required value="${escapeHtml(tree.name)}"></div>
            <div class="form-field"><label for="edit-tree-scientific">Scientific name</label><input id="edit-tree-scientific" name="scientificName" maxlength="200" value="${escapeHtml(tree.scientificName || "")}"></div>
            <div class="form-field form-field--full"><label for="edit-tree-description">Description</label><textarea id="edit-tree-description" name="description" maxlength="5000">${escapeHtml(tree.description || "")}</textarea></div>
            <div class="form-field"><label for="edit-tree-price">Price per tree (NGN)</label><input id="edit-tree-price" name="price" type="number" min="0" step="0.01" required value="${price}"></div>
            <div class="form-field"><label for="edit-tree-image">Image URL</label><input id="edit-tree-image" name="imageUrl" type="url" maxlength="2048" value="${escapeHtml(tree.imageUrl || "")}"></div>
          </div>
          <div class="form-actions"><button class="button button--small" type="submit">Save changes</button><button class="button button--small button--outline" type="button" data-cancel-edit>Cancel</button></div>
          <p class="status-line" role="status"></p>`;
        list.prepend(edit);
        edit.querySelector("[data-cancel-edit]").addEventListener("click", () => edit.remove());
        edit.addEventListener("submit", async (event) => {
          event.preventDefault();
          const formData = new FormData(edit);
          const priceKobo = Math.round(Number(formData.get("price")) * 100);
          if (!Number.isSafeInteger(priceKobo) || priceKobo < 0) {
            edit.querySelector(".status-line").textContent = "Enter a valid NGN price.";
            return;
          }
          try {
            await api(`/trees/${encodeURIComponent(tree.id)}`, {
              method: "PATCH",
              body: JSON.stringify({
                name: String(formData.get("name")).trim(),
                scientificName: String(formData.get("scientificName")).trim() || null,
                description: String(formData.get("description")).trim() || null,
                imageUrl: String(formData.get("imageUrl")).trim() || null,
                priceKobo,
              }),
            });
            await refresh();
          } catch (error) {
            edit.querySelector(".status-line").textContent = error.message || "Unable to update tree type.";
          }
        });
        edit.scrollIntoView({ behavior: "smooth", block: "center" });
      }));
      list.querySelectorAll("[data-publish-tree]").forEach((button) => button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await api(`/trees/${encodeURIComponent(button.dataset.publishTree)}/publication`, {
            method: "PATCH",
            body: JSON.stringify({ isPublished: button.dataset.published !== "true" }),
          });
          await refresh();
        } catch (error) {
          button.disabled = false;
          notice(list, error.message);
        }
      }));
      list.querySelectorAll("[data-remove-tree]").forEach((button) => button.addEventListener("click", async () => {
        const treeId = button.dataset.removeTree;
        const confirmRemove = window.confirm("Remove this tree type from public planting choices? It will be unpublished and deactivated; existing order history will remain.");
        if (!confirmRemove) return;
        button.disabled = true;
        try {
          await api(`/trees/${encodeURIComponent(treeId)}/publication`, {
            method: "PATCH",
            body: JSON.stringify({ isPublished: false }),
          });
          await api(`/trees/${encodeURIComponent(treeId)}`, {
            method: "PATCH",
            body: JSON.stringify({ isActive: false }),
          });
          await refresh();
        } catch (error) {
          button.disabled = false;
          notice(list, error.message);
        }
      }));
      list.querySelectorAll("[data-restore-tree]").forEach((button) => button.addEventListener("click", async () => {
        button.disabled = true;
        try {
          await api(`/trees/${encodeURIComponent(button.dataset.restoreTree)}`, {
            method: "PATCH",
            body: JSON.stringify({ isActive: true }),
          });
          await refresh();
        } catch (error) {
          button.disabled = false;
          notice(list, error.message);
        }
      }));
    } catch (error) {
      list.innerHTML = `<div class="notice notice--error" role="alert">${escapeHtml(error.message)}<br>Catalogue management requires the approved commerce schema to be enabled and verified.</div><button class="button button--small" type="button" id="retry-catalogue">Retry</button>`;
      list.querySelector("#retry-catalogue").addEventListener("click", refresh);
    }
  }

  createForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const data = new FormData(createForm);
    const priceKobo = Math.round(Number(data.get("price")) * 100);
    if (!Number.isSafeInteger(priceKobo) || priceKobo <= 0) {
      createStatus.textContent = "Enter a valid price greater than NGN 0.00.";
      return;
    }
    const submit = createForm.querySelector("button[type=submit]");
    submit.disabled = true;
    createStatus.textContent = "Adding tree type…";
    try {
      await api("/trees", {
        method: "POST",
        body: JSON.stringify({
          name: String(data.get("name")).trim(),
          scientificName: String(data.get("scientificName")).trim() || null,
          description: String(data.get("description")).trim() || null,
          imageUrl: String(data.get("imageUrl")).trim() || null,
          priceKobo,
          isActive: true,
        }),
      });
      createForm.reset();
      createStatus.textContent = "Tree type added as unpublished. Publish it after checking the species and price.";
      await refresh();
    } catch (error) {
      createStatus.textContent = error.message || "Unable to add tree type.";
    } finally {
      submit.disabled = false;
    }
  });
  await refresh();
}

export async function initAdminPage() {
  if (!getToken()) {
    window.location.replace("/login.html");
    return;
  }
  const user = getSessionUser();
  let verifiedUser;
  try {
    const result = await api("/auth/profile");
    verifiedUser = result.user;
  } catch (error) {
    const root = document.getElementById("admin-content");
    root.innerHTML = `<section class="login-panel" role="alert">
      <p class="eyebrow">Workspace unavailable</p>
      <h1 style="font-size:2rem">We could not verify your staff session.</h1>
      <p>${escapeHtml(error.message || "The authentication service is currently unavailable.")}</p>
      <div class="form-actions"><a class="button" href="/login.html">Return to sign in</a><button class="button button--outline" id="retry-auth" type="button">Try again</button></div>
    </section>`;
    root.querySelector("#retry-auth").addEventListener("click", () => window.location.reload());
    return;
  }
  if (!verifiedUser?.role) {
    clearSession();
    window.location.replace("/login.html");
    return;
  }
  const page = window.location.pathname.split("/").pop().replace(".html", "");
  const root = setupShell(verifiedUser || user, page);
  const pages = {
    index: loadDashboard,
    plantings: loadPlantings,
    locations: loadLocations,
    reports: loadReports,
    targets: loadTargets,
    catalogue: loadCatalogue,
  };
  const load = pages[page] || pages.index;
  await load(root, verifiedUser);
}
