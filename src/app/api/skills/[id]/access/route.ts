import { NextRequest, NextResponse } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { createSupabaseServer } from "@/lib/supabase-server";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { findPendingSingleSkillOrder } from "@/lib/pending-skill-order";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const supabase = await createSupabaseServer();

  // Fetch skill info
  const { data: skill } = await supabase
    .from("skills")
    .select("id, price_type, price, user_id")
    .eq("id", id)
    .single();

  if (!skill) {
    return NextResponse.json({ error: "Skill not found" }, { status: 404 });
  }

  // Free skills are accessible to everyone
  if (skill.price_type === "free") {
    return NextResponse.json({ hasAccess: true, reason: "free_skill" });
  }

  // Paid skill — need auth
  const user = await getAuthUser();
  if (!user) {
    return NextResponse.json({ hasAccess: false, reason: "needs_purchase" });
  }

  // Author always has access to their own skill
  if (skill.user_id === user.id) {
    return NextResponse.json({ hasAccess: true, reason: "author" });
  }

  // Check if user has purchased this skill
  const { data: purchase, error: purchaseError } = await supabase
    .from("skill_purchases")
    .select("id")
    .eq("user_id", user.id)
    .eq("skill_id", id)
    .single();

  if (purchaseError && purchaseError.code !== "PGRST116") {
    return NextResponse.json({ error: "Unable to verify purchase" }, { status: 503 });
  }

  if (purchase) {
    return NextResponse.json({ hasAccess: true, reason: "purchased" });
  }

  const pendingOrder = await findPendingSingleSkillOrder(createSupabaseAdmin(), user.id, id);
  if (pendingOrder.error) {
    return NextResponse.json({ error: "Unable to verify pending payment" }, { status: 503 });
  }
  if (pendingOrder.data) {
    return NextResponse.json({
      hasAccess: false,
      canPurchase: false,
      reason: "payment_pending",
    }, { status: 409 });
  }

  // Check if user has an active subscription with remaining downloads
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("plan, subscription_downloads_remaining, is_pro, subscription_status")
    .eq("id", user.id)
    .single();

  if (profileError) {
    return NextResponse.json({ error: "Unable to verify subscription" }, { status: 503 });
  }

  if (
    profile?.plan === "pro" &&
    profile.subscription_downloads_remaining > 0
  ) {
    return NextResponse.json({
      hasAccess: true,
      reason: "subscription",
      remainingDownloads: profile.subscription_downloads_remaining,
    });
  }

  if (
    profile?.is_pro &&
    profile.subscription_status !== "past_due" &&
    profile.plan !== "pro"
  ) {
    return NextResponse.json({
      hasAccess: false,
      canPurchase: false,
      reason: "subscription_entitlement_pending",
    }, { status: 409 });
  }

  return NextResponse.json({
    hasAccess: false,
    canPurchase: true,
    reason: "needs_purchase",
    price: skill.price,
  });
}
