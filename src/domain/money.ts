import type { Result } from './types.ts';
import { MAX_INPUT_MONEY_CENTS } from './validation.ts';

/** Strict Russian/decimal text parser; blank is not zero, no scientific notation. */
export function parseMoneyText(text: unknown): Result<number> {
  if (typeof text !== 'string') return invalid();
  const trimmed = text.trim();
  if (!/^(?:\d+|\d{1,3}(?:[ \u00a0\u202f]\d{3})+)(?:[.,]\d{1,2})?$/.test(trimmed)) return invalid();
  const normalized = trimmed.replace(/[ \u00a0\u202f]/g, '').replace(',', '.');
  const [whole = '', fractional = ''] = normalized.split('.');
  // Bound length before BigInt conversion, including deliberately huge pasted strings.
  if (whole.length > 10) return invalid();
  const cents = BigInt(whole) * 100n + BigInt(fractional.padEnd(2, '0'));
  if (cents > BigInt(MAX_INPUT_MONEY_CENTS)) return invalid();
  return { ok: true, value: Number(cents) };
}

function invalid(): Result<number> {
  return { ok: false, issues: [{ path: 'money', code: 'invalid',
    message: 'Введите сумму от 0 до 1 000 000 000 ₽, не более двух знаков после запятой.' }] };
}

/** Round nonnegative percentage totals to the nearest kopeck; halves round up. */
export function percentageCents(amount: bigint, rateBps: number): bigint {
  return (amount * BigInt(rateBps) + 5_000n) / 10_000n;
}

export function safeCents(amount: bigint): number | null {
  if (amount > BigInt(Number.MAX_SAFE_INTEGER) || amount < BigInt(Number.MIN_SAFE_INTEGER)) return null;
  return Number(amount);
}

/** Undefined growth from a zero/negative base is never displayed as a percentage. */
export function positiveBaseRatio(delta: number, base: number): number | null {
  return base > 0 ? delta / base : null;
}
