type Point = readonly [x: number, y: number];

// Smooth, but never higher or lower than the hours it joins, so a line can't seem to pass the high.
function curve(points: Point[]): string {
  const slopes = points.slice(1).map(([x, y], at) => {
    const [fromX, fromY] = points[at] ?? [0, 0];
    return (y - fromY) / (x - fromX);
  });
  const lean = points.map((_, at) => {
    const [before, after] = [slopes[at - 1], slopes[at]];
    if (before === undefined || after === undefined || before * after <= 0) return 0;
    return (2 * before * after) / (before + after);
  });
  return points
    .map(([x, y], at) => {
      const from = points[at - 1];
      if (!from) return `M${x} ${y}`;
      const third = (x - from[0]) / 3;
      const [out, into] = [from[1] + third * (lean[at - 1] ?? 0), y - third * (lean[at] ?? 0)];
      return `C${from[0] + third} ${out} ${x - third} ${into} ${x} ${y}`;
    })
    .join('');
}

export const dayCurve = (hours: number[]) =>
  curve(hours.map((value, hour) => [hour + 0.5, -value]));
