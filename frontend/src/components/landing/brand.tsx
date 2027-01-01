import { BrandMark } from '@/components/brand-mark';

/** Chirp mark. `cut` is the colour of whatever sits behind it, used for the eye. */
export function Logo({ size = 34, color = '#1B5E3B', cut = '#FAF8EE' }: { size?: number; color?: string; cut?: string }) {
  return <BrandMark size={size} color={color} eye={cut} />;
}
