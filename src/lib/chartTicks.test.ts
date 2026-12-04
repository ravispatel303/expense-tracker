import { describe, expect, it } from 'vitest';
import { dayTicks } from './chartTicks';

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
