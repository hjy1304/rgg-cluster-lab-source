import {isolationTheory, limits, makeOptions, meanSummary, seededRandom, simulate} from './simulation.js';

function runTrials(options, trials, progress) {
  const random = seededRandom(options.seed);
  const counts = new Int32Array(trials);
  const boundary = new Int32Array(trials);
  const pointCounts = new Int32Array(trials);
  for (let i = 0; i < trials; i++) {
    const sample = simulate(options, random);
    counts[i] = sample.count;
    boundary[i] = sample.boundary;
    pointCounts[i] = sample.n;
    if ((i + 1) % 8 === 0 || i + 1 === trials) progress(i + 1);
  }
  return {counts, boundary, pointCounts, stats: meanSummary(counts, boundary),
    theory: isolationTheory(options)};
}

self.onmessage = ({data}) => {
  try {
    const p = data.options;
    const options = makeOptions(p.d, p.model, p.n, p.c, p.k, p.seed);
    const notify = (completed, total) => self.postMessage({type: 'progress', completed, total});
    let result;
    if (data.mode === 'graph') {
      result = simulate(options, seededRandom(options.seed), true);
    } else if (data.mode === 'repeat') {
      if (data.trials * options.n > limits.trialBudget) throw new Error('请减少重复次数或样本规模。');
      result = runTrials(options, data.trials, (done) => notify(done, data.trials));
    } else if (data.mode === 'scale') {
      if (data.trials * data.values.reduce((sum, n) => sum + n, 0) > limits.trialBudget) {
        throw new Error('请减少每档重复次数或最大样本规模。');
      }
      result = data.values.map((n, i) => {
        const seed = (options.seed + Math.imul(i, 0x9e3779b9)) >>> 0;
        const input = makeOptions(options.d, options.model, n, options.c, options.k, seed);
        const row = runTrials(input, data.trials,
          (done) => notify(i * data.trials + done, data.values.length * data.trials));
        return {n, seed, r: input.r, stats: row.stats, theory: row.theory};
      });
    }
    self.postMessage({type: 'result', result});
  } catch (error) {
    self.postMessage({type: 'error', message: error.message});
  }
};
