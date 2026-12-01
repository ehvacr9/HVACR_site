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

export function createFlowTimeMap(lengths, speeds) {
  if (lengths.length !== speeds.length || speeds.some((speed) => !Number.isFinite(speed) || speed <= 0)) {
    throw new Error("Cold refrigerant flow speeds must be positive finite values for every path.");
  }
  const map = createFlowDistanceMap(lengths.map((length, index) => length / speeds[index]));
  return {
    total: map.total,
    locate(time) {
      return map.locate(time);
    },
  };
}

export const refrigerantFlowProfile = [
  { speed: .65, radius: .012, startColor: 0xff2a00, endColor: 0xff2a00 },
  { speed: .65, radius: .022, startColor: 0xff2a00, endColor: 0xff9900 },
  { speed: .65, radius: .012, startColor: 0xff9900, endColor: 0xff9900 },
  { speed: .65, radius: .012, startColor: 0xff9900, endColor: 0xff9900 },
  { speed: .65, radius: .0025, startColor: 0xff9900, endColor: 0xff9900 },
  { speed: 1.05, radius: .0022, startColor: 0x00e5ff, endColor: 0x00e5ff },
  { speed: 1.05, radius: .018, startColor: 0x00e5ff, endColor: 0x3d5afe },
  { speed: 1.05, radius: .013, startColor: 0x3d5afe, endColor: 0x3d5afe },
  { speed: .65, radius: 0, startColor: 0x3d5afe, endColor: 0xff2a00 },
];
