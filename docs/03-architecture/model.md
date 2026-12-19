# データ構造と更新境界

サーバー開発者向けの関係図と変更規約 · 2026-12-14

```mermaid
erDiagram
  User ||--o{ Session : authenticates
  User ||--o{ Account : uses
  User ||--o{ Member : joins
  Organization ||--o{ Member : contains
  Organization ||--o{ Invite : issues
  Member ||--o{ Assignment : holds
  Organization ||--o{ Form : defines
  Form ||--o{ Application : validates
  Member ||--o{ Application : submits
  Application ||--o{ Event : records
  Application ||--o{ Entry : posts
  Organization ||--o{ Budget : allocates
  Budget ||--o{ Entry : records
  Budget ||--o{ BudgetTransfer : source
  Budget ||--o{ BudgetTransfer : destination
  Member ||--o{ BudgetTransfer : authorizes
  Member ||--o{ BudgetExport : generates
  Organization ||--o{ Resource : owns
  Resource ||--o{ Qualification : requires
  Member ||--o{ Qualification : earns
  Resource ||--o{ Booking : schedules
  Member ||--o{ Booking : reserves
  Booking o|--o{ Application : corrects
  Member ||--o{ Report : submits
  Organization ||--o{ Due : tracks
  Organization ||--o{ Meeting : schedules
  Member ||--o{ Audit : acts
  Member ||--o{ Notice : receives
  Member ||--o{ Replay : retries
  Member ||--o{ AiRun : drafts
```

認証・認証確認・レート制限は全体で管理します。団体データの複合外部キー、ポリシー、排他制約は [初期マイグレーション](../../prisma/migrations/0001_init/migration.sql) で作成します。担当者スナップショット、動的項目、発表者配列はサービスが同じ団体のメンバーから構成します。

```mermaid
sequenceDiagram
  actor User
  participant API
  participant Service
  participant PostgreSQL
  User->>API: POST /api/v1/{org}/decisions + UUID
  API->>Service: session user, slug, body
  Service->>PostgreSQL: BEGIN, transaction-local org, lock replay key
  Service->>PostgreSQL: active member, replay lookup
  alt same body already committed
    Service-->>API: recorded response
  else new action
    Service->>PostgreSQL: lock application and read current step
    Service->>Service: validate actor and transition
    Service->>PostgreSQL: write changes, events, notice, audit and replay
    PostgreSQL-->>Service: COMMIT
  end
  API-->>User: result or Problem Details
```

API はセッション Cookie と Origin を検査します。招待トークンと AI 出力はリプレイ表の対象外です。S3 と SMTP は DB トランザクションの外部にあるため、アップロード後の離脱で孤立ファイル、メール送信後の障害で重複配信が起こり得ます。
