/**
 * The household the app is currently showing. Set by HouseholdProvider before any
 * data query runs; every read is filtered by it and every insert is tagged with it.
 */
let current: string | null = null;

export function setCurrentHousehold(id: string | null) {
  current = id;
}

export function currentHousehold(): string {
  if (!current) throw new Error('No household selected yet.');
  return current;
}

const STORAGE_KEY = 'expense-tracker:household';

export function rememberedHousehold(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function rememberHousehold(id: string) {
  try {
    localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Private mode or storage disabled: the choice just isn't remembered.
  }
}
