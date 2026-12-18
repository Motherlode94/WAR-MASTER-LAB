import {measureLoudness} from './loudness.mjs';

const decibels = value => value > 0 ? 20 * Math.log10(value) : null;
const finite = value => Number.isFinite(value) ? value : null;

// Full report on a mono or stereo PCM buffer: {sampleRate, numberOfChannels, length, getChannelData(i)}.
export function measurePCM(buffer) {
  const {length: n, numberOfChannels: channels, sampleRate} = buffer;
  if (!Number.isInteger(n) || n < 1 || ![1, 2].includes(channels) || !Number.isFinite(sampleRate) || sampleRate < 32000 || sampleRate > 192000)
    throw Error('PCM mono/stéréo 32–192 kHz requis');
  let peak = 0, sum = 0, clipped = 0;
  for (let c = 0; c < channels; c++) {
    const x = buffer.getChannelData(c);
    if (x.length !== n) throw Error('Canal incomplet');
    for (let i = 0; i < n; i++) {
      const v = x[i];
      if (!Number.isFinite(v)) throw Error('Signal non fini');
      const magnitude = Math.abs(v);
      if (magnitude > peak) peak = magnitude;
      if (magnitude >= 1) clipped++;
      sum += v * v;
    }
  }
  const loudness = measureLoudness(buffer);
  return {
    schema: 'warlike.master.report.v2',
    sampleRate, channels, seconds: n / sampleRate,
    samplePeakDb: decibels(peak), rmsDb: decibels(Math.sqrt(sum / (n * channels))), clipped,
    integrated: finite(loudness.integrated), momentaryMax: finite(loudness.momentaryMax), shortTermMax: finite(loudness.shortTermMax),
    loudnessRange: loudness.loudnessRange, truePeakDb: finite(loudness.truePeakDb),
    truePeakMethod: '4x windowed-sinc estimate',
    normativeCertified: false,
  };
}

// What it would take to reach a loudness target: a plain gain, never applied here.
export function againstTarget(report, targetLufs, ceilingDbTp = -1) {
  if (!Number.isFinite(targetLufs) || !Number.isFinite(ceilingDbTp)) throw Error('Cible invalide');
  if (report.integrated === null) return {target: targetLufs, ceiling: ceilingDbTp, gainDb: null, truePeakAfterDb: null, exceedsCeiling: false};
  const gainDb = targetLufs - report.integrated, truePeakAfterDb = report.truePeakDb + gainDb;
  return {target: targetLufs, ceiling: ceilingDbTp, gainDb, truePeakAfterDb, exceedsCeiling: truePeakAfterDb > ceilingDbTp};
}
