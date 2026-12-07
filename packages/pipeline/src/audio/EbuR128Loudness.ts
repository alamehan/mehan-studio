import type { StereoAudioBuffer } from "./WavCodec.js";

export interface BiquadCoeffs {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

export interface EbuR128Report {
  integratedLufs: number;
  truePeakDbtp: number;
  maxSamplePeakDbfs: number;
}

function computeKWeightingCoeffs(sampleRate: number): [BiquadCoeffs, BiquadCoeffs] {
  if (sampleRate === 48000) {
    // Exact ITU-R BS.1770-4 reference coefficients at 48 kHz
    return [
      {
        b0: 1.53512485958697,
        b1: -2.69169618940638,
        b2: 1.19839281085285,
        a1: -1.69065929318241,
        a2: 0.73248077421585,
      },
      {
        b0: 1.0,
        b1: -2.0,
        b2: 1.0,
        a1: -1.99004745483398,
        a2: 0.99007225036621,
      },
    ];
  }

  // Analytical bilinear transform (Brecht De Man / ITU-R BS.1770) for arbitrary sample rates
  const f0Shelf = 1681.974450955533;
  const gShelfDb = 3.999843853973347;
  const qShelf = 0.7071752369554196;
  const K1 = Math.tan((Math.PI * f0Shelf) / sampleRate);
  const Vh = Math.pow(10, gShelfDb / 20);
  const Vb = Math.pow(Vh, 0.4996667741545416);
  const a0_1 = 1 + K1 / qShelf + K1 * K1;
  const stage1: BiquadCoeffs = {
    b0: (Vh + (Vb * K1) / qShelf + K1 * K1) / a0_1,
    b1: (2 * (K1 * K1 - Vh)) / a0_1,
    b2: (Vh - (Vb * K1) / qShelf + K1 * K1) / a0_1,
    a1: (2 * (K1 * K1 - 1)) / a0_1,
    a2: (1 - K1 / qShelf + K1 * K1) / a0_1,
  };

  const f0Hp = 38.13547087602444;
  const qHp = 0.5003270373238773;
  const K2 = Math.tan((Math.PI * f0Hp) / sampleRate);
  const a0_2 = 1 + K2 / qHp + K2 * K2;
  const stage2: BiquadCoeffs = {
    b0: 1 / a0_2,
    b1: -2 / a0_2,
    b2: 1 / a0_2,
    a1: (2 * (K2 * K2 - 1)) / a0_2,
    a2: (1 - K2 / qHp + K2 * K2) / a0_2,
  };

  return [stage1, stage2];
}

export function applyBiquadFilter(input: Float32Array, c: BiquadCoeffs): Float32Array {
  const out = new Float32Array(input.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < input.length; i += 1) {
    const x0 = input[i]!;
    const y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/**
 * Computes 4x Catmull-Rom / Hermite inter-sample True Peak (`dBTP`) and sample peak (`dBFS`).
 */
export function measurePeaks(left: Float32Array, right: Float32Array): {
  truePeakDbtp: number;
  maxSamplePeakDbfs: number;
} {
  let maxSample = 1e-12;
  let maxTruePeak = 1e-12;

  const scanChannel = (ch: Float32Array) => {
    const len = ch.length;
    for (let i = 0; i < len; i += 1) {
      const absS = Math.abs(ch[i]!);
      if (absS > maxSample) maxSample = absS;
      if (absS > maxTruePeak) maxTruePeak = absS;
    }
    // 4x fractional inter-sample cubic Hermite interpolation at t = 0.25, 0.50, 0.75
    for (let i = 1; i < len - 2; i += 1) {
      const ym1 = ch[i - 1]!;
      const y0 = ch[i]!;
      const y1 = ch[i + 1]!;
      const y2 = ch[i + 2]!;
      // Only interpolate near local high-amplitude regions to stay <3ms on 60s buffers
      if (Math.abs(y0) < maxTruePeak * 0.65 && Math.abs(y1) < maxTruePeak * 0.65) continue;

      const c0 = y0;
      const c1 = 0.5 * (y1 - ym1);
      const c2 = ym1 - 2.5 * y0 + 2 * y1 - 0.5 * y2;
      const c3 = 0.5 * (y2 - ym1) + 1.5 * (y0 - y1);

      for (const t of [0.25, 0.5, 0.75]) {
        const val = Math.abs(((c3 * t + c2) * t + c1) * t + c0);
        if (val > maxTruePeak) maxTruePeak = val;
      }
    }
  };

  scanChannel(left);
  scanChannel(right);

  return {
    truePeakDbtp: Number((20 * Math.log10(maxTruePeak)).toFixed(3)),
    maxSamplePeakDbfs: Number((20 * Math.log10(maxSample)).toFixed(3)),
  };
}

/**
 * Measures integrated loudness (`LUFS`) and True Peak (`dBTP`) per ITU-R BS.1770-4 / EBU R128.
 */
export function measureEbuR128(audio: StereoAudioBuffer): EbuR128Report {
  const frameCount = Math.min(audio.left.length, audio.right.length);
  const peaks = measurePeaks(audio.left, audio.right);
  if (frameCount === 0) {
    return { integratedLufs: -70, ...peaks };
  }

  const [stage1, stage2] = computeKWeightingCoeffs(audio.sampleRate);
  const kwL = applyBiquadFilter(applyBiquadFilter(audio.left, stage1), stage2);
  const kwR = applyBiquadFilter(applyBiquadFilter(audio.right, stage1), stage2);

  const blockSamples = Math.max(1, Math.round(audio.sampleRate * 0.4)); // 400ms gating block
  const hopSamples = Math.max(1, Math.round(audio.sampleRate * 0.1)); // 100ms step (75% overlap)

  const blockPowers: number[] = [];
  if (frameCount < blockSamples) {
    let sumSq = 0;
    for (let i = 0; i < frameCount; i += 1) {
      sumSq += kwL[i]! * kwL[i]! + kwR[i]! * kwR[i]!;
    }
    blockPowers.push(sumSq / frameCount);
  } else {
    for (let start = 0; start + blockSamples <= frameCount; start += hopSamples) {
      let sumL = 0;
      let sumR = 0;
      const end = start + blockSamples;
      for (let i = start; i < end; i += 1) {
        sumL += kwL[i]! * kwL[i]!;
        sumR += kwR[i]! * kwR[i]!;
      }
      blockPowers.push(sumL / blockSamples + sumR / blockSamples);
    }
  }

  // Absolute threshold gate at -70.0 LKFS: l_j = -0.691 + 10 * log10(power) > -70
  const absThresholdPower = Math.pow(10, (-70.0 + 0.691) / 10);
  const absGated = blockPowers.filter((p) => p > absThresholdPower);
  if (absGated.length === 0) {
    return { integratedLufs: -70, ...peaks };
  }

  const meanAbsPower = absGated.reduce((acc, v) => acc + v, 0) / absGated.length;
  const gammaA = -0.691 + 10 * Math.log10(meanAbsPower);

  // Relative threshold gate at Gamma_a - 10.0 LU
  const relThresholdPower = Math.pow(10, (gammaA - 10.0 + 0.691) / 10);
  const relGated = absGated.filter((p) => p > relThresholdPower);
  const finalMeanPower =
    relGated.length > 0
      ? relGated.reduce((acc, v) => acc + v, 0) / relGated.length
      : meanAbsPower;

  const integratedLufs = Number((-0.691 + 10 * Math.log10(finalMeanPower)).toFixed(3));
  return { integratedLufs, ...peaks };
}

function applySoftLookaheadLimiterInPlace(
  left: Float32Array,
  right: Float32Array,
  sampleRate: number,
  ceilingLinear: number,
): void {
  const len = Math.min(left.length, right.length);
  const releaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.045)); // 45ms smooth release
  let envGain = 1.0;

  // 1.5ms lookahead window prevents inter-sample overshoot clicks
  const lookahead = Math.max(1, Math.round(sampleRate * 0.0015));

  for (let i = 0; i < len; i += 1) {
    let windowPeak = 0;
    const wEnd = Math.min(len, i + lookahead);
    for (let k = i; k < wEnd; k += 1) {
      const p = Math.max(Math.abs(left[k]!), Math.abs(right[k]!));
      if (p > windowPeak) windowPeak = p;
    }

    const neededGain = windowPeak > ceilingLinear ? ceilingLinear / windowPeak : 1.0;
    if (neededGain < envGain) {
      envGain = neededGain; // Instant lookahead catch
    } else {
      envGain = releaseCoeff * envGain + (1 - releaseCoeff) * 1.0;
    }

    left[i] = left[i]! * envGain;
    right[i] = right[i]! * envGain;
  }
}

/**
 * Normalizes stereo audio to `targetLufs` (`-14.0 LUFS` default) while guaranteeing True Peak `<= ceilingDbtp` (`-1.0 dBTP`).
 */
export function normalizeToEbuR128(
  audio: StereoAudioBuffer,
  targetLufs = -14.0,
  ceilingDbtp = -1.0,
): { audio: StereoAudioBuffer; report: EbuR128Report } {
  const left = new Float32Array(audio.left);
  const right = new Float32Array(audio.right);
  // Margin of -0.18 dB below ceilingDbtp accounts for 4x inter-sample spline overshoot
  const ceilingLinear = Math.pow(10, (ceilingDbtp - 0.18) / 20);

  for (let pass = 0; pass < 3; pass += 1) {
    const current = measureEbuR128({ sampleRate: audio.sampleRate, left, right });
    if (current.integratedLufs <= -68) break;

    const deltaLu = targetLufs - current.integratedLufs;
    if (Math.abs(deltaLu) <= 0.08 && current.truePeakDbtp <= ceilingDbtp) {
      return { audio: { sampleRate: audio.sampleRate, left, right }, report: current };
    }

    const linearGain = Math.pow(10, deltaLu / 20);
    for (let i = 0; i < left.length; i += 1) {
      left[i] = left[i]! * linearGain;
      right[i] = right[i]! * linearGain;
    }
    applySoftLookaheadLimiterInPlace(left, right, audio.sampleRate, ceilingLinear);
  }

  // Final strict safety trim if inter-sample true peak still slightly exceeds ceilingDbtp
  let finalReport = measureEbuR128({ sampleRate: audio.sampleRate, left, right });
  if (finalReport.truePeakDbtp > ceilingDbtp) {
    const trim = Math.pow(10, (ceilingDbtp - finalReport.truePeakDbtp - 0.05) / 20);
    for (let i = 0; i < left.length; i += 1) {
      left[i] = left[i]! * trim;
      right[i] = right[i]! * trim;
    }
    finalReport = measureEbuR128({ sampleRate: audio.sampleRate, left, right });
  }

  return {
    audio: { sampleRate: audio.sampleRate, left, right },
    report: finalReport,
  };
}
