"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ChevronDown,
  Heart,
  Home,
  Landmark,
  LogOut,
  Phone,
  Search,
  Shield,
  User,
  X,
} from "lucide-react";
import { AboutOverlay } from "@/components/AboutOverlay";
import { useViewer } from "@/components/ViewerProvider";
import { SITE_CONFIG } from "@/lib/config";

interface HeaderProps {
  categories?: readonly { name: string; slug: string }[];
}

export function Header({ categories }: HeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const { user, openAuthModal, signOut } = useViewer();
  const [query, setQuery] = useState("");
  const [aboutOpen, setAboutOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(65);
  const [menuOpen, setMenuOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = headerRef.current;
    if (!el) return;

    const updateHeight = () => {
      const rect = el.getBoundingClientRect();
      setHeaderHeight(Math.max(0, rect.bottom));
    };

    updateHeight();
    window.addEventListener("scroll", updateHeight, { passive: true });
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateHeight);
      return () => {
        window.removeEventListener("scroll", updateHeight);
        window.removeEventListener("resize", updateHeight);
      };
    }

    const observer = new ResizeObserver(updateHeight);
    observer.observe(el);
    return () => {
      window.removeEventListener("scroll", updateHeight);
      observer.disconnect();
    };
  }, [aboutOpen]);

  useEffect(() => {
    setMenuOpen(false);
    setAboutOpen(false);
    if (pathname === "/") {
      const urlQuery =
        new URLSearchParams(window.location.search).get("q") ?? "";
      setQuery(urlQuery);
    }
  }, [pathname]);

  useEffect(() => {
    function onSearchSync(event: Event) {
      const nextValue = (event as CustomEvent<string>).detail ?? "";
      setQuery(nextValue);
    }
    window.addEventListener("cdd:search-sync", onSearchSync);
    return () => window.removeEventListener("cdd:search-sync", onSearchSync);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointerDown(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setMenuOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  async function handleSignOut() {
    setMenuOpen(false);
    await signOut();
  }

  function handleLogoToggle() {
    setMenuOpen(false);
    if (aboutOpen) {
      setAboutOpen(false);
      if (pathname === "/") {
        requestAnimationFrame(() => {
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      }
      return;
    }
    setAboutOpen(true);
  }

  function handleGoHome() {
    setAboutOpen(false);
    setMenuOpen(false);
    if (pathname === "/") {
      if (query) {
        setQuery("");
        window.dispatchEvent(
          new CustomEvent("cdd:search-submit", { detail: "" })
        );
      }
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    router.push("/");
  }

  function handleSearchChange(nextValue: string) {
    setQuery(nextValue);
    if (pathname === "/") {
      window.dispatchEvent(new CustomEvent("cdd:search", { detail: nextValue }));
    }
  }

  function handleSearchSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAboutOpen(false);
    const trimmed = query.trim();
    if (pathname === "/") {
      window.dispatchEvent(
        new CustomEvent("cdd:search-submit", { detail: trimmed })
      );
      return;
    }
    router.push(trimmed ? `/?q=${encodeURIComponent(trimmed)}` : "/");
  }

  const isHome = pathname === "/";
  const isFavorites = pathname === "/favorites";
  const isContact = pathname === "/contact";

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-40 w-full border-b border-border bg-background/80 backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-x-2 gap-y-2.5 px-4 py-3 sm:gap-x-4 sm:px-6">
          {/* Left: Studio mark & name (toggles About overlay) */}
          <button
            type="button"
            onClick={handleLogoToggle}
            aria-expanded={aboutOpen}
            aria-controls="about-overlay"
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
              onClick={() => {
                setAboutOpen(false);
                if (pathname === "/" && query) {
                  setQuery("");
                  window.dispatchEvent(
                    new CustomEvent("cdd:search-submit", { detail: "" })
                  );
                }
              }}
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
              onClick={() => setAboutOpen(false)}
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
              onClick={() => setAboutOpen(false)}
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

            {user ? (
              <div ref={menuRef} className="relative ml-1.5">
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  aria-label="Account menu"
                  className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-xs font-medium text-foreground shadow-2xs transition hover:bg-accent sm:px-3.5"
                >
                  <User className="size-4 shrink-0" />
                  <span className="hidden max-w-24 truncate sm:inline">
                    {user.displayName}
                  </span>
                  <ChevronDown className="hidden size-3.5 text-muted-foreground sm:inline" />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-52 rounded-xl border border-border bg-card p-1.5 shadow-soft"
                  >
                    <div className="border-b border-border px-3 py-2">
                      <p className="truncate text-xs font-semibold text-foreground">
                        {user.displayName}
                      </p>
                      {user.isAdmin && (
                        <span className="mt-1 inline-block rounded-full bg-primary px-2 py-0.5 text-[10px] font-medium text-primary-foreground">
                          Admin
                        </span>
                      )}
                    </div>

                    <Link
                      href="/favorites"
                      role="menuitem"
                      onClick={() => setMenuOpen(false)}
                      className="mt-1 flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-foreground transition hover:bg-accent"
                    >
                      <Heart className="size-3.5 text-muted-foreground" />
                      Your favorites
                    </Link>

                    {user.isAdmin && (
                      <Link
                        href="/admin"
                        role="menuitem"
                        onClick={() => setMenuOpen(false)}
                        className="flex items-center gap-2 rounded-lg px-3 py-2 text-xs font-medium text-foreground transition hover:bg-accent"
                      >
                        <Shield className="size-3.5 text-muted-foreground" />
                        Admin dashboard
                      </Link>
                    )}

                    <button
                      type="button"
                      role="menuitem"
                      onClick={handleSignOut}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs font-medium text-foreground transition hover:bg-accent"
                    >
                      <LogOut className="size-3.5 text-muted-foreground" />
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (pathname !== "/login") openAuthModal();
                }}
                aria-label="Sign in"
                className="ml-1.5 inline-flex size-9 items-center justify-center gap-1.5 rounded-full bg-primary px-0 text-xs font-medium text-primary-foreground shadow-xs transition hover:bg-primary/90 sm:w-auto sm:px-4"
              >
                <User className="size-4 sm:hidden" />
                <span className="hidden sm:inline">Sign in</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      <AboutOverlay
        open={aboutOpen}
        topOffset={headerHeight}
        categories={categories}
        onBack={() => setAboutOpen(false)}
        onGoHome={handleGoHome}
      />
    </>
  );
}
