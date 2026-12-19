# CampusDesk

架空の研究室とサークルを使い、企業向け SaaS の承認・予算管理・設備予約・年度交代を再現する開発ポートフォリオです。

[![CI](https://github.com/maqiuoo/CampusDesk/actions/workflows/ci.yml/badge.svg)](https://github.com/maqiuoo/CampusDesk/actions/workflows/ci.yml)　[公開デモ](https://campusdesk-0zux.onrender.com)　[操作デモ](docs/05-ui/request.gif)　[API 定義](docs/04-api/openapi.json)　[設計判断](docs/03-architecture/decisions.md)

初めて使う方・開発者向けの導入ガイド · 2026-12-14

## 3 分で試す

Windows と iPhone のブラウザーで同じ HTTPS URL を開き、スマートフォンで申請、PC で承認できます。初回は Neon Free で空の PostgreSQL 17 を用意し、Render Free にデプロイします。15 分間アクセスがないと休止するため、面接の数分前に開いてください。[無料サーバーの設定と操作手順（中文）](docs/07-operations/demo-zh.md) · [Render にデプロイ](https://render.com/deploy?repo=https://github.com/maqiuoo/CampusDesk/tree/feat/campusdesk)

「デモを試す」から桜坂情報研究室を開きます。左下の Demo で役割を選び、左上で写真サークルに切り替えられます。言語は右上の地球アイコンから日本語・英語・簡体字中国語を選びます。

1. **member** で新規申請を開き、AI 欄に「品名：USBメモリ 税込 3,000円」を貼り付けます。品名を編集し、予算費目を指定して内容を確認し、申請します。
2. **owner** の対応待ちから承認します。member に戻って発注、納品を記録します。
3. **inspector** が検収し、member が完了にします。**viewer** で読み取り画面を確認できます。
4. **owner** の「予算」で「備品・消耗品費」から「旅費」に 50,000 円を振り替えます。理由に「学会参加」と入力します。
5. 同じ年度を選び、「CSVを作成」→「CSVを保存」。費目ごとの配分、見込、実績、残高を照合します。

![桜坂情報研究室のダッシュボード](docs/05-ui/dashboard.webp)

<details>
<summary>申請の下書き、確認、提出を GIF で見る</summary>

![購入申請の操作例](docs/05-ui/request.gif)

</details>

## 解決する課題

購入の相談と納品記録が別々だと、検収が残っているか分かりません。申請の履歴から現在の担当者と次の操作を確認できます。
設備の共用では、講習の有効期限と予約の重複をサーバーが確認します。
年度交代時には、発表順、週報、提出期限と進行中の承認を引き継げます。[調査と実装範囲](docs/01-product/scope.md)

## 構成

```mermaid
flowchart LR
  Browser["React / TanStack Query / IndexedDB"] --> Next["Next.js 16 App Router"]
  Next --> Auth["Better Auth / Argon2id"]
  Next --> Service["Zod / Application services"]
  Service --> Rules["Domain rules"]
  Service -->|Prisma 6| DB["PostgreSQL 17"]
  Service --> S3["Private S3 (Compose)"]
  Service -->|PDF / Render| DB
  Next -->|予算振替 / 年度別 CSV / SSE| Go["Go 1.26 / Chi"]
  Go -->|pgx / sqlc| DB
  Go --> Worker["Go workers × 2"]
  Worker --> DB
  Service --> AI["Mock / Anthropic"]
  Jobs["Worker / Cron"] --> DB
  Jobs --> Mail["SMTP"]
```

TypeScript strict、React Hook Form、Radix Dialog、Tailwind CSS、next-intl を使用します。[ER 図と処理の流れ](docs/03-architecture/model.md)

- [TypeScript と Go の比較（中文・日本語）](docs/articles/typescript-go.md)では、3,000 円の申請が承認から年度集計までどう処理されるかを追い、開発と運用の違いを説明します。
- [Go バックエンド](backend/README.md)で予算の振替を同期処理し、年度別の集計を非同期に実行します。承認と振替が同じ残高を使う場合の[競合テスト](e2e/flows.spec.ts)も実装しました。並行リクエスト、停止後の再処理、SQL とメモリの実測結果を掲載しています。
- [団体境界](docs/03-architecture/decisions.md#adr-02)をトランザクションごとの RLS と複合外部キーで守ります。
- [承認エンジン](docs/articles/approval.md)は申請時点で役職を個人に解決し、申請者を除外します。
- [二重予約の防止](docs/articles/booking.md)には半開区間と PostgreSQL の排他制約を使います。
- [オフライン操作](docs/articles/offline.md)を本人のキューに記録し、接続後に順番に再送します。
- [AI 評価](docs/08-ai/eval-report.md)では正解データと棄却例を固定し、変更前後を比較できます。

## ローカル起動

VS Code と GitHub Codespaces は [Dev Container](.devcontainer/devcontainer.json) で Node、pnpm、Go、sqlc、Docker Compose と依存関係を用意できます。[Windows から編集する手順（中文）](docs/07-operations/demo-zh.md#开发模式)

Node 24、pnpm 10.28.2、Docker Compose v2 を用意し、リポジトリ直下で実行します。

```sh
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

ブラウザーで http://localhost:3000 を開きます。初回セットアップは .env を自動生成し、PostgreSQL、SeaweedFS、Mailpit を起動してマイグレーションとデモデータの投入を行い、Go の予算サービスをビルドして起動します。メールは http://localhost:8025 で確認できます。定期処理は別端末で `pnpm jobs` を実行します。

## 開発・品質

画面は `src/app` と `src/features`、入出力は `src/shared`、業務処理は `src/server` に置きます。ドメインから DB や React への依存を ESLint で制限します。API を変更したら `pnpm openapi` で定義と型を更新します。

```sh
pnpm lint && pnpm typecheck && pnpm test --coverage
pnpm eval
pnpm exec playwright install --with-deps
pnpm build && pnpm test:e2e
```

2026-12-14〜15 のローカル計測でドメイン行カバレッジ 100%、サーバー 74.92%、1 万件の申請一覧 API の p95 は 21.47 ms。Playwright は 3 ブラウザーで計 42 件、Mock の回帰用 32 例が成功しました。モバイルのトップは Lighthouse Performance 88、LCP 3.61 秒で、目標の 2.5 秒を超えています。[測定条件と未検証項目](docs/06-quality/results.md)・[デプロイと復旧](docs/07-operations/runbook.md)

## 既知の制限・次の検証

セッションプレビューは一時環境です。常設デプロイ、実機 iOS でのオフライン動作、外部モデルとの比較は未実施です。大規模団体向けの画面分割取得と翻訳監査を予定しています。[変更履歴](CHANGELOG.md)

## ライセンス・データ

デモの氏名、申請、団体は架空です。共同デモでは入力がほかの利用者にも見えます。学校の正式な申請・検収・支払手続きは各大学で行ってください。コードの再配布ライセンスは未設定です。
