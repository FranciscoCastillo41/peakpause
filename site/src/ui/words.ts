const formatDate = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-US', { ...options, timeZone: 'UTC' });
  return (date: string) => format.format(new Date(`${date.padEnd(10, '-01')}T00:00Z`));
};

export const monthName = formatDate({ month: 'long' });
export const monthAndYear = formatDate({ month: 'long', year: 'numeric' });
export const shortDay = formatDate({ weekday: 'short', month: 'short', day: 'numeric' });
const dayAndYear = formatDate({
  weekday: 'short',
  month: 'short',
  day: 'numeric',
  year: 'numeric',
});

export const eveningBefore = (date: string) =>
  dayAndYear(new Date(Date.parse(`${date}T00:00Z`) - 86_400_000).toISOString().slice(0, 10));

const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
export const dollars = (value: number) => `$${whole.format(Math.abs(value))}`;
export const signedDollars = (value: number) => {
  if (Math.round(value) === 0) return '$0';
  return `${value < 0 ? '−' : '+'}${dollars(value)}`;
};

export const percent = (share: number) => {
  const value = share * 100;
  return `${value < 10 ? Number(value.toFixed(1)) : Math.round(value)}%`;
};

export const clock = (hour: number) => `${hour % 12 || 12}\u00a0${hour % 24 < 12 ? 'AM' : 'PM'}`;

const between = (from: string, to: string) =>
  from.slice(-2) === to.slice(-2) ? `${from.slice(0, -3)} to ${to}` : `${from} to ${to}`;

export function hours(start: number, length: number): string {
  return between(clock(start), clock(start + length));
}

const inTexas = (options: Intl.DateTimeFormatOptions) => {
  const format = new Intl.DateTimeFormat('en-US', {
    ...options,
    hour: 'numeric',
    timeZone: 'America/Chicago',
  });
  return (time: string) => format.format(new Date(time)).replaceAll(/\s/g, '\u00a0');
};
const minuteOf = inTexas({ minute: '2-digit' });
export const secondOf = inTexas({ minute: '2-digit', second: '2-digit' });
export const timeOf = (time: string) => minuteOf(time).replace(':00', '');

export const fromTo = (from: string, to: string) => between(timeOf(from), timeOf(to));

export function lasting(seconds: number) {
  if (seconds < 90) return `${seconds} second${seconds === 1 ? '' : 's'}`;
  return `${Math.round(seconds / 60)} minutes`;
}
