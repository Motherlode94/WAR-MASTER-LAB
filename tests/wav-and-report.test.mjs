import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, rm, writeFile} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {main} from '../bin/war-master-lab.mjs';
import {againstTarget, measurePCM} from '../src/measure.mjs';
import {decodeWav, encodeWav} from '../src/wav.mjs';
import {FS, mono, tone} from './signals.mjs';

test('report on a known sine', () => {
  const x = Float32Array.from({length: FS}, (_, i) => 0.5 * Math.sin(2 * Math.PI * 1000 * i / FS)), report = measurePCM(mono(x));
  assert.ok(Math.abs(report.samplePeakDb + 6.0206) < 0.01);
  assert.ok(Math.abs(report.rmsDb + 9.0309) < 0.01);
  assert.equal(report.clipped, 0);
  assert.equal(report.normativeCertified, false);
  assert.equal(report.schema, 'warlike.master.report.v2');
  assert.equal(measurePCM(mono(new Float32Array(FS))).integrated, null);
  assert.equal(measurePCM(mono(Float32Array.of(1, -1, 0.5, ...new Float32Array(FS)))).clipped, 2);
  x[1] = NaN;
  assert.throws(() => measurePCM(mono(x)), /non fini/);
  assert.throws(() => measurePCM({length: 10, numberOfChannels: 1, sampleRate: 8000, getChannelData: () => new Float32Array(10)}), /32–192 kHz/);
});

test('distance to a loudness target is advice, with the true peak it would cause', () => {
  const report = measurePCM(mono(tone([[5, -20]])));
  const quiet = againstTarget(report, -30), loud = againstTarget(report, -3);
  assert.ok(Math.abs(quiet.gainDb - (-30 - report.integrated)) < 1e-9);
  assert.equal(quiet.exceedsCeiling, false);
  assert.equal(loud.exceedsCeiling, true, 'a -20 dBFS mono sine reads -23 LUFS: +20 dB brings its peak to 0 dBTP, past -1');
  assert.ok(Math.abs(loud.truePeakAfterDb - (report.truePeakDb + loud.gainDb)) < 1e-9);
  assert.equal(againstTarget(measurePCM(mono(new Float32Array(FS))), -14).gainDb, null);
  assert.throws(() => againstTarget(report, NaN), /Cible/);
});

test('WAV round trip in 16-bit, 24-bit and float', () => {
  const left = tone([[0.5, -6]]), right = tone([[0.5, -12]], {frequency: 440});
  for (const [bits, tolerance] of [[16, 1 / 32768], [24, 1 / 8388608], [32, 0]]) {
    const audio = decodeWav(encodeWav([left, right], FS, bits));
    assert.deepEqual([audio.sampleRate, audio.numberOfChannels, audio.length, audio.bitsPerSample, audio.float], [FS, 2, left.length, bits, bits === 32]);
    for (const [channel, source] of [[audio.getChannelData(0), left], [audio.getChannelData(1), right]])
      for (let i = 0; i < source.length; i += 97) assert.ok(Math.abs(channel[i] - source[i]) <= tolerance + 1e-9, `${bits} bits, sample ${i}`);
  }
  const extremes = decodeWav(encodeWav([Float32Array.of(1, -1, 2)], FS, 16)).getChannelData(0);
  assert.deepEqual([...extremes].map(v => Math.round(v * 32768)), [32767, -32768, 32767], 'out-of-range samples are clamped on writing');
});

test('WAV variants and damaged files', () => {
  const bytes = encodeWav([tone([[0.1, -6]])], FS, 16);
  // WAVE_FORMAT_EXTENSIBLE, an unknown chunk before the data, and a data size left at zero.
  const extensible = new Uint8Array(bytes.length + 24 + 10), view = new DataView(extensible.buffer);
  extensible.set(bytes.subarray(0, 36));
  view.setUint32(16, 40, true); view.setUint16(20, 0xfffe, true);
  view.setUint16(36, 22, true); view.setUint16(38, 16, true); view.setUint32(40, 4, true); view.setUint16(44, 1, true);
  extensible.set(new TextEncoder().encode('LIST'), 60); view.setUint32(64, 2, true);
  extensible.set(bytes.subarray(36), 70);
  view.setUint32(74, 0, true);
  const audio = decodeWav(extensible);
  assert.deepEqual([audio.sampleRate, audio.numberOfChannels, audio.length], [FS, 1, 4800]);
  assert.throws(() => decodeWav(new TextEncoder().encode('not a wav file at all')), /non reconnu/);
  assert.throws(() => decodeWav(bytes.subarray(0, 30)), /tronqué|sans format/);
  const adpcm = bytes.slice(); new DataView(adpcm.buffer).setUint16(20, 2, true);
  assert.throws(() => decodeWav(adpcm), /non pris en charge/);
  assert.throws(() => decodeWav(bytes.subarray(0, 44)), /sans échantillon/);
});

test('command line: text, JSON, target, errors', async () => {
  const folder = await mkdtemp(path.join(os.tmpdir(), 'master-lab-'));
  try {
    const file = path.join(folder, 'tone.wav'), x = tone([[4, -23]]);
    await writeFile(file, encodeWav([x, x], FS, 24));
    const lines = [];
    assert.equal(await main([file, '--cible', '-14'], line => lines.push(line)), 0);
    const text = lines.join('\n');
    assert.match(text, /stéréo, 48000 Hz, 24 bits, 4\.0 s/);
    assert.match(text, /Loudness intégrée\s+-23\.0 LUFS/);
    assert.match(text, /Cible -14 LUFS : gain de \+9\.0 dB, crête vraie ensuite -14\.0 dBTP/);
    assert.match(text, /non certifiée/);
    const json = [];
    assert.equal(await main([file, '--json'], line => json.push(line)), 0);
    const report = JSON.parse(json.join(''));
    assert.equal(report.channels, 2);
    assert.ok(Math.abs(report.integrated + 23) < 0.1);
    assert.equal(await main([], () => {}), 2);
    await assert.rejects(main([file, '--cible'], () => {}), /attend un nombre/);
    await assert.rejects(main([file, '--loud'], () => {}), /Option inconnue/);
    await assert.rejects(main([path.join(folder, 'missing.wav')], () => {}), /ENOENT/);
  } finally { await rm(folder, {recursive: true, force: true}); }
});
