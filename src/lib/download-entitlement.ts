export interface DownloadEntitlementInput {
  paid: boolean;
  isAuthor: boolean;
  hasPurchase: boolean;
  profile?: {
    plan?: string | null;
    subscription_downloads_remaining?: number | null;
    is_pro?: boolean | null;
    subscription_status?: string | null;
  } | null;
}

export type DownloadEntitlement =
  | { allowed: true; source: "free" | "author" | "purchase" | "subscription"; consume: boolean }
  | { allowed: false; reason: "purchase_required" | "subscription_entitlement_pending"; canPurchase: boolean };

export function evaluateDownloadEntitlement(input: DownloadEntitlementInput): DownloadEntitlement {
  if (!input.paid) return { allowed: true, source: "free", consume: false };
  if (input.isAuthor) return { allowed: true, source: "author", consume: false };
  if (input.hasPurchase) return { allowed: true, source: "purchase", consume: false };

  const profile = input.profile;
  if (profile?.plan === "pro" && (profile.subscription_downloads_remaining ?? 0) > 0) {
    return { allowed: true, source: "subscription", consume: true };
  }
  if (profile?.is_pro && profile.subscription_status !== "past_due" && profile.plan !== "pro") {
    return { allowed: false, reason: "subscription_entitlement_pending", canPurchase: false };
  }
  return { allowed: false, reason: "purchase_required", canPurchase: true };
}

export interface PancakeOrderLinkInput {
  orderId: string;
  mode: string;
  entitlementMode: string;
  productId: string | null;
  singleSkillProductId: string;
  metadataUserId: string | null;
  profileId: string | null;
  skillId: unknown;
}

export function isTrustedSingleSkillOrder(input: PancakeOrderLinkInput) {
  return Boolean(
    input.orderId &&
    input.mode === input.entitlementMode &&
    input.productId === input.singleSkillProductId &&
    input.metadataUserId &&
    input.profileId === input.metadataUserId &&
    typeof input.skillId === "string" &&
    input.skillId
  );
}
