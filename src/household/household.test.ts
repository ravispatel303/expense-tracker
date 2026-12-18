import { afterEach, describe, expect, it } from 'vitest';
import {
  currentHousehold,
  rememberedHousehold,
  rememberHousehold,
  setCurrentHousehold,
} from '../lib/household';
import { memberLabel } from './useHousehold';

afterEach(() => {
  setCurrentHousehold(null);
  localStorage.clear();
});

describe('current household', () => {
  it('refuses to run queries before a household is chosen', () => {
    expect(() => currentHousehold()).toThrow();
    setCurrentHousehold('h1');
    expect(currentHousehold()).toBe('h1');
  });

  it('remembers the choice on this device', () => {
    expect(rememberedHousehold()).toBeNull();
    rememberHousehold('h2');
    expect(rememberedHousehold()).toBe('h2');
  });
});

describe('memberLabel', () => {
  it('says "You" for the signed-in user and the email name for others', () => {
    expect(memberLabel({ user_id: 'me', email: 'ravi@x.com' }, 'me')).toBe('You');
    expect(memberLabel({ user_id: 'p', email: 'priya@x.com' }, 'me')).toBe('priya');
    expect(memberLabel({ user_id: 'p', email: null }, 'me')).toBe('Member');
  });
});
