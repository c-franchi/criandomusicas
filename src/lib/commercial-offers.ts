import { giftMarketQuote } from './gift-price-display.ts';
import { euroAmountForPlan } from './order-price-display.ts';
import type { GiftPrice, GiftOperations, MusicalGift } from './gifts.ts';

export type OfferProduct = MusicalGift['product'];
export type OfferSelection = { source: 'new' | 'existing'; duration: number | null };
export type GiftCatalog = { prices: GiftPrice[]; operations: GiftOperations };
export type AvailableOffer = OfferSelection & { product: OfferProduct; cents: number };

export function offerQuote(product: OfferProduct, selection: OfferSelection, country: string | null, catalog?: GiftCatalog): number | null {
  if (product === 'short' && (selection.source !== 'new' || ![15, 30].includes(selection.duration ?? 0))) return null;
  return giftMarketQuote({
    product, music_source: selection.source, duration_seconds: selection.source === 'existing' ? null : selection.duration,
    has_card: product !== 'short', details: { fulfillment: 'self_print' },
  }, country, catalog);
}

export function availableOffers(product: OfferProduct, country: string | null, catalog?: GiftCatalog): AvailableOffer[] {
  const choices: OfferSelection[] = (product === 'short' ? [30, 15] : [null, 30, 15])
    .map(duration => ({ source: 'new', duration }));
  if (product !== 'short') choices.push({ source: 'existing', duration: null });
  return choices.flatMap(selection => {
    const cents = offerQuote(product, selection, country, catalog);
    return cents === null ? [] : [{ ...selection, product, cents }];
  });
}

export function preferredOffer(offers: AvailableOffer[], desired?: OfferSelection | null): AvailableOffer | null {
  return offers.find(o => o.source === desired?.source && o.duration === desired?.duration) ||
    offers.find(o => o.source === 'new') || offers[0] || null;
}

export function fullSongQuote(country: string | null, single?: GiftPrice | null): number | null {
  if (!country) return null;
  const cents = country === 'BR' ? (single?.is_active ? single.price_promo_cents ?? single.price_cents : null) : euroAmountForPlan('single');
  return typeof cents === 'number' && Number.isInteger(cents) && cents > 0 ? cents : null;
}

export function offerPath(offer: AvailableOffer): string {
  const params = new URLSearchParams({ produto: offer.product, origem: offer.source, duracao: offer.duration === null ? 'normal' : String(offer.duration) });
  return '/presentes/novo?' + params.toString();
}
