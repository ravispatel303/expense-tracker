/** Smallest horizontal space (px) a day label needs to sit beside its neighbours without overlapping. */
export const MIN_PX_PER_DAY_LABEL = 16;

/**
 * Which day numbers to label on the x-axis of a month chart.
 * Every day when there is room; otherwise 1, 5, 10, 15, 20, 25 and the last day.
 */
export function dayTicks(daysInMonth: number, plotWidth: number): number[] {
  const all = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  if (plotWidth / daysInMonth >= MIN_PX_PER_DAY_LABEL) return all;
  // Drop a fixed tick that sits right next to the last day (e.g. 30 and 31) so they don't collide.
  const fixed = [1, 5, 10, 15, 20, 25].filter((d) => d < daysInMonth - 2);
  return [...fixed, daysInMonth];
}

/** Layout of the daily spending chart, shared by the chart and the click-to-day maths. */
export const Y_AXIS_WIDTH = 52;
export const CHART_MARGIN = { top: 8, right: 4, bottom: 0, left: -8 };

/**
 * Which day column (0-based) a click at `x` px falls in, for a chart `width` px wide.
 * Returns null for clicks on the y-axis or outside the plot.
 */
export function dayIndexAt(x: number, width: number, days: number): number | null {
  const plotLeft = CHART_MARGIN.left + Y_AXIS_WIDTH;
  const plotWidth = width - plotLeft - CHART_MARGIN.right;
  if (days <= 0 || plotWidth <= 0) return null;
  const index = Math.floor(((x - plotLeft) / plotWidth) * days);
  return index >= 0 && index < days ? index : null;
}
