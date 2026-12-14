// One bar of the 120 BPM score = 2 s = 60 frames. Scene boundaries sit on bar lines.
export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;

export const S = {
  hook: { from: 0, dur: 240 },
  cost: { from: 240, dur: 240 },
  reveal: { from: 480, dur: 180 },
  capture: { from: 660, dur: 420 },
  publish: { from: 1080, dur: 240 },
  remember: { from: 1320, dur: 360 },
  digest: { from: 1680, dur: 180 },
  settled: { from: 1860, dur: 240 },
  cta: { from: 2100, dur: 300 },
} as const;

export const TOTAL = 2400;
