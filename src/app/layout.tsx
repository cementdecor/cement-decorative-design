import type { Metadata, Viewport } from "next";
import "@fontsource/fraunces/latin-500.css";
import "@fontsource/fraunces/latin-600.css";
import "@fontsource/manrope/latin-400.css";
import "@fontsource/manrope/latin-500.css";
import "@fontsource/manrope/latin-600.css";
import "@fontsource/manrope/latin-700.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { ViewerProvider } from "@/components/ViewerProvider";
import { SITE_CONFIG } from "@/lib/config";
import { getCategories } from "@/lib/feed";
import "./globals.css";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: {
    default: `${SITE_CONFIG.studioName} — Ceilings, pillars, walls, murals & elevations`,
    template: `%s — ${SITE_CONFIG.studioName}`,
  },
  description: SITE_CONFIG.tagline,
  icons: {
    icon: "/assets/logo.svg",
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const categories = await getCategories();

  return (
    <html lang="en" suppressHydrationWarning>
      <body
        suppressHydrationWarning
        className="flex min-h-screen w-full flex-col bg-background text-foreground selection:bg-primary selection:text-primary-foreground"
      >
        <ViewerProvider>
          <Header
            categories={categories.map((cat) => ({
              name: cat.name,
              slug: cat.slug,
            }))}
          />
          <div className="w-full min-w-0 flex-1">{children}</div>
          <Footer />
        </ViewerProvider>
      </body>
    </html>
  );
}
