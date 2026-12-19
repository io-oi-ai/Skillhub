"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Skill, Role, Scene } from "@/lib/types";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { getLocalizedSkillCopy } from "@/lib/skill-localization";
import SkillCard from "./SkillCard";
import MetaSkillCard from "./MetaSkillCard";
import SearchBar from "./SearchBar";
import FilterBar, { type SortOption } from "./FilterBar";

const META_SKILL_ID = "skillhub-agent";

interface SkillGridProps {
  skills: Skill[];
  locale: Locale;
  dict: Dictionary;
}

export default function SkillGrid({ skills, locale, dict }: SkillGridProps) {
  const [search, setSearch] = useState("");
  const [selectedRole, setSelectedRole] = useState<Role | null>(null);
  const [selectedScene, setSelectedScene] = useState<Scene | null>(null);
  const [sortOption, setSortOption] = useState<SortOption>("latest");
  const [selectedCollection, setSelectedCollection] = useState<string | null>(null);
  const resultsRef = useRef<HTMLHeadingElement>(null);

  function resetFilters() {
    setSearch("");
    setSelectedRole(null);
    setSelectedScene(null);
    setSelectedCollection(null);
    window.dispatchEvent(new Event("skillhub:reset"));
  }

  useEffect(() => {
    function handleHeroSearch(event: Event) {
      const { query } = (event as CustomEvent<{ query: string }>).detail;
      setSearch(query);
      requestAnimationFrame(() => {
        resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
        resultsRef.current?.focus({ preventScroll: true });
      });
    }
    window.addEventListener("skillhub:search", handleHeroSearch);
    return () => window.removeEventListener("skillhub:search", handleHeroSearch);
  }, []);

  const metaSkill = skills.find((s) => s.id === META_SKILL_ID);
  const regularSkillCount = skills.filter((s) => s.id !== META_SKILL_ID).length;

  const filtered = useMemo(() => {
    const result = skills
      .filter((skill) => skill.id !== META_SKILL_ID)
      .filter((skill) => {
        if (selectedCollection && !skill.tags.includes(`collection:${selectedCollection}`)) {
          return false;
        }
        if (selectedRole && !skill.roles.includes(selectedRole)) {
          return false;
        }
        if (selectedScene && !skill.scenes.includes(selectedScene)) {
          return false;
        }
        if (search) {
          const q = search.toLowerCase();
          const localized = getLocalizedSkillCopy(skill, locale);
          return (
            localized.name.toLowerCase().includes(q) ||
            localized.description.toLowerCase().includes(q) ||
            skill.tags.some((tag) => tag.toLowerCase().includes(q))
          );
        }
        return true;
      });

    // Client-side sort (complements server-side default sort)
    if (sortOption === "popular") {
      result.sort((a, b) => b.likesCount - a.likesCount);
    } else if (sortOption === "most_downloaded") {
      result.sort((a, b) => (b.downloadCount ?? 0) - (a.downloadCount ?? 0));
    }
    // "latest" is the default server sort order, no need to re-sort

    return result;
  }, [skills, search, selectedRole, selectedScene, selectedCollection, sortOption, locale]);

  const roleLabels = dict.roles as Record<string, string>;
  const sceneLabels = dict.scenes as Record<string, string>;

  return (
    <div className="space-y-6" aria-live="polite">
      <div className="flex justify-center">
        <SearchBar
          value={search}
          onChange={setSearch}
          placeholder={dict.search.placeholder}
        />
      </div>

      <FilterBar
        selectedRole={selectedRole}
        selectedScene={selectedScene}
        onRoleChange={setSelectedRole}
        onSceneChange={setSelectedScene}
        roleLabels={roleLabels}
        sceneLabels={sceneLabels}
        filterLabels={dict.filter}
        sortOption={sortOption}
        onSortChange={setSortOption}
        sortLabels={dict.sort}
        selectedCollection={selectedCollection}
        onCollectionChange={setSelectedCollection}
        collectionLabels={dict.collections}
      />

      <h2 ref={resultsRef} tabIndex={-1} className="scroll-mt-24 text-sm font-normal text-text-muted outline-none">{dict.skillGrid.results.replace("{count}", String(filtered.length))}</h2>

      {/* Meta Skill — always visible at top when no search/filter active */}
      {metaSkill && !search && !selectedRole && !selectedScene && !selectedCollection && (
        <MetaSkillCard
          skill={metaSkill}
          locale={locale}
          dict={dict}
          skillCount={regularSkillCount}
        />
      )}

      {filtered.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-lg text-text-muted">{dict.skillGrid.noResults}</p>
          <p className="mt-2 text-sm text-text-muted">
            {dict.skillGrid.noResultsHint}
          </p>
          <button type="button" onClick={resetFilters} className="mt-5 min-h-11 rounded-lg border border-border px-4 text-sm font-medium text-text-primary hover:border-text-muted">
            {dict.skillGrid.clearFilters}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {filtered.map((skill) => (
            <SkillCard
              key={skill.id}
              skill={skill}
              locale={locale}
              roleLabels={roleLabels}
              sceneLabels={sceneLabels}
              featuredLabel={dict.skillCard.featured}
              downloadLabel={dict.skillCard.download}
              freeLabel={dict.skillCard.free}
              buyLabel={dict.skillCard.buy}
            />
          ))}
        </div>
      )}
    </div>
  );
}
