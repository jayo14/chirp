/** The Chirp mark: a chat bubble shaped like a bird. The one source for the logo. */
export function BrandMark({ size = 34, color = '#1B5E3B', beak = '#7AC943', eye = '#FAF8EE', className }: {
  size?: number; color?: string; beak?: string; eye?: string; className?: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" className={className}>
      <circle cx="48" cy="46" r="36" fill={color} />
      <path d="M24 66L12 92L42 80Z" fill={color} stroke={color} strokeWidth="6" strokeLinejoin="round" />
      <path d="M82 35L97 46L82 57Z" fill={beak} stroke={beak} strokeWidth="5" strokeLinejoin="round" />
      <circle cx="63" cy="37" r="5.5" style={{ fill: eye }} />
    </svg>
  );
}
