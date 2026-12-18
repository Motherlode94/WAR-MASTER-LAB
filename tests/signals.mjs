// Test signals synthesised from their published descriptions: no recording is stored here.
export const FS = 48000;
const amplitude = db => 10 ** (db / 20);
export const stereo = (x, sampleRate = FS) => ({sampleRate, length: x.length, numberOfChannels: 2, getChannelData: () => x});
export const mono = (x, sampleRate = FS) => ({sampleRate, length: x.length, numberOfChannels: 1, getChannelData: () => x});

// A 1 kHz sine made of [seconds, dBFS peak] segments; a null level is silence.
export function tone(segments, {frequency = 1000, sampleRate = FS} = {}) {
  const n = Math.round(segments.reduce((sum, [seconds]) => sum + seconds, 0) * sampleRate), x = new Float32Array(n);
  let i = 0;
  for (const [seconds, level] of segments) {
    const count = Math.round(seconds * sampleRate), a = level === null ? 0 : amplitude(level);
    for (let k = 0; k < count && i < n; k++, i++) x[i] = a * Math.sin(2 * Math.PI * frequency * i / sampleRate);
  }
  return x;
}
export const repeat = (segments, times) => Array.from({length: times}, () => segments).flat();

// One second of a sine at sampleRate/divisor with a starting phase, faded in and out over 10 ms.
export function phased(divisor, degrees, peak, sampleRate = FS) {
  const n = sampleRate, x = new Float32Array(n), fade = sampleRate / 100;
  for (let i = 0; i < n; i++) x[i] = peak * Math.min(1, i / fade, (n - 1 - i) / fade) * Math.sin(2 * Math.PI * i / divisor + degrees * Math.PI / 180);
  return x;
}

// EBU Tech 3341 cases 20-23: a sine at fs/6 (amplitude 0.5) carrying one period at fs/4 with
// amplitude 1, phase-continuous, made at 4×fs, low-pass filtered and reduced to fs keeping
// every fourth sample from `offset`. The true peak of 1.0 then falls between samples.
export function intersample(offset, sampleRate = FS) {
  const rate = 4 * sampleRate, n = rate / 2, high = new Float64Array(n), start = n / 2 - (n / 2) % 24, period = 16;
  let phase = 0;
  for (let i = 0; i < n; i++) {
    const burst = i >= start && i < start + period;
    high[i] = (burst ? 1 : 0.5) * Math.sin(phase);
    phase += 2 * Math.PI / (burst ? period : 24);
  }
  const taps = 255, half = (taps - 1) / 2, kernel = Float64Array.from({length: taps}, (_, i) => {
    const t = i - half, sinc = t === 0 ? 1 : Math.sin(Math.PI * t / 4) / (Math.PI * t / 4);
    return sinc / 4 * (0.42 + 0.5 * Math.cos(Math.PI * t / half) + 0.08 * Math.cos(2 * Math.PI * t / half));
  });
  const x = new Float32Array(Math.floor((n - offset) / 4));
  for (let k = 0; k < x.length; k++) {
    const centre = offset + 4 * k;
    let v = 0;
    for (let j = 0; j < taps; j++) { const at = centre + j - half; if (at >= 0 && at < n) v += high[at] * kernel[j]; }
    x[k] = v;
  }
  return x;
}
