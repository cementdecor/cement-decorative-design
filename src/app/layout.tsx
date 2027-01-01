import type { Metadata, Viewport } from "next";
import "@fontsource/fraunces/latin-500.css";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { InstantDesignPreview } from "@/components/InstantDesignPreview";
import { ViewerProvider } from "@/components/ViewerProvider";
import { SITE_CONFIG } from "@/lib/config";
import { getCategories, getCommentsEnabled } from "@/lib/feed";
import { DEFAULT_OG_IMAGE } from "@/lib/seo";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

const defaultTitle = `${SITE_CONFIG.studioName} — Ceilings, pillars, walls, murals & elevations`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_CONFIG.siteUrl),
  title: {
    default: defaultTitle,
    template: `%s — ${SITE_CONFIG.studioName}`,
  },
  description: SITE_CONFIG.tagline,
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/assets/logo.png", type: "image/png" },
    ],
    shortcut: "/favicon.ico",
    apple: "/assets/logo.png",
  },
  openGraph: {
    type: "website",
    locale: "en_IN",
    siteName: SITE_CONFIG.studioName,
    title: defaultTitle,
    description: SITE_CONFIG.tagline,
    url: "/",
    images: [DEFAULT_OG_IMAGE],
  },
  twitter: {
    card: "summary_large_image",
    title: defaultTitle,
    description: SITE_CONFIG.tagline,
    images: [DEFAULT_OG_IMAGE.url],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const [categories, commentsEnabled] = await Promise.all([
    getCategories(),
    getCommentsEnabled(),
  ]);

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="flex min-h-screen w-full flex-col bg-background text-foreground selection:bg-primary selection:text-primary-foreground"
      >
        <ViewerProvider initialCommentsEnabled={commentsEnabled}>
          <Header
            categories={categories.map((cat) => ({
              name: cat.name,
              slug: cat.slug,
            }))}
          />
          <div className="w-full min-w-0 flex-1">
            {children}
            <InstantDesignPreview />
          </div>
          <Footer />
        </ViewerProvider>
      </body>
    </html>
  );
}
