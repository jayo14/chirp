import React from "react";
import { useCurrentFrame } from "remotion";
import { Phone, PW, PH } from "./phone";
import { easeOut, prog } from "./ui";

/** Phone on a 3D stage: entrance, idle float, optional camera zoom. */
export const PhoneStage: React.FC<{
  cx: number;
  cy?: number;
  scale?: number;
  enter?: number;
  zoom?: { from: number; to: number; scale: number; oy?: number };
  children: React.ReactNode;
}> = ({ cx, cy = 540, scale = 1.08, enter = 0, zoom, children }) => {
  const frame = useCurrentFrame();
  const e = prog(frame, enter, 28, easeOut);
  const float = Math.sin(frame / 22) * 6;
  const z = zoom ? prog(frame, zoom.from, zoom.to - zoom.from) : 0;
  const s = scale + (zoom ? (zoom.scale - scale) * z : 0);
  const oy = zoom?.oy ?? 50;
  return (
    <div style={{ position: "absolute", left: cx - PW / 2, top: cy - PH / 2, perspective: 2400 }}>
      <div
        style={{
          transform: `translate3d(${(1 - e) * 260}px, ${(1 - e) * 80 + float}px, 0) rotateY(${-10 + 6 * e}deg) rotateX(${2 * (1 - e)}deg) scale(${s * (0.92 + 0.08 * e)})`,
          transformOrigin: `50% ${oy}%`,
          opacity: e,
        }}
      >
        <Phone>{children}</Phone>
      </div>
    </div>
  );
};
