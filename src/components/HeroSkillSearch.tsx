"use client";

import posthog from "posthog-js";
import { useEffect, useState } from "react";

interface HeroSkillSearchProps {
  label: string;
  placeholder: string;
  buttonLabel: string;
  hint: string;
  locale: string;
}

export default function HeroSkillSearch({ label, placeholder, buttonLabel, hint, locale }: HeroSkillSearchProps) {
  const [query, setQuery] = useState("");

  useEffect(() => {
    const reset = () => setQuery("");
    window.addEventListener("skillhub:reset", reset);
    return () => window.removeEventListener("skillhub:reset", reset);
  }, []);

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalizedQuery = query.trim();
    posthog.capture("skill_search_started", { locale, placement: "hero", has_query: Boolean(normalizedQuery) });
    window.dispatchEvent(new CustomEvent("skillhub:search", { detail: { query: normalizedQuery } }));
  }

  return (
    <search className="mt-9 block max-w-2xl">
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl border border-border bg-bg-card p-2 shadow-sm"
      >
        <label htmlFor="hero-skill-search" className="sr-only">{label}</label>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            id="hero-skill-search"
            name="q"
            type="search"
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={placeholder}
            className="min-h-12 min-w-0 flex-1 rounded-xl bg-transparent px-4 text-base text-text-primary placeholder:text-text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          />
          <button type="submit" className="min-h-12 rounded-xl bg-accent px-6 font-medium text-white transition-colors hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
            {buttonLabel}
          </button>
        </div>
      </form>
      <p className="mt-3 text-sm leading-6 text-text-muted">{hint}</p>
    </search>
  );
}
