export type Span = { from: number; to: number };

export const within = (time: number, span: Span | null | undefined) =>
  !!span && time >= span.from && time < span.to;

export const spanAt = (spans: Span[], time: number) => spans.find((span) => within(time, span));

export const lengthOf = (spans: Span[]) => spans.reduce((sum, { from, to }) => sum + to - from, 0);

export const upTo = (spans: Span[], end: number) => overlap(spans, { from: 0, to: end });

export const overlap = (spans: Span[], { from, to }: Span) =>
  spans
    .map((span) => ({ from: Math.max(span.from, from), to: Math.min(span.to, to) }))
    .filter((span) => span.to > span.from);

export function join(spans: Span[]): Span[] {
  const joined: Span[] = [];
  for (const span of spans.toSorted((a, b) => a.from - b.from)) {
    const last = joined.at(-1);
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else joined.push({ ...span });
  }
  return joined;
}

export const without = (spans: Span[], holes: Span[]): Span[] =>
  holes.reduce(
    (left, hole) => [
      ...overlap(left, { from: 0, to: hole.from }),
      ...overlap(left, { from: hole.to, to: Infinity }),
    ],
    spans,
  );
