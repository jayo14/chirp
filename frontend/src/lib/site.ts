/** Single source of truth for the public site URL. Set NEXT_PUBLIC_SITE_URL in production. */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000').replace(/\/+$/, '');

export const SITE_NAME = 'Chirp';

/** Public contact details. Unset values are hidden from the site rather than shown as placeholders. */
export const CONTACT_EMAIL = process.env.NEXT_PUBLIC_CONTACT_EMAIL || '';
export const BOT_NUMBER = (process.env.NEXT_PUBLIC_BOT_NUMBER || '').replace(/\D/g, '');
export const SOCIALS = [
  { name: 'Instagram', url: process.env.NEXT_PUBLIC_INSTAGRAM_URL || '' },
  { name: 'X', url: process.env.NEXT_PUBLIC_X_URL || '' },
  { name: 'LinkedIn', url: process.env.NEXT_PUBLIC_LINKEDIN_URL || '' },
].filter((s) => s.url);
