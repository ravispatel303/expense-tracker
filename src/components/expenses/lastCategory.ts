/**
 * Remembers the category and payment method used for the previous new expense on this
 * device, so the form can default to them.
 */
const CATEGORY_KEY = 'last-category';
const PAYMENT_KEY = 'last-payment-method';

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key: string, id: string): void {
  try {
    if (id) localStorage.setItem(key, id);
    else localStorage.removeItem(key);
  } catch {
    // Storage unavailable (e.g. private mode); defaulting is a convenience only.
  }
}

export const readLastCategory = () => read(CATEGORY_KEY);
export const rememberLastCategory = (id: string) => write(CATEGORY_KEY, id);
export const readLastPaymentMethod = () => read(PAYMENT_KEY);
export const rememberLastPaymentMethod = (id: string) => write(PAYMENT_KEY, id);
