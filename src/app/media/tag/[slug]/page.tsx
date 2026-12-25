import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/PageHeader";
import { JsonLd } from "@/components/media/JsonLd";
import { MediaListPage } from "@/components/media/MediaListPage";
import { emptyMediaPostList, findMediaTermBySlug, getMediaAlternates, getMediaCanonical, getMediaCategories, getMediaPath, getMediaPosts, getMediaTags, MEDIA_PUBLIC_BASE_URL, MEDIA_REVALIDATE_SECONDS } from "@/lib/wordpress";

type TagPageProps = {
  params: Promise<{ slug: string }>;
  searchParams?: Promise<{ page?: string }>;
};

export const revalidate = 3600;
export const dynamic = "force-static";
export const dynamicParams = true;

const MEDIA_OG_IMAGE = "https://www.tsurilogue.com/opengraph-image";

export async function generateMetadata(props: TagPageProps): Promise<Metadata> {
  const params = await props.params;
  const tags = await getMediaTags().catch(() => []);
  const tag = findMediaTermBySlug(tags, params.slug);
  const title = tag ? `${tag.name}の記事一覧｜TSURILOGUE Media` : "タグ記事一覧｜TSURILOGUE Media";
  const description = `${tag?.name ?? "タグ"}に関するTSURILOGUE（釣りローグ）公式メディアの記事一覧です。釣果記録・釣りログ・釣行データの振り返りに役立つ情報をまとめています。`;
  const canonical = getMediaCanonical(`tag/${tag?.slug ?? params.slug}`);
  return {
    title,
    description,
    alternates: getMediaAlternates(`tag/${params.slug}`),
    robots: { index: false, follow: true },
    openGraph: {
      type: "website",
      siteName: "TSURILOGUE",
      locale: "ja_JP",
      title,
      description,
      url: canonical,
      images: [{ url: MEDIA_OG_IMAGE, width: 1200, height: 630, alt: title }]
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [MEDIA_OG_IMAGE]
    }
  };
}

export default async function MediaTagPage(props: TagPageProps) {
  const searchParams = await props.searchParams;
  const params = await props.params;
  const page = parsePage(searchParams?.page);
  const [posts, categories, tags] = await Promise.all([
    getMediaPosts({ page, perPage: 10, tag: params.slug }).catch(() => emptyMediaPostList(page, 10)),
    getMediaCategories().catch(() => []),
    getMediaTags().catch(() => [])
  ]);
  const tag = findMediaTermBySlug(tags, params.slug);
  if (!tag && !posts.items.length) notFound();

  const title = tag ? `#${tag.name}の記事` : "タグ記事";
  const canonical = getMediaCanonical(`tag/${tag?.slug ?? params.slug}`);

  return (
    <>
      <PageHeader title="Media" titleAs="div" />
      <JsonLd data={[webPageJsonLd(title, canonical), breadcrumbJsonLd(title, canonical)]} />
      <MediaListPage
        title={title}
        description="釣果記録、釣行データ、釣りの振り返りに役立つタグ記事をまとめています。"
        posts={posts.items}
        pagination={posts.pagination}
        categories={categories}
        tags={tags}
        basePath={getMediaPath(`tag/${params.slug}`)}
      />
    </>
  );
}

function parsePage(value?: string) {
  const page = Number(value ?? 1);
  return Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
}

function breadcrumbJsonLd(name: string, url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: [
      { "@type": "ListItem", position: 1, name: "Media", item: MEDIA_PUBLIC_BASE_URL },
      { "@type": "ListItem", position: 2, name, item: url }
    ]
  };
}

function webPageJsonLd(name: string, url: string) {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    "@id": url,
    url,
    name,
    isPartOf: {
      "@type": "WebSite",
      "@id": MEDIA_PUBLIC_BASE_URL,
      url: MEDIA_PUBLIC_BASE_URL,
      name: "TSURILOGUE Media"
    }
  };
}
