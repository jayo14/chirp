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
        <svg width="200" height="200" viewBox="0 0 100 100">
          <circle cx="48" cy="46" r="36" fill="#FAF8EE" />
          <path d="M24 66L12 92L42 80Z" fill="#FAF8EE" />
          <path d="M82 35L97 46L82 57Z" fill="#7AC943" />
          <circle cx="63" cy="37" r="5.5" fill="#1B5E3B" />
        </svg>
        <div style={{ fontSize: 90, fontWeight: 900, letterSpacing: '-0.05em' }}>
          chirp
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
