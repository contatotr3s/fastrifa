import { NextRequest, NextResponse } from 'next/server';
import { checkoutEnabled } from '@/lib/checkout/guest-session';
import { getPublicRaffle } from '@/lib/checkout/public-raffle';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'no-store' };

export async function GET(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json(null, { status: 503, headers });
  const { searchParams } = request.nextUrl;
  const field = searchParams.get('field');
  const value = searchParams.get('value');
  if (!value || (field !== 'id' && field !== 'slug' && field !== 'short_code')) {
    return NextResponse.json(null, { status: 400, headers });
  }
  try {
    const raffle = await getPublicRaffle(field, value, searchParams.get('keyword') ?? undefined);
    return NextResponse.json(raffle, { status: raffle ? 200 : 404, headers });
  } catch {
    return NextResponse.json(null, { status: 503, headers });
  }
}
