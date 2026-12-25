import type { CategoryRule } from '../types';

/**
 * Category rules: "when a transaction's name contains this, use this category".
 *
 * Matching (kept the same as the database's apply_category_rule):
 * upper-case the description, treat '*' as a space, collapse spaces, and look for
 * the rule's name at the start of a word. So COSTCO GAS matches
 * "Costco Gas #0423 San Jose CA" but not "XCOSTCO GAS".
 */

/** Upper-case, '*' to space, single spaces. */
export function normalizeDescription(description: string): string {
  return description
    .toUpperCase()
    .replace(/[*\s]+/g, ' ')
    .trim();
}

/** Tidy what a person types as a rule name. */
export function normalizePattern(text: string): string {
  return normalizeDescription(text);
}

export const MIN_PATTERN = 2;
export const MAX_PATTERN = 80;

export function validatePattern(text: string): string | null {
  const p = normalizePattern(text);
  if (p.length < MIN_PATTERN) return 'Enter at least 2 characters.';
  if (p.length > MAX_PATTERN) return `Keep it under ${MAX_PATTERN} characters.`;
  return null;
}

// Payment processors put these in front of the merchant's name.
const PREFIXES = /^(SQ|TST|SP|PP|PAYPAL|PY|IC|DD|GOOGLE|APL|APPLE PAY|LS|CKE|BT|SQU|IN|FS|EB)\s+/;
const US_STATE =
  /^(A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])$/;

/**
 * The merchant part of a description, used to group rows and as a new rule's name:
 * store numbers, reference codes, payment-processor prefixes and a trailing state are dropped.
 *   "COSTCO GAS #0423 SAN JOSE CA" -> "COSTCO GAS"
 *   "SQ *BLUE BOTTLE COFFEE"       -> "BLUE BOTTLE COFFEE"
 *   "AMAZON MKTPL*2K4AB1C23"       -> "AMAZON MKTPL"
 */
export function merchantKey(description: string): string {
  const text = normalizeDescription(description).replace(PREFIXES, '');
  const words: string[] = [];
  for (const word of text.split(' ')) {
    // A store number or reference code ends the name: "#0423", "57444211", "2K4AB1C23".
    if (/[#\d]/.test(word)) break;
    words.push(word);
  }
  while (words.length > 1 && US_STATE.test(words[words.length - 1])) words.pop();
  const key = words.slice(0, 4).join(' ');
  // Descriptions that start with a number ("7-ELEVEN 3321"): fall back to the first word.
  return key.length >= MIN_PATTERN ? key : (text.split(' ')[0] ?? '').slice(0, MAX_PATTERN);
}

export function ruleMatches(rule: Pick<CategoryRule, 'pattern'>, normalized: string): boolean {
  return (' ' + normalized).includes(' ' + rule.pattern);
}

/**
 * The rule to use for a transaction, or null. Card-specific rules beat "any card"
 * rules, then the longer (more specific) name wins, then the newest rule.
 */
export function findRule(
  description: string,
  paymentMethodId: string | null,
  rules: CategoryRule[],
): CategoryRule | null {
  if (!description) return null;
  const normalized = normalizeDescription(description);
  let best: CategoryRule | null = null;
  for (const rule of rules) {
    if (rule.payment_method_id && rule.payment_method_id !== paymentMethodId) continue;
    if (!ruleMatches(rule, normalized)) continue;
    if (!best || compare(rule, best) < 0) best = rule;
  }
  return best;
}

function compare(a: CategoryRule, b: CategoryRule): number {
  const card = Number(Boolean(b.payment_method_id)) - Number(Boolean(a.payment_method_id));
  if (card) return card;
  const length = b.pattern.length - a.pattern.length;
  if (length) return length;
  return b.created_at.localeCompare(a.created_at);
}
