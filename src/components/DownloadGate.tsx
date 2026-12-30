"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import type { Skill } from "@/lib/types";
import { buildSkillMarkdown } from "@/lib/skill-markdown";
import posthog from "posthog-js";
import type { Locale } from "@/i18n/config";

interface DownloadGateProps {
  skill: Skill;
  downloadLabel: string;
  buyLabel: string;
  locale: Locale;
  size?: "sm" | "md";
}

const feedbackCopy = {
  en: { retry: "Could not verify access. Please try again.", pending: "Your purchase is still being confirmed. Please do not pay again.", recheck: "Check purchase again", checkout: "Checkout could not be started. Please try again." },
  zh: { retry: "暂时无法核验访问权限，请重试。", pending: "单购付款仍在确认中，请勿重复付款。", recheck: "重新核验单购", checkout: "暂时无法发起结账，请重试。" },
  ja: { retry: "アクセス権を確認できませんでした。もう一度お試しください。", pending: "個別購入の支払いを確認中です。再度支払わないでください。", recheck: "購入を再確認", checkout: "決済を開始できませんでした。もう一度お試しください。" },
} as const;

export default function DownloadGate({ skill, downloadLabel, buyLabel, locale, size = "sm" }: DownloadGateProps) {
  const { user } = useAuth();
  const isPremium = skill.priceType === "paid" && skill.price > 0;
  const [hasAccess, setHasAccess] = useState<boolean | null>(isPremium ? null : true);
  const [canPurchase, setCanPurchase] = useState(true);
  const inFlightRef = useRef(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const messages = feedbackCopy[locale];
  const [returnedFromCheckout] = useState(() => {
    if (typeof window === "undefined") return false;
    const query = new URLSearchParams(window.location.search);
    return query.get("checkout") === "success" && query.get("skillId") === skill.id;
  });

  useEffect(() => {
    if (!isPremium) return;
    let active = true;
    if (returnedFromCheckout) {
      setCanPurchase(false);
      setFeedback(messages.pending);
    }
    fetch(`/api/skills/${skill.id}/access`)
      .then(async (response) => {
        const result = await response.json().catch(() => null);
        return result ? { ...result, responseOk: response.ok, status: response.status } : null;
      })
      .then((result) => {
        if (!active || !result) return;
        if (result.responseOk) {
          if (returnedFromCheckout && result.reason !== "purchased") {
            setHasAccess(false);
            setCanPurchase(false);
            setFeedback(messages.pending);
            return;
          }
          setHasAccess(Boolean(result.hasAccess));
          if (result.hasAccess) {
            setCanPurchase(true);
            setFeedback(null);
          } else if (!returnedFromCheckout) {
            setCanPurchase(result.canPurchase !== false);
          }
        } else if (result.status === 409 && result.canPurchase === false) {
          setHasAccess(false);
          setCanPurchase(false);
          setFeedback(messages.pending);
        } else if (returnedFromCheckout) {
          setCanPurchase(false);
          setFeedback(messages.pending);
        } else {
          setFeedback(messages.retry);
        }
      })
      .catch(() => { if (active) setFeedback(messages.retry); });
    return () => { active = false; };
  }, [isPremium, messages.pending, messages.retry, returnedFromCheckout, skill.id, user?.id]);

  function redirectToLogin() {
    const localeMatch = window.location.pathname.match(/^\/(zh|ja)(?:\/|$)/);
    const prefix = localeMatch ? `/${localeMatch[1]}` : "";
    window.location.href = `${prefix}/login?redirect=${encodeURIComponent(window.location.pathname)}`;
  }

  async function handleDownload(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setFeedback(null);

    try {
      if (returnedFromCheckout) {
        const accessResponse = await fetch(`/api/skills/${skill.id}/access`);
        const accessResult = await accessResponse.json().catch(() => null);
        if (!accessResponse.ok || accessResult?.reason !== "purchased") {
          setHasAccess(false);
          setCanPurchase(false);
          setFeedback(accessResponse.status >= 500 ? messages.retry : messages.pending);
          return;
        }
        setHasAccess(true);
        setCanPurchase(true);
      }

      const delivery = await fetch(`/api/skills/${skill.id}/download`, {
        method: "POST",
        headers: returnedFromCheckout ? { "x-skill-purchase-only": "1" } : undefined,
      });

    if (!delivery.ok) {
      if (delivery.status === 401 || (isPremium && !user)) {
        redirectToLogin();
        return;
      }

      if (returnedFromCheckout || delivery.status !== 403 || !isPremium || !canPurchase) {
        setFeedback(delivery.status === 409 || returnedFromCheckout ? messages.pending : messages.retry);
        return;
      }

      // The server is the source of truth. Only offer checkout after it denies access.
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: "single_skill",
          skillId: skill.id,
          successPath: `${locale === "en" ? "" : `/${locale}`}/skill/${encodeURIComponent(skill.id)}?checkout=success&skillId=${encodeURIComponent(skill.id)}`,
        }),
      });
      const checkoutResult = await res.json().catch(() => ({}));
      if (res.ok && checkoutResult.checkoutUrl) {
        window.location.href = checkoutResult.checkoutUrl;
      } else {
        setFeedback(messages.checkout);
      }
      return;
    }

    setHasAccess(true);
    const deliveryResult = await delivery.json().catch(() => ({ access: "unknown" }));

    // Deliver only after the server has authorized (and, where applicable, recorded) it.
    const md = buildSkillMarkdown(skill);
    const blob = new Blob([md], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${skill.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
    posthog.capture("skill_download_initiated", {
      skill_id: skill.id,
      delivery: "client_generated_markdown",
      access: deliveryResult.access,
    });
    } catch {
      setFeedback(messages.retry);
    } finally {
      inFlightRef.current = false;
    }
  }

  const needsPurchase = isPremium && hasAccess === false && canPurchase;
  const awaitingSinglePurchase = returnedFromCheckout && hasAccess !== true;
  const label = awaitingSinglePurchase ? messages.recheck : needsPurchase ? buyLabel : downloadLabel;

  if (size === "sm") {
    return (
      <span className="relative inline-flex">
      <button
        onClick={handleDownload}
        title={feedback ? `${label}: ${feedback}` : label}
        aria-label={feedback ? `${label}: ${feedback}` : label}
        className="flex h-6 w-6 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-bg-primary hover:text-accent"
      >
        {needsPurchase ? (
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ) : (
          <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        )}
      </button>
      {feedback && (
        <span role="alert" className="absolute right-0 top-7 z-20 w-64 rounded-md border border-border bg-bg-card p-2 text-left text-xs text-text-secondary shadow-md">
          {feedback}
        </span>
      )}
      </span>
    );
  }

  return (
    <span className="inline-flex flex-col items-start gap-1">
    <button
      onClick={handleDownload}
      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm text-text-secondary transition-colors hover:border-accent/50 hover:text-text-primary"
    >
      {needsPurchase ? (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
        </svg>
      ) : (
        <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
      )}
      {label}
    </button>
    {feedback && <span role="alert" className="max-w-sm text-xs text-text-secondary">{feedback}</span>}
    </span>
  );
}
