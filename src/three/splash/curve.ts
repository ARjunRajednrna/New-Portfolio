/**
 * A smooth line through points in time that never overshoots them. It leaves
 * the first at the given speed and comes to rest at the last.
 */
export function curve(points: readonly (readonly [at: number, value: number])[], speed = 0) {
  const last = points.length - 1;
  const chords = points.slice(1).map(([at, value], i) => (value - points[i][1]) / (at - points[i][0]));
  const slopes = points.map((_, i) => {
    if (i === 0) return speed;
    if (i === last) return 0;
    const [a, b] = [chords[i - 1], chords[i]];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  return (time: number) => {
    if (time <= points[0][0]) return points[0][1];
    if (time >= points[last][0]) return points[last][1];
    let i = 0;
    while (time > points[i + 1][0]) i++;
    const length = points[i + 1][0] - points[i][0];
    const u = (time - points[i][0]) / length;
    const v = 1 - u;
    return points[i][1] * v * v * (1 + 2 * u) + slopes[i] * length * u * v * v +
      points[i + 1][1] * u * u * (3 - 2 * u) - slopes[i + 1] * length * u * u * v;
  };
}
