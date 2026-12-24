import liveCatalog from "../../docs/stripe-italy-live-catalog.json" with { type: "json" };
import { giftPlanId, quoteGift, type GiftPrice, type GiftOperations, type MusicalGift } from "./gifts.ts";
import { getLocalizedPrice } from "./i18n-format.ts";

interface GiftOffer {
  product: string;
  music_source: string;
  duration_seconds: number | null;
  has_card: boolean;
}

const italianPrices = new Map(
  liveCatalog.products.map((product) => [product.plan_id, product.unit_amount]),
);

/** Market quote is independent of inactive Brazilian plans; unknown access stays closed. */
export function giftMarketQuote(
  gift: Pick<MusicalGift, 'product' | 'music_source' | 'duration_seconds' | 'has_card' | 'details'>,
  country: string | null,
  catalog?: { prices: GiftPrice[]; operations: GiftOperations },
): number | null {
  if (!country) return null;
  if (country !== 'BR') return giftEuroAmount(gift);
  return catalog ? quoteGift(gift, catalog.prices, catalog.operations) : null;
}

export function formatGiftMarketQuote(cents: number, country: string, language: string): string {
  return formatGiftRecordedAmount(cents, country === 'BR' ? 'BRL' : 'EUR', language);
}

/** Existing payments follow their recorded currency, never the visitor's current market. */
export function formatGiftRecordedAmount(cents: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language, { style: 'currency', currency: currency.toUpperCase() }).format(cents / 100);
}

const formatEur = (cents: number) =>
  new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(cents / 100);

/**
 * Formats a new gift offer without reinterpreting an existing payment.
 * Italian offers use the verified live EUR catalog, never a BRL conversion.
 */
export function giftEuroAmount(gift: GiftOffer): number | null {
  // The live Italian catalog currently has no physical-card or shipping prices.
  if (gift.product === "physical") return null;
  const basePrice = italianPrices.get(giftPlanId(gift as Pick<MusicalGift, "product" | "music_source" | "duration_seconds">));
  if (basePrice === undefined) return null;
  const cardPrice = gift.product === "short" && gift.has_card
    ? italianPrices.get("gift_short_card")
    : 0;
  return cardPrice === undefined ? null : basePrice + cardPrice;
}

export function formatGiftOfferPrice(
  brlCents: number,
  gift: GiftOffer,
  language: string,
): string | null {
  if (!language.toLowerCase().startsWith("it")) {
    return getLocalizedPrice(brlCents, language).formatted;
  }
  const amount = giftEuroAmount(gift);
  return amount === null ? null : formatEur(amount);
}
