import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { normalizeDiscountConfig } from '@/lib/discounts';
import { RESERVED_ROOT_SLUGS, sanitizePrizeKeyword } from '@/lib/raffle-urls';
import type { Raffle } from '@/types/database.types';

export async function getPublicRaffle(field: 'id' | 'slug' | 'short_code', value: string, slug?: string) {
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(value)) return null;
  const raffles = getServerFirestore().collection('raffles');
  const snapshots = field === 'id' ? [await raffles.doc(value).get()] : (await raffles.where(field, '==', value).get()).docs;
  for (const snapshot of snapshots) {
    const data = snapshot.data() as Raffle | undefined;
    if (!data || data.status === 'draft' || snapshot.id === 'demo-raffle-01' || data.slug === 'iphone-16-pro-max' ||
      (slug && data.prize_keyword && data.prize_keyword !== slug)) continue;
    const {
      title, subtitle, slug: raffleSlug, brand_slug, prize_keyword, short_code, description,
      prize_image_url, prize_images, ticket_price, total_tickets, status, winner_ticket, winner_name,
      draw_date, brand_name, brand_logo_url, brand_color, created_at, updated_at,
    } = data;
    return {
      id: snapshot.id, title, subtitle, slug: raffleSlug, brand_slug, prize_keyword, short_code,
      description, prize_image_url, prize_images, ticket_price, total_tickets, status, winner_ticket,
      winner_name, draw_date, brand_name, brand_logo_url, brand_color, created_at, updated_at,
      discount_config: normalizeDiscountConfig(data.discount_config),
    };
  }
  return null;
}

export async function getPublicRaffleByBrandPath(brand: string, keyword: string, code: string) {
  if (RESERVED_ROOT_SLUGS.has(brand.toLowerCase())) return null;
  const cleanKeyword = sanitizePrizeKeyword(keyword);
  const cleanCode = code.toLowerCase().trim();
  if (!cleanKeyword || !cleanCode) return null;
  return await getPublicRaffle('slug', cleanKeyword + '-' + cleanCode)
    ?? getPublicRaffle('short_code', cleanCode, cleanKeyword);
}
