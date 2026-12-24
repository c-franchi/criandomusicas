import { test } from "node:test";
import assert from "node:assert/strict";
import { formatGiftOfferPrice, giftEuroAmount, giftMarketQuote, formatGiftRecordedAmount } from "./gift-price-display.ts";

const gift = {
  product: "digital",
  music_source: "new",
  duration_seconds: null,
  has_card: true,
  details: { fulfillment: "self_print" },
};

test("Italian short-song offers use the exact live EUR prices", () => {
  const short = { ...gift, product: "short", duration_seconds: 15, has_card: false };
  assert.equal(formatGiftOfferPrice(990, short, "it"), "4,99 €");
  assert.equal(formatGiftOfferPrice(990, { ...short, duration_seconds: 30 }, "it-IT"), "7,99 €");
});

test("Italian card bundles and existing-song cards use their own live EUR prices", () => {
  assert.equal(formatGiftOfferPrice(990, { ...gift, duration_seconds: 15 }, "it"), "9,99 €");
  assert.equal(formatGiftOfferPrice(990, { ...gift, duration_seconds: 30 }, "it"), "12,99 €");
  assert.equal(formatGiftOfferPrice(4990, gift, "it"), "24,99 €");
  assert.equal(formatGiftOfferPrice(990, { ...gift, music_source: "existing" }, "it"), "4,99 €");
});

test("the short-song card add-on is included in the displayed Italian total", () => {
  const short = { ...gift, product: "short", duration_seconds: 15, has_card: true };
  assert.equal(formatGiftOfferPrice(990, short, "it"), "9,98 €");
  assert.equal(giftEuroAmount({ ...short, has_card: false }), 499);
  assert.equal(giftEuroAmount(short), 998);
});

test("Brazilian offers remain in BRL and unconfigured Italian physical delivery has no invented price", () => {
  assert.equal(formatGiftOfferPrice(990, gift, "pt-BR"), "R$ 9,90");
  assert.equal(formatGiftOfferPrice(990, { ...gift, product: "physical" }, "it"), null);
});

test('foreign short-card quotes work even when Brazilian 30s price is inactive', () => {
  const short = { ...gift, product: 'short', duration_seconds: 30, has_card: false };
  const catalog = { prices: [{ id: 'gift_short_30', price_cents: 0, price_promo_cents: null, is_active: false }], operations: {} };
  assert.equal(giftMarketQuote(short, 'IT', catalog), 799);
  assert.equal(giftMarketQuote({ ...short, has_card: true }, 'IT', catalog), 1298);
  assert.equal(giftMarketQuote(short, 'BR', catalog), null);
});
test('unknown access and unconfigured physical EUR prices remain closed', () => {
  assert.equal(giftMarketQuote(gift, null), null);
  assert.equal(giftMarketQuote({ ...gift, product: 'physical' }, 'IT'), null);
});
test('recorded EUR amounts are never converted from BRL when tracking a gift', () => {
  assert.equal(formatGiftRecordedAmount(799, 'EUR', 'it'), '7,99 €');
  assert.equal(formatGiftRecordedAmount(990, 'BRL', 'pt-BR'), 'R$ 9,90');
});
