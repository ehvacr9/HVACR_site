export function createFlowDistanceMap(lengths) {
  if (!lengths.length || lengths.some((length) => !Number.isFinite(length) || length <= 0)) {
    throw new Error("Cold refrigerant flow paths must have positive finite lengths.");
  }
  const ends = [];
  let total = 0;
  for (const length of lengths) {
    total += length;
    ends.push(total);
  }
  return {
    total,
    locate(distance) {
      const position = ((distance % total) + total) % total;
      const segment = ends.findIndex((end) => position < end);
      const start = segment === 0 ? 0 : ends[segment - 1];
      return { segment, fraction: (position - start) / lengths[segment] };
    },
  };
}
