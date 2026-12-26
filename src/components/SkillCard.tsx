"use client";

import Link from "next/link";
import type { Skill } from "@/lib/types";
import { ROLE_COLORS } from "@/lib/types";
import type { Locale } from "@/i18n/config";
import { getLocalizedSkillCopy } from "@/lib/skill-localization";
import LikeButton from "./LikeButton";
import DownloadGate from "./DownloadGate";
import posthog from "posthog-js";

interface SkillCardProps {
  skill: Skill;
  locale: Locale;
  roleLabels: Record<string, string>;
  sceneLabels: Record<string, string>;
  featuredLabel: string;
  downloadLabel: string;
  freeLabel?: string;
  buyLabel?: string;
}

export default function SkillCard({
  skill,
  locale,
  roleLabels,
  sceneLabels,
  featuredLabel,
  downloadLabel,
  freeLabel,
  buyLabel,
}: SkillCardProps) {
  const prefix = locale === "en" ? "" : `/${locale}`;
  const localized = getLocalizedSkillCopy(skill, locale);

  return (
    <div className="group h-full rounded-xl border border-border bg-bg-card p-5 transition-all hover:border-text-muted hover:shadow-sm">
        <div className="mb-3 flex items-start justify-between">
          <h3 className="font-serif text-lg font-semibold text-text-primary group-hover:text-accent">
            <Link href={`${prefix}/skill/${skill.id}`} onClick={() => posthog.capture("skill_result_opened", { skill_id: skill.id, locale })} className="rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
              {localized.name}
            </Link>
          </h3>
          <div className="flex shrink-0 items-center gap-1.5">
            {skill.priceType === "paid" && skill.price > 0 ? (
              <span className="rounded-md bg-accent/10 px-2 py-0.5 text-xs font-medium text-accent border border-accent/20">
                ${(skill.price / 100).toFixed(2)}
              </span>
            ) : freeLabel ? (
              <span className="rounded-md bg-green-50 px-2 py-0.5 text-xs text-green-700 border border-green-200">
                {freeLabel}
              </span>
            ) : null}
            {skill.featured && (
              <span className="rounded-md bg-amber-50 px-2 py-0.5 text-xs text-amber-700 border border-amber-200">
                {featuredLabel}
              </span>
            )}
          </div>
        </div>

        <p className="mb-4 line-clamp-2 text-sm leading-relaxed text-text-secondary">
          {localized.description}
        </p>

        <div className="mb-3 flex flex-wrap gap-1.5">
          {skill.roles.map((role) => (
            <span
              key={role}
              className={`rounded-md border px-2 py-0.5 text-xs ${ROLE_COLORS[role]}`}
            >
              {roleLabels[role]}
            </span>
          ))}
          {skill.scenes.map((scene) => (
            <span
              key={scene}
              className="rounded-md border border-border bg-bg-primary px-2 py-0.5 text-xs text-text-muted"
            >
              {sceneLabels[scene]}
            </span>
          ))}
        </div>

        <div className="flex items-center justify-between text-xs text-text-muted">
          <span>SkillHubs</span>
          <div className="flex items-center gap-2">
            <DownloadGate skill={skill} downloadLabel={downloadLabel} buyLabel={buyLabel ?? "Buy"} locale={locale} size="sm" />
            <LikeButton skillId={skill.id} initialCount={skill.likesCount} size="sm" />
          </div>
        </div>
    </div>
  );
}
