// Programme loudness after ITU-R BS.1770 and EBU R 128: K-weighting, gated integrated
// loudness, momentary and short-term maxima, loudness range (EBU Tech 3342) and a true-peak
// estimate. Mono or stereo PCM, offline.
//
// tests/ebu-3341.test.mjs and tests/ebu-3342.test.mjs synthesise the EBU minimum-requirement
// test signals and hold this file to their tolerances. The cases that need the EBU's recorded
// programmes or 5.0 audio are not covered, so no normative certification is claimed.

const ABSOLUTE_GATE = -70;          // LUFS
const lufs = power => power > 0 ? -0.691 + 10 * Math.log10(power) : -Infinity;
const power = value => 10 ** ((value + 0.691) / 10);

function biquad(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = x[i], out = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = v; y2 = y1; y1 = out; y[i] = out;
  }
  return y;
}

// K-weighting: a high shelf then a high-pass, with the BS.1770 analogue prototypes
// re-derived for the actual sample rate (the standard only tabulates 48 kHz).
function weighted(x, sampleRate) {
  let k = Math.tan(Math.PI * 1681.974450955533 / sampleRate), q = 0.7071752369554196;
  const vh = 10 ** (3.999843853973347 / 20), vb = vh ** 0.4996667741545416;
  let d = 1 + k / q + k * k;
  const shelved = biquad(x, (vh + vb * k / q + k * k) / d, 2 * (k * k - vh) / d, (vh - vb * k / q + k * k) / d, 2 * (k * k - 1) / d, (1 - k / q + k * k) / d);
  k = Math.tan(Math.PI * 38.13547087602444 / sampleRate); q = 0.5003270373238773; d = 1 + k / q + k * k;
  return biquad(shelved, 1, -2, 1, 2 * (k * k - 1) / d, (1 - k / q + k * k) / d);
}

// True peak: the signal between samples, estimated by 4× interpolation with a windowed sinc.
const TAPS = 48, HALF = TAPS / 2;
const sinc = x => Math.abs(x) < 1e-12 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
const KERNELS = [0.25, 0.5, 0.75].map(fraction => Float64Array.from({length: TAPS}, (_, i) => {
  const x = i - (HALF - 1) - fraction;
  return sinc(x) * (0.5 + 0.5 * Math.cos(Math.PI * x / HALF));
}));

function truePeak(x) {
  const n = x.length;
  let peak = 0;
  for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > peak) peak = v; }
  const first = HALF - 1;
  for (const kernel of KERNELS) {
    for (let i = -first; i < n; i++) {
      let v = 0;
      const from = Math.max(0, -(i - first)), to = Math.min(TAPS, n - (i - first));
      for (let j = from; j < to; j++) v += x[i - first + j] * kernel[j];
      if (v < 0) v = -v;
      if (v > peak) peak = v;
    }
  }
  return peak;
}

export function measureLoudness(buffer) {
  const sampleRate = buffer.sampleRate, n = buffer.length, channels = buffer.numberOfChannels;
  if (![1, 2].includes(channels) || !(sampleRate >= 32000) || !(n > 0)) throw Error('Analyse loudness mono/stéréo uniquement, 32 kHz minimum.');
  // Running sum of K-weighted power over all channels: any window is then one subtraction.
  const energy = new Float64Array(n + 1);
  let peak = 0;
  for (let c = 0; c < channels; c++) {
    const x = buffer.getChannelData(c);
    for (let i = 0; i < n; i++) if (!Number.isFinite(x[i])) throw Error('Signal non fini');
    const y = weighted(x, sampleRate);
    for (let i = 0; i < n; i++) energy[i + 1] += y[i] * y[i];
    peak = Math.max(peak, truePeak(x));
  }
  for (let i = 1; i <= n; i++) energy[i] += energy[i - 1];

  const hop = Math.round(0.1 * sampleRate);
  const blocks = seconds => {
    const width = Math.round(seconds * sampleRate), out = [];
    for (let i = 0; i + width <= n; i += hop) out.push((energy[i + width] - energy[i]) / width);
    return out;
  };
  // The loudest window wherever it starts: a meter's maximum must not depend on where
  // the 100 ms grid happens to fall (EBU Tech 3341 cases 10 and 13).
  const loudest = seconds => {
    const width = Math.round(seconds * sampleRate);
    let best = 0;
    for (let i = 0; i + width <= n; i++) { const value = energy[i + width] - energy[i]; if (value > best) best = value; }
    return lufs(best / width);
  };
  const mean = values => values.reduce((sum, value) => sum + value, 0) / values.length;
  const gated = (values, relative) => {
    const audible = values.filter(value => lufs(value) >= ABSOLUTE_GATE);
    if (!audible.length) return [];
    const threshold = power(lufs(mean(audible)) + relative);
    return audible.filter(value => value >= threshold);
  };

  // Integrated loudness: 400 ms blocks, 75 % overlap, absolute gate then a relative gate at -10 LU.
  const programme = gated(blocks(0.4), -10);
  // Loudness range: 3 s blocks, relative gate at -20 LU, spread between the 10th and 95th percentiles.
  const spread = gated(blocks(3), -20).map(lufs).sort((a, b) => a - b);
  const percentile = p => spread[Math.round((spread.length - 1) * p)];

  return {
    integrated: programme.length ? lufs(mean(programme)) : -Infinity,
    momentaryMax: loudest(0.4),
    shortTermMax: loudest(3),
    loudnessRange: spread.length ? percentile(0.95) - percentile(0.10) : 0,
    truePeakDb: peak ? 20 * Math.log10(peak) : -Infinity,
  };
}
