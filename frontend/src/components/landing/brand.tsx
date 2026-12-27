import { BrandMark } from '@/components/brand-mark';

/** Chirp mark. `cut` is the colour of whatever sits behind it, used for the eye. */
export function Logo({ size = 34, color = '#1B5E3B', cut = '#FAF8EE' }: { size?: number; color?: string; cut?: string }) {
  return <BrandMark size={size} color={color} eye={cut} />;
}

/** The Chirp mascot holding a checklist. */
export function Mascot({ width = 200, className = '' }: { width?: number; className?: string }) {
  return (
    <svg className={className} width={width} height={(width * 250) / 260} viewBox="0 0 260 250" role="img" aria-label="Chirp mascot holding a checklist">
      <g stroke="#7AC943" strokeWidth="13" strokeLinecap="round"><path d="M176 14l-4 26" /><path d="M205 34l-17 20" /><path d="M226 66l-26 7" /></g>
      <path d="M118 40C64 40 24 78 24 128c0 27 11 49 30 65l-14 46 56-27c7 2 14 3 22 3 54 0 94-39 94-88S172 40 118 40z" fill="#1B5E3B" />
      <path d="M208 100l36 24-36 24z" fill="#7AC943" stroke="#7AC943" strokeWidth="10" strokeLinejoin="round" />
      <path d="M150 98q13-16 26 0" fill="none" stroke="#FAF8EE" strokeWidth="9" strokeLinecap="round" />
      <path d="M70 140q30 30 68 14" fill="none" stroke="#7AC943" strokeWidth="11" strokeLinecap="round" />
      <g transform="translate(150 128) rotate(9)">
        <rect width={76} height={98} rx="10" fill="#FAF8EE" stroke="#1B5E3B" strokeWidth="4" />
        <g stroke="#1B5E3B" strokeWidth="4" strokeLinecap="round" fill="none"><path d="M16 30l6 6 10-12M42 30h22M16 54l6 6 10-12M42 54h22M16 78l6 6 10-12M42 78h22" /></g>
      </g>
    </svg>
  );
}
