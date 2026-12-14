import React from "react";
import { AbsoluteFill, Audio, Composition, Sequence, staticFile } from "remotion";
import { loadFonts } from "./fonts";
import { FPS, HEIGHT, S, TOTAL, WIDTH } from "./timeline";
import { Wipe } from "./components/ui";
import { C } from "./theme";
import { Hook } from "./scenes/Hook";
import { Cost } from "./scenes/Cost";
import { Reveal } from "./scenes/Reveal";
import { Capture } from "./scenes/Capture";
import { Publish } from "./scenes/Publish";
import { Remember } from "./scenes/Remember";
import { Digest } from "./scenes/Digest";
import { Settled } from "./scenes/Settled";
import { Cta } from "./scenes/Cta";

loadFonts();

const Scene: React.FC<{ k: keyof typeof S; children: React.ReactNode }> = ({ k, children }) => (
  <Sequence from={S[k].from} durationInFrames={S[k].dur} name={k}>
    {children}
  </Sequence>
);

export const ChirpLaunch: React.FC = () => (
  <AbsoluteFill style={{ background: C.ink }}>
    <Audio src={staticFile("audio/music.wav")} volume={0.62} />
    <Scene k="hook"><Hook /></Scene>
    <Scene k="cost"><Cost /></Scene>
    <Scene k="reveal"><Reveal /></Scene>
    <Scene k="capture"><Capture /></Scene>
    <Scene k="publish"><Publish /></Scene>
    <Scene k="remember"><Remember /></Scene>
    <Scene k="digest"><Digest /></Scene>
    <Scene k="settled"><Settled /></Scene>
    <Scene k="cta"><Cta /></Scene>
    <Wipe at={S.capture.from} kind="left" color={C.forest} />
    <Wipe at={S.publish.from} kind="up" color={C.fresh} />
    <Wipe at={S.remember.from} kind="iris" color={C.forest} />
    <Wipe at={S.digest.from} kind="down" color={C.fresh} />
    <Wipe at={S.settled.from} kind="left" color={C.forest} />
    <Wipe at={S.cta.from} kind="iris" color={C.forest} />
  </AbsoluteFill>
);

export const RemotionRoot: React.FC = () => (
  <>
    <Composition id="ChirpLaunch" component={ChirpLaunch} durationInFrames={TOTAL} fps={FPS} width={WIDTH} height={HEIGHT} />
  </>
);
