import React from "react";
import { AbsoluteFill, useCurrentFrame } from "remotion";
import { C, DOTS, F } from "../theme";
import { ChatStack, Item } from "../components/chat";
import { ChatScreen, SCREEN_W, CHAT_H } from "../components/phone";
import { PhoneStage } from "../components/stage";
import { Label, LogoMark, Sfx, Words, prog } from "../components/ui";
import { NoteSheet } from "./Capture";

export const ANNOUNCE =
  "📚 *NEW ASSIGNMENT*\n\n*Course:* CSC 301 – Data Structures\n\n*Assignment:* Stack Implementation\n\n*Instructions:*\n1. Implement a stack using arrays.\n2. Explain the operations.\n3. Provide the time complexities.\n\n*Submission Deadline:* Monday, 8 February 2027\n\n*Submission Instructions:* As specified by your lecturer.\n\n📎 *Original Assignment:* Attached.\n\n⏰ A reminder will be sent before the submission deadline.\n\nPlease start early!";

const ITEMS: Item[] = [
  { id: "p0", at: 22, side: "in", sender: "Chirp", senderColor: C.forest, highlight: true, imageNode: <NoteSheet />, imageH: 190, w: 380, time: "9:45 AM" },
  { id: "p1", at: 40, side: "in", sender: "Chirp", senderColor: C.forest, highlight: true, text: ANNOUNCE, w: 380, time: "9:45 AM" },
];

const Toast: React.FC<{ from: number; name: string; body: string }> = ({ from, name, body }) => {
  const frame = useCurrentFrame();
  const p = prog(frame, from, 16);
  return (
    <div style={{ display: "flex", gap: 18, alignItems: "center", background: "#fff", borderRadius: 28, padding: "18px 26px", width: 760, boxShadow: "0 30px 60px -30px rgba(27,94,59,.5), 0 0 0 1px rgba(27,94,59,.07)", opacity: p, transform: `translateX(${(1 - p) * -80}px) scale(${0.96 + 0.04 * p})` }}>
      <div style={{ width: 64, height: 64, borderRadius: 20, background: C.forest, display: "grid", placeItems: "center", flex: "none" }}>
        <LogoMark size={44} color={C.fresh} cut={C.forest} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontFamily: F.body, fontWeight: 700, fontSize: 24, color: "rgba(27,94,59,.6)" }}>{name} · now</div>
        <div style={{ fontFamily: F.head, fontWeight: 800, fontSize: 31, color: C.forest, letterSpacing: "-.02em" }}>{body}</div>
      </div>
    </div>
  );
};

export const Publish: React.FC = () => (
  <AbsoluteFill style={{ background: C.mint }}>
    <AbsoluteFill style={{ background: DOTS }} />
    <div style={{ position: "absolute", left: 120, top: 130, width: 900 }}>
      <Label from={4} color={C.forest}>3 · Notify</Label>
      <div style={{ height: 22 }} />
      <Words text="Everyone knows." from={10} size={118} align="left" color={C.forest} />
      <div style={{ height: 6 }} />
      <Words text="Posted once." from={34} size={118} align="left" color={C.forest} accent={{ words: ["once"], color: "#3C9A3F" }} />
    </div>
    <div style={{ position: "absolute", left: 120, top: 560, display: "grid", gap: 18 }}>
      <Toast from={80} name="CSC 300L Squad" body="Chirp: 📚 NEW ASSIGNMENT" />
      <Toast from={96} name="CSC 300L Squad" body="CSC 301 – Data Structures" />
      <Toast from={112} name="CSC 300L Squad" body="📎 Original Assignment: Attached." />
    </div>
    <PhoneStage cx={1440} scale={1.1} enter={0} zoom={{ from: 70, to: 120, scale: 1.42, oy: 70 }}>
      <ChatScreen title="CSC 300L Squad" subtitle="Ade, Tobi, Chioma, You">
        <ChatStack items={ITEMS} width={SCREEN_W} height={CHAT_H} maxW={380} size={19} line={25} />
      </ChatScreen>
    </PhoneStage>
    <Sfx name="whoosh" at={2} volume={0.5} />
    <Sfx name="chirp" at={22} volume={0.8} />
    <Sfx name="recv" at={40} volume={0.7} />
    <Sfx name="buzz" at={80} volume={0.3} />
    <Sfx name="pip3" at={80} volume={0.6} />
    <Sfx name="pip4" at={96} volume={0.6} />
    <Sfx name="pip5" at={112} volume={0.6} />
  </AbsoluteFill>
);
