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
    <footer className="mt-24 w-full border-t border-border bg-card">
      <div className="mx-auto grid max-w-7xl gap-10 px-4 py-14 sm:grid-cols-2 sm:px-6 lg:grid-cols-[1.3fr_1fr_1.3fr_1fr]">
        <div className="min-w-0">
          <Link href="/" className="font-display text-xl font-semibold text-foreground">
            {SITE_CONFIG.studioName}
          </Link>
          <p className="mt-2 text-sm text-muted-foreground">{SITE_CONFIG.tagline}</p>
          <p className="mt-3 text-xs text-muted-foreground">{SITE_CONFIG.contact.address}</p>
        </div>

        <div className="min-w-0">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground">
            Explore
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
            {categories.map((cat) => (
              <li key={cat.slug}>
                <Link
                  href={`/category/${cat.slug}`}
                  prefetch={false}
                  className="transition hover:text-foreground"
                >
                  {cat.name}
                </Link>
              </li>
            ))}
            <li>
              <Link href="/favorites" prefetch={false} className="transition hover:text-foreground">
                Favorites
              </Link>
            </li>
          </ul>
        </div>

        <div className="min-w-0">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground">
            Get in touch
          </h2>
          <div className="mt-4 flex flex-col items-start gap-2.5">
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-accent"
            >
              <MessageCircle className="size-4 text-whatsapp" />
              WhatsApp · {SITE_CONFIG.contact.phoneDisplay}
            </a>

            <a
              href={SITE_CONFIG.contact.phoneHref}
              className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-accent"
            >
              <Phone className="size-4 text-muted-foreground" />
              Call · {SITE_CONFIG.contact.phoneDisplay}
            </a>

            {SITE_CONFIG.contact.instagramUrl && (
              <a
                href={SITE_CONFIG.contact.instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-accent"
              >
                Instagram
              </a>
            )}

            {SITE_CONFIG.contact.facebookUrl && (
              <a
                href={SITE_CONFIG.contact.facebookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-accent"
              >
                Facebook
              </a>
            )}

            <FeedbackTrigger />
          </div>
        </div>

        <div className="min-w-0">
          <h2 className="text-xs font-semibold uppercase tracking-[0.18em] text-foreground">
            Studio
          </h2>
          <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
            <li>
              <Link href="/contact" prefetch={false} className="transition hover:text-foreground">
                Contact
              </Link>
            </li>
            <li>
              <a
                href={`mailto:${SITE_CONFIG.contact.email}`}
                className="inline-flex max-w-full items-center gap-1.5 break-all transition hover:text-foreground sm:break-normal"
              >
                <Mail className="size-3.5 shrink-0" />
                <span>{SITE_CONFIG.contact.email}</span>
              </a>
            </li>
            <li>
              <Link href="/privacy" prefetch={false} className="transition hover:text-foreground">
                Privacy
              </Link>
            </li>
            <li>
              <Link href="/terms" prefetch={false} className="transition hover:text-foreground">
                Terms
              </Link>
            </li>
          </ul>
        </div>
      </div>

      <div className="border-t border-border">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-5 text-xs text-muted-foreground sm:px-6">
          <span>
            © {year} {SITE_CONFIG.studioName}
          </span>
          <span>{SITE_CONFIG.credit}</span>
        </div>
      </div>
    </footer>
  );
}
