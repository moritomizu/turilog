# TSURILOGUE Security Sprint 01 監査記録

基準日: 2026-12-07

## 基点

- Production SHA: `e34b71bab7f08196d586a712b4598c118dfe326a`
- origin/main: `e34b71bab7f08196d586a712b4598c118dfe326a`
- Security branch: `codex/security-sprint01-next-lts`
- SEO Draft PR #5は別ブランチで保全し、本変更を追加していない。

## Productionで確認できた依存関係

Production SHAのmanifest/lockから、Next.js 14.2.16、React/React DOM 18.3.1、Firebase 10.14.1を確認した。ProductionのVercel Project SettingsとBuild/Runtime logsへ直接アクセスする認証情報はローカルにないため、稼働コンテナのNode.jsとsharp実体は断定していない。ローカルの同一lockではsharpはインストールされていなかった。

Vercel Production deploymentはGitHub Deployments APIで上記SHAと照合した。VercelはMiddleware authorization bypassについてホスト側保護を案内しているが、Image Optimizer系を含む全脆弱性の代替にはしない。

## 更新内容

- Node.js: package enginesを24.xへ固定（ローカル検証 24.15.0）
- Next.js: 14.2.16 → 16.5.0
- React / React DOM: 18.3.1 → 19.3.1
- Firebase: 10.14.1を維持
- sharp: Next.js依存の0.35.6を確認
- ESLint: flat configへ移行
- middleware convention: `src/middleware.ts` → `src/proxy.ts`
- Next.js 16のasync request APIへ公式codemodで移行
- route segment configを静的解析可能なリテラルへ変更
- `revalidateTag`をNext.js 16のprofile引数付き形式へ変更
- Image Optimizerの許可ホストをFirebase Storage、Google profile image、WordPress/TSURILOGUEに限定し、SVG許可を明示的に無効化
- Firebaseの公開APIを変えず、脆弱な推移依存だけをfixed releaseへoverride

## npm audit

- 更新前: Critical 2 / High 6 / Moderate 9 / Total 17
- 更新後: Critical 0 / High 0 / Moderate 0 / Total 0

生データは`npm-audit-before.json`、`npm-audit-after.json`へ保存した。

更新前Next.jsの主要到達経路:

- GHSA-2464-fhr4-w9xw: `next/image`を使用し、外部ホストを`**`で許可していたため、未到達とは判定できない。更新、sharp 0.35.6、host allowlistで対処。
- GHSA-f82v-jwr5-mffw: middlewareはlocale/redirect/soft 404用途でありデータ認可境界ではない。Vercel側保護もあるが、更新によりパッケージ側でも解消。
- RSC/Server Actions DoS、SSRF、request smuggling、cache poisoning、Image Optimizer DoS: Next.js 16.5.0へ更新して解消。
- Firebase推移依存: `websocket-driver`、`@grpc/grpc-js`、`protobufjs`、`undici`を修正版へ固定。Firebase SDK本体は10.14.1を維持してアプリ互換性リスクを抑えた。

## 検証結果

- `npm audit --omit=dev`: 0 vulnerabilities
- `npm run build`: PASS
- `npm run lint`: PASS（既存画像/navigation warningのみ）
- `npm run check:i18n`: PASS（127 keys）
- `npm run check:taxonomy`: PASS
- `npm run check:global-seo`: PASS（localhost canonical用ビルド）
- `npm run check:media-soft404`: PASS（61記事、soft 404=0、500=0、canonical error=0）
- `git diff --check`: PASS
- 公開mcl3 Embed、TOP、ログイン、登録、投稿、釣果、Media、sitemap、robots: HTTP 200
- Image Optimizer: WordPress allowlist画像200、未許可example.comは400

Firebase Authenticationの実ログイン、釣果投稿、公開状態変更は本番データ変更を避けるため未実施。画面・SDK初期化・公開データのREAD ONLY取得とTypeScript/buildで互換性を確認した。Previewで追加確認する。

## 既知の警告・残存リスク

- build時の`ENVIRONMENT_FALLBACK`はnext-intlの静的生成fallbackで、build自体は成功する。
- WordPress一覧レスポンスが2MBを超え、Next.js data cacheへ格納されない警告がある。記事表示と61記事回帰は成功したが、キャッシュ効率は別途最適化候補。
- Edge Runtime deprecated警告が残る。現行Open Graph画像経路の動作を優先し、本Sprintでは追加変更しない。
- Firebase推移依存overrideはSDKの公開APIを変えないが、認証済みPreview E2Eを本番承認前に行う。

## Vercelと費用

新規サービス、Firestore Read/Write、Storage、Cloud Functions、APIを追加しない。Node/Next依存更新と既存Vercel Previewのみで、固定的な追加インフラ費用はない。Image Optimizer allowlistにより不要な外部画像最適化リクエストは減る方向。

## ロールバック

merge前はDraft PRをcloseしブランチを採用しない。承認後に本番反映して問題が出た場合は、Security PRのmerge commitをrevertし、Vercelで`e34b71bab7f08196d586a712b4598c118dfe326a`をredeployする。Firebase設定・データ・rules・Cloud Functionsの変更はないため、それらのロールバックは不要。
