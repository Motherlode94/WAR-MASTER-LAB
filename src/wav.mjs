// WAV (RIFF) reading and writing for measurement: integer PCM 8/16/24/32 bit and IEEE float
// 32/64 bit, plain or WAVE_FORMAT_EXTENSIBLE. Samples come back as Float32Array per channel in [-1, 1).

const PCM = 1, FLOAT = 3, EXTENSIBLE = 0xfffe;
const tag = (view, offset) => String.fromCharCode(view.getUint8(offset), view.getUint8(offset + 1), view.getUint8(offset + 2), view.getUint8(offset + 3));

export function decodeWav(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || tag(view, 0) !== 'RIFF' || tag(view, 8) !== 'WAVE') throw Error('Fichier WAV non reconnu');
  let format = null, data = null;
  for (let offset = 12; offset + 8 <= bytes.length;) {
    const id = tag(view, offset), size = view.getUint32(offset + 4, true), start = offset + 8;
    if (id === 'fmt ') {
      if (size < 16 || start + size > bytes.length) throw Error('En-tête WAV tronqué');
      format = {code: view.getUint16(start, true), channels: view.getUint16(start + 2, true), sampleRate: view.getUint32(start + 4, true),
        blockAlign: view.getUint16(start + 12, true), bits: view.getUint16(start + 14, true)};
      if (format.code === EXTENSIBLE) {
        if (size < 40) throw Error('En-tête WAV étendu tronqué');
        format.code = view.getUint16(start + 24, true);   // first two bytes of the sub-format GUID
      }
    } else if (id === 'data') {
      // A size of 0 or beyond the file (streamed or cut-off recordings) means "to the end".
      data = {start, size: size === 0 || start + size > bytes.length ? bytes.length - start : size};
    }
    offset = start + size + (size & 1);
  }
  if (!format || !data) throw Error('WAV sans format ou sans données');
  const {code, channels, sampleRate, bits, blockAlign} = format, width = bits / 8;
  const supported = (code === PCM && [8, 16, 24, 32].includes(bits)) || (code === FLOAT && [32, 64].includes(bits));
  if (!supported) throw Error(`Format WAV non pris en charge (code ${code}, ${bits} bits)`);
  if (channels < 1 || blockAlign !== channels * width) throw Error('En-tête WAV incohérent');
  const frames = Math.floor(data.size / blockAlign);
  if (frames < 1) throw Error('WAV sans échantillon');
  const out = Array.from({length: channels}, () => new Float32Array(frames));
  const read = code === FLOAT ? (bits === 32 ? at => view.getFloat32(at, true) : at => view.getFloat64(at, true))
    : bits === 8 ? at => (view.getUint8(at) - 128) / 128
    : bits === 16 ? at => view.getInt16(at, true) / 32768
    : bits === 24 ? at => ((view.getInt8(at + 2) << 16) | (view.getUint8(at + 1) << 8) | view.getUint8(at)) / 8388608
    : at => view.getInt32(at, true) / 2147483648;
  for (let i = 0, at = data.start; i < frames; i++) for (let c = 0; c < channels; c++, at += width) out[c][i] = read(at);
  return {sampleRate, numberOfChannels: channels, length: frames, bitsPerSample: bits, float: code === FLOAT, getChannelData: c => out[c]};
}

// Used by the tests and for round trips; `bits` 16 or 24 integer, or 32 float.
export function encodeWav(channels, sampleRate, bits = 16) {
  if (![16, 24, 32].includes(bits) || !channels.length || channels.some(c => c.length !== channels[0].length)) throw Error('Canaux ou format invalides');
  const frames = channels[0].length, width = bits / 8, size = frames * channels.length * width;
  const bytes = new Uint8Array(44 + size), view = new DataView(bytes.buffer);
  const put = (offset, text) => { for (let i = 0; i < 4; i++) view.setUint8(offset + i, text.charCodeAt(i)); };
  put(0, 'RIFF'); view.setUint32(4, 36 + size, true); put(8, 'WAVE'); put(12, 'fmt '); view.setUint32(16, 16, true);
  view.setUint16(20, bits === 32 ? FLOAT : PCM, true); view.setUint16(22, channels.length, true); view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channels.length * width, true); view.setUint16(32, channels.length * width, true); view.setUint16(34, bits, true);
  put(36, 'data'); view.setUint32(40, size, true);
  for (let i = 0, at = 44; i < frames; i++) for (const channel of channels) {
    const v = channel[i];
    if (bits === 32) view.setFloat32(at, v, true);
    else {
      const scale = bits === 16 ? 32768 : 8388608, value = Math.max(-scale, Math.min(scale - 1, Math.round(v * scale)));
      if (bits === 16) view.setInt16(at, value, true);
      else { view.setUint8(at, value & 255); view.setUint8(at + 1, (value >> 8) & 255); view.setInt8(at + 2, value >> 16); }
    }
    at += width;
  }
  return bytes;
}
