import React from "react";
import { C, F } from "../theme";
import { LogoMark } from "./ui";

export const PW = 440;
export const PH = 900;
export const SCREEN_W = PW - 24;
export const SCREEN_H = PH - 24;
export const HEADER_H = 86;
export const INPUT_H = 74;
export const STATUS_H = 44;
export const CHAT_H = SCREEN_H - STATUS_H - HEADER_H - INPUT_H;

export const Phone: React.FC<{ children: React.ReactNode; shadow?: boolean }> = ({ children, shadow = true }) => (
  <div
    style={{
      position: "relative",
      width: PW,
      height: PH,
      borderRadius: 68,
      background: "linear-gradient(145deg,#1d2723,#0b100e)",
      padding: 12,
      boxShadow: shadow
        ? "0 70px 120px -30px rgba(0,0,0,.55), 0 0 0 2px #2a3631 inset, 0 0 0 1px rgba(255,255,255,.06)"
        : undefined,
    }}
  >
    <div style={{ position: "relative", width: SCREEN_W, height: SCREEN_H, borderRadius: 56, overflow: "hidden", background: C.waBg }}>
      {children}
    </div>
    {/* dynamic island */}
    <div style={{ position: "absolute", top: 26, left: "50%", transform: "translateX(-50%)", width: 118, height: 32, borderRadius: 20, background: "#050807" }} />
  </div>
);

const Wallpaper: React.FC = () => (
  <div
    style={{
      position: "absolute",
      inset: 0,
      background: `radial-gradient(circle at 2px 2px, rgba(27,94,59,.08) 2px, transparent 0) 0 0/36px 36px, ${C.waBg}`,
    }}
  />
);

export const ChatScreen: React.FC<{
  title: string;
  subtitle: string;
  avatar?: "bot" | "group";
  children: React.ReactNode;
  typingText?: string;
  time?: string;
}> = ({ title, subtitle, avatar = "group", children, typingText, time = "9:41" }) => (
  <div style={{ position: "absolute", inset: 0, fontFamily: F.body }}>
    <Wallpaper />
    {/* status bar + header */}
    <div style={{ position: "absolute", top: 0, left: 0, right: 0, height: STATUS_H + HEADER_H, background: C.forest, color: "#fff", zIndex: 3 }}>
      <div style={{ height: STATUS_H, display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 34px 0", fontWeight: 700, fontSize: 17 }}>
        <span>{time}</span>
        <span style={{ letterSpacing: 2, fontSize: 14 }}>▂▄▆ ▮▮▯</span>
      </div>
      <div style={{ height: HEADER_H, display: "flex", alignItems: "center", gap: 12, padding: "0 16px 0 14px" }}>
        <span style={{ fontSize: 28, opacity: 0.9, marginRight: -2 }}>‹</span>
        <div style={{ width: 50, height: 50, borderRadius: 50, background: avatar === "bot" ? C.cream : C.mint, display: "grid", placeItems: "center", flex: "none" }}>
          {avatar === "bot" ? <LogoMark size={34} color={C.forest} cut={C.cream} /> : <span style={{ fontFamily: F.head, fontWeight: 900, color: C.forest, fontSize: 22 }}>CS</span>}
        </div>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontWeight: 700, fontSize: 21, lineHeight: 1.15, whiteSpace: "nowrap" }}>{title}</div>
          <div style={{ fontSize: 14.5, opacity: 0.8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{typingText ?? subtitle}</div>
        </div>
      </div>
    </div>
    {/* chat body */}
    <div style={{ position: "absolute", top: STATUS_H + HEADER_H, left: 0, width: SCREEN_W, height: CHAT_H, zIndex: 1 }}>{children}</div>
    {/* input bar */}
    <div style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: INPUT_H, background: "#F0F2F5", zIndex: 3, display: "flex", alignItems: "center", gap: 10, padding: "0 14px 10px" }}>
      <div style={{ flex: 1, height: 46, borderRadius: 24, background: "#fff", display: "flex", alignItems: "center", padding: "0 18px", color: "#8696A0", fontSize: 19 }}>Message</div>
      <div style={{ width: 46, height: 46, borderRadius: 46, background: C.forest, display: "grid", placeItems: "center", color: "#fff", fontSize: 22 }}>●</div>
    </div>
  </div>
);
