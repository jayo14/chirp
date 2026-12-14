import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, DOTS_LIGHT, F } from "../theme";
import { Grain, Sfx, Words, easeIn, easeOut, prog, useSpring } from "../components/ui";

const Tile: React.FC<{ from: number; exit: number; children: React.ReactNode }> = ({ from, exit, children }) => {
  const s = useSpring(from, { damping: 12, stiffness: 200 });
  const frame = useCurrentFrame();
  const ex = prog(frame, exit, 8, easeIn);
  return (
    <div
      style={{
        width: 168,
        height: 168,
        borderRadius: 48,
        background: "rgba(255,107,90,.12)",
        boxShadow: "inset 0 0 0 3px rgba(255,107,90,.55)",
        display: "grid",
        placeItems: "center",
        transform: `scale(${s * (1 - ex * 0.2)}) rotate(${(1 - s) * -14}deg)`,
        opacity: 1 - ex,
        margin: "0 auto 44px",
      }}
    >
      {children}
    </div>
  );
};

const stroke = { fill: "none", stroke: C.coral, strokeWidth: 5, strokeLinecap: "round", strokeLinejoin: "round" } as const;

const CalendarX = () => (
  <svg width={92} height={92} viewBox="0 0 48 48">
    <rect x="6" y="10" width="36" height="32" rx="6" {...stroke} />
    <path d="M6 20h36M15 5v9M33 5v9" {...stroke} />
    <path d="M19 27l10 10M29 27L19 37" {...stroke} />
  </svg>
);
const EyeOff = () => (
  <svg width={92} height={92} viewBox="0 0 48 48">
    <path d="M6 10h36a2 2 0 0 1 2 2v20a2 2 0 0 1-2 2H22l-10 8v-8H6a2 2 0 0 1-2-2V12a2 2 0 0 1 2-2z" {...stroke} />
    <path d="M13 22h22" {...stroke} strokeDasharray="1 9" />
    <path d="M10 6l30 34" {...stroke} />
  </svg>
);
const DocQ = () => (
  <svg width={92} height={92} viewBox="0 0 48 48">
    <path d="M12 4h17l9 9v29a2 2 0 0 1-2 2H12a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z" {...stroke} />
    <path d="M29 4v9h9" {...stroke} />
    <path d="M19 26a5 5 0 1 1 7 4.5c-1.5.8-2 1.6-2 3M24 38.5v.5" {...stroke} />
  </svg>
);

const BEATS = [
  { from: 4, end: 50, text: "Missed the deadline.", icon: <CalendarX /> },
  { from: 54, end: 100, text: "Never saw the update.", icon: <EyeOff /> },
  { from: 104, end: 150, text: "Lost the question sheet.", icon: <DocQ /> },
];

export const Cost: React.FC = () => {
  const frame = useCurrentFrame();
  const black = prog(frame, 226, 6, easeIn);
  return (
    <AbsoluteFill style={{ background: C.ink, alignItems: "center", justifyContent: "center" }}>
      <AbsoluteFill style={{ background: DOTS_LIGHT }} />
      {BEATS.map((b) => (
        <div key={b.text} style={{ position: "absolute", left: 0, right: 0, top: 250, textAlign: "center" }}>
          {frame >= b.from - 1 && frame < b.end + 10 && (
            <>
              <Tile from={b.from} exit={b.end}>{b.icon}</Tile>
              <Words text={b.text} from={b.from + 2} size={132} exit={b.end} />
            </>
          )}
        </div>
      ))}

      {frame >= 150 && (
        <div style={{ position: "absolute", left: 0, right: 0, top: 330, textAlign: "center" }}>
          {frame < 196 && <Words text="It's not you." from={152} size={190} stagger={7} color={C.cream} />}
          {frame >= 192 && (
            <div style={{ transform: "translateY(-10px)" }}>
              <Words text="It's the group chat." from={196} size={150} stagger={6} color={C.cream} accent={{ words: ["group", "chat"], color: C.coral }} />
            </div>
          )}
        </div>
      )}
      <Grain />
      <AbsoluteFill style={{ background: "#000", opacity: black }} />

      <Sfx name="slam" at={4} volume={0.8} />
      <Sfx name="slam" at={54} volume={0.8} />
      <Sfx name="slam" at={104} volume={0.8} />
      <Sfx name="slam" at={152} volume={0.9} />
      <Sfx name="slam" at={163} volume={0.6} />
      <Sfx name="slam" at={196} volume={1} />
      <Sfx name="whoosh_rev" at={160} volume={0.5} />
    </AbsoluteFill>
  );
};
