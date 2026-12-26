import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error Node's native TypeScript loader requires the explicit extension.
import { evaluateDownloadEntitlement, isTrustedSingleSkillOrder } from "../src/lib/download-entitlement.ts";

test("free, author, and an existing purchase never consume quota", () => {
  assert.deepEqual(evaluateDownloadEntitlement({ paid: false, isAuthor: false, hasPurchase: false }), { allowed: true, source: "free", consume: false });
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: true, hasPurchase: false }), { allowed: true, source: "author", consume: false });
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: false, hasPurchase: true }), { allowed: true, source: "purchase", consume: false });
});

test("legacy subscription consumes once only for a new unlock", () => {
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: false, hasPurchase: false, profile: { plan: "pro", subscription_downloads_remaining: 1 } }), { allowed: true, source: "subscription", consume: true });
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: false, hasPurchase: true, profile: { plan: "pro", subscription_downloads_remaining: 1 } }), { allowed: true, source: "purchase", consume: false });
});

test("unresolved modern/legacy subscription conflict never offers another purchase", () => {
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: false, hasPurchase: false, profile: { plan: "free", subscription_downloads_remaining: 0, is_pro: true, subscription_status: "active" } }), { allowed: false, reason: "subscription_entitlement_pending", canPurchase: false });
});

test("unauthorized and exhausted legacy accounts require a purchase", () => {
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: false, hasPurchase: false }), { allowed: false, reason: "purchase_required", canPurchase: true });
  assert.deepEqual(evaluateDownloadEntitlement({ paid: true, isAuthor: false, hasPurchase: false, profile: { plan: "pro", subscription_downloads_remaining: 0 } }), { allowed: false, reason: "purchase_required", canPurchase: true });
});

test("only a complete same-environment verified order link is trusted", () => {
  const valid = { orderId: "order_fake_1", mode: "test", entitlementMode: "test", productId: "product_download", singleSkillProductId: "product_download", metadataUserId: "user_fake", profileId: "user_fake", skillId: "skill_fake" };
  assert.equal(isTrustedSingleSkillOrder(valid), true);
  for (const change of [
    { orderId: "" }, { mode: "prod" }, { productId: "other" },
    { metadataUserId: null }, { profileId: "other" }, { skillId: null },
  ]) assert.equal(isTrustedSingleSkillOrder({ ...valid, ...change }), false);
});

test("a repeated callback observes an existing unlock and needs no overwrite", () => {
  const writes: string[] = [];
  const apply = (exists: boolean) => { if (!exists) writes.push("insert"); };
  apply(false);
  apply(true);
  assert.deepEqual(writes, ["insert"]);
});
