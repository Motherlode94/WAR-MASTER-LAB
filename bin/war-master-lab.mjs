#!/usr/bin/env node
// Measure a WAV file: node bin/war-master-lab.mjs morceau.wav [--json] [--cible -14] [--plafond -1]
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {decodeWav} from '../src/wav.mjs';
import {againstTarget, measurePCM} from '../src/measure.mjs';

const USAGE = `Usage : war-master-lab <fichier.wav> [--json] [--cible LUFS] [--plafond dBTP]

Mesure un fichier WAV mono ou stéréo : loudness intégrée, maxima, plage de loudness,
crête vraie. Rien n'est modifié : --cible indique seulement le gain qu'il faudrait.`;

export async function main(argv, write = text => process.stdout.write(text + '\n')) {
  const options = {json: false, target: null, ceiling: -1}, files = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--json') options.json = true;
    else if (arg === '--cible' || arg === '--plafond') {
      const value = Number(argv[++i]);
      if (!Number.isFinite(value)) throw Error(`${arg} attend un nombre`);
      options[arg === '--cible' ? 'target' : 'ceiling'] = value;
    } else if (arg === '--help' || arg === '-h') { write(USAGE); return 0; }
    else if (arg.startsWith('--')) throw Error(`Option inconnue : ${arg}`);
    else files.push(arg);
  }
  if (files.length !== 1) { write(USAGE); return 2; }
  const audio = decodeWav(new Uint8Array(await readFile(files[0])));
  const report = {file: files[0], bitsPerSample: audio.bitsPerSample, ...measurePCM(audio)};
  if (options.target !== null) report.target = againstTarget(report, options.target, options.ceiling);
  if (options.json) { write(JSON.stringify(report, null, 2)); return 0; }
  const number = (value, unit) => value === null ? 'silence' : value.toFixed(1) + ' ' + unit;
  write(`${report.file} — ${report.channels === 1 ? 'mono' : 'stéréo'}, ${report.sampleRate} Hz, ${report.bitsPerSample} bits, ${report.seconds.toFixed(1)} s`);
  write(`  Loudness intégrée      ${number(report.integrated, 'LUFS')}`);
  write(`  Court terme maximal    ${number(report.shortTermMax, 'LUFS')}`);
  write(`  Momentané maximal      ${number(report.momentaryMax, 'LUFS')}`);
  write(`  Plage de loudness      ${report.loudnessRange.toFixed(1)} LU`);
  write(`  Crête vraie (estimée)  ${number(report.truePeakDb, 'dBTP')}`);
  write(`  Crête échantillon      ${number(report.samplePeakDb, 'dBFS')}`);
  if (report.clipped) write(`  Attention : ${report.clipped} échantillon(s) à pleine échelle ou au-delà.`);
  if (report.target) {
    const t = report.target;
    if (t.gainDb === null) write(`  Cible ${t.target} LUFS : fichier silencieux, aucun gain calculable.`);
    else {
      write(`  Cible ${t.target} LUFS : gain de ${t.gainDb >= 0 ? '+' : ''}${t.gainDb.toFixed(1)} dB, crête vraie ensuite ${t.truePeakAfterDb.toFixed(1)} dBTP.`);
      if (t.exceedsCeiling) write(`  Ce gain dépasserait le plafond de ${t.ceiling} dBTP : il faudrait un limiteur, ou viser moins fort.`);
    }
  }
  write('  Mesure non certifiée : voir README pour ce qui est vérifié.');
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main(process.argv.slice(2)).then(code => { process.exitCode = code; }, error => { console.error('Erreur : ' + error.message); process.exitCode = 1; });
