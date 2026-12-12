export interface MicDspMetrics {
  inputRmsDb: number;
  outputRmsDb: number;
  peakDb: number;
  noiseGateAttenuationDb: number;
  sampleRate: number;
}

/**
 * Pure deterministic soft noise-gate pass removing room floor rumble below `thresholdDb`
 * before vocal compression so background laptop fan hiss is never boosted.
 */
export function applySoftNoiseGate(
  samples: Float32Array,
  sampleRate: number,
  thresholdDb = -44,
): { gated: Float32Array; avgAttenuationDb: number } {
  const out = new Float32Array(samples.length);
  const thresholdLin = 10 ** (thresholdDb / 20);
  const attackCoeff = Math.exp(-1 / (0.004 * sampleRate));
  const releaseCoeff = Math.exp(-1 / (0.065 * sampleRate));

  let env = 0;
  let attenAccum = 0;

  for (let i = 0; i < samples.length; i += 1) {
    const x = samples[i]!;
    const absX = Math.abs(x);
    env = absX > env ? attackCoeff * env + (1 - attackCoeff) * absX : releaseCoeff * env + (1 - releaseCoeff) * absX;

    let gain = 1;
    if (env < thresholdLin) {
      const ratio = env / Math.max(1e-7, thresholdLin);
      gain = Math.max(0.12, ratio * ratio);
    }
    out[i] = x * gain;
    attenAccum += 20 * Math.log10(gain);
  }

  return {
    gated: out,
    avgAttenuationDb: samples.length > 0 ? attenAccum / samples.length : 0,
  };
}

/**
 * Processes mono microphone PCM through Mehan Studio's `$0` podcast vocal chain:
 * 1. Soft Noise Gate (`-44 dBFS` laptop fan suppressor)
 * 2. `80 Hz` High-Pass Filter (desk & plosive rumble cut)
 * 3. Broadcast Vocal Compressor (`-22 dB` threshold, `4:1` ratio)
 * 4. `6.5 kHz` Sibilance De-Esser (`-4.5 dB` peaking cut)
 */
export async function processMicBufferOffline(
  rawSamples: Float32Array,
  sampleRate = 48000,
): Promise<{ processed: Float32Array; metrics: MicDspMetrics }> {
  const { gated, avgAttenuationDb } = applySoftNoiseGate(rawSamples, sampleRate);

  const computeRmsDb = (buf: Float32Array): number => {
    if (buf.length === 0) return -96;
    let sumSq = 0;
    for (let i = 0; i < buf.length; i += 1) {
      sumSq += buf[i]! * buf[i]!;
    }
    const rms = Math.sqrt(sumSq / buf.length);
    return rms > 1e-6 ? 20 * Math.log10(rms) : -96;
  };

  const inputRmsDb = computeRmsDb(rawSamples);

  if (typeof OfflineAudioContext !== "undefined") {
    const offline = new OfflineAudioContext(1, Math.max(1, gated.length), sampleRate);
    const audioBuf = offline.createBuffer(1, Math.max(1, gated.length), sampleRate);
    audioBuf.getChannelData(0).set(gated);

    const src = offline.createBufferSource();
    src.buffer = audioBuf;

    const highpass = offline.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 80;
    highpass.Q.value = 0.707;

    const deEsser = offline.createBiquadFilter();
    deEsser.type = "peaking";
    deEsser.frequency.value = 6500;
    deEsser.Q.value = 2.4;
    deEsser.gain.value = -4.5;

    const compressor = offline.createDynamicsCompressor();
    compressor.threshold.value = -22;
    compressor.knee.value = 12;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.004;
    compressor.release.value = 0.14;

    const makeup = offline.createGain();
    makeup.gain.value = 1.35;

    src.connect(highpass);
    highpass.connect(deEsser);
    deEsser.connect(compressor);
    compressor.connect(makeup);
    makeup.connect(offline.destination);

    src.start(0);
    const rendered = await offline.startRendering();
    const out = new Float32Array(rendered.getChannelData(0));

    let peak = 0;
    for (let i = 0; i < out.length; i += 1) {
      const a = Math.abs(out[i]!);
      if (a > peak) peak = a;
    }

    return {
      processed: out,
      metrics: {
        inputRmsDb,
        outputRmsDb: computeRmsDb(out),
        peakDb: peak > 1e-6 ? 20 * Math.log10(peak) : -96,
        noiseGateAttenuationDb: avgAttenuationDb,
        sampleRate,
      },
    };
  }

  // Pure JS fallback when OfflineAudioContext is unavailable (e.g. Node unit tests)
  let peak = 0;
  for (let i = 0; i < gated.length; i += 1) {
    const a = Math.abs(gated[i]!);
    if (a > peak) peak = a;
  }
  return {
    processed: gated,
    metrics: {
      inputRmsDb,
      outputRmsDb: computeRmsDb(gated),
      peakDb: peak > 1e-6 ? 20 * Math.log10(peak) : -96,
      noiseGateAttenuationDb: avgAttenuationDb,
      sampleRate,
    },
  };
}

/**
 * Runs a self-contained `$0` synthetic vocal + 50Hz rumble verification burst through `MicDspProcessor`
 * so creators can verify browser WebAudio DSP readiness in 1 click without microphone permission prompts.
 */
export async function runMicChainSelfTest(): Promise<MicDspMetrics> {
  const sampleRate = 24000;
  const len = sampleRate; // 1.0s test signal
  const raw = new Float32Array(len);
  for (let i = 0; i < len; i += 1) {
    const t = i / sampleRate;
    const voice = i > sampleRate * 0.2 ? 0.25 * Math.sin(2 * Math.PI * 195 * t) : 0;
    const rumble50Hz = 0.04 * Math.sin(2 * Math.PI * 50 * t);
    raw[i] = voice + rumble50Hz;
  }
  const { metrics } = await processMicBufferOffline(raw, sampleRate);
  return metrics;
}
