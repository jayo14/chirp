import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, DOTS, F } from "../theme";
import { ChatStack, Item } from "../components/chat";
import { ChatScreen, SCREEN_W, CHAT_H } from "../components/phone";
import { PhoneStage } from "../components/stage";
import { Label, Sfx, Words, prog, easeOut, easeInOut, useSpring } from "../components/ui";

/** The handwritten assignment sheet the rep photographs. `scanFrom` runs a scan line over it. */
export const NoteSheet: React.FC<{ scanFrom?: number }> = ({ scanFrom }) => {
  const frame = useCurrentFrame();
  const sp = scanFrom === undefined ? -1 : (frame - scanFrom) / 34;
  const ink = "#1D3A8A";
  return (
    <svg width="100%" height="100%" viewBox="0 0 302 280" preserveAspectRatio="xMidYMid meet">
      <defs>
        <linearGradient id="desk" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8B6B4A" />
          <stop offset="1" stopColor="#5B4430" />
        </linearGradient>
      </defs>
      <rect width="302" height="280" fill="url(#desk)" />
      <g transform="rotate(-3 151 140)">
        <rect x="14" y="10" width="274" height="266" rx="4" fill="#FBF7E8" />
        {Array.from({ length: 11 }).map((_, i) => (
          <line key={i} x1="14" x2="288" y1={44 + i * 22} y2={44 + i * 22} stroke="#B9D0E8" strokeWidth="1" />
        ))}
        <line x1="40" x2="40" y1="10" y2="276" stroke="#E9A3A3" strokeWidth="1.2" />
        <g fontFamily={F.hand} fontWeight={600} fill={ink}>
          <text x="46" y="38" fontSize="22">CSC 301 – Data Structures</text>
          <text x="46" y="62" fontSize="18" fill="#B23A3A">Assignment: Stack Implementation</text>
          <text x="46" y="106" fontSize="18">1. Implement a stack using arrays.</text>
          <text x="46" y="128" fontSize="18">2. Explain the operations.</text>
          <text x="46" y="150" fontSize="18">3. Provide the time complexities.</text>
          <text x="46" y="216" fontSize="20">Submit: Mon 8th Feb, 5pm</text>
          <path d="M48 222 q70 8 150 -2" stroke="#B23A3A" strokeWidth="2" fill="none" />
        </g>
      </g>
      {sp > 0 && sp < 1.1 && (
        <>
          <rect x="0" y="0" width="302" height={Math.min(1, sp) * 280} fill="rgba(122,201,67,.16)" />
          <rect x="0" y={Math.min(1, sp) * 280 - 3} width="302" height="6" fill="#7AC943" style={{ filter: "drop-shadow(0 0 10px #7AC943)" }} />
        </>
      )}
    </svg>
  );
};

const GROUP: Item[] = [
  {
    id: "g1", at: 24, side: "in", sender: "Ade · Course rep", senderColor: "#C2410C", w: 330, time: "9:41 AM",
    imageNode: null, imageH: 270, text: "see this 😩 deadline is Monday",
  } as Item,
  { id: "g2", at: 62, until: 108, side: "in", typing: true },
  { id: "g3", at: 108, side: "in", sender: "Chirp", senderColor: C.forest, highlight: true, text: "Got it ✅ Sent to the admins for review.", time: "9:41 AM" },
];

const ADMIN: Item[] = [
  { id: "a1", at: 214, side: "out", text: "/pending", time: "9:44 AM" },
  {
    id: "a2", at: 234, side: "in", highlight: true, sender: "Chirp", senderColor: C.forest, time: "9:44 AM",
    text: "📋 *PENDING ASSIGNMENTS FOR REVIEW:*\n\n• `A7B2`: *CSC 301* - Stack Implementation (Due: Mon, 8 Feb)\n\n_Reply `/approve <ID>` or `/reject <ID>`_",
  },
  { id: "a3", at: 282, side: "out", text: "/approve A7B2", time: "9:45 AM" },
  {
    id: "a4", at: 304, side: "in", highlight: true, sender: "Chirp", senderColor: C.forest, time: "9:45 AM",
    text: "✅ Assignment CSC 301 (A7B2) approved and published to class group!",
  },
];

const Row: React.FC<{ from: number; label: string; value: string; pip: number }> = ({ from, label, value }) => {
  const frame = useCurrentFrame();
  const p = prog(frame, from, 14);
  const ck = useSpring(from + 6, { damping: 10, stiffness: 240 });
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 22, padding: "13px 0", borderBottom: `2px solid rgba(27,94,59,.09)`, opacity: p, transform: `translateX(${(1 - p) * -40}px)` }}>
      <div style={{ width: 170, fontFamily: F.body, fontWeight: 700, fontSize: 20, letterSpacing: ".14em", textTransform: "uppercase", color: "rgba(27,94,59,.6)" }}>{label}</div>
      <div style={{ flex: 1, fontFamily: F.head, fontWeight: 800, fontSize: 33, color: C.forest, letterSpacing: "-.02em", whiteSpace: "nowrap" }}>{value}</div>
      <div style={{ width: 42, height: 42, borderRadius: 42, background: C.fresh, display: "grid", placeItems: "center", transform: `scale(${ck})` }}>
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke={C.forest} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l5 5 9-11" /></svg>
      </div>
    </div>
  );
};

export const Capture: React.FC = () => {
  const frame = useCurrentFrame();
  const swap = prog(frame, 186, 14, easeInOut);
  const cardIn = prog(frame, 70, 20);
  const cardOut = prog(frame, 184, 10);
  const items: Item[] = GROUP.map((g) => (g.id === "g1" ? { ...g, imageNode: <NoteSheet scanFrom={76} /> } : g));

  return (
    <AbsoluteFill style={{ background: C.cream }}>
      <AbsoluteFill style={{ background: DOTS }} />
      {/* left copy */}
      <div style={{ position: "absolute", left: 120, top: 150, width: 860 }}>
        {frame < 70 && (<><Label from={0}>1 · Capture</Label><div style={{ height: 22 }} /><Words text="Your rep posts it." from={8} size={110} align="left" color={C.forest} exit={62} accent={{ words: ["posts"], color: "#3C9A3F" }} /></>)}
        {frame >= 66 && frame < 190 && (<><Label from={66}>1 · Capture</Label><div style={{ height: 22 }} /><Words text="Chirp reads it." from={70} size={110} align="left" color={C.forest} exit={178} /></>)}
        {frame >= 190 && (<><Label from={190}>2 · Review</Label><div style={{ height: 22 }} /><Words text="You stay in control." from={194} size={110} align="left" color={C.forest} /></>)}
      </div>

      {frame >= 68 && frame < 200 && (
        <div style={{ position: "absolute", left: 120, top: 430, width: 800, background: "#fff", borderRadius: 36, padding: "22px 34px 8px", boxShadow: "0 40px 80px -40px rgba(27,94,59,.55), 0 0 0 1px rgba(27,94,59,.08)", opacity: cardIn * (1 - cardOut), transform: `translateY(${(1 - cardIn) * 50 + cardOut * -20}px)` }}>
          <div style={{ fontFamily: F.body, fontWeight: 700, fontSize: 22, letterSpacing: ".16em", textTransform: "uppercase", color: C.forest, display: "flex", justifyContent: "space-between", paddingBottom: 6 }}>
            <span>Chirp · extracted</span><span style={{ opacity: .6 }}>text · photos · PDFs</span>
          </div>
          <Row from={96} pip={1} label="Course" value="CSC 301 – Data Structures" />
          <Row from={112} pip={2} label="Assignment" value="Stack Implementation" />
          <Row from={128} pip={3} label="Questions" value="3 found" />
          <Row from={144} pip={4} label="Deadline" value="Mon, 8 Feb · 5 PM (WAT)" />
          <Row from={160} pip={5} label="Original" value="Saved, untouched" />
        </div>
      )}
      {frame >= 214 && (
        <div style={{ position: "absolute", left: 120, top: 470, width: 760, fontFamily: F.body, fontSize: 40, lineHeight: 1.4, color: "rgba(27,94,59,.85)", fontWeight: 500, opacity: prog(frame, 222, 18), transform: `translateY(${(1 - prog(frame, 222, 18)) * 24}px)` }}>
          Nothing reaches the class until an admin approves it. One message from WhatsApp is all it takes.
        </div>
      )}

      <PhoneStage cx={1430} enter={0} scale={1.1}>
        <div style={{ position: "absolute", inset: 0, opacity: 1 - swap, transform: `translateX(${-swap * 60}px)` }}>
          <ChatScreen title="CSC 300L Squad" subtitle="Ade, Tobi, Chioma, You" typingText={frame > 64 && frame < 108 ? "Chirp is reading…" : undefined}>
            <ChatStack items={items} width={SCREEN_W} height={CHAT_H} />
          </ChatScreen>
        </div>
        {frame >= 186 && (
          <div style={{ position: "absolute", inset: 0, opacity: swap, transform: `translateX(${(1 - swap) * 60}px)` }}>
            <ChatScreen title="Chirp" subtitle="Admin · private chat" avatar="bot" time="9:44">
              <ChatStack items={ADMIN} width={SCREEN_W} height={CHAT_H} maxW={340} size={20} line={27} />
            </ChatScreen>
          </div>
        )}
      </PhoneStage>

      <Sfx name="whoosh_short" at={4} volume={0.5} />
      <Sfx name="pop" at={24} volume={0.5} />
      <Sfx name="buzz" at={50} volume={0.3} />
      <Sfx name="scan" at={74} volume={0.6} />
      <Sfx name="pip1" at={96} /><Sfx name="pip2" at={112} /><Sfx name="pip3" at={128} /><Sfx name="pip4" at={144} /><Sfx name="pip5" at={160} />
      <Sfx name="recv" at={108} volume={0.6} />
      <Sfx name="whoosh_short" at={186} volume={0.5} />
      <Sfx name="key" at={206} volume={0.5} /><Sfx name="key" at={209} volume={0.5} /><Sfx name="key" at={212} volume={0.5} />
      <Sfx name="pop" at={214} volume={0.5} />
      <Sfx name="recv" at={234} volume={0.6} />
      <Sfx name="key" at={272} volume={0.5} /><Sfx name="key" at={275} volume={0.5} /><Sfx name="key" at={278} volume={0.5} /><Sfx name="key" at={280} volume={0.5} />
      <Sfx name="pop" at={282} volume={0.5} />
      <Sfx name="ding" at={304} volume={0.7} />
    </AbsoluteFill>
  );
};
