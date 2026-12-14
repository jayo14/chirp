import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { C, F } from "../theme";
import { clamp, LogoMark } from "./ui";

/* ───────── rich text (*bold*, `mono`, _italic_) + canvas measuring ───────── */
type Seg = { t: string; b?: boolean; m?: boolean; i?: boolean };
const parseLine = (line: string): Seg[] => {
  const out: Seg[] = [];
  const re = /(\*[^*]+\*|`[^`]+`|_[^_]+_)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m.index > last) out.push({ t: line.slice(last, m.index) });
    const tok = m[0];
    const inner = tok.slice(1, -1);
    out.push(tok[0] === "*" ? { t: inner, b: true } : tok[0] === "`" ? { t: inner, m: true } : { t: inner, i: true });
    last = m.index + tok.length;
  }
  if (last < line.length) out.push({ t: line.slice(last) });
  return out;
};

export const Rich: React.FC<{ text: string }> = ({ text }) => (
  <>
    {text.split("\n").map((line, li) => (
      <div key={li} style={{ minHeight: "1em" }}>
        {parseLine(line).map((s, i) => (
          <span
            key={i}
            style={{
              fontWeight: s.b ? 700 : 500,
              fontStyle: s.i ? "italic" : undefined,
              fontFamily: s.m ? "monospace" : undefined,
              background: s.m ? "rgba(0,0,0,.06)" : undefined,
              borderRadius: s.m ? 4 : undefined,
              padding: s.m ? "0 4px" : undefined,
            }}
          >
            {s.t}
          </span>
        ))}
      </div>
    ))}
  </>
);

let ctx: CanvasRenderingContext2D | null = null;
const width = (s: string, size: number, bold: boolean, mono: boolean) => {
  if (!ctx) ctx = document.createElement("canvas").getContext("2d")!;
  ctx.font = mono ? `${size}px monospace` : `${bold ? 700 : 500} ${size}px Figtree, "Noto Color Emoji"`;
  return ctx.measureText(s).width;
};

/** Number of wrapped lines for rich text at a given font size and inner width. */
export const countLines = (text: string, size: number, maxW: number) => {
  let lines = 0;
  for (const line of text.split("\n")) {
    const segs = parseLine(line);
    let x = 0;
    let n = 1;
    for (const s of segs) {
      const words = s.t.split(/(?<= )/);
      for (const w of words) {
        const ww = width(w, size, !!s.b, !!s.m);
        if (x + width(w.trimEnd(), size, !!s.b, !!s.m) > maxW && x > 0) {
          n++;
          x = 0;
        }
        x += ww;
      }
    }
    lines += n;
  }
  return lines;
};

/* ───────── chat model ───────── */
export type Item = {
  id: string;
  at: number;
  until?: number;
  side: "in" | "out";
  sender?: string;
  senderColor?: string;
  text?: string;
  time?: string;
  imageNode?: React.ReactNode;
  imageH?: number;
  typing?: boolean;
  w?: number;
  glow?: [number, number];
  highlight?: boolean; // Chirp-bot message: subtle brand accent
  seen?: boolean;
};

export type Theme = "light" | "dark";
const T = {
  light: { in: C.waIn, out: C.waOut, text: "#111B21", sub: "#667781", shadow: "0 1px 1.5px rgba(11,20,26,.18)" },
  dark: { in: "#1F2C34", out: "#005C4B", text: "#E9EDEF", sub: "#8696A0", shadow: "0 1px 1px rgba(0,0,0,.3)" },
};

export const FONT = 22;
export const LINE = 30;

const itemHeight = (it: Item, maxW: number, size: number, line: number) => {
  const w = it.w ?? maxW;
  if (it.typing) return 54;
  const inner = w - 28;
  let h = 12 + 12;
  if (it.sender) h += line * 0.95;
  if (it.imageNode) h += (it.imageH ?? 0) + 6;
  if (it.text) h += countLines(it.text, size, inner) * line + 2;
  h += size * 0.75 + 4; // time row
  return Math.ceil(h);
};

const Bubble: React.FC<{ it: Item; theme: Theme; maxW: number; size: number; line: number; frame: number; pop: number }> = ({
  it,
  theme,
  maxW,
  size,
  line,
  frame,
  pop,
}) => {
  const t = T[theme];
  const w = it.w ?? maxW;
  const out = it.side === "out";
  const glow = it.glow ? interpolate(frame, [it.glow[0], it.glow[0] + 8, it.glow[1] - 8, it.glow[1]], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 0;
  if (it.typing) {
    return (
      <div style={{ position: "relative", width: 86, height: 44, background: t.in, borderRadius: "0 18px 18px 18px", boxShadow: t.shadow, display: "flex", gap: 7, alignItems: "center", justifyContent: "center" }}>
        {[0, 1, 2].map((i) => (
          <i
            key={i}
            style={{
              width: 9,
              height: 9,
              borderRadius: 9,
              background: t.sub,
              transform: `translateY(${-Math.max(0, Math.sin((frame - i * 4) / 4)) * 6}px)`,
              display: "block",
            }}
          />
        ))}
      </div>
    );
  }
  return (
    <div
      style={{
        position: "relative",
        width: "fit-content",
        maxWidth: w,
        background: out ? t.out : t.in,
        color: t.text,
        borderRadius: out ? "18px 0 18px 18px" : "0 18px 18px 18px",
        padding: "12px 14px 8px",
        boxShadow: glow ? `${t.shadow}, 0 0 0 4px rgba(122,201,67,${0.9 * glow}), 0 0 60px rgba(122,201,67,${0.55 * glow})` : t.shadow,
        fontFamily: F.body,
        fontSize: size,
        lineHeight: `${line}px`,
        transform: `scale(${0.9 + 0.1 * pop})`,
        transformOrigin: out ? "100% 100%" : "0 100%",
      }}
    >
      {it.sender && (
        <div style={{ fontWeight: 700, fontSize: size * 0.88, lineHeight: `${line * 0.95}px`, color: it.senderColor ?? "#1B5E3B", display: "flex", alignItems: "center", gap: 6 }}>
          {it.highlight && <LogoMark size={size * 0.85} color={C.forest} cut={out ? C.waOut : C.waIn} />}
          {it.sender}
        </div>
      )}
      {it.imageNode && <div style={{ width: w - 28, height: it.imageH, borderRadius: 10, overflow: "hidden", marginBottom: 6 }}>{it.imageNode}</div>}
      {it.text && <Rich text={it.text} />}
      <div style={{ textAlign: "right", fontSize: size * 0.62, lineHeight: `${size * 0.75}px`, color: t.sub, marginTop: 2 }}>
        {it.time ?? "9:41 AM"}
        {out && <span style={{ color: "#53BDEB", marginLeft: 4 }}>✓✓</span>}
      </div>
    </div>
  );
};

/** Bottom-anchored chat that pushes smoothly as messages arrive. */
export const ChatStack: React.FC<{
  items: Item[];
  width: number;
  height: number;
  theme?: Theme;
  gap?: number;
  maxW?: number;
  size?: number;
  line?: number;
  pad?: number;
  fast?: boolean;
}> = ({ items, width: W, height: H, theme = "light", gap = 10, maxW = 330, size = FONT, line = LINE, pad = 14, fast = false }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const measured = React.useMemo(() => items.map((it) => itemHeight(it, maxW, size, line)), [items, maxW, size, line]);

  const ps = items.map((it) => {
    const inn = spring({ frame: frame - it.at, fps, config: fast ? { damping: 30, stiffness: 420, mass: 0.5 } : { damping: 24, stiffness: 190, mass: 0.7 } });
    const out = it.until === undefined ? 0 : spring({ frame: frame - it.until, fps, config: { damping: 26, stiffness: 220, mass: 0.6 } });
    return clamp(inn) * (1 - clamp(out));
  });
  const pops = items.map((it) => spring({ frame: frame - it.at, fps, config: { damping: 11, stiffness: 230, mass: 0.6 } }));

  let content = 0;
  const tops: number[] = [];
  items.forEach((_, i) => {
    tops.push(content);
    content += (measured[i] + gap) * ps[i];
  });
  const base = H - pad - content;

  return (
    <div style={{ position: "relative", width: W, height: H, overflow: "hidden" }}>
      {items.map((it, i) => {
        if (frame < it.at - 1 || ps[i] < 0.002) return null;
        const out = it.side === "out";
        return (
          <div
            key={it.id}
            style={{
              position: "absolute",
              top: base + tops[i] + gap * 0.0,
              [out ? "right" : "left"]: pad,
              opacity: clamp(ps[i] * 1.5),
            }}
          >
            <Bubble it={it} theme={theme} maxW={maxW} size={size} line={line} frame={frame} pop={Math.min(pops[i], 1.06)} />
          </div>
        );
      })}
    </div>
  );
};
