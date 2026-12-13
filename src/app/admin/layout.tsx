import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAdminPageContext } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Admin Dashboard",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const auth = await getAdminPageContext();
  if (!auth.ok) {
    if (auth.status === 401) {
      redirect("/login?next=/admin");
    }
    redirect("/login?error=forbidden");
  }

  return <>{children}</>;
}
