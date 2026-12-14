import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, DOTS_LIGHT, F } from "../theme";
import { ChatStack, Item } from "../components/chat";
import { ChatScreen, SCREEN_W, CHAT_H } from "../components/phone";
import { PhoneStage } from "../components/stage";
import { Label, Sfx, Words, easeInOut, prog, useSpring } from "../components/ui";

const ITEMS: Item[] = [
  {
    id: "r1", at: 96, side: "in", sender: "Chirp", senderColor: C.forest, highlight: true, w: 380, time: "5:00 PM",
    text: "⏰ *ASSIGNMENT REMINDER*\n\n*Course:* CSC 301 – Data Structures\n\n*Assignment:* Stack Implementation\n\n*Deadline:* Tomorrow, Monday, 8 February, 5 PM.\n\nDon't forget to complete and submit your assignment!",
  },
  { id: "r2", at: 196, side: "in", sender: "Ade · Course rep", senderColor: "#C2410C", w: 380, text: "lecturer moved it to Wednesday 🙏", time: "5:12 PM" },
  {
    id: "r3", at: 222, side: "in", sender: "Chirp", senderColor: C.forest, highlight: true, w: 380, time: "5:12 PM",
    text: "📢 *ASSIGNMENT UPDATE*\n\n*Course:* CSC 301 – Data Structures\n*Assignment:* Stack Implementation\n*Update:* Deadline moved to Wednesday, 10 February\n\n*Current Deadline:* Wednesday, 10 February 2027\n\nPlease take note of the change!",
  },
];

const DAYS = [{ d: "SUN", n: 7 }, { d: "MON", n: 8 }, { d: "TUE", n: 9 }, { d: "WED", n: 10 }];
const CELL = 190;
const GAP = 16;
const colX = (i: number) => i * (CELL + GAP);

const Marker: React.FC<{ x: number; y: number; bg: string; fg: string; label: string; icon: string }> = ({ x, y, bg, fg, label, icon }) => (
  <div style={{ position: "absolute", left: x, top: y, width: CELL, height: 76, borderRadius: 22, background: bg, color: fg, display: "flex", alignItems: "center", justifyContent: "center", gap: 10, fontFamily: F.head, fontWeight: 800, fontSize: 28, boxShadow: "0 18px 34px -16px rgba(0,0,0,.5)" }}>
    <span style={{ fontSize: 30 }}>{icon}</span>{label}
  </div>
);

export const Remember: React.FC = () => {
  const frame = useCurrentFrame();
  const cal = prog(frame, 36, 20);
  const dlDrop = useSpring(56, { damping: 12, stiffness: 190 });
  const rmDrop = useSpring(72, { damping: 12, stiffness: 190 });
  const slideD = prog(frame, 236, 26, easeInOut);
  const slideR = prog(frame, 246, 26, easeInOut);
  const dlX = colX(1 + 2 * slideD);
  const rmX = colX(0 + 2 * slideR);
  const phase2 = frame >= 180;

  return (
    <AbsoluteFill style={{ background: C.forest }}>
      <AbsoluteFill style={{ background: DOTS_LIGHT }} />
      <div style={{ position: "absolute", left: 120, top: 120, width: 900 }}>
        {!phase2 && (<><Label from={2}>4 · Remember</Label><div style={{ height: 22 }} /><Words text="It nudges you before it’s too late." from={8} size={96} align="left" exit={170} accent={{ words: ["nudges"], color: C.fresh }} /></>)}
        {phase2 && (<><Label from={180}>And when plans change</Label><div style={{ height: 22 }} /><Words text="Deadline moved? Chirp follows." from={184} size={96} align="left" accent={{ words: ["follows"], color: C.fresh }} /></>)}
      </div>

      <div style={{ position: "absolute", left: 120, top: 560, width: 4 * CELL + 3 * GAP, opacity: cal, transform: `translateY(${(1 - cal) * 40}px)` }}>
        <div style={{ position: "relative", height: 330 }}>
          {DAYS.map((d, i) => (
            <div key={d.d} style={{ position: "absolute", left: colX(i), top: 0, width: CELL, height: 330, borderRadius: 30, background: "rgba(250,248,238,.08)", boxShadow: "inset 0 0 0 2px rgba(250,248,238,.14)", color: C.cream, padding: "20px 0", textAlign: "center" }}>
              <div style={{ fontFamily: F.body, fontWeight: 700, fontSize: 22, letterSpacing: ".18em", opacity: 0.6 }}>{d.d}</div>
              <div style={{ fontFamily: F.head, fontWeight: 900, fontSize: 80, letterSpacing: "-.04em", lineHeight: 1.05 }}>{d.n}</div>
            </div>
          ))}
          <div style={{ opacity: dlDrop > 0.01 ? 1 : 0, transform: `translateY(${(1 - Math.min(1, dlDrop)) * -60}px)` }}>
            <Marker x={dlX} y={160} bg={C.fresh} fg={C.forest} label="Due 5PM" icon="📚" />
          </div>
          <div style={{ opacity: rmDrop > 0.01 ? 1 : 0, transform: `translateY(${(1 - Math.min(1, rmDrop)) * -60}px)` }}>
            <Marker x={rmX} y={248} bg={C.cream} fg={C.forest} label="Reminder" icon="⏰" />
          </div>
        </div>
        <div style={{ fontFamily: F.body, fontWeight: 500, fontSize: 28, color: "rgba(250,248,238,.7)", marginTop: 26, opacity: prog(frame, 120, 20) }}>
          {phase2 && slideR > 0.5 ? "Reminder re-scheduled automatically: 24h before the new deadline." : "A reminder lands 24 hours before the deadline."}
        </div>
      </div>

      <PhoneStage cx={1440} scale={1.1} enter={0} zoom={{ from: 100, to: 130, scale: 1.3, oy: 68 }}>
        <ChatScreen title="CSC 300L Squad" subtitle="Ade, Tobi, Chioma, You" time="5:00">
          <ChatStack items={ITEMS} width={SCREEN_W} height={CHAT_H} maxW={380} size={19} line={25} />
        </ChatScreen>
      </PhoneStage>

      <Sfx name="whoosh_short" at={4} volume={0.45} />
      <Sfx name="pip2" at={56} />
      <Sfx name="pip4" at={72} />
      <Sfx name="buzz" at={94} volume={0.4} />
      <Sfx name="chirp" at={96} volume={0.9} />
      <Sfx name="whoosh_short" at={178} volume={0.5} />
      <Sfx name="pop" at={196} volume={0.5} />
      <Sfx name="chirp" at={222} volume={0.9} />
      <Sfx name="whoosh" at={236} volume={0.5} />
      <Sfx name="ding" at={262} volume={0.7} />
    </AbsoluteFill>
  );
};
