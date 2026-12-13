"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Heart, Home, Landmark, Phone, Search, User, X } from "lucide-react";
import { AboutDialog } from "@/components/AboutDialog";
import { SITE_CONFIG } from "@/lib/config";

export function Header() {
  const pathname = usePathname();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);

  function handleSearchChange(nextValue: string) {
    setQuery(nextValue);
    if (pathname === "/") {
      window.dispatchEvent(new CustomEvent("cdd:search", { detail: nextValue }));
    }
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmed = query.trim();
    if (pathname === "/") {
      window.dispatchEvent(new CustomEvent("cdd:search", { detail: trimmed }));
      return;
    }
    router.push(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
  }

  const isHome = pathname === "/";
  const isFavorites = pathname === "/favorites";
  const isContact = pathname === "/contact";

  return (
    <>
      <header className="sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2.5 px-4 py-3 sm:gap-x-4 sm:px-6">
          {/* Left: Studio mark & name (opens About dialog) */}
          <button
            type="button"
            onClick={() => setAboutOpen(true)}
            className="flex min-w-0 items-center gap-2.5 text-left transition hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-label={`About ${SITE_CONFIG.studioName}`}
            title={`About ${SITE_CONFIG.studioName}`}
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
              <Landmark className="size-4" />
            </span>
            <span className="font-display text-[0.95rem] leading-[1.1] font-semibold text-foreground sm:text-lg">
              {SITE_CONFIG.studioName}
            </span>
          </button>

          {/* Center Search (wraps cleanly onto row 2 on < md so placeholder is always clear) */}
          <form
            onSubmit={handleSearchSubmit}
            className="order-last w-full md:order-none md:mx-auto md:w-auto md:max-w-md md:flex-1"
          >
            <label htmlFor="header-search" className="sr-only">
              Search cement designs
            </label>
            <div className="relative flex items-center">
              <Search
                aria-hidden="true"
                className="pointer-events-none absolute left-3.5 size-4 text-muted-foreground"
              />
              <input
                id="header-search"
                type="search"
                value={query}
                onChange={(e) => handleSearchChange(e.target.value)}
                placeholder="Search designs — peacock, arch, ceiling…"
                autoComplete="off"
                className="h-10 w-full rounded-full border border-border bg-card pr-10 pl-10 text-sm text-foreground placeholder:text-muted-foreground transition focus:border-ring focus:outline-none focus:ring-1 focus:ring-ring"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 inline-flex size-6 items-center justify-center rounded-full text-muted-foreground transition hover:bg-accent hover:text-foreground"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </div>
          </form>

          {/* Right Navigation */}
          <nav aria-label="Main" className="ml-auto flex shrink-0 items-center gap-0.5">
            <Link
              href="/"
              className={`inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium transition lg:px-3 ${
                isHome
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              aria-label="Home"
            >
              <Home className="size-4" />
              <span className="hidden lg:inline">Home</span>
            </Link>

            <Link
              href="/favorites"
              className={`inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium transition lg:px-3 ${
                isFavorites
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              aria-label="Favorites"
            >
              <Heart className="size-4" />
              <span className="hidden lg:inline">Favorites</span>
            </Link>

            <Link
              href="/contact"
              className={`inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-full px-2 text-sm font-medium transition lg:px-3 ${
                isContact
                  ? "bg-accent text-foreground"
                  : "text-muted-foreground hover:bg-accent hover:text-foreground"
              }`}
              aria-label="Contact"
            >
              <Phone className="size-4" />
              <span className="hidden lg:inline">Contact</span>
            </Link>

            <Link
              href="/login"
              aria-label="Sign in"
              className="ml-1.5 inline-flex size-9 items-center justify-center gap-1.5 rounded-full bg-primary px-0 text-xs font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 sm:w-auto sm:px-4"
            >
              <User className="size-4 sm:hidden" />
              <span className="hidden sm:inline">Sign in</span>
            </Link>
          </nav>
        </div>
      </header>

      <AboutDialog open={aboutOpen} onClose={() => setAboutOpen(false)} />
    </>
  );
}
