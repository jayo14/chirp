import type { NextRequest } from 'next/server';

/** Chirp's number as a contact card. A real file, because phones open it straight in Contacts. */
export function GET(request: NextRequest) {
  const number = request.nextUrl.searchParams.get('number') ?? '';
  if (!/^\d{10,15}$/.test(number)) return new Response('Not found', { status: 404 });
  const card = ['BEGIN:VCARD', 'VERSION:3.0', 'N:;Chirp;;;', 'FN:Chirp', `TEL;TYPE=CELL:+${number}`, 'END:VCARD', ''].join('\r\n');
  return new Response(card, { headers: { 'Content-Type': 'text/vcard; charset=utf-8', 'Content-Disposition': 'attachment; filename="Chirp.vcf"' } });
}
