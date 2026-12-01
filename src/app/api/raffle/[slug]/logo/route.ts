import { checkoutEnabled } from '@/lib/checkout/guest-session';
import { getPublicRaffle } from '@/lib/checkout/public-raffle';
import { NextRequest, NextResponse } from 'next/server';
import { getRaffleBySlug } from '@/lib/firebase/raffles';

const ALLOWED_RASTER_MIMES: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

const ALLOWED_REDIRECT_HOSTS = new Set([
  'fastrifa.facilfast.site',
  'fastrifa.vercel.app',
  'firebasestorage.googleapis.com',
  'storage.googleapis.com',
]);

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    if (!slug) {
      return new NextResponse('Slug não informado', { status: 400 });
    }

    const raffle = await (checkoutEnabled() ? getPublicRaffle('slug', slug) : getRaffleBySlug(slug));
    if (!raffle) {
      return NextResponse.redirect(new URL('/icone-isolado.png', req.url));
    }

    // Prefere a logo da marca do criador; se não tiver, usa a foto do prêmio
    const rawImage = raffle.brand_logo_url || raffle.prize_image_url;

    if (!rawImage) {
      return NextResponse.redirect(new URL('/icone-isolado.png', req.url));
    }

    // Se for dataURL raster segura (base64), bloqueando SVG ativo
    if (rawImage.startsWith('data:image/')) {
      const match = rawImage.match(/^data:image\/([a-zA-Z0-9]+);base64,(.+)$/);
      if (match) {
        const contentType = ALLOWED_RASTER_MIMES[match[1].toLowerCase()];
        if (contentType) {
          const buffer = Buffer.from(match[2], 'base64');

          return new NextResponse(buffer, {
            status: 200,
            headers: {
              'Content-Type': contentType,
              'Content-Length': buffer.length.toString(),
              'Content-Disposition': 'inline',
              'X-Content-Type-Options': 'nosniff',
              'Content-Security-Policy': "default-src 'none'; sandbox",
              'Cache-Control': 'public, max-age=86400, stale-while-revalidate=43200',
            },
          });
        }
      }
      return NextResponse.redirect(new URL('/icone-isolado.png', req.url));
    }

    // Se for URL externa HTTP/HTTPS confiável na allowlist: redireciona sem open redirect arbitrário
    if (rawImage.startsWith('https://') || rawImage.startsWith('http://')) {
      try {
        const parsed = new URL(rawImage);
        const host = parsed.hostname.toLowerCase();
        const isSameDevHost = parsed.protocol === 'http:' && host === req.nextUrl.hostname.toLowerCase();
        const isTrustedHost = host === req.nextUrl.hostname.toLowerCase() || ALLOWED_REDIRECT_HOSTS.has(host);
        if ((parsed.protocol === 'https:' || isSameDevHost) && isTrustedHost) {
          return NextResponse.redirect(parsed.toString());
        }
      } catch {
        // cai para fallback local
      }
    }

    return NextResponse.redirect(new URL('/icone-isolado.png', req.url));
  } catch (err) {
    console.error('Erro na rota de logo da rifa:', err);
    return NextResponse.redirect(new URL('/icone-isolado.png', req.url));
  }
}
