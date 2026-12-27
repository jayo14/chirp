import type { CSSProperties } from 'react';

/** Chirp speech-bubble mark. `cut` is the colour of whatever sits behind it. */
export function Logo({ size = 34, color = '#1B5E3B', cut = '#FAF8EE' }: { size?: number; color?: string; cut?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ color, ['--cut' as string]: cut } as CSSProperties}>
      <path d="M46 8C24 8 8 25 8 45c0 11 5 20 12 27l-6 18 22-9c4 1 7 1 10 1 22 0 38-17 38-37S68 8 46 8z" fill="currentColor" />
      <path d="M62 36a17 17 0 1 0 0 28" fill="none" stroke={cut} strokeWidth="13" strokeLinecap="round" />
    </svg>
  );
}

/** The Chirp mascot holding a checklist. */
export function Mascot({ width = 200, className = '' }: { width?: number; className?: string }) {
  return (
    <svg className={className} width={width} height={(width * 250) / 260} viewBox="0 0 260 250" role="img" aria-label="Chirp mascot holding a checklist">
      <g stroke="#7AC943" strokeWidth="13" strokeLinecap="round"><path d="M176 14l-4 26" /><path d="M205 34l-17 20" /><path d="M226 66l-26 7" /></g>
      <path d="M118 40C64 40 24 78 24 128c0 27 11 49 30 65l-14 46 56-27c7 2 14 3 22 3 54 0 94-39 94-88S172 40 118 40z" fill="#1B5E3B" />
      <circle cx="116" cy="120" r="58" fill="#E8F5E1" />
      <path d="M90 112q9-12 18 0M126 112q9-12 18 0" fill="none" stroke="#1B5E3B" strokeWidth="5" strokeLinecap="round" />
      <path d="M104 132q12 22 26 0z" fill="#1B5E3B" />
      <g transform="translate(150 128) rotate(9)">
        <rect width={76} height={98} rx="10" fill="#FAF8EE" stroke="#1B5E3B" strokeWidth="4" />
        <g stroke="#1B5E3B" strokeWidth="4" strokeLinecap="round" fill="none"><path d="M16 30l6 6 10-12M42 30h22M16 54l6 6 10-12M42 54h22M16 78l6 6 10-12M42 78h22" /></g>
      </g>
    </svg>
  );
}
