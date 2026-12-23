import { APP_NAME, APP_NAME_JA, APP_NAME_WITH_JA, APP_PWA_DESCRIPTION, APP_SEO_DESCRIPTION } from "@/lib/brand";

// The same app entity is rendered in both Japanese public home states.
export function FishingAppJsonLd() {
  const url = "https://www.tsurilogue.com/ja";
  const data = {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    "@id": url,
    url,
    name: APP_NAME_WITH_JA,
    alternateName: [APP_NAME, APP_NAME_JA],
    applicationCategory: "LifestyleApplication",
    operatingSystem: "iOS, Android (Web browser)",
    description: `${APP_SEO_DESCRIPTION}${APP_PWA_DESCRIPTION}`,
    offers: {
      "@type": "Offer",
      price: "0",
      priceCurrency: "JPY",
      url: `${url}/plans`
    }
  };

  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}
