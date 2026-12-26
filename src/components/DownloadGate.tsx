"use client";

import { useEffect, useRef, useState } from "react";
import { useAuth } from "@/hooks/useAuth";
import type { Skill } from "@/lib/types";
import { buildSkillMarkdown } from "@/lib/skill-markdown";
import posthog from "posthog-js";

interface DownloadGateProps {
  skill: Skill;
  downloadLabel: string;
  buyLabel: string;
  size?: "sm" | "md";
}

export default function DownloadGate({ skill, downloadLabel, buyLabel, size = "sm" }: DownloadGateProps) {
  const { user } = useAuth();
  const isPremium = skill.priceType === "paid" && skill.price > 0;
  const [hasAccess, setHasAccess] = useState<boolean | null>(isPremium ? null : true);
  const [canPurchase, setCanPurchase] = useState(true);
  const inFlightRef = useRef(false);

  useEffect(() => {
    if (!isPremium) return;
    let active = true;
    fetch(`/api/skills/${skill.id}/access`)
      .then(async (response) => {
        const result = await response.json().catch(() => null);
        return result ? { ...result, responseOk: response.ok } : null;
      })
      .then((result) => {
        if (active && result) {
          setHasAccess(Boolean(result.hasAccess));
          setCanPurchase(result.canPurchase !== false);
        }
      })
      .catch(() => {});
    return () => { active = false; };
  }, [isPremium, skill.id, user?.id]);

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

    try {
      const delivery = await fetch(`/api/skills/${skill.id}/download`, { method: "POST" });

    if (!delivery.ok) {
      if (delivery.status === 401 || (isPremium && !user)) {
        redirectToLogin();
        return;
      }

      if (delivery.status !== 403 || !isPremium || !canPurchase) {
        return;
      }

      // The server is the source of truth. Only offer checkout after it denies access.
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plan: "single_skill",
          skillId: skill.id,
          successPath: `${window.location.pathname}?paid=1`,
        }),
      });
      const { checkoutUrl } = await res.json();
      if (checkoutUrl) {
        window.location.href = checkoutUrl;
      }
      return;
    }

    setHasAccess(true);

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
      access: isPremium ? "subscription" : "free",
    });
    } finally {
      inFlightRef.current = false;
    }
  }

  const needsPurchase = isPremium && hasAccess === false && canPurchase;
  const label = needsPurchase ? buyLabel : downloadLabel;

  if (size === "sm") {
    return (
      <button
        onClick={handleDownload}
        title={label}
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
    );
  }

  return (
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
  );
}
