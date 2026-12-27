import type { AudioDspMode } from "../types";

export interface DspEqBand {
  freq: number;
  gainDb: number;
}

export interface DspCompressorConfig {
  thresholdDb: number;
  ratio: number;
  kneeDb: number;
  attackSec: number;
  releaseSec: number;
}

export interface DspLimiterConfig {
  thresholdDb: number;
  attackSec: number;
  releaseSec: number;
  ratio: number;
  kneeDb: number;
}

export interface DspProfile {
  mode: AudioDspMode;
  label: string;
  bypass: boolean;
  eqBands: DspEqBand[];
  compressor: DspCompressorConfig | null;
  makeupGainDb: number;
  limiter: DspLimiterConfig | null;
}

export const DSP_PROFILES: Record<AudioDspMode, DspProfile> = {
  off: {
    mode: "off",
    label: "Off",
    bypass: true,
    eqBands: [],
    compressor: null,
    makeupGainDb: 0,
    limiter: null,
  },
  dialogue: {
    mode: "dialogue",
    label: "Dialogue",
    bypass: false,
    eqBands: [
      { freq: 80, gainDb: -2.5 },
      { freq: 2500, gainDb: 3.5 },
      { freq: 7000, gainDb: 1.5 },
    ],
    compressor: null,
    makeupGainDb: 0,
    limiter: {
      thresholdDb: -2,
      attackSec: 0.001,
      releaseSec: 0.06,
      ratio: 12,
      kneeDb: 0,
    },
  },
  night: {
    mode: "night",
    label: "Night",
    bypass: false,
    eqBands: [
      { freq: 90, gainDb: -4.5 },
      { freq: 320, gainDb: 0.5 },
      { freq: 2400, gainDb: 4.5 },
      { freq: 6800, gainDb: 0.5 },
    ],
    compressor: {
      thresholdDb: -20,
      ratio: 3,
      kneeDb: 8,
      attackSec: 0.006,
      releaseSec: 0.14,
    },
    // Note: Chromium DynamicsCompressorNode applies internal automatic makeup gain,
    // so avoid stacking explicit +4 dB makeup gain into a low -8 dB threshold limiter.
    makeupGainDb: 0,
    limiter: {
      thresholdDb: -2,
      attackSec: 0.001,
      releaseSec: 0.08,
      ratio: 12,
      kneeDb: 0,
    },
  },
};

export const DSP_CYCLE_ORDER: AudioDspMode[] = ["off", "dialogue", "night"];

export function getDspLabel(mode: AudioDspMode): string {
  return DSP_PROFILES[mode]?.label ?? "Off";
}

export interface DspChainHandle {
  disconnect: () => void;
  mode: AudioDspMode;
}

export function applyDspMode(
  ctx: AudioContext,
  input: AudioNode,
  output: AudioNode,
  mode: AudioDspMode
): DspChainHandle {
  const profile = DSP_PROFILES[mode] ?? DSP_PROFILES.off;

  if (profile.bypass) {
    input.connect(output);
    let disconnected = false;
    return {
      mode: profile.mode,
      disconnect: () => {
        if (disconnected) return;
        disconnected = true;
        try {
          input.disconnect(output);
        } catch {
          // Already disconnected or target not connected
        }
      },
    };
  }

  const created: AudioNode[] = [];
  let tail: AudioNode = input;

  const chainNode = (node: AudioNode) => {
    created.push(node);
    tail.connect(node);
    tail = node;
  };

  profile.eqBands.forEach((band, idx) => {
    const filter = ctx.createBiquadFilter();
    if (idx === 0) {
      filter.type = "lowshelf";
    } else if (idx === profile.eqBands.length - 1) {
      filter.type = "highshelf";
    } else {
      filter.type = "peaking";
      filter.Q.value = 1.0;
    }
    filter.frequency.value = band.freq;
    filter.gain.value = band.gainDb;
    chainNode(filter);
  });

  if (profile.compressor) {
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = profile.compressor.thresholdDb;
    comp.ratio.value = profile.compressor.ratio;
    comp.knee.value = profile.compressor.kneeDb;
    comp.attack.value = profile.compressor.attackSec;
    comp.release.value = profile.compressor.releaseSec;
    chainNode(comp);
  }

  if (profile.makeupGainDb !== 0) {
    const gain = ctx.createGain();
    gain.gain.value = 10 ** (profile.makeupGainDb / 20);
    chainNode(gain);
  }

  if (profile.limiter) {
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = profile.limiter.thresholdDb;
    limiter.ratio.value = profile.limiter.ratio;
    limiter.knee.value = profile.limiter.kneeDb;
    limiter.attack.value = profile.limiter.attackSec;
    limiter.release.value = profile.limiter.releaseSec;
    chainNode(limiter);
  }

  tail.connect(output);

  const firstNode = created[0];
  let disconnected = false;

  return {
    mode: profile.mode,
    disconnect: () => {
      if (disconnected) return;
      disconnected = true;
      if (firstNode) {
        try {
          input.disconnect(firstNode);
        } catch {
          // Safe noop if already disconnected
        }
      }
      for (const node of created) {
        try {
          node.disconnect();
        } catch {
          // Safe noop
        }
      }
    },
  };
}
