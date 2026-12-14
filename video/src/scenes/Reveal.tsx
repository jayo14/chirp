import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, DOTS, F } from "../theme";
import { Mascot, Sfx, easeOut, prog, useSpring } from "../components/ui";

const Line: React.FC<{ from: number; children: React.ReactNode; strong?: boolean }> = ({ from, children, strong }) => {
  const p = prog(useCurrentFrame(), from, 16);
  return (
    <div style={{ opacity: p, transform: `translateY(${(1 - p) * 28}px)`, fontFamily: F.head, fontWeight: 800, fontSize: 52, letterSpacing: "-0.03em", color: strong ? C.forest : "rgba(27,94,59,.72)", lineHeight: 1.12 }}>
      {children}
    </div>
  );
};

export const Reveal: React.FC = () => {
  const frame = useCurrentFrame();
  const mascot = useSpring(6, { damping: 9, stiffness: 150, mass: 0.9 });
  const burst = prog(frame, 4, 26);
  const flash = interpolate(frame, [0, 3, 16], [1, 1, 0], { extrapolateRight: "clamp" });
  const word = prog(frame, 16, 22);
  const float = Math.sin(frame / 14) * 9;
  const bgReveal = prog(frame, 0, 18, easeOut);

  return (
    <AbsoluteFill style={{ background: C.mint, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: DOTS, opacity: bgReveal }} />
      {/* bursting rays */}
      <svg width={1920} height={1080} style={{ position: "absolute", inset: 0 }}>
        {Array.from({ length: 16 }).map((_, i) => {
          const a = (i / 16) * Math.PI * 2;
          const r0 = 270 + burst * 120;
          const r1 = r0 + 70 * (1 - burst * 0.4);
          return (
            <line
              key={i}
              x1={620 + Math.cos(a) * r0}
              y1={540 + Math.sin(a) * r0}
              x2={620 + Math.cos(a) * r1}
              y2={540 + Math.sin(a) * r1}
              stroke={C.fresh}
              strokeWidth={10}
              strokeLinecap="round"
              opacity={(1 - burst) * 0.9}
            />
          );
        })}
      </svg>

      <div style={{ position: "absolute", left: 620 - 300, top: 540 - 290 + float, transform: `scale(${mascot})`, transformOrigin: "50% 60%" }}>
        <Mascot size={600} twinkle={frame} />
      </div>

      <div style={{ position: "absolute", left: 1000, top: 250 }}>
        <div style={{ fontFamily: F.body, fontWeight: 700, fontSize: 30, letterSpacing: "0.2em", textTransform: "uppercase", color: C.forest, opacity: prog(frame, 14, 14) }}>
          Meet
        </div>
        <div style={{ overflow: "hidden", height: 250, marginTop: 6 }}>
          <div style={{ fontFamily: F.head, fontWeight: 900, fontSize: 250, lineHeight: 1, letterSpacing: "-0.06em", color: C.forest, transform: `translateY(${(1 - word) * 110}%)` }}>
            Chirp
          </div>
        </div>
        <div style={{ display: "grid", gap: 12, marginTop: 30 }}>
          <Line from={60}>Catches every assignment.</Line>
          <Line from={90}>Tells everyone once.</Line>
          <Line from={120} strong>Keeps nudging until it’s done.</Line>
        </div>
      </div>

      <AbsoluteFill style={{ background: C.cream, opacity: flash }} />

      <Sfx name="impact" at={0} volume={1} />
      <Sfx name="chirp_big" at={8} volume={0.9} />
      <Sfx name="sparkle" at={20} volume={0.6} />
      <Sfx name="pip1" at={60} volume={0.7} />
      <Sfx name="pip3" at={90} volume={0.7} />
      <Sfx name="pip5" at={120} volume={0.8} />
    </AbsoluteFill>
  );
};
