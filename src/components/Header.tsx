"use client";

import Link from "next/link";
import { useState } from "react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries/en";
import LanguageSwitcher from "./LanguageSwitcher";
import AuthButton from "./AuthButton";

function LogoIcon({ className }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <path
        d="M4 2h20c1.1 0 2 .9 2 2v26l-12-8-12 8V4c0-1.1.9-2 2-2z"
        fill="currentColor"
      />
      <path d="M20 2h6l-6 6V2z" fill="#f5f5f0" opacity="0.3" />
      <path
        d="M15 6l-5 10h4l-1 10 7-12h-4.5L15 6z"
        fill="#f5f5f0"
      />
    </svg>
  );
}

interface HeaderProps {
  locale: Locale;
  dict: Dictionary;
}

export default function Header({ locale, dict }: HeaderProps) {
  const prefix = locale === "en" ? "" : `/${locale}`;
  const [menuOpen, setMenuOpen] = useState(false);
  const closeMenu = () => setMenuOpen(false);

  return (
    <header className="sticky top-0 z-50 bg-bg-primary/80 backdrop-blur-md">
      <div className="relative mx-auto flex min-h-16 max-w-7xl items-center justify-between gap-3 px-4 py-2 sm:px-6 lg:px-8">
        <Link href={`${prefix}/`} onClick={closeMenu} className="flex min-w-max shrink-0 items-center gap-2 whitespace-nowrap">
          <LogoIcon className="h-7 w-7 shrink-0 text-text-primary" />
          <span className="whitespace-nowrap font-serif text-2xl font-bold text-text-primary">
            SkillHubs
          </span>
        </Link>

        <button
          type="button"
          aria-expanded={menuOpen}
          aria-controls="primary-navigation"
          onClick={() => setMenuOpen((open) => !open)}
          className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-bg-card text-text-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent md:hidden"
        >
          <span className="sr-only">{menuOpen ? dict.nav.closeMenu : dict.nav.openMenu}</span>
          <svg aria-hidden="true" className="h-5 w-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            {menuOpen ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>

        <nav
          id="primary-navigation"
          aria-label={dict.nav.primary}
          className={`${menuOpen ? "grid" : "hidden"} absolute inset-x-4 top-full gap-2 rounded-xl border border-border bg-bg-card p-3 shadow-lg md:static md:flex md:items-center md:border-0 md:bg-transparent md:p-0 md:shadow-none`}
        >
          <Link
            href={`${prefix}/guide`}
            onClick={closeMenu}
            className="whitespace-nowrap rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-primary hover:text-text-primary md:rounded-full"
          >
            {dict.nav.guide}
          </Link>
          <Link
            href={`${prefix}/pricing`}
            onClick={closeMenu}
            className="whitespace-nowrap rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-primary hover:text-text-primary md:rounded-full"
          >
            {dict.pricing.nav}
          </Link>
          <Link
            href={`${prefix}/leaderboard`}
            onClick={closeMenu}
            className="whitespace-nowrap rounded-lg border border-border px-4 py-2 text-sm font-medium text-text-secondary transition-colors hover:bg-bg-primary hover:text-text-primary md:rounded-full"
          >
            {dict.points.leaderboard}
          </Link>
          <Link
            href={`${prefix}/submit`}
            onClick={closeMenu}
            className="whitespace-nowrap rounded-lg bg-accent px-5 py-2 text-center text-sm font-medium text-white transition-colors hover:bg-accent-hover md:rounded-full"
          >
            {dict.nav.submit}
          </Link>
          <LanguageSwitcher locale={locale} />
          <AuthButton locale={locale} dict={dict} />
        </nav>
      </div>
    </header>
  );
}
