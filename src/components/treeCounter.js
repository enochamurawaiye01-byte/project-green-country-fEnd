import { api } from "/lib/api.js";

const numberFormat = new Intl.NumberFormat("en-NG");

function animateNumber(element, value) {
  const end = Number(value);
  if (!Number.isFinite(end)) return;
  const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || end === 0) {
    element.textContent = numberFormat.format(end);
    return;
  }
  const start = performance.now();
  const duration = 850;
  const frame = (now) => {
    const progress = Math.min(1, (now - start) / duration);
    element.textContent = numberFormat.format(Math.round(end * (1 - (1 - progress) ** 3)));
    if (progress < 1) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

export async function renderTreeCounter(targetId) {
  const root = document.getElementById(targetId);
  if (!root) return;
  root.setAttribute("aria-live", "polite");
  root.textContent = "Loading verified project progress…";
  try {
    const response = await api("/reports/public-stats");
    const stats = response?.data;
    if (!response?.success || !stats?.cumulative) throw new Error("Statistics are not available.");
    root.innerHTML = `<span class="target-number" data-tree-count></span>
      <span>approved and independently verified trees</span>`;
    animateNumber(root.querySelector("[data-tree-count]"), stats.projectPeriod?.verifiedApprovedTrees ?? stats.cumulative.verifiedApprovedTrees);
  } catch {
    root.innerHTML = `<span class="data-state data-state--error">Verified planting figures are temporarily unavailable. Please try again later.</span>`;
  }
}
