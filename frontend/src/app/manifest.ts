import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Chirp',
    short_name: 'Chirp',
    description: 'The WhatsApp assistant that keeps your whole class on track.',
    start_url: '/',
    display: 'standalone',
    background_color: '#FAF8EE',
    theme_color: '#1B5E3B',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
