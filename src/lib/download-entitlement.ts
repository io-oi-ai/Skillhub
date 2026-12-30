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
