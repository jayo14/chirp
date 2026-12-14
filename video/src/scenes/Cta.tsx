import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, DOTS_LIGHT, F } from "../theme";
import { LogoMark, Mascot, Sfx, Words, prog, useSpring } from "../components/ui";

export const Cta: React.FC = () => {
  const frame = useCurrentFrame();
  const m = useSpring(4, { damping: 10, stiffness: 120, mass: 0.9 });
  const btn = useSpring(84, { damping: 11, stiffness: 180 });
  const pulse = 1 + 0.035 * Math.max(0, Math.sin((frame - 100) / 5)) * prog(frame, 100, 10);
  const lock = prog(frame, 170, 24);
  const float = Math.sin(frame / 16) * 10;
  return (
    <AbsoluteFill style={{ background: C.forest, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: DOTS_LIGHT }} />
      <svg width={900} height={900} viewBox="0 0 100 100" style={{ position: "absolute", right: -200, bottom: -260, opacity: 0.14 }}>
        <path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill={C.fresh} />
        <path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke={C.forest} strokeWidth={13} strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", right: 130, top: 150, width: 640, height: 640, borderRadius: 640, background: C.mint, transform: `scale(${m})`, boxShadow: "0 0 0 24px rgba(232,245,225,.12)" }} />
      <div style={{ position: "absolute", right: 170, top: 215 + float, transform: `scale(${m}) rotate(${(1 - m) * -12}deg)`, transformOrigin: "50% 70%" }}>
        <Mascot size={540} twinkle={frame} />
      </div>
      <div style={{ position: "absolute", left: 120, top: 150, width: 1050 }}>
        <Words text="Your class deserves a good chirp." from={10} size={128} align="left" stagger={5} accent={{ words: ["chirp"], color: C.fresh }} />
      </div>
      <div style={{ position: "absolute", left: 120, top: 610, transform: `scale(${btn * pulse})`, transformOrigin: "0 50%", opacity: Math.min(1, btn * 2) }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 22, background: C.fresh, color: C.forest, borderRadius: 999, padding: "0 56px", height: 128, fontFamily: F.head, fontWeight: 900, fontSize: 64, letterSpacing: "-.03em", boxShadow: "0 30px 60px -20px rgba(122,201,67,.55)" }}>
          Sign up
          <svg width="52" height="52" viewBox="0 0 24 24" fill="none" stroke={C.forest} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14M13 5l7 7-7 7" /></svg>
        </div>
        <div style={{ fontFamily: F.body, fontWeight: 500, fontSize: 36, color: "rgba(250,248,238,.82)", marginTop: 28, opacity: prog(frame, 104, 18) }}>
          Get Chirp for your class. Add it to your group in a minute.
        </div>
      </div>
      <div style={{ position: "absolute", left: 120, bottom: 90, display: "flex", alignItems: "center", gap: 16, opacity: prog(frame, 170, 24), transform: `translateY(${(1 - lock) * 20}px)` }}>
        <LogoMark size={64} color={C.fresh} cut={C.forest} />
        <span style={{ fontFamily: F.head, fontWeight: 900, fontSize: 60, color: C.cream, letterSpacing: "-.04em" }}>Chirp</span>
        <span style={{ fontFamily: F.body, fontWeight: 500, fontSize: 30, color: "rgba(250,248,238,.65)", marginLeft: 18 }}>Your assignments, settled.</span>
      </div>
      <Sfx name="impact" at={0} volume={0.6} />
      <Sfx name="chirp_big" at={6} volume={0.8} />
      <Sfx name="whoosh_short" at={82} volume={0.5} />
      <Sfx name="pop" at={86} volume={0.7} />
      <Sfx name="pip6" at={104} volume={0.6} />
      <Sfx name="chirp" at={172} volume={0.7} />
    </AbsoluteFill>
  );
};
