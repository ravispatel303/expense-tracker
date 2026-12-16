import { Banknote, CreditCard, Landmark, Smartphone, Wallet, type LucideIcon } from 'lucide-react';
import type { PaymentKind, PaymentMethod } from '../types';

export const PAYMENT_KIND_LABEL: Record<PaymentKind, string> = {
  credit_card: 'Credit card',
  debit_card: 'Debit card',
  cash: 'Cash',
  bank_transfer: 'Bank transfer',
  digital_wallet: 'Zelle / Venmo / PayPal',
  other: 'Other',
};

export const PAYMENT_KIND_ICON: Record<PaymentKind, LucideIcon> = {
  credit_card: CreditCard,
  debit_card: CreditCard,
  cash: Banknote,
  bank_transfer: Landmark,
  digital_wallet: Smartphone,
  other: Wallet,
};

/** Types that have a card number (and so last 4 digits). */
export const HAS_CARD_NUMBER: PaymentKind[] = ['credit_card', 'debit_card'];

/** "Chase Sapphire ••1234" */
export function paymentMethodLabel(m: Pick<PaymentMethod, 'name' | 'last4'>): string {
  return m.last4 ? `${m.name} ••${m.last4}` : m.name;
}
