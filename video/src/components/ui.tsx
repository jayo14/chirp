import React from "react";
import { Audio, Easing, Sequence, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { C, F } from "../theme";

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeInOut = Easing.bezier(0.65, 0, 0.35, 1);
export const easeIn = Easing.bezier(0.7, 0, 0.84, 0);

/** 0→1 over [from, from+dur] with a soft out-expo curve. */
export const prog = (frame: number, from: number, dur = 18, ease = easeOut) =>
  interpolate(frame, [from, from + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: ease,
  });

export const useSpring = (from: number, config?: Partial<{ damping: number; stiffness: number; mass: number }>) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return spring({ frame: frame - from, fps, config: { damping: 15, stiffness: 140, mass: 0.8, ...config } });
};

/** Sound effect that starts at a local frame. */
export const Sfx: React.FC<{ name: string; at: number; volume?: number }> = ({ name, at, volume = 0.8 }) => (
  <Sequence from={Math.max(0, Math.round(at))} durationInFrames={160} layout="none">
    <Audio src={staticFile(`audio/${name}.wav`)} volume={volume} />
  </Sequence>
);

/* ───────── Brand marks (paths from the landing page) ───────── */
export const LogoMark: React.FC<{ size: number; color?: string; cut?: string }> = ({
  size,
  color = C.forest,
  cut = C.cream,
}) => (
  <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden>
    <path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill={color} />
    <path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke={cut} strokeWidth={13} strokeLinecap="round" />
  </svg>
);

/** The Chirp mascot holding a checklist. `twinkle` animates the three spark strokes. */
export const Mascot: React.FC<{ size: number; twinkle?: number }> = ({ size, twinkle = 0 }) => {
  const o = (k: number) => 0.45 + 0.55 * Math.abs(Math.sin(twinkle / 9 + k * 0.9));
  return (
    <svg width={size} height={(size * 250) / 260} viewBox="0 0 260 250" role="img" aria-label="Chirp mascot">
      <g stroke={C.fresh} strokeWidth={13} strokeLinecap="round">
        <path d="M176 14l-4 26" opacity={o(0)} />
        <path d="M205 34l-17 20" opacity={o(1)} />
        <path d="M226 66l-26 7" opacity={o(2)} />
      </g>
      <path d="M118 40C64 40 24 78 24 128c0 27 11 49 30 65l-14 46 56-27c7 2 14 3 22 3 54 0 94-39 94-88S172 40 118 40z" fill={C.forest} />
      <circle cx="116" cy="120" r="58" fill={C.mint} />
      <path d="M90 112q9-12 18 0M126 112q9-12 18 0" fill="none" stroke={C.forest} strokeWidth={5} strokeLinecap="round" />
      <path d="M104 132q12 22 26 0z" fill={C.forest} />
      <g transform="translate(150 128) rotate(9)">
        <rect width={76} height={98} rx={10} fill={C.cream} stroke={C.forest} strokeWidth={4} />
        <g stroke={C.forest} strokeWidth={4} strokeLinecap="round" fill="none">
          <path d="M16 30l6 6 10-12M42 30h22M16 54l6 6 10-12M42 54h22M16 78l6 6 10-12M42 78h22" />
        </g>
      </g>
    </svg>
  );
};

/* ───────── Film grain + vignette ───────── */
export const Grain: React.FC<{ opacity?: number; vignette?: number }> = ({ opacity = 0.07, vignette = 0.35 }) => {
  const frame = useCurrentFrame();
  const seed = Math.floor(frame / 2) % 7;
  return (
    <>
      <svg
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", mixBlendMode: "overlay", opacity, pointerEvents: "none" }}
      >
        <filter id={`g${seed}`}>
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed={seed} />
          <feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 1.2 -.1" />
        </filter>
        <rect width="100%" height="100%" filter={`url(#g${seed})`} />
      </svg>
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: `radial-gradient(ellipse at center, transparent 55%, rgba(0,0,0,${vignette}) 130%)`,
          pointerEvents: "none",
        }}
      />
    </>
  );
};

/* ───────── Kinetic type ───────── */
export const Words: React.FC<{
  text: string;
  from: number;
  size: number;
  color?: string;
  stagger?: number;
  family?: string;
  weight?: number;
  accent?: { words: string[]; color: string };
  align?: "left" | "center";
  lineHeight?: number;
  tracking?: string;
  exit?: number; // local frame to start exiting
}> = ({ text, from, size, color = C.cream, stagger = 4, family = F.head, weight = 900, accent, align = "center", lineHeight = 0.98, tracking = "-0.04em", exit }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const words = text.split(" ");
  const ex = exit === undefined ? 0 : prog(frame, exit, 8, easeIn);
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        justifyContent: align === "center" ? "center" : "flex-start",
        columnGap: size * 0.26,
        fontFamily: family,
        fontWeight: weight,
        fontSize: size,
        lineHeight,
        letterSpacing: tracking,
        color,
        opacity: 1 - ex,
        transform: `translateY(${-ex * 30}px)`,
      }}
    >
      {words.map((w, i) => {
        const p = spring({ frame: frame - from - i * stagger, fps, config: { damping: 13, stiffness: 190, mass: 0.7 } });
        const blur = (1 - clamp(p)) * 14;
        const isAccent = accent?.words.includes(w.replace(/[.,!?']/g, ""));
        return (
          <span
            key={i}
            style={{
              display: "inline-block",
              opacity: clamp(p * 1.6),
              transform: `translateY(${(1 - p) * 46}px) scale(${1.18 - 0.18 * p})`,
              filter: `blur(${blur}px)`,
              color: isAccent ? accent!.color : undefined,
              transformOrigin: "50% 80%",
            }}
          >
            {w}
          </span>
        );
      })}
    </div>
  );
};

export const Label: React.FC<{ children: React.ReactNode; color?: string; from?: number; style?: React.CSSProperties }> = ({
  children,
  color = C.fresh,
  from = 0,
  style,
}) => {
  const frame = useCurrentFrame();
  const p = prog(frame, from, 16);
  return (
    <div
      style={{
        fontFamily: F.body,
        fontWeight: 700,
        fontSize: 26,
        letterSpacing: "0.18em",
        textTransform: "uppercase",
        color,
        opacity: p,
        transform: `translateX(${(1 - p) * -24}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/* ───────── Scene-boundary wipes (absolute frames) ───────── */
export const Wipe: React.FC<{
  at: number;
  kind: "left" | "up" | "iris" | "down";
  color?: string;
  half?: number;
}> = ({ at, kind, color = C.forest, half = 11 }) => {
  const frame = useCurrentFrame();
  if (frame < at - half || frame > at + half) return null;
  const cover = frame <= at ? easeInOut(clamp((frame - (at - half)) / half)) : 1;
  const exit = frame > at ? easeInOut(clamp((frame - at) / half)) : 0;
  let style: React.CSSProperties = { position: "absolute", inset: 0, background: color };
  if (kind === "left") style.transform = `translateX(${frame <= at ? (cover - 1) * 100 : exit * 100}%)`;
  if (kind === "up") style.transform = `translateY(${frame <= at ? (1 - cover) * 100 : -exit * 100}%)`;
  if (kind === "down") style.transform = `translateY(${frame <= at ? (cover - 1) * 100 : exit * 100}%)`;
  if (kind === "iris") {
    const r = frame <= at ? cover * 150 : (1 - exit) * 150;
    style = {
      position: "absolute",
      inset: 0,
      background: color,
      clipPath: frame <= at ? `circle(${r}% at 50% 50%)` : `circle(${150}% at 50% 50%)`,
      opacity: 1,
    };
    if (frame > at) {
      // exit: hole opens from the centre
      style.clipPath = undefined;
      style.background = `radial-gradient(circle at 50% 50%, transparent ${exit * 75}%, ${color} ${exit * 75 + 0.4}%)`;
    }
  }
  return <div style={style} />;
};
