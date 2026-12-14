import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, DOTS, F } from "../theme";
import { Sfx, Words, easeInOut, easeIn, prog, useSpring } from "../components/ui";

const Struck: React.FC<{ at: number; text: string; exit: number }> = ({ at, text, exit }) => {
  const frame = useCurrentFrame();
  const p = prog(frame, at, 14);
  const strike = prog(frame, at + 16, 14, easeInOut);
  const ex = prog(frame, exit, 10, easeIn);
  return (
    <div style={{ position: "relative", fontFamily: F.head, fontWeight: 900, fontSize: 112, letterSpacing: "-.04em", color: C.forest, opacity: p * (1 - ex), transform: `translateY(${(1 - p) * 40 - ex * 30}px)`, display: "inline-block" }}>
      <span style={{ opacity: 1 - strike * 0.55 }}>{text}</span>
      <i style={{ position: "absolute", left: -10, top: "56%", height: 12, width: `${strike * 104}%`, background: C.coral, borderRadius: 8 }} />
    </div>
  );
};

export const Settled: React.FC = () => {
  const frame = useCurrentFrame();
  const check = useSpring(150, { damping: 10, stiffness: 160 });
  const draw = prog(frame, 156, 20, easeInOut);
  return (
    <AbsoluteFill style={{ background: C.mint, alignItems: "center", justifyContent: "center" }}>
      <AbsoluteFill style={{ background: DOTS }} />
      {frame < 150 && (
        <div style={{ display: "grid", gap: 26, justifyItems: "center" }}>
          <Struck at={4} text="Scrolling for deadlines." exit={138} />
          <Struck at={44} text="Asking “what’s due?”" exit={138} />
          <Struck at={84} text="Panic at 11:59 PM." exit={138} />
        </div>
      )}
      {frame >= 146 && (
        <div style={{ textAlign: "center" }}>
          <div style={{ width: 150, height: 150, borderRadius: 150, background: C.forest, margin: "0 auto 36px", display: "grid", placeItems: "center", transform: `scale(${check})` }}>
            <svg width="84" height="84" viewBox="0 0 24 24" fill="none" stroke={C.fresh} strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M5 12.5l5 5 9-11" strokeDasharray="30" strokeDashoffset={30 * (1 - draw)} />
            </svg>
          </div>
          <Words text="Your assignments" from={158} size={150} color={C.forest} stagger={5} />
          <Words text="are settled." from={176} size={150} color={C.forest} stagger={6} accent={{ words: ["settled"], color: "#3C9A3F" }} />
        </div>
      )}
      <Sfx name="slam" at={20} volume={0.5} />
      <Sfx name="slam" at={60} volume={0.5} />
      <Sfx name="slam" at={100} volume={0.5} />
      <Sfx name="whoosh_rev" at={128} volume={0.5} />
      <Sfx name="impact" at={150} volume={0.7} />
      <Sfx name="ding" at={156} volume={0.8} />
      <Sfx name="chirp" at={182} volume={0.8} />
    </AbsoluteFill>
  );
};
