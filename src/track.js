import * as THREE from 'three';

const { clamp } = THREE.MathUtils;

/** Smooth curve through values (arrays) at given times, at rest on the keys listed in `still`. */
export function makeTrack(times, values, still) {
  const slopes = values.map((value, i) => value.map((_, c) => {
    if (still.has(i)) return 0;
    const before = (value[c] - values[i - 1][c]) / (times[i] - times[i - 1]);
    const after = (values[i + 1][c] - value[c]) / (times[i + 1] - times[i]);
    const wa = times[i + 1] - times[i];
    const wb = times[i] - times[i - 1];
    return (before * wa + after * wb) / (wa + wb);
  }));
  return (time, out) => {
    const last = times.length - 1;
    const t = clamp(time, times[0], times[last]);
    let i = 0;
    while (i < last - 1 && t > times[i + 1]) i++;
    const span = times[i + 1] - times[i];
    const u = (t - times[i]) / span;
    const u2 = u * u;
    const u3 = u2 * u;
    for (let c = 0; c < out.length; c++) {
      out[c] = (2 * u3 - 3 * u2 + 1) * values[i][c] + (u3 - 2 * u2 + u) * span * slopes[i][c]
        + (3 * u2 - 2 * u3) * values[i + 1][c] + (u3 - u2) * span * slopes[i + 1][c];
    }
    return out;
  };
}
