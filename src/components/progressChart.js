import { api } from "/lib/api.js";

const formatNumber = new Intl.NumberFormat("en-NG");

export function renderProgressChart(targetId, stats) {
  const root = document.getElementById(targetId);
  if (!root) return;
  const periods = stats?.periods;
  if (!periods) {
    root.innerHTML = `<p class="empty-state">Period progress is not available yet.</p>`;
    return;
  }
  const labels = [["Weekly", periods.weekly], ["Monthly", periods.monthly], ["Yearly", periods.yearly]];
  if (labels.some(([, item]) =>
    !item ||
    !Number.isSafeInteger(item.trees) ||
    item.trees < 0 ||
    !Number.isSafeInteger(item.records) ||
    item.records < 0 ||
    (item.targetTrees !== null && (!Number.isSafeInteger(item.targetTrees) || item.targetTrees < 0)) ||
    typeof item.startDate !== "string" ||
    typeof item.endDate !== "string"
  )) {
    root.innerHTML = `<p class="empty-state">Period progress is not available yet.</p>`;
    return;
  }
  root.innerHTML = `<div class="chart-bars" role="list" aria-label="Verified planting progress by period">
    ${labels.map(([label, item]) => {
      const target = item.targetTrees;
      const percent = Number.isFinite(target) && target > 0
        ? Math.min(100, Math.max(0, item.trees / target * 100))
        : 0;
      const hasTarget = Number.isFinite(target) && target > 0;
      return `<div class="chart-row" role="listitem">
        <strong>${label}</strong>
        <div>
          <div class="chart-rail" aria-hidden="true"><div class="chart-bar" style="width:${hasTarget ? percent : 0}%"></div></div>
          <small>${hasTarget ? `${percent.toFixed(1)}% of target` : "Target not configured"}</small>
        </div>
        <span class="chart-value">${formatNumber.format(item.trees)}</span>
      </div>`;
    }).join("")}
  </div>`;
}

export async function loadProgressChart(targetId) {
  const root = document.getElementById(targetId);
  if (!root) return;
  root.textContent = "Loading verified progress…";
  try {
    const result = await api("/reports/public-stats");
    if (!result?.success || !result?.data) throw new Error("Statistics unavailable");
    renderProgressChart(targetId, result.data);
  } catch {
    root.innerHTML = `<div class="empty-state">Progress data is currently unavailable. No figures are shown until verified data can be loaded.</div>`;
  }
}
