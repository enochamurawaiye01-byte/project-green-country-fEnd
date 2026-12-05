import { api } from "/lib/api.js";
import { renderPlantingMap } from "/components/plantingMap.js";
import { renderProgressChart } from "/components/progressChart.js";

const numberFormat = new Intl.NumberFormat("en-NG");

function setText(selector, value) {
  document.querySelectorAll(selector).forEach((element) => {
    element.textContent = value;
  });
}

function animateCount(element, value) {
  const end = Number(value);
  if (!Number.isFinite(end)) return;
  if (end === 0 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    element.textContent = numberFormat.format(end);
    return;
  }
  const start = performance.now();
  const duration = 800;
  const tick = (now) => {
    const p = Math.min(1, (now - start) / duration);
    element.textContent = numberFormat.format(Math.round(end * (1 - (1 - p) ** 3)));
    if (p < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function showStatsError(error) {
  document.querySelectorAll("[data-stats-error]").forEach((node) => {
    node.hidden = false;
    node.textContent = error.message || "Verified project data is temporarily unavailable.";
  });
  document.querySelectorAll("[data-stat]").forEach((node) => {
    node.textContent = "Unavailable";
  });
  document.querySelectorAll("[data-stats-retry]").forEach((button) => {
    button.hidden = false;
  });
}

function renderStats(stats) {
  const verified = stats?.projectPeriod?.verifiedApprovedTrees;
  const cumulative = stats?.cumulative?.verifiedApprovedTrees;
  const percentage = stats?.projectPeriod?.percentageCompleted;
  const verifiedRecords = stats?.projectPeriod?.verifiedApprovedRecords;
  const treesRemaining = stats?.projectPeriod?.treesRemaining;
  const targetTrees = stats?.overallTargetTrees;
  const isFiniteNumber = (value) => typeof value === "number" && Number.isFinite(value);
  const periods = ["weekly", "monthly", "yearly"].map((key) => stats?.periods?.[key]);
  if (
    !isFiniteNumber(verified) ||
    !isFiniteNumber(cumulative) ||
    !isFiniteNumber(percentage) ||
    !isFiniteNumber(verifiedRecords) ||
    !isFiniteNumber(treesRemaining) ||
    !isFiniteNumber(targetTrees) ||
    typeof stats?.targetPeriod?.startDate !== "string" ||
    typeof stats?.targetPeriod?.endDate !== "string" ||
    periods.some((period) =>
      !period ||
      !isFiniteNumber(period.trees) ||
      !isFiniteNumber(period.records) ||
      (period.targetTrees !== null && !isFiniteNumber(period.targetTrees)) ||
      typeof period.startDate !== "string" ||
      typeof period.endDate !== "string"
    )
  ) {
    throw new Error("The statistics service returned incomplete verified progress.");
  }

  document.querySelectorAll("[data-tree-count]").forEach((node) => animateCount(node, verified));
  setText("[data-stat='verified']", numberFormat.format(verified));
  setText("[data-stat='records']", numberFormat.format(verifiedRecords));
  setText("[data-stat='cumulative']", numberFormat.format(cumulative));
  setText("[data-stat='target']", numberFormat.format(targetTrees));
  setText("[data-stat='remaining']", numberFormat.format(treesRemaining));
  setText("[data-stat='percentage']", `${percentage.toFixed(2)}%`);
  setText("[data-stat='project-period']", `${stats.targetPeriod.startDate} – ${stats.targetPeriod.endDate}`);
  const bar = document.querySelector("[data-progress-fill]");
  if (bar) {
    bar.style.width = `${Math.max(0, Math.min(100, percentage))}%`;
    bar.setAttribute("aria-valuenow", String(Math.max(0, Math.min(100, percentage))));
  }
  document.querySelectorAll("[data-stats-error]").forEach((node) => { node.hidden = true; });
  document.querySelectorAll("[data-stats-retry]").forEach((button) => { button.hidden = true; });
  const periodRoot = document.getElementById("progress-chart");
  if (periodRoot) renderProgressChart("progress-chart", stats);
  const periodLabels = {
    weekly: stats.periods?.weekly,
    monthly: stats.periods?.monthly,
    yearly: stats.periods?.yearly,
  };
  Object.entries(periodLabels).forEach(([key, period]) => {
    const node = document.querySelector(`[data-period="${key}"]`);
    if (!node || !period) return;
    node.textContent = `${numberFormat.format(period.trees)} verified trees · ${period.startDate} to ${period.endDate}`;
  });
}

export async function loadPublicStats() {
  document.querySelectorAll("[data-stats-loading]").forEach((node) => {
    node.hidden = false;
    node.textContent = "Loading verified project data…";
  });
  try {
    const response = await api("/reports/public-stats");
    if (!response?.success || !response?.data?.projectPeriod) {
      throw new Error(response?.error?.message || "The statistics service returned an unexpected response.");
    }
    renderStats(response.data);
  } catch (error) {
    showStatsError(error);
    const periodRoot = document.getElementById("progress-chart");
    if (periodRoot) {
      periodRoot.innerHTML = `<div class="empty-state">Weekly, monthly, and yearly verified progress is unavailable until the reporting service responds.</div>`;
    }
    document.querySelectorAll("[data-period]").forEach((node) => {
      node.textContent = "Unavailable";
    });
  } finally {
    document.querySelectorAll("[data-stats-loading]").forEach((node) => { node.hidden = true; });
  }
}

function setupRetry() {
  document.querySelectorAll("[data-stats-retry]").forEach((button) => {
    button.addEventListener("click", () => loadPublicStats());
  });
}

function setupLocationNotice() {
  const targetId = document.querySelector("[data-verified-location-map]")?.id;
  if (targetId) renderPlantingMap(targetId);
}

export function initPublicPage() {
  setupRetry();
  setupLocationNotice();
  if (document.querySelector("[data-stat], [data-tree-count], #progress-chart")) loadPublicStats();
}
