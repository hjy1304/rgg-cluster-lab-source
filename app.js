import {limits, logSequence, makeOptions} from './simulation.js';
import {drawCounts, drawGraph, drawScale} from './charts.js';

const id = (name) => document.getElementById(name);
const form = id('config');
const modes = ['graph', 'repeat', 'scale'];
const completed = new Map();
const starters = {graph: '生成图形', repeat: '运行重复实验', scale: '运行尺度实验'};
const defaultView = {yaw: .56, pitch: -.3};
const view = {...defaultView};
const integer = new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 0});
const decimal = new Intl.NumberFormat('zh-CN', {minimumFractionDigits: 2, maximumFractionDigits: 2});
const percent = new Intl.NumberFormat('zh-CN', {style: 'percent', maximumFractionDigits: 1});
const graphCanvas = id('graph-canvas');
const feedback = id('run-feedback');
const progress = id('progress');
let mode = modes.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'graph';
let pending = null;
let projected = null;
let pointer = null;
let renderFrame = 0;

function selection(name) {
  return document.querySelector('input[name="' + name + '"]:checked').value;
}

function setText(name, value) {
  id(name).textContent = value;
}

function configuration() {
  const n = id(mode === 'scale' ? 'n-start' : 'n').valueAsNumber;
  const options = makeOptions(Number(id('dimension').value), selection('model'), n,
    id('c-number').valueAsNumber, Number(selection('k')), id('seed').valueAsNumber);
  if (mode === 'graph') return {mode, options};
  if (mode === 'repeat') {
    const trials = id('trials').valueAsNumber;
    if (!Number.isInteger(trials) || trials < 20 || trials > 3000) throw new Error('重复次数须为 20 至 3,000。');
    if (trials * n > limits.trialBudget) throw new Error('请减少重复次数或样本规模，本次实验的预计总点数上限为 1,600 万。');
    return {mode, options, trials};
  }
  const last = id('n-end').valueAsNumber;
  const trials = id('scale-trials').valueAsNumber;
  if (!Number.isInteger(last) || last < n + 6 || last > limits.nMax) {
    throw new Error('最大样本规模须至少比最小值大 6，且不超过 50,000。');
  }
  if (!Number.isInteger(trials) || trials < 20 || trials > 500) throw new Error('每档重复次数须为 20 至 500。');
  const values = logSequence(n, last, 7);
  if (trials * values.reduce((a, b) => a + b, 0) > limits.trialBudget) {
    throw new Error('请减少每档重复次数或最大样本规模，本次实验的预计总点数上限为 1,600 万。');
  }
  return {mode, options, trials, values};
}

function updateRadius() {
  setText('n-note', selection('model') === 'poisson' ? '平均点数' : '实际点数');
  const d = Number(id('dimension').value);
  const c = id('c-number').valueAsNumber;
  const scale = (n) => n >= limits.nMin && n <= limits.nMax && c >= limits.cMin && c <= limits.cMax
    ? ((c * Math.log(n) / n) ** (1 / d)).toFixed(4)
    : '—';
  if (mode === 'scale') {
    const first = scale(id('n-start').valueAsNumber);
    const last = scale(id('n-end').valueAsNumber);
    setText('radius', first + ' 至 ' + last);
  } else {
    setText('radius', scale(id('n').valueAsNumber));
  }
}

function showFeedback(message, isError = false) {
  feedback.dataset.error = String(isError);
  feedback.textContent = message;
}

function markChanges() {
  updateRadius();
  if (pending) return;
  const latest = completed.get(mode);
  let changed = false;
  if (latest) {
    try {
      changed = JSON.stringify(latest.config) !== JSON.stringify(configuration());
    } catch {
      changed = true;
    }
  }
  showFeedback(changed ? '参数有改动，运行后更新结果。' : '');
}

function describe({d, model, n, c, k}, includeN = true) {
  return (d === 3 ? '三维单位球' : '二维单位圆盘') + ' · ' +
    (model === 'poisson' ? '泊松点数' : '固定点数') + (includeN ? ' · n = ' + integer.format(n) : '') +
    ' · c = ' + c.toFixed(2) + ' · k = ' + k;
}

function stop(message = '') {
  if (pending) {
    pending.worker.terminate();
    pending = null;
  }
  id('run').dataset.running = 'false';
  id('run').textContent = starters[mode];
  progress.hidden = true;
  showFeedback(message);
}

function begin() {
  if (!form.reportValidity()) return;
  let config;
  try {
    config = configuration();
  } catch (error) {
    showFeedback(error.message, true);
    return;
  }

  stop();
  let worker;
  try {
    worker = new Worker(new URL('./worker.js', import.meta.url), {type: 'module'});
  } catch {
    showFeedback('浏览器无法启动模拟，请刷新页面后重试。', true);
    return;
  }
  const task = {worker, config, announced: -1};
  pending = task;
  id('run').dataset.running = 'true';
  id('run').textContent = '停止计算';
  showFeedback('正在计算…');
  if (mode !== 'graph') {
    progress.hidden = false;
    progress.max = 1;
    progress.value = 0;
  }

  worker.onmessage = ({data}) => {
    if (pending !== task) return;
    if (data.type === 'progress') {
      progress.max = data.total;
      progress.value = data.completed;
      const stage = Math.floor(10 * data.completed / data.total);
      if (stage > task.announced) {
        task.announced = stage;
        showFeedback('计算进度 ' + integer.format(data.completed) + ' / ' + integer.format(data.total));
      }
    } else if (data.type === 'result') {
      completed.set(config.mode, {config, result: data.result});
      stop();
      if (config.mode === 'graph') Object.assign(view, defaultView);
      render();
      markChanges();
    } else if (data.type === 'error') {
      stop();
      showFeedback(data.message, true);
    }
  };
  worker.onerror = () => {
    if (pending !== task) return;
    stop();
    showFeedback('模拟中断，请刷新页面后重试。', true);
  };
  worker.postMessage(config);
}

function setMode(next, focus = false) {
  if (mode !== next && pending) stop();
  mode = next;
  for (const name of modes) {
    const active = name === mode;
    const tab = id('tab-' + name);
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    id('panel-' + name).hidden = !active;
  }
  for (const [section, show] of [
    ['single-n', mode !== 'scale'], ['repeat-settings', mode === 'repeat'], ['scale-settings', mode === 'scale']]) {
    id(section).hidden = !show;
    for (const input of id(section).querySelectorAll('input')) input.disabled = !show;
  }
  if (focus) id('tab-' + mode).focus();
  if (!pending) id('run').textContent = starters[mode];
  render();
  markChanges();
  if (!completed.has(mode) && !pending) begin();
}

function formatValue(x) {
  if (x === null || !Number.isFinite(x)) return '—';
  if (x > 0 && x < .005) return x.toExponential(2);
  return decimal.format(x);
}

function renderGraph(entry) {
  const result = entry?.result;
  const options = entry?.config.options;
  setText('graph-context', options ? describe(options) : '三维单位球 · 泊松点数');
  const is3d = !options || options.d === 3;
  id('reset-view').hidden = !is3d || !result;
  graphCanvas.dataset.drag = String(is3d && !!result);
  graphCanvas.tabIndex = is3d && result ? 0 : -1;
  setText('plot-label', is3d ? '三维正交投影' : '二维单位圆盘');
  setText('graph-interaction', is3d ? '拖动旋转 · 悬停查看分量' : '阴影为边界层 · 悬停查看分量');
  for (const [target, value] of [['actual-n', result?.n], ['cluster-count', result?.count],
    ['boundary-count', result?.boundary], ['interior-count', result?.interior]]) {
    setText(target, value === undefined ? '—' : integer.format(value));
  }
  let status = '';
  if (result) {
    graphCanvas.setAttribute('aria-label', describe(options) + '，共 ' + result.n + ' 点，目标簇 ' +
      result.count + ' 个，边界层 ' + result.boundary + ' 个，内部 ' + result.interior + ' 个。' +
      (is3d ? '可用方向键旋转。' : ''));
    status = '最大连通分量有 ' + integer.format(result.largest) + ' 个顶点';
    if (options.k === 1) status += '。当前目标是孤立点';
    if (id('show-edges').checked && result.edgeCount > result.edges.length / 2) {
      status += '。普通连边仅显示其中一部分';
    }
    status += '。';
  }
  setText('graph-summary', status);
  projectGraph();
}

function projectGraph() {
  const entry = completed.get('graph');
  projected = drawGraph(graphCanvas, entry?.result, entry?.config.options, view, id('show-edges').checked);
}

function legend(container, entries) {
  container.replaceChildren(...entries.map(([appearance, label]) => {
    const item = document.createElement('span');
    const swatch = document.createElement('i');
    swatch.className = appearance;
    swatch.setAttribute('aria-hidden', 'true');
    item.append(swatch, label);
    return item;
  }));
}

function renderRepeat(entry) {
  const result = entry?.result;
  const normal = selection('distribution') === 'normal';
  id('repeat-export').disabled = !result;
  setText('repeat-context', entry
    ? describe(entry.config.options) + ' · 重复 ' + integer.format(entry.config.trials) + ' 次'
    : '以相同参数独立生成多张随机图。');
  const stats = result?.stats;
  setText('repeat-mean', formatValue(stats?.mean));
  setText('repeat-var', formatValue(stats?.variance));
  setText('repeat-ratio', stats?.mean > 0 ? formatValue(stats.variance / stats.mean) : '—');
  setText('repeat-share', stats?.share != null ? percent.format(stats.share) : '—');
  let summary = '';
  let theory = '';
  if (stats) {
    summary = '边界层平均 ' + formatValue(stats.boundary) + ' 个，内部平均 ' +
      formatValue(stats.interior) + ' 个。总均值的蒙特卡洛标准误为 ' + formatValue(stats.se) + '。';
    if (stats.mean === 0) summary = '本次所有试验的目标簇数均为 0。';
    if (result.theory) {
      const t = result.theory;
      theory = '孤立点理论均值 ' + formatValue(t.total) +
        '（边界层 ' + formatValue(t.boundary) + '，内部 ' + formatValue(t.interior) + '）。';
    }
    const {d, c, model} = entry.config.options;
    if (model === 'poisson' && d === 3 && c > 2 / 3 && c < 4 / 3) {
      theory += ' 当前尺度序列位于论文的均匀边界主导窗口。';
    } else {
      theory += ' 泊松与标准正态曲线用于有限样本比较。';
    }
  }
  setText('repeat-summary', summary);
  setText('repeat-theory', theory.trim());
  legend(id('repeat-legend'), normal
    ? [['line-key indigo', '经验分布函数'], ['line-key dashed', '标准正态']]
    : [['dot indigo', '经验频率'], ['line-key dashed', '按经验均值拟合的泊松分布']]);
  drawCounts(id('repeat-canvas'), result, normal);
}

function renderScale(entry) {
  const result = entry?.result;
  const logY = id('scale-log').checked;
  id('scale-export').disabled = !result;
  id('scale-table-card').hidden = !result;
  setText('scale-context', entry
    ? describe(entry.config.options, false) + ' · 每档重复 ' + integer.format(entry.config.trials) + ' 次'
    : '固定连接尺度 c，随 n 调整半径。');
  const keys = [['line-key orange', '边界层经验均值'], ['line-key teal', '内部经验均值']];
  if (result?.[0].theory) keys.push(['line-key indigo dashed', '孤立点理论总均值']);
  if (result?.[0].theory?.asymptotic != null) keys.push(['line-key dashed', '定理 3.2 渐近主项']);
  legend(id('scale-legend'), keys);
  let summary = '';
  let note = '';
  if (entry) {
    const {d, c, model, k} = entry.config.options;
    if (model === 'poisson') {
      const exponent = Math.max(1 - c, 1 - 1 / d - c / 2);
      summary = '按论文定理 3.6，固定 c 时，泊松计数期望的幂指数为 ' +
        exponent.toFixed(3) + '（对数尺度）。';
      if (d === 2) summary += ' 二维的均匀边界主导窗口为空。';
    }
    if (k > 1) note += '当前 k > 1，曲线展示蒙特卡洛估计。';
    if (logY) note += ' 纵轴取对数时跳过均值为 0 的点。';
    const rows = result.map(({n, r, stats, theory}) => {
      const row = document.createElement('tr');
      for (const value of [integer.format(n), r.toFixed(4), formatValue(stats.boundary),
        formatValue(stats.interior), formatValue(stats.se), formatValue(theory?.total)]) {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.append(cell);
      }
      return row;
    });
    id('scale-table').replaceChildren(...rows);
  } else {
    id('scale-table').replaceChildren();
  }
  setText('scale-summary', summary);
  setText('scale-note', note.trim());
  drawScale(id('scale-canvas'), result, logY);
}

function render() {
  if (mode === 'graph') renderGraph(completed.get(mode));
  if (mode === 'repeat') renderRepeat(completed.get(mode));
  if (mode === 'scale') renderScale(completed.get(mode));
}

function downloadCsv(filename, header, rows) {
  const csv = [header, ...rows].map((line) => line.join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\ufeff', csv], {type: 'text/csv;charset=utf-8'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

id('repeat-export').addEventListener('click', () => {
  const entry = completed.get('repeat');
  if (!entry) return;
  const {d, model, n, r, c, k, seed} = entry.config.options;
  const {counts, boundary, pointCounts} = entry.result;
  const rows = Array.from(counts, (count, i) =>
    [d, model, n, r, c, k, seed, i + 1, pointCounts[i], count, boundary[i], count - boundary[i]]);
  downloadCsv('rgg-repetitions.csv', ['dimension', 'model', 'n', 'r', 'c', 'k', 'seed',
    'trial', 'point_count', 'clusters', 'boundary_clusters', 'interior_clusters'], rows);
});

id('scale-export').addEventListener('click', () => {
  const entry = completed.get('scale');
  if (!entry) return;
  const {d, model, c, k} = entry.config.options;
  const rows = entry.result.map(({n, r, seed, stats, theory}) =>
    [d, model, n, r, c, k, seed, entry.config.trials, stats.mean, stats.boundary,
      stats.interior, stats.variance, stats.se, stats.share, theory?.total, theory?.boundary,
      theory?.interior, theory?.asymptotic]);
  downloadCsv('rgg-scaling.csv', ['dimension', 'model', 'n', 'r', 'c', 'k', 'seed', 'trials',
    'mean', 'boundary_mean', 'interior_mean', 'sample_variance', 'standard_error', 'boundary_share',
    'theory_total', 'theory_boundary', 'theory_interior', 'theorem_3_2_main_term'], rows);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  if (pending) stop('已停止本次计算。');
  else begin();
});
id('run').addEventListener('click', (event) => {
  if (!pending) return;
  event.preventDefault();
  stop('已停止本次计算。');
});
form.addEventListener('input', (event) => {
  if (event.target.id === 'c-range') id('c-number').value = Number(event.target.value).toFixed(2);
  if (event.target.id === 'c-number' && Number.isFinite(event.target.valueAsNumber)) {
    id('c-range').value = event.target.value;
  }
  markChanges();
});
id('defaults').addEventListener('click', () => {
  form.reset();
  markChanges();
  begin();
});
id('shuffle').addEventListener('click', () => {
  id('seed').value = crypto.getRandomValues(new Uint32Array(1))[0];
  markChanges();
  begin();
});

for (const name of modes) {
  const tab = id('tab-' + name);
  const choose = (next, focus) => {
    history.replaceState(null, '', '#' + next);
    setMode(next, focus);
  };
  tab.addEventListener('click', () => choose(name, false));
  tab.addEventListener('keydown', (event) => {
    const steps = {ArrowLeft: -1, ArrowRight: 1};
    const index = modes.indexOf(name);
    let next;
    if (event.key === 'Home') next = modes[0];
    else if (event.key === 'End') next = modes.at(-1);
    else if (event.key in steps) next = modes[(index + steps[event.key] + modes.length) % modes.length];
    if (!next) return;
    event.preventDefault();
    choose(next, true);
  });
}
window.addEventListener('hashchange', () => {
  if (modes.includes(location.hash.slice(1))) setMode(location.hash.slice(1));
});
id('show-edges').addEventListener('change', () => renderGraph(completed.get('graph')));
id('scale-log').addEventListener('change', () => renderScale(completed.get('scale')));
for (const radio of document.querySelectorAll('input[name="distribution"]')) {
  radio.addEventListener('change', () => renderRepeat(completed.get('repeat')));
}
id('reset-view').addEventListener('click', () => {
  Object.assign(view, defaultView);
  projectGraph();
});

function scheduleRender() {
  if (renderFrame) return;
  renderFrame = requestAnimationFrame(() => {
    renderFrame = 0;
    if (mode === 'graph') projectGraph();
    if (mode === 'repeat') drawCounts(id('repeat-canvas'), completed.get(mode)?.result, selection('distribution') === 'normal');
    if (mode === 'scale') drawScale(id('scale-canvas'), completed.get(mode)?.result, id('scale-log').checked);
  });
}

const observer = new ResizeObserver(scheduleRender);
for (const canvas of [graphCanvas, id('repeat-canvas'), id('scale-canvas')]) observer.observe(canvas);

function rotate(dx, dy) {
  view.yaw = (view.yaw + dx) % (2 * Math.PI);
  view.pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, view.pitch + dy));
  scheduleRender();
}

graphCanvas.addEventListener('pointerdown', (event) => {
  if (graphCanvas.dataset.drag !== 'true' || !event.isPrimary || event.button !== 0) return;
  pointer = {id: event.pointerId, x: event.clientX, y: event.clientY};
  graphCanvas.setPointerCapture(event.pointerId);
  graphCanvas.dataset.moving = 'true';
  id('plot-info').hidden = true;
});
graphCanvas.addEventListener('lostpointercapture', () => {
  pointer = null;
  graphCanvas.dataset.moving = 'false';
});
graphCanvas.addEventListener('pointermove', (event) => {
  if (pointer && pointer.id === event.pointerId) {
    rotate((event.clientX - pointer.x) * .009, (event.clientY - pointer.y) * .009);
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    return;
  }
  if (!projected) return;
  const {result, config} = completed.get('graph');
  const bounds = graphCanvas.getBoundingClientRect();
  const x = event.clientX - bounds.left;
  const y = event.clientY - bounds.top;
  let best = -1;
  let score = 85;
  for (let i = 0; i < result.n; i++) {
    const distance = (x - projected.xPlot[i]) ** 2 + (y - projected.yPlot[i]) ** 2;
    const ranking = distance + (result.style[i] ? 0 : 25) - projected.depth[i] * .25;
    if (distance < 85 && ranking < score) {
      best = i;
      score = ranking;
    }
  }
  const tooltip = id('plot-info');
  tooltip.hidden = best < 0;
  if (best < 0) return;
  const leader = result.membership[best];
  const distance = result.distance[leader];
  const region = distance <= config.options.r ? '边界层' : '内部';
  tooltip.textContent = '分量大小 ' + -result.parent[leader] + ' · ' + region + ' · 最近距离 ' + distance.toFixed(4);
});
graphCanvas.addEventListener('pointerleave', () => { id('plot-info').hidden = true; });
graphCanvas.addEventListener('keydown', (event) => {
  if (graphCanvas.dataset.drag !== 'true') return;
  const deltas = {ArrowLeft: [-.14, 0], ArrowRight: [.14, 0], ArrowUp: [0, -.14], ArrowDown: [0, .14]};
  if (!Object.hasOwn(deltas, event.key)) return;
  event.preventDefault();
  rotate(...deltas[event.key]);
});

setMode(mode);
