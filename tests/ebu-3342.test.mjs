// EBU Tech 3342 loudness range, synthetic cases 1-4. Cases 5 and 6 need EBU programme recordings.
import test from 'node:test';
import assert from 'node:assert/strict';
import {measureLoudness} from '../src/loudness.mjs';
import {stereo, tone} from './signals.mjs';

test('loudness range of stepped tones', () => {
  const cases = [[[[20, -20], [20, -30]], 10], [[[20, -20], [20, -15]], 5], [[[20, -40], [20, -20]], 20],
                 [[[20, -50], [20, -35], [20, -20], [20, -35], [20, -50]], 15]];
  cases.forEach(([segments, expected], index) => {
    const range = measureLoudness(stereo(tone(segments))).loudnessRange;
    assert.ok(Math.abs(range - expected) <= 1, `case ${index + 1}: ${range.toFixed(2)} LU, expected ${expected} ±1`);
  });
  assert.ok(measureLoudness(stereo(tone([[20, -23]]))).loudnessRange < 0.1, 'a steady tone has no range');
});
