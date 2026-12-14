import React from "react";
import { AbsoluteFill } from "remotion";
import { C, DOTS, F } from "../theme";
import { ChatStack, Item } from "../components/chat";
import { ChatScreen, SCREEN_W, CHAT_H } from "../components/phone";
import { PhoneStage } from "../components/stage";
import { Label, Sfx, Words, useSpring } from "../components/ui";

const DIGEST =
  "📚 *WEEKLY ASSIGNMENT UPDATE*\n\nHere are the assignments you should keep track of this week.\n\n*1. CSC 309 – Artificial Intelligence*\nExplain the applications of machine learning.\nDeadline: Tuesday, 9 February.\n\n*2. CSC 301 – Data Structures*\nImplement a stack using arrays.\nDeadline: Wednesday, 10 February.\n\n*3. ICT 305 – Computer Networks*\nDiscuss network topologies.\nDeadline: Thursday, 11 February.\n\n*4. CSC 307 – Cloud Computing*\nCompare cloud deployment models.\nDeadline: Friday, 12 February.\n\n*Don't wait until the last minute. Start early!*";

const ITEMS: Item[] = [
  { id: "d1", at: 24, side: "in", sender: "Chirp", senderColor: C.forest, highlight: true, text: DIGEST, w: 390, time: "5:00 PM" },
];

const CHIPS = [
  { at: 70, c: "CSC 309", d: "Tue" },
  { at: 88, c: "CSC 301", d: "Wed" },
  { at: 106, c: "ICT 305", d: "Thu" },
  { at: 124, c: "CSC 307", d: "Fri" },
];

const Chip: React.FC<{ at: number; c: string; d: string }> = ({ at, c, d }) => {
  const s = useSpring(at, { damping: 12, stiffness: 220 });
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 20, background: "#fff", borderRadius: 24, padding: "16px 28px", width: 520, boxShadow: "0 24px 50px -26px rgba(27,94,59,.6), 0 0 0 1px rgba(27,94,59,.07)", transform: `scale(${s}) translateX(${(1 - s) * -60}px)`, transformOrigin: "0 50%", opacity: Math.min(1, s * 2) }}>
      <div style={{ fontFamily: F.head, fontWeight: 900, fontSize: 36, color: C.forest, flex: 1, letterSpacing: "-.02em" }}>{c}</div>
      <div style={{ fontFamily: F.head, fontWeight: 900, fontSize: 30, background: C.fresh, color: C.forest, borderRadius: 14, padding: "4px 18px" }}>{d}</div>
    </div>
  );
};

export const Digest: React.FC = () => (
  <AbsoluteFill style={{ background: C.mint }}>
    <AbsoluteFill style={{ background: DOTS }} />
    <div style={{ position: "absolute", left: 120, top: 120, width: 900 }}>
      <Label from={2} color={C.forest}>5 · Every Sunday, 5 PM</Label>
      <div style={{ height: 22 }} />
      <Words text="Your whole week, sorted." from={8} size={104} align="left" color={C.forest} accent={{ words: ["sorted"], color: "#3C9A3F" }} />
    </div>
    <div style={{ position: "absolute", left: 120, top: 540, display: "grid", gap: 16 }}>
      {CHIPS.map((c) => (<Chip key={c.c} {...c} />))}
    </div>
    <PhoneStage cx={1440} scale={1.1} enter={0} zoom={{ from: 30, to: 90, scale: 1.3, oy: 60 }}>
      <ChatScreen title="CSC 300L Squad" subtitle="Ade, Tobi, Chioma, You" time="5:00">
        <ChatStack items={ITEMS} width={SCREEN_W} height={CHAT_H} maxW={390} size={18} line={23} />
      </ChatScreen>
    </PhoneStage>
    <Sfx name="whoosh_short" at={2} volume={0.45} />
    <Sfx name="chirp" at={24} volume={0.9} />
    <Sfx name="pip1" at={70} />
    <Sfx name="pip2" at={88} />
    <Sfx name="pip3" at={106} />
    <Sfx name="pip5" at={124} />
  </AbsoluteFill>
);
