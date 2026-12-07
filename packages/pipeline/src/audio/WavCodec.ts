export interface StereoAudioBuffer {
  sampleRate: number;
  left: Float32Array;
  right: Float32Array;
}

/**
 * Encodes stereo `Float32Array` channels (`[-1, 1]`) into a standard 16-bit PCM RIFF/WAVE buffer.
 * Zero external FFmpeg binary or native addon dependencies.
 */
export function encodeWavStereo16(audio: StereoAudioBuffer): Uint8Array {
  const frameCount = Math.min(audio.left.length, audio.right.length);
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = audio.sampleRate * blockAlign;
  const dataBytes = frameCount * blockAlign;

  const buffer = new ArrayBuffer(44 + dataBytes);
  const u8 = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      u8[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true); // PCM chunk size
  view.setUint16(20, 1, true); // AudioFormat = 1 (PCM)
  view.setUint16(22, numChannels, true);
  view.setUint32(24, audio.sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true); // BitsPerSample
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let ptr = 44;
  for (let i = 0; i < frameCount; i += 1) {
    const l = Math.max(-1, Math.min(1, audio.left[i]!));
    const r = Math.max(-1, Math.min(1, audio.right[i]!));
    view.setInt16(ptr, l < 0 ? Math.round(l * 32768) : Math.round(l * 32767), true);
    view.setInt16(ptr + 2, r < 0 ? Math.round(r * 32768) : Math.round(r * 32767), true);
    ptr += 4;
  }

  return u8;
}

/**
 * Encodes mono `Float32Array` PCM (`[-1, 1]`) into a compact 16-bit PCM RIFF/WAVE buffer
 * (50% smaller than stereo for single-speaker voice takes; `decodeWavToStereo` upmixes seamlessly).
 */
export function encodeWavMono16(samples: Float32Array, sampleRate: number): Uint8Array {
  const frameCount = samples.length;
  const bytesPerSample = 2;
  const byteRate = sampleRate * bytesPerSample;
  const dataBytes = frameCount * bytesPerSample;

  const buffer = new ArrayBuffer(44 + dataBytes);
  const u8 = new Uint8Array(buffer);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i += 1) {
      u8[offset + i] = str.charCodeAt(i);
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // Mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataBytes, true);

  let ptr = 44;
  for (let i = 0; i < frameCount; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]!));
    view.setInt16(ptr, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
    ptr += 2;
  }

  return u8;
}

/**
 * Decodes a 16-bit PCM or 32-bit IEEE float RIFF/WAVE file (mono or stereo) into `StereoAudioBuffer`.
 */
export function decodeWavToStereo(u8: Uint8Array): StereoAudioBuffer {
  if (u8.byteLength < 44) {
    throw new Error("WAV buffer too short (< 44 bytes).");
  }
  const view = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const riff = String.fromCharCode(u8[0]!, u8[1]!, u8[2]!, u8[3]!);
  const wave = String.fromCharCode(u8[8]!, u8[9]!, u8[10]!, u8[11]!);
  if (riff !== "RIFF" || wave !== "WAVE") {
    throw new Error("Invalid RIFF/WAVE header.");
  }

  let audioFormat = 1;
  let numChannels = 1;
  let sampleRate = 48000;
  let bitsPerSample = 16;
  let dataOffset = -1;
  let dataSize = 0;

  let offset = 12;
  while (offset + 8 <= u8.byteLength) {
    const chunkId = String.fromCharCode(
      u8[offset]!,
      u8[offset + 1]!,
      u8[offset + 2]!,
      u8[offset + 3]!,
    );
    const chunkSize = view.getUint32(offset + 4, true);
    const bodyOffset = offset + 8;

    if (chunkId === "fmt ") {
      audioFormat = view.getUint16(bodyOffset, true);
      numChannels = view.getUint16(bodyOffset + 2, true);
      sampleRate = view.getUint32(bodyOffset + 4, true);
      bitsPerSample = view.getUint16(bodyOffset + 14, true);
    } else if (chunkId === "data") {
      dataOffset = bodyOffset;
      dataSize = Math.min(chunkSize, u8.byteLength - bodyOffset);
      break;
    }

    offset = bodyOffset + chunkSize + (chunkSize % 2);
  }

  if (dataOffset < 0) {
    throw new Error("Missing 'data' chunk in WAV buffer.");
  }

  const bytesPerSample = bitsPerSample / 8;
  const blockAlign = numChannels * bytesPerSample;
  const frameCount = Math.floor(dataSize / blockAlign);
  const left = new Float32Array(frameCount);
  const right = new Float32Array(frameCount);

  for (let i = 0; i < frameCount; i += 1) {
    const base = dataOffset + i * blockAlign;
    const readSample = (chOffset: number): number => {
      if (audioFormat === 3 && bitsPerSample === 32) {
        return view.getFloat32(base + chOffset, true);
      }
      if (bitsPerSample === 16) {
        return view.getInt16(base + chOffset, true) / 32768;
      }
      if (bitsPerSample === 24) {
        const b0 = u8[base + chOffset]!;
        const b1 = u8[base + chOffset + 1]!;
        const b2 = u8[base + chOffset + 2]!;
        const signed = ((b2 << 24) | (b1 << 16) | (b0 << 8)) >> 8;
        return signed / 8388608;
      }
      return (u8[base + chOffset]! - 128) / 128;
    };

    const l = readSample(0);
    const r = numChannels >= 2 ? readSample(bytesPerSample) : l;
    left[i] = l;
    right[i] = r;
  }

  return { sampleRate, left, right };
}
