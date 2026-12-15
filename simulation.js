export const limits = Object.freeze({
  nMin: 40, nMax: 50000, cMin: 0.10, cMax: 2.40, kMax: 6,
  seedMax: 0xffffffff, trialBudget: 16000000
});

export function makeOptions(d, model, n, c, k, seed) {
  if (![2, 3].includes(d) || !['poisson', 'fixed'].includes(model) ||
      !Number.isInteger(n) || n < limits.nMin || n > limits.nMax ||
      !Number.isFinite(c) || c < limits.cMin || c > limits.cMax ||
      !Number.isInteger(k) || k < 1 || k > limits.kMax ||
      !Number.isInteger(seed) || seed < 0 || seed > limits.seedMax) {
    throw new Error('请检查采样区域、模型和参数范围。');
  }
  return {d, model, n, c, k, seed, r: (c * Math.log(n) / n) ** (1 / d)};
}

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (((value ^ (value >>> 14)) >>> 0) + 0.5) / 4294967296;
  };
}

function poissonCount(mean, random) {
  // Count arrivals of a rate-one process up to time mean.
  let time = -Math.log1p(-random());
  let count = 0;
  while (time <= mean) {
    count++;
    time -= Math.log1p(-random());
  }
  return count;
}

function root(parent, i) {
  while (parent[i] >= 0) {
    const next = parent[i];
    if (parent[next] >= 0) parent[i] = parent[next];
    i = next;
  }
  return i;
}

function join(parent, i, j) {
  let a = root(parent, i);
  let b = root(parent, j);
  if (a === b) return;
  if (parent[a] > parent[b]) [a, b] = [b, a];
  parent[a] += parent[b];
  parent[b] = a;
}

export function analyzeGraph(points, radial, d, r, k, includeGraph) {
  const n = radial.length;
  const parent = new Int32Array(n).fill(-1);
  // A pair at distance at most r can only occupy the same or adjacent grid cells.
  const width = Math.floor(2 / r) + 1;
  const depth = d === 3 ? width : 1;
  const layer = width * width;
  const head = new Int32Array(layer * depth);
  const next = new Int32Array(n);
  const r2 = r * r;
  const edgeLimit = 26000;
  const edges = [];
  let edgeCount = 0;
  for (let i = 0; i < n; i++) {
    const x = points[3 * i];
    const y = points[3 * i + 1];
    const z = points[3 * i + 2];
    const ix = Math.floor((x + 1) / r);
    const iy = Math.floor((y + 1) / r);
    const iz = d === 3 ? Math.floor((z + 1) / r) : 0;
    const endX = Math.min(width - 1, ix + 1);
    const endY = Math.min(width - 1, iy + 1);
    const endZ = Math.min(depth - 1, iz + 1);

    for (let cz = Math.max(0, iz - 1); cz <= endZ; cz++) {
      for (let cy = Math.max(0, iy - 1); cy <= endY; cy++) {
        const row = cz * layer + cy * width;
        for (let cx = Math.max(0, ix - 1); cx <= endX; cx++) {
          for (let neighbor = head[row + cx]; neighbor !== 0; neighbor = next[neighbor - 1]) {
            const j = neighbor - 1;
            const dx = x - points[3 * j];
            const dy = y - points[3 * j + 1];
            const dz = z - points[3 * j + 2];
            if (dx * dx + dy * dy + dz * dz <= r2) {
              join(parent, i, j);
              if (includeGraph) {
                edgeCount++;
                if (edgeCount <= edgeLimit) edges.push(i, j);
              }
            }
          }
        }
      }
    }

    const cell = iz * layer + iy * width + ix;
    next[i] = head[cell];
    head[cell] = i + 1;
  }

  const distance = new Float64Array(n).fill(1);
  const membership = includeGraph ? new Int32Array(n) : null;
  for (let i = 0; i < n; i++) {
    const leader = root(parent, i);
    if (includeGraph) membership[i] = leader;
    if (includeGraph || parent[leader] === -k) {
      distance[leader] = Math.min(distance[leader], 1 - radial[i]);
    }
  }

  let count = 0;
  let boundary = 0;
  let largest = 0;
  for (let i = 0; i < n; i++) {
    largest = Math.max(largest, -parent[i]);
    if (parent[i] === -k) {
      count++;
      if (distance[i] <= r) boundary++;
    }
  }

  const result = {n, count, boundary, interior: count - boundary, largest};
  if (includeGraph) {
    const targets = new Map();
    const style = new Uint8Array(n);
    const targetEdges = [];
    for (let i = 0; i < n; i++) {
      const leader = membership[i];
      if (parent[leader] !== -k) continue;
      style[i] = distance[leader] <= r ? 1 : 2;
      if (k === 1) continue;
      const members = targets.get(leader) ?? [];
      for (const j of members) {
        const dx = points[3 * i] - points[3 * j];
        const dy = points[3 * i + 1] - points[3 * j + 1];
        const dz = points[3 * i + 2] - points[3 * j + 2];
        if (dx * dx + dy * dy + dz * dz <= r2) targetEdges.push(i, j);
      }
      members.push(i);
      targets.set(leader, members);
    }
    Object.assign(result, {points, parent, membership, distance, style, edgeCount,
      edges: Uint32Array.from(edges), targetEdges: Uint32Array.from(targetEdges)});
  }
  return result;
}

export function simulate(opts, random, includeGraph = false) {
  const n = opts.model === 'poisson' ? poissonCount(opts.n, random) : opts.n;
  const points = new Float64Array(3 * n);
  const radial = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const angle = 2 * Math.PI * random();
    if (opts.d === 3) {
      const z = 2 * random() - 1;
      const rho = Math.cbrt(random());
      const planar = Math.sqrt(1 - z * z) * rho;
      radial[i] = rho;
      points[3 * i] = planar * Math.cos(angle);
      points[3 * i + 1] = planar * Math.sin(angle);
      points[3 * i + 2] = rho * z;
    } else {
      const rho = Math.sqrt(random());
      radial[i] = rho;
      points[3 * i] = rho * Math.cos(angle);
      points[3 * i + 1] = rho * Math.sin(angle);
    }
  }
  return analyzeGraph(points, radial, opts.d, opts.r, opts.k, includeGraph);
}

export function meanSummary(counts, boundaryCounts) {
  const m = counts.length;
  let count = 0;
  let boundary = 0;
  for (let i = 0; i < m; i++) {
    count += counts[i];
    boundary += boundaryCounts[i];
  }
  const mean = count / m;
  let deviation = 0;
  for (const x of counts) deviation += (x - mean) ** 2;
  const variance = m > 1 ? deviation / (m - 1) : 0;
  return {mean, boundary: boundary / m, interior: (count - boundary) / m,
    variance, se: Math.sqrt(variance / m), share: count > 0 ? boundary / count : null};
}

function clamp(x, min, max) {
  return Math.max(min, Math.min(max, x));
}

export function overlapFraction(d, rho, r) {
  if (rho <= 1 - r) return r ** d;
  const r2 = r * r;
  const s2 = rho * rho;
  if (d === 3) {
    const cap = (1 + r - rho) ** 2 * (s2 + 2 * rho * r - 3 * r2 + 2 * rho + 6 * r - 3);
    return clamp(cap / (16 * rho), 0, r ** 3);
  }
  const a = Math.acos(clamp((s2 + 1 - r2) / (2 * rho), -1, 1));
  const b = Math.acos(clamp((s2 + r2 - 1) / (2 * rho * r), -1, 1));
  const triangle = Math.sqrt(Math.max(0, (1 + r - rho) * (rho + 1 - r) *
    (rho - 1 + r) * (rho + 1 + r))) / 2;
  return clamp((a + r2 * b - triangle) / Math.PI, 0, r2);
}

function integrateSimpson(fn, a, b) {
  const steps = 512;
  const step = (b - a) / steps;
  let sum = fn(a) + fn(b);
  for (let i = 1; i < steps; i++) sum += (i % 2 === 0 ? 2 : 4) * fn(a + i * step);
  return sum * step / 3;
}

export function isolationTheory({d, model, n, r, c, k}) {
  if (k !== 1) return null;
  const emptyProbability = model === 'poisson'
    ? (p) => Math.exp(-n * p)
    : (p) => Math.exp((n - 1) * Math.log1p(-p));
  const interior = n * (1 - r) ** d * emptyProbability(r ** d);
  const boundary = n * integrateSimpson(
    (rho) => d * rho ** (d - 1) * emptyProbability(overlapFraction(d, rho, r)), 1 - r, 1);
  const asymptotic = d === 3 && model === 'poisson' && c > 2 / 3 && c < 4 / 3
    ? 4 / (r * r) * Math.exp(-n * r ** 3 / 2)
    : null;
  return {interior, boundary, total: interior + boundary, asymptotic};
}

export function logSequence(first, last, length) {
  const spacing = Math.log(last / first) / (length - 1);
  const values = [first];
  for (let i = 1; i < length - 1; i++) {
    const rounded = Math.round(first * Math.exp(spacing * i));
    values.push(clamp(rounded, values[i - 1] + 1, last - (length - 1 - i)));
  }
  return [...values, last];
}
