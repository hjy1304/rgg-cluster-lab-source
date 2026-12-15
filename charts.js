const palette = {ink: '#53617a', grid: '#e8edf5', axis: '#c9d3e3',
  orange: '#be6b19', teal: '#008278', indigo: '#5d52d8', dark: '#59667d'};
const number = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2});
const font = 'system-ui, "Microsoft YaHei", "Noto Sans CJK SC", sans-serif';

function canvasSurface(canvas) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const ratio = Math.min(window.devicePixelRatio || 1, 2.5);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return {ctx, width, height};
}

function segment(ctx, x1, y1, x2, y2) {
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
}

function circle(ctx, x, y, r) {
  ctx.moveTo(x + r, y);
  ctx.arc(x, y, r, 0, 2 * Math.PI);
}

export function drawGraph(canvas, sample, options, view, showEdges) {
  const surface = canvasSurface(canvas);
  if (!surface) return null;
  const {ctx, width, height} = surface;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width * .425, height * .424);
  const backdrop = ctx.createRadialGradient(cx, cy, radius * .12, cx, cy, Math.max(width, height) * .65);
  backdrop.addColorStop(0, '#1e3054');
  backdrop.addColorStop(.65, '#141f39');
  backdrop.addColorStop(1, '#10192d');
  ctx.fillStyle = backdrop;
  ctx.fillRect(0, 0, width, height);

  ctx.beginPath();
  for (let x = cx % 24; x < width; x += 24) segment(ctx, x + .5, 0, x + .5, height);
  for (let y = cy % 24; y < height; y += 24) segment(ctx, 0, y + .5, width, y + .5);
  ctx.strokeStyle = '#91a5d018';
  ctx.lineWidth = 1;
  ctx.stroke();

  ctx.beginPath();
  segment(ctx, 0, cy, width, cy);
  segment(ctx, cx, 0, cx, height);
  ctx.strokeStyle = '#a2b6dc2a';
  ctx.setLineDash([4, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!sample) {
    ctx.font = '15px ' + font;
    ctx.fillStyle = '#d4e1f8';
    ctx.textAlign = 'center';
    ctx.fillText('生成随机图后在此显示', cx, cy);
    return null;
  }

  const yawCos = Math.cos(view.yaw);
  const yawSin = Math.sin(view.yaw);
  const pitchCos = Math.cos(view.pitch);
  const pitchSin = Math.sin(view.pitch);
  const project = (x, y, z) => {
    if (options.d === 2) return [cx + radius * x, cy - radius * y, 0];
    const horizontal = x * yawCos + z * yawSin;
    const rotatedZ = z * yawCos - x * yawSin;
    return [cx + radius * horizontal, cy - radius * (y * pitchCos - rotatedZ * pitchSin),
      y * pitchSin + rotatedZ * pitchCos];
  };

  ctx.beginPath();
  circle(ctx, cx, cy, radius);
  const sphere = ctx.createRadialGradient(cx - radius * .29, cy - radius * .32, 0, cx, cy, radius);
  sphere.addColorStop(0, '#4e71ba26');
  sphere.addColorStop(1, '#6b87cb18');
  ctx.fillStyle = sphere;
  ctx.fill();
  ctx.strokeStyle = '#99b0ef82';
  ctx.lineWidth = 1.3;
  ctx.stroke();
  if (options.d === 3) {
    ctx.beginPath();
    for (const latitude of [-Math.PI / 3, -Math.PI / 6, 0, Math.PI / 6, Math.PI / 3]) {
      for (let step = 0; step <= 80; step++) {
        const angle = step / 80 * Math.PI * 2;
        const p = project(Math.cos(latitude) * Math.cos(angle),
          Math.sin(latitude), Math.cos(latitude) * Math.sin(angle));
        if (step === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
    }
    for (let longitude = 0; longitude < Math.PI; longitude += Math.PI / 4) {
      for (let step = 0; step <= 80; step++) {
        const angle = step / 80 * Math.PI * 2;
        const p = project(Math.cos(longitude) * Math.cos(angle),
          Math.sin(angle), Math.sin(longitude) * Math.cos(angle));
        if (step === 0) ctx.moveTo(p[0], p[1]); else ctx.lineTo(p[0], p[1]);
      }
    }
    ctx.strokeStyle = '#8aa5db25';
    ctx.lineWidth = 1;
    ctx.stroke();
  } else {
    ctx.beginPath();
    circle(ctx, cx, cy, radius);
    circle(ctx, cx, cy, radius * (1 - options.r));
    ctx.fillStyle = '#ecb45720';
    ctx.fill('evenodd');
    ctx.beginPath();
    circle(ctx, cx, cy, radius * (1 - options.r));
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = '#e3ac6786';
    ctx.stroke();
    ctx.setLineDash([]);
  }

  const xPlot = new Float32Array(sample.n);
  const yPlot = new Float32Array(sample.n);
  const depth = new Float32Array(sample.n);
  for (let i = 0; i < sample.n; i++) {
    const p = project(sample.points[3 * i], sample.points[3 * i + 1], sample.points[3 * i + 2]);
    xPlot[i] = p[0];
    yPlot[i] = p[1];
    depth[i] = p[2];
  }
  if (showEdges) {
    const edgeSegments = (edges, type) => {
      ctx.beginPath();
      for (let e = 0; e < edges.length; e += 2) {
        const i = edges[e];
        const j = edges[e + 1];
        if (sample.style[i] === type) segment(ctx, xPlot[i], yPlot[i], xPlot[j], yPlot[j]);
      }
      ctx.stroke();
    };
    ctx.lineWidth = .68;
    ctx.strokeStyle = sample.n >= 5500 ? '#9aaedd14' : '#9aaee02a';
    edgeSegments(sample.edges, 0);
    ctx.lineWidth = 1.65;
    ctx.strokeStyle = '#ffc16f';
    edgeSegments(sample.targetEdges, 1);
    ctx.strokeStyle = '#59e6d5';
    edgeSegments(sample.targetEdges, 2);
  }

  const dense = sample.n > 4000;
  const fills = ['#7c95c565', '#98afd1a6', '#bed4f3d6'];
  for (let level = 0; level < 3; level++) {
    ctx.beginPath();
    for (let i = 0; i < sample.n; i++) {
      const bin = depth[i] < -.24 ? 0 : depth[i] < .36 ? 1 : 2;
      if (sample.style[i] === 0 && bin === level) {
        circle(ctx, xPlot[i], yPlot[i], (dense ? .85 : 1.48) + level * .23);
      }
    }
    ctx.fillStyle = fills[level];
    ctx.fill();
  }

  for (const [index, color, halo] of [[1, '#ffbc63', '#ffb95857'], [2, '#60ebd4', '#53e0cd57']]) {
    const pointSize = sample.count > 100 ? 2.5 : 4.1;
    ctx.beginPath();
    for (let i = 0; i < sample.n; i++) {
      if (sample.style[i] === index) circle(ctx, xPlot[i], yPlot[i], pointSize + 3.15);
    }
    ctx.strokeStyle = halo;
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.beginPath();
    for (let i = 0; i < sample.n; i++) {
      if (sample.style[i] === index) circle(ctx, xPlot[i], yPlot[i], pointSize);
    }
    ctx.fillStyle = color;
    ctx.fill();
  }

  if (width >= 470) {
    const scale = width < 650 ? .25 : .5;
    const length = radius * scale;
    const sx = 25;
    const sy = height - 24;
    ctx.beginPath();
    segment(ctx, sx, sy, sx + length, sy);
    segment(ctx, sx, sy - 3, sx, sy + 3);
    segment(ctx, sx + length, sy - 3, sx + length, sy + 3);
    ctx.strokeStyle = '#aebfde9f';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.font = '12px ' + font;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#b7c8e8';
    ctx.fillText(String(scale), sx + length / 2, sy - 7);
  }
  return {xPlot, yPlot, depth};
}

function axis(surface, config) {
  const {ctx, width, height} = surface;
  const pad = {left: width < 450 ? 52 : 61, top: 33, right: width < 450 ? 16 : 23, bottom: 58};
  const sizeX = width - pad.left - pad.right;
  const sizeY = height - pad.top - pad.bottom;
  const mapX = config.logX ? Math.log : (v) => v;
  const mapY = config.logY ? Math.log : (v) => v;
  const minX = mapX(config.xMin);
  const minY = mapY(config.yMin);
  const maxX = mapX(config.xMax);
  const maxY = mapY(config.yMax);
  const x = (v) => pad.left + sizeX * (mapX(v) - minX) / (maxX - minX);
  const y = (v) => pad.top + sizeY * (1 - (mapY(v) - minY) / (maxY - minY));
  ctx.fillStyle = palette.ink;
  ctx.font = '12px ' + font;
  ctx.textAlign = 'right';
  ctx.strokeStyle = palette.grid;
  ctx.lineWidth = 1;
  for (const [value, label] of config.yTicks) {
    const py = y(value);
    ctx.beginPath();
    segment(ctx, pad.left, py, width - pad.right, py);
    ctx.stroke();
    ctx.fillText(label, pad.left - 8, py + 4);
  }

  ctx.beginPath();
  segment(ctx, pad.left, pad.top, pad.left, height - pad.bottom);
  segment(ctx, pad.left, height - pad.bottom, width - pad.right, height - pad.bottom);
  ctx.strokeStyle = palette.axis;
  ctx.stroke();

  ctx.textAlign = 'center';
  for (const [value, label] of config.xTicks) {
    const px = x(value);
    ctx.beginPath();
    segment(ctx, px, height - pad.bottom, px, height - pad.bottom + 4);
    ctx.stroke();
    ctx.fillText(label, px, height - pad.bottom + 19);
  }
  ctx.font = '13px ' + font;
  ctx.fillText(config.xLabel, pad.left + sizeX / 2, height - 13);
  ctx.textAlign = 'left';
  ctx.fillText(config.yLabel, pad.left, 20);
  return {x, y, bottom: height - pad.bottom, left: pad.left, top: pad.top, width: sizeX, height: sizeY};
}

function line(ctx, points, coordinates, color, dash = [], markers = true) {
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.setLineDash(dash);
  ctx.lineJoin = 'round';
  ctx.beginPath();
  let started = false;
  for (const [a, b] of points) {
    if (b === null) {
      started = false;
    } else if (started) {
      ctx.lineTo(coordinates.x(a), coordinates.y(b));
    } else {
      ctx.moveTo(coordinates.x(a), coordinates.y(b));
      started = true;
    }
  }
  ctx.stroke();
  ctx.setLineDash([]);
  if (!markers) return;
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [a, b] of points) if (b !== null) circle(ctx, coordinates.x(a), coordinates.y(b), 3.3);
  ctx.fill();
}

function message(surface, copy) {
  const {ctx, width, height} = surface;
  ctx.font = '15px ' + font;
  ctx.fillStyle = palette.ink;
  ctx.textAlign = 'center';
  ctx.fillText(copy, width / 2, height / 2, width - 25);
}

function linearTicks(max, target = 5) {
  const base = 10 ** Math.floor(Math.log10(max / target));
  const step = ([1, 2, 2.5, 5, 10].find((value) => value * base >= max / target) ?? 10) * base;
  const steps = Math.max(1, Math.ceil(max / step - 1e-8));
  const ticks = Array.from({length: steps + 1}, (_, i) => [i * step, number.format(i * step)]);
  return {max: steps * step, ticks};
}

function poissonMass(mean, max) {
  const weights = new Float64Array(max + 1);
  if (mean === 0) {
    weights[0] = 1;
    return weights;
  }
  const mode = Math.floor(mean);
  weights[mode] = 1;
  let total = 1;
  for (let x = mode; x > 0; x--) {
    weights[x - 1] = weights[x] * x / mean;
    total += weights[x - 1];
  }
  let weight = 1;
  const tail = Math.max(max, Math.ceil(mean + 12 * Math.sqrt(mean + 1) + 12));
  for (let x = mode + 1; x <= tail; x++) {
    weight *= mean / x;
    if (x <= max) weights[x] = weight;
    total += weight;
  }
  return weights.map((w) => w / total);
}

export function drawCounts(canvas, result, showNormal) {
  const surface = canvasSurface(canvas);
  if (!surface) return;
  if (!result) {
    message(surface, '运行重复实验后显示分布');
    return;
  }
  if (showNormal) {
    drawNormal(surface, result);
    return;
  }
  const {width, ctx} = surface;
  const sampleMax = Math.max(...result.counts);
  const sampleMin = Math.min(...result.counts);
  const mean = result.stats.mean;
  const lo = Math.max(0, Math.min(sampleMin, Math.floor(mean - 4.5 * Math.sqrt(mean))));
  const hi = Math.max(4, sampleMax, Math.ceil(mean + 4.5 * Math.sqrt(mean)));
  const step = Math.max(1, Math.ceil((hi - lo + 1) / (width < 480 ? 19 : 32)));
  const countBins = Math.ceil((hi - lo + 1) / step);
  const upper = lo + countBins * step - 1;
  const bars = Array.from({length: countBins}, () => [0, 0]);
  const pmf = poissonMass(mean, upper);
  for (const x of result.counts) bars[Math.floor((x - lo) / step)][0] += 1 / result.counts.length;
  for (let x = lo; x <= upper; x++) bars[Math.floor((x - lo) / step)][1] += pmf[x];
  const maxY = linearTicks(Math.max(...bars.flat(), .04));
  const xTicks = [];
  const spacing = Math.ceil(countBins / (width < 480 ? 6 : 10));
  for (let i = 0; i < countBins; i += spacing) {
    const start = lo + i * step;
    xTicks.push([start + (step - 1) / 2, step === 1 ? String(start) : start + '–' + (start + step - 1)]);
  }
  const coordinates = axis(surface, {xMin: lo - .5, xMax: upper + .5, yMin: 0,
    yMax: maxY.max, yTicks: maxY.ticks, xTicks,
    xLabel: '每次实验的 k-簇数', yLabel: '概率'});
  ctx.fillStyle = '#776aed92';
  const ref = [];
  for (let i = 0; i < bars.length; i++) {
    const start = lo + i * step - .5;
    const mid = start + step / 2;
    const x1 = coordinates.x(start + .1 * step);
    const x2 = coordinates.x(start + .9 * step);
    const y = coordinates.y(bars[i][0]);
    ctx.fillRect(x1, y, x2 - x1, coordinates.bottom - y);
    ref.push([mid, bars[i][1]]);
  }
  line(ctx, ref, coordinates, palette.dark, [4, 4]);
}

function normalCdf(x) {
  const a = 1 / (1 + .2316419 * Math.abs(x));
  const tail = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * a *
    (.319381530 + a * (-.356563782 + a * (1.781477937 + a * (-1.821255978 + a * 1.330274429))));
  return x < 0 ? tail : 1 - tail;
}

function drawNormal(surface, result) {
  if (result.stats.variance === 0) {
    message(surface, '样本方差为 0，无法标准化');
    return;
  }
  const {ctx, width} = surface;
  const deviation = Math.sqrt(result.stats.variance);
  const sorted = Array.from(result.counts, (x) => (x - result.stats.mean) / deviation)
    .sort((a, b) => a - b);
  const xMin = Math.min(-3.1, sorted[0] - .2);
  const xMax = Math.max(3.1, sorted.at(-1) + .2);
  const widths = Math.ceil(xMax) - Math.floor(xMin);
  const stride = Math.max(1, Math.ceil(widths / (width < 480 ? 8 : 12)));
  const xTicks = [];
  for (let i = Math.ceil(xMin); i <= xMax; i += stride) xTicks.push([i, String(i)]);
  const coordinates = axis(surface, {xMin, xMax, xTicks, yMin: 0, yMax: 1,
    yTicks: [[0, '0'], [.25, '0.25'], [.5, '0.5'], [.75, '0.75'], [1, '1']],
    xLabel: '标准化计数', yLabel: '累积概率'});
  const empirical = [[xMin, 0]];
  for (let i = 0; i < sorted.length; i++) {
    empirical.push([sorted[i], i / sorted.length], [sorted[i], (i + 1) / sorted.length]);
  }
  empirical.push([xMax, 1]);
  line(ctx, empirical, coordinates, palette.indigo, [], false);
  const normal = Array.from({length: 151}, (_, i) => {
    const x = xMin + (xMax - xMin) * i / 150;
    return [x, normalCdf(x)];
  });
  line(ctx, normal, coordinates, palette.dark, [4, 4], false);
}

export function drawScale(canvas, rows, logY) {
  const surface = canvasSurface(canvas);
  if (!surface) return;
  if (!rows) {
    message(surface, '运行尺度实验后显示曲线');
    return;
  }
  const {ctx, width} = surface;
  const groups = [
    [palette.orange, [], true, (row) => row.stats.boundary],
    [palette.teal, [], true, (row) => row.stats.interior],
  ];
  if (rows[0].theory) groups.push([palette.indigo, [6, 4], false, (row) => row.theory.total]);
  if (rows[0].theory?.asymptotic !== null && rows[0].theory?.asymptotic !== undefined) {
    groups.push([palette.dark, [2, 4], false, (row) => row.theory.asymptotic]);
  }
  const values = groups.flatMap((group) => rows.map(group[3]));
  const positive = values.filter((value) => value > 0);
  if (logY && positive.length === 0) {
    message(surface, '所有观测均值为 0，无法使用对数纵轴');
    return;
  }
  let lowY = 0;
  let highY;
  let yTicks;
  if (logY) {
    const lo = Math.floor(Math.log10(Math.min(...positive)));
    const hi = Math.max(lo + 1, Math.ceil(Math.log10(Math.max(...positive))));
    lowY = 10 ** lo;
    highY = 10 ** hi;
    yTicks = [];
    for (let i = lo; i <= hi; i += Math.max(1, Math.ceil((hi - lo) / 6))) {
      const value = 10 ** i;
      yTicks.push([value, i < -2 ? value.toExponential(0) : number.format(value)]);
    }
  } else {
    const grid = linearTicks(Math.max(.04, ...values));
    highY = grid.max;
    yTicks = grid.ticks;
  }
  const xTicks = rows.filter((_, i) => width >= 590 || i % 2 === 0 || i === rows.length - 1)
    .map(({n}) => [n, n >= 1000 && width < 590 ? number.format(n / 1000) + 'k' : number.format(n)]);
  const coordinates = axis(surface, {xMin: rows[0].n / 1.08, xMax: rows.at(-1).n * 1.08,
    xTicks, yMin: lowY, yMax: highY, yTicks, logX: true, logY,
    xLabel: '样本规模 n（横轴为对数尺度）', yLabel: '平均 k-簇数'});
  for (const [color, dash, markers, read] of groups) {
    const points = rows.map((row) => {
      const value = read(row);
      return [row.n, logY && value <= 0 ? null : value];
    });
    line(ctx, points, coordinates, color, dash, markers);
  }
}
