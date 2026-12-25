import { LandingPage } from "@/components/landing/LandingPage";
import type { Metadata } from "next";
import { APP_SEO_DESCRIPTION, APP_SEO_TITLE } from "@/lib/brand";
import { createPageMetadata } from "@/lib/metadata";
import { getServerLocale } from "@/lib/serverLocale";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getServerLocale();
  return createPageMetadata({
    locale,
    title: locale === "en" ? "Catch. Log. Share." : APP_SEO_TITLE,
    description: locale === "en"
      ? "Log your catches and fishing conditions, keep your fishing memories, and create beautiful images ready to share."
      : APP_SEO_DESCRIPTION,
    path: "/",
    image: "/images/lp/IMG_7885.jpg",
    robots: { index: false, follow: true }
  });
}

export default function Page() {
  return <LandingPage />;
}
