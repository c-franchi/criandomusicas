// @ts-nocheck -- Bun's test module is resolved by Bun, not the frontend TypeScript config.
import { expect, test } from "bun:test";
import { itLiveGiftQuote, itLiveItemForOrderPlan } from "../../supabase/functions/_shared/itLiveCheckout";
import { euroAmountForPlan } from "./order-price-display";

test("3-song package costs €49,99 in Italy", () => {
  expect(itLiveItemForOrderPlan("package")?.unit_amount).toBe(4999);
  expect(euroAmountForPlan("package")).toBe(4999);
});
test("package is cheaper than 3 single songs", () => {
  expect(euroAmountForPlan("package")).toBeLessThan(3 * euroAmountForPlan("single"));
});
test("single song stays €19,99", () => {
  expect(itLiveItemForOrderPlan("single")?.unit_amount).toBe(1999);
});
test("15-second gift uses its own €4,99 catalog item", () => {
  const quote = itLiveGiftQuote({ product: "short", music_source: "new", duration_seconds: 15, has_card: false, plan_id: "gift_short_15" });
  expect(quote?.amount).toBe(499);
  expect(quote?.item.price_id).toBe("price_1UewUePdfOmvIwtReQRhmIWt");
});
test("15-second gift card add-on totals €9,98 without converting BRL", () => {
  const quote = itLiveGiftQuote({ product: "short", music_source: "new", duration_seconds: 15, has_card: true, plan_id: "gift_short_15" });
  expect(quote?.amount).toBe(998);
});
test("physical gifts have no invented EUR shipping price", () => {
  expect(itLiveGiftQuote({ product: "physical", music_source: "new", duration_seconds: 15, has_card: true, plan_id: "gift_physical_new_15" })).toBeNull();
});
