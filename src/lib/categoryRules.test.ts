import { describe, expect, it } from 'vitest';
import type { CategoryRule } from '../types';
import { findRule, merchantKey, normalizePattern, validatePattern } from './categoryRules';

const rule = (
  pattern: string,
  category_id: string,
  payment_method_id: string | null = null,
  created_at = '2026-12-01',
): CategoryRule => ({
  id: `${pattern}-${payment_method_id}`,
  pattern,
  category_id,
  payment_method_id,
  created_at,
});

describe('merchantKey', () => {
  it.each([
    ['COSTCO GAS #0423 SAN JOSE CA', 'COSTCO GAS'],
    ['COSTCO WHSE #0423 SAN JOSE CA', 'COSTCO WHSE'],
    ['Costco Whse 1187 Fremont CA', 'COSTCO WHSE'],
    ['SQ *BLUE BOTTLE COFFEE', 'BLUE BOTTLE COFFEE'],
    ['TST* TACOS EL GORDO', 'TACOS EL GORDO'],
    ['AMAZON MKTPL*2K4AB1C23', 'AMAZON MKTPL'],
    ['SHELL OIL 57444211', 'SHELL OIL'],
    ['NETFLIX.COM', 'NETFLIX.COM'],
    ['BLUE BOTTLE COFFEE OAKLAND CA', 'BLUE BOTTLE COFFEE OAKLAND'],
    ['7-ELEVEN 3321', '7-ELEVEN'],
  ])('%s -> %s', (description, key) => {
    expect(merchantKey(description)).toBe(key);
  });
});

describe('findRule', () => {
  const rules = [
    rule('COSTCO', 'shopping'),
    rule('COSTCO GAS', 'transport'),
    rule('AMAZON', 'shopping'),
    rule('AMAZON', 'business', 'work-card'),
  ];

  it('picks the longer, more specific name', () => {
    expect(findRule('COSTCO GAS #0423 SAN JOSE CA', null, rules)?.category_id).toBe('transport');
    expect(findRule('COSTCO WHSE #0423', null, rules)?.category_id).toBe('shopping');
  });

  it('lets a card-specific rule win on that card only', () => {
    expect(findRule('AMAZON.COM*AB12', 'work-card', rules)?.category_id).toBe('business');
    expect(findRule('AMAZON.COM*AB12', 'personal-card', rules)?.category_id).toBe('shopping');
    expect(findRule('AMAZON.COM*AB12', null, rules)?.category_id).toBe('shopping');
  });

  it('matches at the start of a word, ignoring case and "*"', () => {
    expect(findRule('sq*costco gas', null, rules)?.category_id).toBe('transport');
    expect(findRule('XCOSTCO GAS', null, rules)).toBeNull();
    expect(findRule('', null, rules)).toBeNull();
  });

  it('prefers the newest rule when two are equally specific', () => {
    const tie = [
      rule('UBER', 'transport', null, '2026-01-01'),
      { ...rule('UBER', 'food', null, '2026-06-01'), id: 'x' },
    ];
    expect(findRule('UBER *EATS', null, tie)?.category_id).toBe('food');
  });
});

describe('patterns', () => {
  it('tidies and checks what people type', () => {
    expect(normalizePattern('  costco   gas ')).toBe('COSTCO GAS');
    expect(validatePattern('a')).not.toBeNull();
    expect(validatePattern('Costco')).toBeNull();
  });
});
