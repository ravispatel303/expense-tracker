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
