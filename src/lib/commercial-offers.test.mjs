import test from 'node:test';
import assert from 'node:assert/strict';
import { availableOffers, preferredOffer, fullSongQuote, offerPath } from './commercial-offers.ts';
import { formatGiftMarketQuote } from './gift-price-display.ts';
const price = (id, is_active, price_cents, price_promo_cents = null) => ({ id, name: id, is_active, price_cents, price_promo_cents });
const catalog = { prices: [
  price('gift_digital_new', false, 0), price('gift_digital_new_30', false, 0),
  price('gift_digital_new_15', true, 990), price('gift_digital_existing', false, 0),
  price('gift_short_15', true, 990), price('gift_short_30', false, 0),
  price('gift_physical_new_15', false, 0),
], operations: {physical_enabled: true, print_format:'A5', pickup_enabled:false, shipping_enabled:false, shipping_fee_cents:null} };
test('BR catalog reproduces verified inactive defaults and presents the available 15-second option', () => {
  for (const product of ['digital','short']) {
    const offers = availableOffers(product, 'BR', catalog);
    assert.equal(offers.length, 1);
    assert.equal(preferredOffer(offers).duration, 15);
    assert.equal(offers[0].cents, 990);
    assert.match(offerPath(offers[0]), /origem=new&duracao=15$/);
  }
  assert.deepEqual(availableOffers('physical','BR',catalog),[]);
});
test('does not invent prices when catalog/market is unavailable or all rows are inactive', () => {
  assert.deepEqual(availableOffers('digital','BR'), []);
  assert.deepEqual(availableOffers('digital',null,catalog), []);
  assert.equal(preferredOffer([]),null);
  assert.equal(fullSongQuote('BR',price('single',false,990)),null);
  assert.equal(fullSongQuote('BR',price('single',true,990,0)),null);
});
test('IT uses its verified EUR offers independently of the BR inactive rows and never offers physical cards', () => {
  const offers = availableOffers('digital','IT',catalog);
  assert.deepEqual(offers.map(o=>o.cents),[2499,1299,999,499]);
  assert.equal(preferredOffer(offers).duration,null);
  assert.equal(preferredOffer(offers,{source:'new',duration:15}).cents,999);
  assert.deepEqual(availableOffers('physical','IT',catalog),[]);
  assert.equal(fullSongQuote('IT'),1999);
  assert.match(formatGiftMarketQuote(999,'IT','it'),/9,99/);
  assert.match(formatGiftMarketQuote(990,'BR','it'),/BRL|R\$/);
});
test('verified active single price remains unchanged in Brazil', () => {
  assert.equal(fullSongQuote('BR',price('single',true,990)),990);
});
