import type { Span } from './bill.ts';

export function short(value: number) {
  if (Math.round(value / 1000) === 0) return '$0';
  const size = Math.abs(value);
  const sign = Math.round(value / 1000) < 0 ? '−' : '';
  if (size >= 999_500) return `${sign}$${(size / 1e6).toFixed(2)}M`;
  return `${sign}$${Math.round(size / 1000)}K`;
}

export function span({ low, high }: Span) {
  const [from, to] = [short(low), short(high)];
  return from === to ? from : `${from} to ${to}`;
}
