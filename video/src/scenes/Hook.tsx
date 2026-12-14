import React from "react";
import { AbsoluteFill, interpolate, useCurrentFrame } from "remotion";
import { C, DOTS_LIGHT, F } from "../theme";
import { ChatStack, Item } from "../components/chat";
import { Grain, Sfx, Words, easeIn, easeOut, prog } from "../components/ui";

const POOL: [string, string, string][] = [
  ["Chioma", "#F4A261", "good morning everyone 🙏"],
  ["Tobi", "#6EC6FF", "morning"],
  ["Funmi", "#E58BD0", "who has the note for Friday?"],
  ["Ife", "#6EC6FF", "lecture hold today?"],
  ["Emeka", "#FFD166", "🤣🤣🤣🤣"],
  ["Sodiq", "#B8A1FF", "abeg send the pdf"],
  ["Ade · Course rep", "#7AC943", "📌 Assignment 3 is due Friday, 5PM. Submit on time!"],
  ["Tobi", "#6EC6FF", "wait what's due??"],
  ["Chioma", "#F4A261", "is it Monday or Tuesday?"],
  ["Emeka", "#FFD166", "😭😭😭"],
  ["Funmi", "#E58BD0", "who is going to the library"],
  ["Sodiq", "#B8A1FF", "pls add me to the other group"],
  ["Ife", "#6EC6FF", "anybody have a charger"],
  ["Tobi", "#6EC6FF", "assignment? which assignment"],
  ["Emeka", "#FFD166", "deadline was yesterday?!"],
  ["Chioma", "#F4A261", "...nobody told me"],
  ["Funmi", "#E58BD0", "see ehn"],
  ["Sodiq", "#B8A1FF", "👀"],
];

const buildItems = (): Item[] => {
  const items: Item[] = [];
  let t = -70;
  for (let i = 0; i < 46; i++) {
    const [sender, col, text] = POOL[i < POOL.length ? i : (i * 7 + 3) % POOL.length];
    const isTarget = i === 6;
    items.push({
      id: `m${i}`,
      at: Math.round(t),
      side: i % 9 === 5 ? "out" : "in",
      sender: i % 9 === 5 || i % 2 === 1 ? undefined : sender,
      senderColor: col,
      text: i % 9 === 5 ? "huh?" : text,
      time: "9:" + String(2 + Math.floor(i / 3)).padStart(2, "0") + " AM",
      glow: isTarget ? [Math.round(t) + 4, Math.round(t) + 52] : undefined,
    });
    t += Math.max(2.4, 22 * Math.pow(0.9, i));
  }
  return items;
};

const ITEMS = buildItems();

export const Hook: React.FC = () => {
  const frame = useCurrentFrame();
  const count = Math.floor(interpolate(frame, [0, 218], [41, 287], { extrapolateRight: "clamp", easing: easeIn }));
  const push = interpolate(frame, [0, 240], [1, 1.07]);
  const shake = frame > 205 ? Math.sin(frame * 3.1) * (frame - 205) * 0.12 : 0;
  const black = prog(frame, 231, 9, easeIn);
  const numPulse = 1 + 0.05 * Math.max(0, Math.sin(frame * 0.9)) * prog(frame, 120, 40);

  return (
    <AbsoluteFill style={{ background: C.ink, overflow: "hidden" }}>
      <AbsoluteFill style={{ background: DOTS_LIGHT }} />
      <AbsoluteFill style={{ transform: `scale(${push}) translate(${shake}px, ${shake * 0.6}px)`, transformOrigin: "30% 50%" }}>
        {/* chat flood */}
        <div style={{ position: "absolute", right: 90, top: 0, width: 760, height: 1080 }}>
          <div style={{ position: "absolute", inset: 0, WebkitMaskImage: "linear-gradient(to bottom, transparent 0, #000 22%, #000 100%)", maskImage: "linear-gradient(to bottom, transparent 0, #000 22%, #000 100%)" }}>
            <ChatStack items={ITEMS} width={760} height={1080} theme="dark" maxW={560} size={25} line={32} gap={9} pad={26} fast />
          </div>
        </div>

        {/* left: counter + copy */}
        <div style={{ position: "absolute", left: 120, top: 190 }}>
          <div style={{ fontFamily: F.head, fontWeight: 900, fontSize: 300, lineHeight: 0.85, letterSpacing: "-0.06em", color: C.cream, transform: `scale(${numPulse})`, transformOrigin: "0 60%", fontVariantNumeric: "tabular-nums" }}>
            {count}
          </div>
          <div style={{ fontFamily: F.body, fontWeight: 700, fontSize: 38, letterSpacing: "0.16em", textTransform: "uppercase", color: "rgba(250,248,238,.55)", marginTop: 14 }}>
            unread messages
          </div>
        </div>
        <div style={{ position: "absolute", left: 120, top: 640, width: 800 }}>
          {frame < 150 && <Words text="Your assignment is in there somewhere." from={38} size={70} align="left" exit={140} accent={{ words: ["assignment"], color: C.fresh }} />}
          {frame >= 146 && <Words text="It's due tomorrow." from={150} size={82} align="left" color={C.coral} />}
        </div>
      </AbsoluteFill>
      <Grain />
      <AbsoluteFill style={{ background: "#000", opacity: black }} />

      {/* sound */}
      <Sfx name="buzz" at={6} volume={0.35} />
      <Sfx name="recv" at={22} volume={0.5} />
      <Sfx name="recv" at={42} volume={0.4} />
      <Sfx name="chirp" at={66} volume={0.35} />
      <Sfx name="buzz" at={96} volume={0.35} />
      <Sfx name="buzz" at={128} volume={0.4} />
      <Sfx name="buzz" at={152} volume={0.45} />
      <Sfx name="buzz" at={172} volume={0.45} />
      <Sfx name="buzz" at={190} volume={0.5} />
      <Sfx name="buzz" at={204} volume={0.5} />
      <Sfx name="buzz" at={216} volume={0.55} />
      <Sfx name="slam" at={150} volume={0.5} />
      <Sfx name="thud" at={229} volume={0.9} />
    </AbsoluteFill>
  );
};
