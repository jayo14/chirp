import { ImageResponse } from 'next/og';

export const runtime = 'edge';

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          fontSize: 120,
          background: '#1B5E3B',
          width: 1200,
          height: 630,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#FAF8EE',
          fontFamily: 'Nunito, sans-serif',
        }}
      >
        <div style={{ fontSize: 90, fontWeight: 900, letterSpacing: '-0.05em' }}>
          Chirp
        </div>
        <div style={{ fontSize: 48, marginTop: 20, fontWeight: 600, opacity: 0.9 }}>
          Never miss an assignment again
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
    }
  );
}
