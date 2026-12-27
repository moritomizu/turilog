const baseUrl = (process.env.SEO_AUDIT_BASE_URL || "http://127.0.0.1:3000").replace(/\/$/, "");

const cases = [
  {
    slug: "catch-log-app-comparison",
    title: "【2026年版】釣果ログ・釣果投稿アプリの選び方｜記録・共有・大会で使えるサービスを比較",
    h1: "【2026年版】釣果ログ・釣果投稿アプリの選び方｜記録・共有・大会で使えるサービスを比較",
    description: "釣果記録アプリはどれがいい？魚種・サイズ・潮・天候の記録から、釣果分析、仲間との共有、ランキング、釣り大会まで比較。目的に合った釣果ログアプリの選び方を解説します。",
    links: ["what-is-fishing-log", "how-to-write-fishing-diary"],
    cta: "自分に合った釣果記録を始める"
  },
  {
    slug: "what-is-fishing-log",
    title: "釣りログとは？釣果記録・釣行メモを残すメリットと始め方",
    h1: "釣りログとは？釣果記録・釣行メモを残すメリットと始め方",
    description: "釣りログとは、釣れた魚の写真や魚種、サイズ、日時、仕掛けなどを残す釣果記録のこと。初心者でも続けられる記録方法と、過去の釣果を次の釣行に活かすコツを解説します。",
    links: ["catch-log-app-comparison", "how-to-write-fishing-diary"],
    cta: "今日の一匹から釣りログを始める"
  },
  {
    slug: "how-to-write-fishing-diary",
    title: "釣り日記の書き方｜初心者向けテンプレート付き",
    h1: "釣り日記の書き方｜初心者向けテンプレートと続け方",
    description: "初心者でも続けやすい釣り日記の書き方を、記録項目、テンプレート、振り返り方に分けて紹介します。",
    links: ["catch-log-app-comparison", "what-is-fishing-log"],
    cta: "スマホで釣り日記を残してみる"
  }
];

for (const item of cases) {
  const path = `/ja/media/${item.slug}`;
  const response = await fetch(`${baseUrl}${path}`, { headers: { "user-agent": "Googlebot/2.1" } });
  const html = await response.text();
  assert(response.status === 200, `${path}: expected 200, received ${response.status}`);
  assert(text(html, "title") === item.title, `${path}: title changed unexpectedly`);
  assert(stripTags(text(html, "h1")) === item.h1, `${path}: h1 changed unexpectedly`);
  assert(meta(html, "description") === item.description, `${path}: incorrect description`);
  assert(link(html, "canonical") === `https://www.tsurilogue.com${path}`, `${path}: incorrect canonical`);
  assert(html.includes(`href="/ja/signup"`), `${path}: missing signup link`);
  assert(html.includes(item.cta), `${path}: missing article-specific CTA`);
  for (const linkedSlug of item.links) {
    assert(html.includes(`href="/ja/media/${linkedSlug}"`), `${path}: missing link to ${linkedSlug}`);
  }
}

const controlPath = "/ja/media/catch-sharing-app-line-sns-difference";
const controlResponse = await fetch(`${baseUrl}${controlPath}`, { headers: { "user-agent": "Googlebot/2.1" } });
const controlHtml = await controlResponse.text();
assert(controlResponse.status === 200, `${controlPath}: expected 200`);
assert(!controlHtml.includes("sprint01-related-guides-title"), `${controlPath}: Batch 1A links leaked to a non-target article`);
assert(controlHtml.includes("無料ではじめる"), `${controlPath}: default CTA changed`);

console.log(`Batch 1A SEO checks passed for ${baseUrl}.`);

function text(html, tag) {
  return html.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"))?.[1]?.trim() || "";
}

function meta(html, name) {
  return html.match(new RegExp(`<meta[^>]+name="${name}"[^>]+content="([^"]+)"`, "i"))?.[1] || "";
}

function link(html, rel) {
  return html.match(new RegExp(`<link[^>]+rel="${rel}"[^>]+href="([^"]+)"`, "i"))?.[1] || "";
}

function stripTags(value) {
  return value.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&").trim();
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}
