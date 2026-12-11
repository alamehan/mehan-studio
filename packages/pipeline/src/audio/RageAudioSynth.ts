import type { StereoAudioBuffer } from "./WavCodec.js";

function detNoise(seed: number, index: number): number {
  let h = (seed ^ Math.imul(index, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1.0;
}

export type StemLayerKind = "bed" | "pulse" | "climax";

interface PackMusicSpec {
  bpm: number;
  rootHz: number;
  minor: boolean;
  style: "cello_piano" | "tactical_sub" | "nylon_woodwind" | "mallet_glass";
  /** 4-bar root frequency multipliers (`i -> VI -> III -> VII` or `I -> vi -> IV -> V`) */
  progression: readonly [number, number, number, number];
}

const PACK_SPECS: Record<string, PackMusicSpec> = {
  "acoustic-tension-01": {
    bpm: 92,
    rootHz: 110.0, // A2 cello + felt prepared piano
    minor: true,
    style: "cello_piano",
    progression: [1.0, 0.793701, 1.189207, 0.890899], // Am -> F -> C -> G
  },
  "kinetic-pulse-01": {
    bpm: 120,
    rootHz: 82.41, // E2 warm analog sub + damped marimba drive
    minor: true,
    style: "tactical_sub",
    progression: [1.0, 0.793701, 0.890899, 1.122462], // Em -> C -> D -> F#dim/Bm
  },
  "storybook-warm-01": {
    bpm: 88,
    rootHz: 130.81, // C3 nylon acoustic pluck + warm woodwind
    minor: false,
    style: "nylon_woodwind",
    progression: [1.0, 0.840896, 0.66742, 0.749154], // C -> Am -> F -> G
  },
  "whitebox-telemetry-01": {
    bpm: 108,
    rootHz: 98.0, // G2 glass Rhodes pad + precision mallet grid
    minor: false,
    style: "mallet_glass",
    progression: [1.0, 0.840896, 0.66742, 0.749154], // G -> Em -> C -> D
  },
};

// Precomputed 2048-point band-limited acoustic bowed-string & woodwind wavetables
const TABLE_SIZE = 2048;
const BOWED_CELLO_TABLE = (() => {
  const tbl = new Float32Array(TABLE_SIZE);
  // 16 harmonics with natural wooden body formant peak around H2..H4 and warm 1/k^1.45 roll-off
  const bodyFormant = [0, 1.0, 0.78, 0.62, 0.44, 0.25, 0.16, 0.11, 0.075, 0.05, 0.035, 0.024, 0.016, 0.011, 0.007, 0.005, 0.003];
  for (let i = 0; i < TABLE_SIZE; i += 1) {
    const theta = (2 * Math.PI * i) / TABLE_SIZE;
    let s = 0;
    for (let h = 1; h <= 16; h += 1) {
      s += Math.sin(theta * h + (h % 2 === 0 ? 0.2 : 0)) * (bodyFormant[h] ?? 0.002);
    }
    tbl[i] = Math.tanh(s * 0.72);
  }
  return tbl;
})();

const WOODWIND_TABLE = (() => {
  const tbl = new Float32Array(TABLE_SIZE);
  // Warm clarinet/flute odd-harmonic dominant spectrum
  const amps = [0, 1.0, 0.2, 0.44, 0.09, 0.18, 0.04, 0.07, 0.02];
  for (let i = 0; i < TABLE_SIZE; i += 1) {
    const theta = (2 * Math.PI * i) / TABLE_SIZE;
    let s = 0;
    for (let h = 1; h <= 8; h += 1) {
      s += Math.sin(theta * h) * (amps[h] ?? 0);
    }
    tbl[i] = s * 0.66;
  }
  return tbl;
})();

function sampleWavetable(table: Float32Array, cycles: number): number {
  const wrapped = cycles - Math.floor(cycles);
  const pos = wrapped * TABLE_SIZE;
  const idx0 = pos | 0;
  const idx1 = (idx0 + 1) & (TABLE_SIZE - 1);
  const frac = pos - idx0;
  return table[idx0]! + (table[idx1]! - table[idx0]!) * frac;
}

/**
 * Intimate documentary felt-piano note with soft hammer attack & natural partial-dependent string damping.
 */
function feltPianoVoice(localSec: number, freqHz: number, seed: number, sampleIdx: number): number {
  if (localSec < 0) return 0;
  const attack = 1 - Math.exp(-localSec * 140);
  const hammer =
    detNoise(seed, sampleIdx) * Math.exp(-localSec * 95) * 0.045 +
    Math.sin(2 * Math.PI * freqHz * 3.5 * localSec) * Math.exp(-localSec * 65) * 0.05;
  // Slightly stretched piano string partials (`B = 0.00032`) where upper overtones decay much faster
  const p1 = Math.sin(2 * Math.PI * freqHz * localSec) * Math.exp(-localSec * 2.1);
  const p2 = Math.sin(2 * Math.PI * freqHz * 2.0006 * localSec) * Math.exp(-localSec * 3.6) * 0.42;
  const p3 = Math.sin(2 * Math.PI * freqHz * 3.0018 * localSec) * Math.exp(-localSec * 5.4) * 0.16;
  const p4 = Math.sin(2 * Math.PI * freqHz * 4.004 * localSec) * Math.exp(-localSec * 7.8) * 0.06;
  return attack * (p1 + p2 + p3 + p4 + hammer);
}

/**
 * Acoustic nylon guitar / concert harp pluck with fast upper-harmonic damping and warm body resonance.
 */
function nylonPluckVoice(localSec: number, freqHz: number): number {
  if (localSec < 0) return 0;
  const attack = 1 - Math.exp(-localSec * 220);
  const h1 = Math.sin(2 * Math.PI * freqHz * localSec) * Math.exp(-localSec * 2.8);
  const h2 = Math.sin(2 * Math.PI * freqHz * 2 * localSec + 0.3) * Math.exp(-localSec * 4.8) * 0.48;
  const h3 = Math.sin(2 * Math.PI * freqHz * 3 * localSec) * Math.exp(-localSec * 7.5) * 0.22;
  const h4 = Math.sin(2 * Math.PI * freqHz * 4 * localSec) * Math.exp(-localSec * 11.0) * 0.09;
  return attack * (h1 + h2 + h3 + h4);
}

/**
 * Warm rosewood marimba / telemetry mallet voice (inharmonic `1 : 3.98` bar overtone!).
 */
function malletVoice(localSec: number, freqHz: number): number {
  if (localSec < 0) return 0;
  const attack = 1 - Math.exp(-localSec * 320);
  const fundamental = Math.sin(2 * Math.PI * freqHz * localSec) * Math.exp(-localSec * 6.2);
  const barOvertone = Math.sin(2 * Math.PI * freqHz * 3.98 * localSec) * Math.exp(-localSec * 22.0) * 0.24;
  return attack * (fundamental + barOvertone);
}

/**
 * Generates deterministic `$0` copyright-proof stereo acoustic & cinematic stem layers (`bed`, `pulse`, `climax`)
 * using 16-harmonic bowed-cello/woodwind wavetables, felt-piano/nylon-pluck/marimba acoustic models,
 * 4-bar chord progressions, and warm 1-pole resonant low-pass body filtering.
 */
export function synthesizeStemLayer(options: {
  stemPackId: string;
  layer: StemLayerKind;
  durationSec: number;
  seed: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const totalFrames = Math.max(1, Math.ceil(options.durationSec * sampleRate));
  const left = new Float32Array(totalFrames);
  const right = new Float32Array(totalFrames);

  const spec = PACK_SPECS[options.stemPackId] ?? PACK_SPECS["acoustic-tension-01"]!;
  const beatDurSec = 60 / spec.bpm;
  const thirdRatio = spec.minor ? 1.189207 : 1.259921;
  const fifthRatio = 1.498307;
  const seventhRatio = spec.minor ? 1.781797 : 1.887749;

  // Phase accumulators so 4-bar chord transitions glide without phase-jump clicks!
  let phaseRootL = 0;
  let phaseRootR = 0.17;
  let phaseThirdL = 0.31;
  let phaseThirdR = 0.64;
  let phaseFifthL = 0.52;
  let phaseFifthR = 0.11;
  let lpL = 0;
  let lpR = 0;
  let smoothedRootHz = spec.rootHz;

  const arpeggioRatios = [1.0, fifthRatio, 2.0, thirdRatio * 2, fifthRatio * 2, seventhRatio, 2.0, fifthRatio];

  for (let i = 0; i < totalFrames; i += 1) {
    const t = i / sampleRate;
    const dt = 1 / sampleRate;
    const beatPos = t / beatDurSec;
    const barIdx = Math.floor(beatPos / 4) % 4;
    const targetRoot = spec.rootHz * spec.progression[barIdx]!;
    // Smooth 35ms portamento/crossfade on chord root changes
    smoothedRootHz += (targetRoot - smoothedRootHz) * Math.min(1, dt * 32);

    if (options.layer === "bed") {
      // Expressive bow/breath vibrato (~5.1 Hz, ±0.25%)
      const vib = 1 + Math.sin(2 * Math.PI * 5.1 * t) * 0.0024;
      const swell = 0.72 + 0.28 * Math.sin(2 * Math.PI * 0.18 * t - 0.6);

      phaseRootL += smoothedRootHz * vib * 0.9985 * dt;
      phaseRootR += smoothedRootHz * vib * 1.0015 * dt;
      phaseThirdL += smoothedRootHz * thirdRatio * 1.002 * dt;
      phaseThirdR += smoothedRootHz * thirdRatio * 0.998 * dt;
      phaseFifthL += smoothedRootHz * fifthRatio * 0.999 * dt;
      phaseFifthR += smoothedRootHz * fifthRatio * 1.0025 * dt;

      const tbl =
        spec.style === "nylon_woodwind" || spec.style === "mallet_glass"
          ? WOODWIND_TABLE
          : BOWED_CELLO_TABLE;

      const rawL =
        (sampleWavetable(tbl, phaseRootL) * 0.54 +
          sampleWavetable(tbl, phaseThirdL) * 0.27 +
          sampleWavetable(tbl, phaseFifthL) * 0.22) *
        0.24 *
        swell;
      const rawR =
        (sampleWavetable(tbl, phaseRootR) * 0.54 +
          sampleWavetable(tbl, phaseThirdR) * 0.27 +
          sampleWavetable(tbl, phaseFifthR) * 0.22) *
        0.24 *
        swell;

      // Warm wooden body low-pass filter (`fc ~ 780..1150 Hz`) eliminating any digital buzz
      const cutoffHz = 760 + swell * 340;
      const alpha = Math.min(0.45, (2 * Math.PI * cutoffHz) / sampleRate);
      lpL += alpha * (rawL - lpL);
      lpR += alpha * (rawR - lpR);
      left[i] = lpL;
      right[i] = lpR;
    } else if (options.layer === "pulse") {
      // Arpeggiated acoustic felt-piano / nylon-guitar / rosewood-marimba eighth-note pattern
      const eighthIdx = Math.floor(beatPos * 2);
      const eighthDurSec = beatDurSec * 0.5;
      const localSec = t - eighthIdx * eighthDurSec;
      const noteRatio = arpeggioRatios[eighthIdx % arpeggioRatios.length]!;
      const noteFreq = smoothedRootHz * 2.0 * noteRatio;

      // Overlap previous eighth-note tail so acoustic strings ring naturally into the next note!
      const prevIdx = Math.max(0, eighthIdx - 1);
      const prevLocalSec = t - prevIdx * eighthDurSec;
      const prevFreq = smoothedRootHz * 2.0 * arpeggioRatios[prevIdx % arpeggioRatios.length]!;

      let curNote = 0;
      let prevNote = 0;
      if (spec.style === "cello_piano") {
        curNote = feltPianoVoice(localSec, noteFreq, options.seed, i);
        prevNote = eighthIdx > 0 ? feltPianoVoice(prevLocalSec, prevFreq, options.seed, i) : 0;
      } else if (spec.style === "nylon_woodwind") {
        curNote = nylonPluckVoice(localSec, noteFreq);
        prevNote = eighthIdx > 0 ? nylonPluckVoice(prevLocalSec, prevFreq) : 0;
      } else {
        curNote = malletVoice(localSec, noteFreq);
        prevNote = eighthIdx > 0 ? malletVoice(prevLocalSec, prevFreq) : 0;
      }

      // Soft warm acoustic bass heartbeat on downbeats (beats 0 and 2 of bar)
      const twoBeatDur = beatDurSec * 2;
      const beatLocalSec = t - Math.floor(t / twoBeatDur) * twoBeatDur;
      const warmSub =
        Math.sin(2 * Math.PI * (smoothedRootHz * 0.5 + 26 * Math.exp(-beatLocalSec * 18)) * beatLocalSec) *
        Math.exp(-beatLocalSec * 5.2) *
        0.11;

      const pan = ((eighthIdx % 4) - 1.5) * 0.14;
      const plucked = (curNote + prevNote * 0.72) * 0.17;
      left[i] = plucked * (1 - pan) + warmSub;
      right[i] = plucked * (1 + pan) + warmSub;
    } else {
      // Climax layer: soaring warm upper-register ensemble strings + deep sub octave foundation
      const vib = 1 + Math.sin(2 * Math.PI * 5.6 * t + 0.8) * 0.003;
      phaseRootL += smoothedRootHz * 0.5 * dt;
      phaseThirdL += smoothedRootHz * 2.0 * thirdRatio * vib * 0.998 * dt;
      phaseThirdR += smoothedRootHz * 2.0 * thirdRatio * vib * 1.002 * dt;
      phaseFifthL += smoothedRootHz * 2.0 * fifthRatio * vib * dt;

      const subOct = Math.sin(2 * Math.PI * phaseRootL) * 0.14;
      const highStrL =
        (sampleWavetable(BOWED_CELLO_TABLE, phaseThirdL) * 0.6 +
          sampleWavetable(BOWED_CELLO_TABLE, phaseFifthL) * 0.4) *
        0.15;
      const highStrR =
        (sampleWavetable(BOWED_CELLO_TABLE, phaseThirdR) * 0.6 +
          sampleWavetable(BOWED_CELLO_TABLE, phaseFifthL * 1.001) * 0.4) *
        0.15;

      const alpha = Math.min(0.5, (2 * Math.PI * 1450) / sampleRate);
      lpL += alpha * (subOct + highStrL - lpL);
      lpR += alpha * (subOct + highStrR - lpR);
      left[i] = lpL;
      right[i] = lpR;
    }
  }

  return { sampleRate, left, right };
}

/**
 * Synthesizes physical/modal Foley, Doppler transition whooshes, multi-shard glass shatters,
 * stochastic liquid effervescence, and sub-drops (`$0`, `CC0`-clean) with constant-power stereo panning.
 */
export function synthesizeSfxCue(options: {
  sfxId: string;
  seed: number;
  pan?: number;
  sampleRate?: number;
}): StereoAudioBuffer {
  const sampleRate = options.sampleRate ?? 48000;
  const pan = Math.max(-1, Math.min(1, options.pan ?? 0));
  const angle = ((pan + 1) * Math.PI) / 4;
  const gainL = Math.cos(angle);
  const gainR = Math.sin(angle);

  let durationSec = 0.52;
  if (options.sfxId === "acid-fizz") durationSec = 1.25;
  else if (options.sfxId === "footstep-wood") durationSec = 0.24;
  else if (options.sfxId === "sub-drop") durationSec = 0.95;
  else if (options.sfxId === "glass-shatter") durationSec = 0.88;
  else if (options.sfxId === "whoosh-fast") durationSec = 0.44;

  const frames = Math.ceil(durationSec * sampleRate);
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);

  // Pre-seed discrete micro-bubble / glass-shard impact schedules for realistic physical Foley
  const microEvents: Array<{ onsetSec: number; freqHz: number; amp: number }> = [];
  if (options.sfxId === "acid-fizz") {
    for (let b = 0; b < 34; b += 1) {
      const u1 = (detNoise(options.seed + 101, b * 3) + 1) * 0.5;
      const u2 = (detNoise(options.seed + 107, b * 3 + 1) + 1) * 0.5;
      microEvents.push({
        onsetSec: 0.03 + u1 * (durationSec - 0.14),
        freqHz: 950 + u2 * 2650,
        amp: 0.08 + u2 * 0.11,
      });
    }
  } else if (options.sfxId === "glass-shatter") {
    for (let s = 0; s < 18; s += 1) {
      const u1 = (detNoise(options.seed + 211, s * 2) + 1) * 0.5;
      const u2 = (detNoise(options.seed + 223, s * 2 + 1) + 1) * 0.5;
      microEvents.push({
        onsetSec: 0.015 + u1 * u1 * 0.52,
        freqHz: 2100 + u2 * 4800,
        amp: (1 - u1 * 0.65) * 0.16,
      });
    }
  }

  let bpLow = 0;
  let bpBand = 0;
  let sweepPhase = 0;

  for (let i = 0; i < frames; i += 1) {
    const t = i / sampleRate;
    const dt = 1 / sampleRate;
    let mono = 0;
    let stereoMotion = 0;

    switch (options.sfxId) {
      case "glass-clink": {
        // Inharmonic borosilicate glass cylinder modes + 2.5ms wooden contact tap
        const tap = detNoise(options.seed + 5, i) * Math.exp(-t * 420) * 0.22;
        const m1 = Math.sin(2 * Math.PI * 2240 * t) * Math.exp(-t * 14);
        const m2 = Math.sin(2 * Math.PI * 3685 * t) * Math.exp(-t * 21) * 0.58;
        const m3 = Math.sin(2 * Math.PI * 5410 * t) * Math.exp(-t * 32) * 0.31;
        const m4 = Math.sin(2 * Math.PI * 7290 * t) * Math.exp(-t * 46) * 0.14;
        mono = tap + (m1 + m2 + m3 + m4) * 0.34;
        break;
      }
      case "acid-fizz": {
        // Warm liquid effervescence: discrete upward-chirping bubble pops + gentle resonant foam bed
        const n = detNoise(options.seed + 3, i);
        const f = 2 * Math.sin((Math.PI * 1850) / sampleRate);
        bpLow += f * bpBand;
        const high = n - bpLow - 0.45 * bpBand;
        bpBand += f * high;
        const env = Math.sin(Math.min(1, t / durationSec) * Math.PI);
        let bubbles = 0;
        for (let b = 0; b < microEvents.length; b += 1) {
          const ev = microEvents[b]!;
          const dtEv = t - ev.onsetSec;
          if (dtEv >= 0 && dtEv < 0.028) {
            // Real Minnaert bubble pop chirps upward in pitch right as it bursts!
            const chirpHz = ev.freqHz * (1 + dtEv * 22);
            bubbles += Math.sin(2 * Math.PI * chirpHz * dtEv) * Math.exp(-dtEv * 155) * ev.amp;
          }
        }
        mono = bpBand * env * 0.12 + bubbles * env;
        break;
      }
      case "glass-shatter": {
        const crack = detNoise(options.seed + 11, i) * Math.exp(-t * 38) * 0.45;
        let shards = 0;
        for (let s = 0; s < microEvents.length; s += 1) {
          const ev = microEvents[s]!;
          const dtEv = t - ev.onsetSec;
          if (dtEv >= 0 && dtEv < 0.24) {
            shards +=
              (Math.sin(2 * Math.PI * ev.freqHz * dtEv) +
                0.5 * Math.sin(2 * Math.PI * ev.freqHz * 1.62 * dtEv)) *
              Math.exp(-dtEv * 24) *
              ev.amp;
          }
        }
        mono = crack + shards;
        break;
      }
      case "sub-drop":
      case "impact-heavy": {
        // Phase-integrated exponential sub-bass pitch drop (96 Hz -> 33 Hz) + warm felt body thud
        const instFreq = 33 + 65 * Math.exp(-t * 5.2);
        sweepPhase += instFreq * dt;
        const sub = Math.sin(2 * Math.PI * sweepPhase) * Math.exp(-t * 2.8) * 0.58;
        const thud = Math.sin(2 * Math.PI * 142 * t) * Math.exp(-t * 28) * 0.24;
        const transient = detNoise(options.seed + 19, i) * Math.exp(-t * 75) * 0.14;
        mono = Math.tanh((sub + thud + transient) * 1.15);
        break;
      }
      case "whoosh-fast": {
        // State-variable resonant bandpass Doppler air whoosh (`220 Hz -> 1680 Hz -> 260 Hz`)
        const u = t / durationSec;
        const bell = Math.sin(u * Math.PI);
        const cutoff = 220 + Math.pow(bell, 1.5) * 1460;
        const f = Math.min(0.75, 2 * Math.sin((Math.PI * cutoff) / sampleRate));
        const n = detNoise(options.seed + 29, i);
        bpLow += f * bpBand;
        const high = n - bpLow - 0.55 * bpBand;
        bpBand += f * high;
        mono = (bpBand * 0.68 + bpLow * 0.22) * Math.pow(bell, 1.15) * 0.62;
        stereoMotion = (u - 0.5) * 0.45;
        break;
      }
      case "tire-screech": {
        const slipHz = 960 - t * 140 + Math.sin(2 * Math.PI * 26 * t) * 24;
        sweepPhase += slipHz * dt;
        const squeal =
          Math.sin(2 * Math.PI * sweepPhase) * 0.22 +
          Math.sin(4 * Math.PI * sweepPhase + 0.4) * 0.11;
        const road = detNoise(options.seed + 41, i) * 0.11;
        const env = (1 - Math.exp(-t * 35)) * Math.exp(-t * 2.2);
        mono = (squeal + road) * env;
        break;
      }
      case "steam-chug": {
        // Rhythmic 2-beat pressurized steam locomotive exhaust puff + cast-iron piston thump
        const pulse = Math.pow(Math.max(0, Math.sin(Math.PI * (t * 4.2))), 2.2);
        const n = detNoise(options.seed + 53, i);
        const cutoff = 520 + pulse * 1450;
        const f = Math.min(0.72, 2 * Math.sin((Math.PI * cutoff) / sampleRate));
        bpLow += f * bpBand;
        const hi = n - bpLow - 0.65 * bpBand;
        bpBand += f * hi;
        const chugThump = Math.sin(2 * Math.PI * 74 * t) * Math.exp(-((t * 4.2) % 1) * 14) * 0.28;
        const env = (1 - Math.exp(-t * 28)) * Math.exp(-t * 1.45);
        mono = (bpBand * 0.56 * (0.35 + pulse * 0.85) + chugThump) * env;
        break;
      }
      case "wheel-screech": {
        // Steel-on-steel rail flange slip squeal (1780 Hz + 2640 Hz FM jitter + metallic grind)
        const flangeHz = 1780 + Math.sin(2 * Math.PI * 34 * t) * 58 - t * 210;
        sweepPhase += flangeHz * dt;
        const metallic =
          Math.sin(2 * Math.PI * sweepPhase) * 0.19 +
          Math.sin(2 * Math.PI * (sweepPhase * 1.48)) * 0.12;
        const grit = detNoise(options.seed + 61, i) * 0.14;
        const env = (1 - Math.exp(-t * 42)) * Math.exp(-t * 2.4);
        mono = Math.tanh((metallic + grit) * env * 1.25);
        break;
      }
      case "sand-hiss": {
        // High-frequency compressed air valve + granular quartz sand spray hiss
        const n = detNoise(options.seed + 71, i);
        const cutoff = 2800 + Math.sin(t * 19) * 380;
        const f = Math.min(0.84, 2 * Math.sin((Math.PI * cutoff) / sampleRate));
        bpLow += f * bpBand;
        const hi = n - bpLow - 0.42 * bpBand;
        bpBand += f * hi;
        const crackle = detNoise(options.seed + 73, i) > 0.78 ? 0.18 : 0;
        const env = (1 - Math.exp(-t * 48)) * Math.exp(-t * 1.9);
        mono = (hi * 0.34 + bpBand * 0.22 + crackle) * env;
        break;
      }
      case "lever-clank": {
        // Mechanical steel detent latch clank (in-cab sand/throttle lever engagement)
        const modal =
          Math.sin(2 * Math.PI * 412 * t) * Math.exp(-t * 36) * 0.34 +
          Math.sin(2 * Math.PI * 1095 * t) * Math.exp(-t * 54) * 0.24 +
          Math.sin(2 * Math.PI * 2240 * t) * Math.exp(-t * 82) * 0.14;
        const click = detNoise(options.seed + 83, i) * Math.exp(-t * 140) * 0.22;
        mono = Math.tanh((modal + click) * 1.3);
        break;
      }
      case "ui-pop": {
        // Crisp reference-short wooden/marimba infographic badge pop (rising pitch 390 Hz -> 820 Hz)
        const popHz = 390 + (1 - Math.exp(-t * 44)) * 430;
        sweepPhase += popHz * dt;
        const tone = Math.sin(2 * Math.PI * sweepPhase) * Math.exp(-t * 26) * 0.44;
        const harmonic = Math.sin(4 * Math.PI * sweepPhase) * Math.exp(-t * 48) * 0.14;
        mono = tone + harmonic;
        break;
      }
      case "rain-drizzle": {
        // Soft stereo mountain rain drizzle bed with delicate droplet ticks
        const n = detNoise(options.seed + 97, i);
        const f = Math.min(0.65, 2 * Math.sin((Math.PI * 1650) / sampleRate));
        bpLow += f * bpBand;
        const hi = n - bpLow - 0.8 * bpBand;
        bpBand += f * hi;
        const drop = detNoise(options.seed + 101, i) > 0.96 ? 0.14 : 0;
        const env = Math.sin(Math.min(1, t / Math.max(0.08, durationSec)) * Math.PI);
        mono = (bpBand * 0.24 + hi * 0.1 + drop) * Math.pow(Math.max(0, env), 0.35);
        stereoMotion = Math.sin(t * 7.5) * 0.2;
        break;
      }
      case "footstep-wood":
      default: {
        // Hollow oak floorboard modal resonance (112 Hz + 238 Hz) + crisp heel tap
        const board =
          (Math.sin(2 * Math.PI * 112 * t) * Math.exp(-t * 24) +
            Math.sin(2 * Math.PI * 238 * t) * Math.exp(-t * 38) * 0.45) *
          0.38;
        const heel = detNoise(options.seed + 7, i) * Math.exp(-t * 110) * 0.18;
        mono = board + heel;
        break;
      }
    }

    const effL = Math.max(0, Math.min(1.2, gainL - stereoMotion * 0.4));
    const effR = Math.max(0, Math.min(1.2, gainR + stereoMotion * 0.4));
    left[i] = mono * effL;
    right[i] = mono * effR;
  }

  return { sampleRate, left, right };
}
