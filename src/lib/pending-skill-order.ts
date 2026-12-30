import { getSingleSkillProductId } from "@/lib/billing";
import type { createSupabaseAdmin } from "@/lib/supabase-admin";

export async function findPendingSingleSkillOrder(
  client: ReturnType<typeof createSupabaseAdmin>,
  userId: string,
  skillId: string
) {
  const result = await client
    .from("billing_orders")
    .select("order_id")
    .eq("user_id", userId)
    .eq("product_id", getSingleSkillProductId())
    .eq("environment", process.env.PANCAKE_ENTITLEMENT_MODE ?? "prod")
    .eq("status", "completed")
    .eq("metadata->metadata->>skillId", skillId)
    .maybeSingle();

  return result;
}
