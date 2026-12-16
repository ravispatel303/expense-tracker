import { describe, expect, it } from 'vitest';
import { parseAmount, validateCategoryName, validateLast4 } from './validation';

describe('parseAmount', () => {
  it.each([
    ['12', 12],
    ['12.5', 12.5],
    ['$1,234.56', 1234.56],
    [' 0.99 ', 0.99],
  ])('accepts %s', (raw, value) => {
    expect(parseAmount(raw)).toEqual({ value });
  });

  it.each(['', 'abc', '1.234', '-5', '0', '0.00', '1e5', '99999999999'])('rejects %s', (raw) => {
    expect(parseAmount(raw)).toHaveProperty('error');
  });
});

describe('validateCategoryName', () => {
  it('requires a unique, non-empty name', () => {
    expect(validateCategoryName('  ', [])).toMatch(/enter a name/i);
    expect(validateCategoryName('food', ['Food'])).toMatch(/already/i);
    expect(validateCategoryName('x'.repeat(41), [])).toMatch(/under 40/i);
    expect(validateCategoryName('Pets', ['Food'])).toBeNull();
  });
});

describe('validateLast4', () => {
  it('accepts empty or exactly four digits', () => {
    expect(validateLast4('')).toBeNull();
    expect(validateLast4(' 1234 ')).toBeNull();
  });

  it('rejects full card numbers with a clear message', () => {
    expect(validateLast4('4111 1111 1111 1111')).toMatch(/never the full card number/);
  });

  it('rejects anything else', () => {
    expect(validateLast4('12a4')).toMatch(/exactly 4 digits/);
    expect(validateLast4('123')).toMatch(/exactly 4 digits/);
  });
});
