import { describe, expect, it } from 'vitest';
import { dayIndexAt, dayTicks } from './chartTicks';

describe('dayTicks', () => {
  it('labels every day when there is room', () => {
    expect(dayTicks(30, 600)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(dayTicks(31, 31 * 16)).toHaveLength(31);
  });

  it('falls back to evenly spaced days on narrow screens, always ending on the last day', () => {
    expect(dayTicks(30, 300)).toEqual([1, 5, 10, 15, 20, 25, 30]);
    expect(dayTicks(31, 300)).toEqual([1, 5, 10, 15, 20, 25, 31]);
    expect(dayTicks(28, 300)).toEqual([1, 5, 10, 15, 20, 25, 28]);
  });
});

describe('dayIndexAt', () => {
  // 30 days across a 644px chart: plot starts at 44px and is 596px wide, so each day is ~19.9px.
  it('maps a click to the right day column', () => {
    expect(dayIndexAt(44 + 1, 644, 30)).toBe(0);
    expect(dayIndexAt(44 + 19.87 * 19 + 5, 644, 30)).toBe(19); // day 20
    expect(dayIndexAt(644 - 5, 644, 30)).toBe(29);
  });

  it('ignores clicks on the y-axis or outside the plot', () => {
    expect(dayIndexAt(20, 644, 30)).toBeNull();
    expect(dayIndexAt(643, 644, 30)).toBeNull();
    expect(dayIndexAt(100, 0, 30)).toBeNull();
  });
});
