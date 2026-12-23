export type Scale = (value: number) => number;

export const share = (part: number) => `${part * 100}%`;
export const gigawatts = (value: number) => value.toFixed(1);
export const slotCenter = (index: number, count: number) => share((index + 0.5) / count);

export function padded(values: number[], room = 0.08): [low: number, high: number] {
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const pad = (high - low) * room;
  return [low - pad, high + pad];
}

export const scaleBetween =
  (low: number, high: number): Scale =>
  (value) =>
    (high - value) / (high - low);

export function roundValues(low: number, high: number): number[] {
  const step = [2, 5, 10, 20].find((each) => (high - low) / each <= 4.5) ?? 50;
  const first = Math.ceil(low / step) * step;
  return Array.from(
    { length: Math.floor((high - first) / step) + 1 },
    (_, at) => first + at * step,
  );
}
