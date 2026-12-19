import Link from "next/link";
import { Mail, MessageCircle, Phone } from "lucide-react";
import { FeedbackTrigger } from "@/components/FeedbackTrigger";
import { SITE_CONFIG, getWhatsAppUrl } from "@/lib/config";
import { getCategories } from "@/lib/feed";

export async function Footer() {
  const categories = await getCategories();
  const waUrl = getWhatsAppUrl();
  const year = new Date().getFullYear();

  return (
    <footer className="mt-14 w-full border-t border-border bg-card sm:mt-20">
      <div className="mx-auto grid max-w-7xl gap-7 px-4 py-8 sm:grid-cols-2 sm:gap-8 sm:px-6 sm:py-12 lg:grid-cols-[1.3fr_1fr_1.35fr_1fr] lg:gap-10">
        <div className="min-w-0 border-b border-border/70 pb-5 sm:col-span-2 sm:border-b-0 sm:pb-0 lg:col-span-1">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 font-display text-lg font-semibold text-foreground sm:text-xl"
          >
            <img
              src="/assets/logo.png"
              alt=""
              width={28}
              height={28}
              decoding="async"
              className="size-7 shrink-0 rounded-full bg-black object-cover ring-1 ring-border/70"
            />
            <span>{SITE_CONFIG.studioName}</span>
          </Link>
          <p className="mt-2 text-xs leading-relaxed text-muted-foreground sm:text-sm">
            {SITE_CONFIG.tagline}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {SITE_CONFIG.contact.address}
          </p>
        </div>

        {/* Two clean compact columns on mobile, flattening into parent grid on sm+ */}
        <div className="grid grid-cols-2 gap-6 sm:contents">
          <div className="min-w-0">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground sm:text-xs">
              Explore
            </h2>
            <ul className="mt-3 space-y-1.5 text-[13px] text-muted-foreground sm:mt-4 sm:space-y-2.5 sm:text-sm">
              {categories.map((cat) => (
                <li key={cat.slug}>
                  <Link
                    href={`/category/${cat.slug}`}
                    prefetch={false}
                    className="inline-block py-0.5 transition hover:text-foreground"
                  >
                    {cat.name}
                  </Link>
                </li>
              ))}
              <li>
                <Link
                  href="/favorites"
                  prefetch={false}
                  className="inline-block py-0.5 transition hover:text-foreground"
                >
                  Favorites
                </Link>
              </li>
            </ul>
          </div>

          <div className="min-w-0 lg:order-4">
            <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground sm:text-xs">
              Studio
            </h2>
            <ul className="mt-3 space-y-1.5 text-[13px] text-muted-foreground sm:mt-4 sm:space-y-2.5 sm:text-sm">
              <li>
                <Link
                  href="/contact"
                  prefetch={false}
                  className="inline-block py-0.5 transition hover:text-foreground"
                >
                  Contact
                </Link>
              </li>
              <li>
                <Link
                  href="/privacy"
                  prefetch={false}
                  className="inline-block py-0.5 transition hover:text-foreground"
                >
                  Privacy
                </Link>
              </li>
              <li>
                <Link
                  href="/terms"
                  prefetch={false}
                  className="inline-block py-0.5 transition hover:text-foreground"
                >
                  Terms
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="min-w-0 lg:order-3">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-foreground sm:text-xs">
            Get in touch
          </h2>
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4 sm:flex-col sm:items-start sm:gap-2.5">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition hover:bg-accent sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <MessageCircle className="size-3.5 text-whatsapp sm:size-4" />
              <span>WhatsApp · {SITE_CONFIG.contact.phoneDisplay}</span>
            </a>

            <a
              href={SITE_CONFIG.contact.phoneHref}
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition hover:bg-accent sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Phone className="size-3.5 text-muted-foreground sm:size-4" />
              <span>Call · {SITE_CONFIG.contact.phoneDisplay}</span>
            </a>

            <a
              href={`mailto:${SITE_CONFIG.contact.email}`}
              className="inline-flex h-9 max-w-full items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition hover:bg-accent sm:h-10 sm:gap-2 sm:px-4 sm:text-sm"
            >
              <Mail className="size-3.5 shrink-0 text-muted-foreground sm:size-4" />
              <span className="truncate">{SITE_CONFIG.contact.email}</span>
            </a>

            {SITE_CONFIG.contact.instagramUrl && (
              <a
                href={SITE_CONFIG.contact.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition hover:bg-accent sm:h-10 sm:px-4 sm:text-sm"
              >
                Instagram
              </a>
            )}

            {SITE_CONFIG.contact.facebookUrl && (
              <a
                href={SITE_CONFIG.contact.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-background px-3.5 text-xs font-medium text-foreground transition hover:bg-accent sm:h-10 sm:px-4 sm:text-sm"
              >
                Facebook
              </a>
            )}

            <FeedbackTrigger />
          </div>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted-foreground sm:px-6 sm:py-5">
          <span>
            © {year} {SITE_CONFIG.studioName}
          </span>
          <span>{SITE_CONFIG.credit}</span>
        </div>
      </div>
    </footer>
  );
}
