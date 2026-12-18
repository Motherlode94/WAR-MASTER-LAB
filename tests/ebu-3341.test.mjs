// EBU Tech 3341 "minimum requirements test signals", synthesised from the table in the
// specification. Covered: 1-5, 9, 10, 12, 13, 15-23. Not covered: 6 (5.0 audio), 7 and 8
// (EBU programme recordings), 11 and 14 (live meters).
import test from 'node:test';
import assert from 'node:assert/strict';
import {measureLoudness} from '../src/loudness.mjs';
import {intersample, mono, phased, repeat, stereo, tone} from './signals.mjs';

const near = (actual, expected, label, below = 0.1, above = 0.1) =>
  assert.ok(actual >= expected - below && actual <= expected + above, `${label}: ${actual.toFixed(3)}, expected ${expected} (-${below}/+${above})`);

test('cases 1 and 2: steady tone reads the same on M, S and I', () => {
  for (const level of [-23, -33]) {
    const result = measureLoudness(stereo(tone([[20, level]])));
    for (const key of ['integrated', 'momentaryMax', 'shortTermMax']) near(result[key], level, `${key} at ${level} dBFS`);
  }
});

test('cases 3 and 4: the relative gate ignores quiet passages, the absolute gate near-silence', () => {
  near(measureLoudness(stereo(tone([[10, -36], [60, -23], [10, -36]]))).integrated, -23, 'case 3');
  near(measureLoudness(stereo(tone([[10, -72], [10, -36], [60, -23], [10, -36], [10, -72]]))).integrated, -23, 'case 4');
});

test('case 5: integration over three levels', () => {
  near(measureLoudness(stereo(tone([[20, -26], [20.1, -20], [20, -26]]))).integrated, -23, 'case 5');
});

test('case 9: short-term loudness of an alternating tone', () => {
  near(measureLoudness(stereo(tone(repeat([[1.34, -20], [1.66, -30]], 5)))).shortTermMax, -23, 'case 9');
});

test('case 10: maximum short-term loudness does not depend on where the tone starts', () => {
  for (let i = 0; i < 20; i++) near(measureLoudness(stereo(tone([[i * 0.15, null], [3, -23], [1, null]]))).shortTermMax, -23, `segment ${i}`);
});

test('case 12: momentary loudness of an alternating tone', () => {
  near(measureLoudness(stereo(tone(repeat([[0.18, -20], [0.22, -30]], 25)))).momentaryMax, -23, 'case 12');
});

test('case 13: maximum momentary loudness does not depend on where the tone starts', () => {
  for (let i = 0; i < 20; i++) near(measureLoudness(stereo(tone([[i * 0.02, null], [0.4, -23], [1, null]]))).momentaryMax, -23, `segment ${i}`);
});

test('cases 15 to 19: true peak of sines whose crests fall between samples', () => {
  for (const [number, divisor, phase, peak, expected] of [[15, 4, 0, 0.5, -6], [16, 4, 45, 0.5, -6], [17, 6, 60, 0.5, -6], [18, 8, 67.5, 0.5, -6], [19, 4, 45, 1.41, 3]])
    near(measureLoudness(stereo(phased(divisor, phase, peak))).truePeakDb, expected, `case ${number}`, 0.4, 0.2);
});

test('cases 20 to 23: a single inter-sample peak, at each of the four sample offsets', () => {
  let worstSampled = 0;
  for (let offset = 0; offset < 4; offset++) {
    const x = intersample(offset);
    near(measureLoudness(stereo(x)).truePeakDb, 0, `case ${20 + offset}`, 0.4, 0.2);
    worstSampled = Math.min(worstSampled, 20 * Math.log10(x.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0)));
  }
  assert.ok(worstSampled < -0.5, 'at one offset at least, the samples alone miss this peak: ' + worstSampled);
});

test('mono, other sample rates and silence', () => {
  // BS.1770: a 0 dBFS 1 kHz sine in one channel reads -3.01 LKFS.
  near(measureLoudness(mono(tone([[5, 0]]))).integrated, -3.01, 'mono full scale');
  for (const sampleRate of [44100, 96000]) near(measureLoudness(stereo(tone([[5, -23]], {sampleRate}), sampleRate)).integrated, -23, `${sampleRate} Hz`);
  const silence = measureLoudness(stereo(new Float32Array(48000)));
  assert.deepEqual([silence.integrated, silence.momentaryMax, silence.truePeakDb, silence.loudnessRange], [-Infinity, -Infinity, -Infinity, 0]);
  assert.throws(() => measureLoudness({sampleRate: 48000, length: 10, numberOfChannels: 6, getChannelData: () => new Float32Array(10)}), /mono\/stéréo/);
  assert.throws(() => measureLoudness(stereo(Float32Array.of(0, NaN, 0))), /non fini/);
});
