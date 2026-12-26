import { NextRequest, NextResponse } from "next/server";
import { getSkillById } from "@/lib/skills";
import { supabase } from "@/lib/supabase";
import { createSupabaseServer } from "@/lib/supabase-server";
import { getAuthUser } from "@/lib/auth";
import { awardPoints } from "@/lib/points";
import { createSupabaseAdmin } from "@/lib/supabase-admin";
import { findPendingSingleSkillOrder } from "@/lib/pending-skill-order";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const skill = await getSkillById(id);
  let accessSource: "free" | "author" | "purchase" | "subscription" = "free";

  if (!skill) {
    return NextResponse.json({ error: "Skill not found" }, { status: 404 });
  }

  // ── Paid skill access check ────────────────────────────────────────
  if (skill.priceType === "paid" && skill.price > 0) {
    const admin = createSupabaseAdmin();
    let user = await getAuthUser();
    if (!user) {
      const authorization = request.headers.get("authorization");
      const token = authorization?.match(/^Bearer (.+)$/i)?.[1];
      if (token) {
        const { data } = await admin.auth.getUser(token);
        user = data.user;
      }
    }
    if (!user) {
      return NextResponse.json(
        { error: "Sign in to download paid skills" },
        { status: 401 }
      );
    }

    // Author can always download their own skill
    if (skill.userId !== user.id) {
      // Check if already purchased
      const { data: purchase, error: purchaseError } = await admin
        .from("skill_purchases")
        .select("id")
        .eq("user_id", user.id)
        .eq("skill_id", id)
        .single();

      if (purchaseError && purchaseError.code !== "PGRST116") {
        return NextResponse.json({ error: "Unable to verify purchase" }, { status: 503 });
      }

      if (!purchase) {
        const pendingOrder = await findPendingSingleSkillOrder(admin, user.id, id);
        if (pendingOrder.error) {
          return NextResponse.json({ error: "Unable to verify pending payment" }, { status: 503 });
        }
        if (pendingOrder.data) {
          return NextResponse.json(
            { error: "Payment is still being confirmed", pending: true },
            { status: 409 }
          );
        }

        // Check subscription downloads
        const { data: profile, error: profileError } = await admin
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
          // Deduct subscription download + record as subscription purchase
          const { error: decrementError } = await admin
            .from("profiles")
            .update({
              subscription_downloads_remaining:
                profile.subscription_downloads_remaining - 1,
            })
            .eq("id", user.id);

          if (decrementError) {
            return NextResponse.json({ error: "Unable to record download" }, { status: 503 });
          }

          const { error: unlockError } = await admin.from("skill_purchases").upsert(
            {
              user_id: user.id,
              skill_id: id,
              provider: "subscription",
              price: 0,
              source: "subscription",
            },
            { onConflict: "user_id,skill_id" }
          );
          if (unlockError) {
            return NextResponse.json({ error: "Unable to record unlock" }, { status: 503 });
          }
          accessSource = "subscription";
        } else if (
          profile?.is_pro &&
          profile.subscription_status !== "past_due" &&
          profile.plan !== "pro"
        ) {
          return NextResponse.json(
            { error: "Subscription entitlement is still being verified" },
            { status: 409 }
          );
        } else {
          return NextResponse.json(
            { error: "Purchase required", price: skill.price },
            { status: 403 }
          );
        }
      } else {
        accessSource = "purchase";
      }
    } else {
      accessSource = "author";
    }
  }

  // ── Increment download_count ───────────────────────────────────────
  try {
    const { error: rpcError } = await supabase.rpc("increment_download_count", { skill_id: id });
    if (rpcError) {
      await supabase
        .from("skills")
        .update({ download_count: (skill.downloadCount ?? 0) + 1 })
        .eq("id", id);
    }
  } catch {
    // ignore download count errors
  }

  // Award points to skill creator (not the downloader)
  if (skill.userId) {
    const authSupabase = await createSupabaseServer();
    const downloadPoints = 5 + (skill.likesCount || 0);
    await awardPoints(
      authSupabase,
      skill.userId,
      "skill_downloaded",
      id,
      "skill",
      downloadPoints
    );
  }

  return NextResponse.json({ ok: true, access: accessSource });
}
