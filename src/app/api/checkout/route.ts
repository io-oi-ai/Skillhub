import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import {
  isProProfile,
  getPlanProductId,
  getSingleSkillProductId,
  type BillingPlan,
} from "@/lib/billing";
import { getPancakeClient } from "@/lib/pancake";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { findPendingSingleSkillOrder } from "@/lib/pending-skill-order";

export async function POST(request: NextRequest) {
  const body = await request.json();
  const { skillId, plan, locale, successPath, withTrial, testMode } = body;

  let resolvedProductId: string | undefined;
  let resolvedProductType: "subscription" | "onetime" | undefined;
  let resolvedBuyerEmail: string | undefined;
  let userId: string | undefined;

  if (plan === "pro_monthly" || plan === "pro_yearly") {
    const { user, error } = await requireAuth();
    if (error || !user) return error!;

    resolvedProductId = getPlanProductId(plan as Exclude<BillingPlan, "free">);
    resolvedProductType = "subscription";
    resolvedBuyerEmail = user.email ?? resolvedBuyerEmail;
    userId = user.id;

    if (!resolvedBuyerEmail) {
      return NextResponse.json({ error: "Missing buyer email" }, { status: 400 });
    }

    await createSupabaseAdmin()
      .from("profiles")
      .update({
        billing_email: resolvedBuyerEmail,
      })
      .eq("id", user.id);
  } else if (plan === "single_skill") {
    if (typeof skillId !== "string" || !skillId) {
      return NextResponse.json({ error: "Missing skillId" }, { status: 400 });
    }

    const { user, error } = await requireAuth();
    if (error || !user) return error!;

    const admin = createSupabaseAdmin();
    const [skillResult, purchaseResult] = await Promise.all([
      admin
        .from("skills")
        .select("id, price_type, price, user_id")
        .eq("id", skillId)
        .maybeSingle(),
      admin
        .from("skill_purchases")
        .select("id")
        .eq("user_id", user.id)
        .eq("skill_id", skillId)
        .maybeSingle(),
    ]);
    if (skillResult.error || purchaseResult.error) {
      return NextResponse.json({ error: "Unable to verify purchase eligibility" }, { status: 503 });
    }
    const skill = skillResult.data;
    const existingPurchase = purchaseResult.data;

    if (!skill || skill.price_type !== "paid" || !(Number(skill.price) > 0)) {
      return NextResponse.json({ error: "Skill is not available for purchase" }, { status: 400 });
    }
    if (existingPurchase || skill.user_id === user.id) {
      return NextResponse.json({ error: "Skill already unlocked" }, { status: 409 });
    }
    const pendingOrder = await findPendingSingleSkillOrder(admin, user.id, skillId);
    if (pendingOrder.error) {
      return NextResponse.json({ error: "Unable to verify pending payment" }, { status: 503 });
    }
    if (pendingOrder.data) {
      return NextResponse.json({ error: "Payment is still being confirmed", pending: true }, { status: 409 });
    }

    // A billing flag alone cannot grant downloads or define a quota.
    // Prevent a second charge while billing and download records disagree.
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("plan, subscription_downloads_remaining, is_pro, subscription_status")
      .eq("id", user.id)
      .single();
    if (profileError || !profile) {
      return NextResponse.json({ error: "Unable to verify subscription" }, { status: 503 });
    }
    if (profile.plan === "pro" ? profile.subscription_downloads_remaining > 0 : isProProfile(profile)) {
      return NextResponse.json({ error: "Check subscription access before purchasing" }, { status: 409 });
    }

    resolvedProductId = getSingleSkillProductId();
    resolvedProductType = "onetime";
    resolvedBuyerEmail = user.email ?? undefined;
    userId = user.id;

    if (!resolvedBuyerEmail) {
      return NextResponse.json({ error: "Missing buyer email" }, { status: 400 });
    }
  }

  if (!resolvedProductId || !resolvedProductType) {
    return NextResponse.json({ error: "Missing productId or productType" }, { status: 400 });
  }

  const useTestMode = testMode === true && process.env.PANCAKE_ALLOW_TEST_MODE === "true";
  if (testMode === true && !useTestMode) {
    return NextResponse.json({ error: "Test checkout is not enabled" }, { status: 403 });
  }
  const client = getPancakeClient(useTestMode);

  // 日志记录 test mode 状态
  console.log("[api/checkout] testMode:", useTestMode, "for plan:", plan);
  const origin = request.nextUrl.origin;
  const localePrefix = locale && locale !== "en" ? `/${locale}` : "";
  const redirectTo =
    typeof successPath === "string" && successPath.startsWith("/")
      ? successPath
      : `${localePrefix}${skillId ? `/skill/${skillId}?paid=1` : "/pricing?checkout=success"}`;

  const session = await client.checkout.createSession({
    productId: resolvedProductId,
    currency: "USD",
    buyerEmail: resolvedBuyerEmail,
    withTrial:
      resolvedProductType === "subscription" ? Boolean(withTrial) : undefined,
    successUrl: `${origin}/api/checkout/success?redirect_to=${encodeURIComponent(redirectTo)}`,
    metadata: {
      ...(skillId ? { skillId } : {}),
      ...(plan ? { plan } : {}),
      ...(userId ? { userId } : {}),
      ...(resolvedProductType === "subscription"
        ? { withTrial: String(Boolean(withTrial)) }
        : {}),
    },
  });

  return NextResponse.json({
    checkoutUrl: session.checkoutUrl,
    sessionId: session.sessionId,
    debug: {
      productId: resolvedProductId,
      productType: resolvedProductType,
      buyerEmail: resolvedBuyerEmail || null,
      plan: plan ?? null,
      userId: userId ?? null,
      withTrial: resolvedProductType === "subscription" ? Boolean(withTrial) : false,
    },
  });
}
