# 品質と計測の記録

開発者・評価者向け · 2026-12-14〜15 · Linux VM、Node 24.22.2、PostgreSQL 17、Next.js standalone

|対象|結果|測定方法・適用範囲|
|---|---|---|
|Vitest|3 ファイル 11 件成功|実 DB と S3 互換ストレージを使用。Viewer の全変更操作、所属、同時予約・決裁、本人確認、交代、期限を含む|
|V8 行カバレッジ|ドメイン 100%、サーバー 74.92%|対象は src/server。CI 下限はそれぞれ 90%、70%。画面・ルートを含むプロジェクト全体の数値は未計測|
|同時予約|修正後 80 組中 80 組で 200 と 409 が各 1 件|ローカル Docker 環境で 2 アカウントから同一設備・同一枠を同時に予約。組ごとに 15 分ずつずらした隣接枠を使用。[デッドロックの対策](../articles/booking.md)|
|Playwright|42/42|Chromium、WebKit、Firefox 各 14 件。API による業務シナリオと画面操作を併用。実機 Safari と Edge は未検証|
|Go 1.26|race 検査成功、budget パッケージの文カバレッジ 81.7%、httpapi 64.5%|PostgreSQL 17 で同一キー 12 並列、取得競合と再試行を検査。生成コードと起動処理は集計外。[再現方法と性能計測](../../backend/README.md)|
|予算振替|Go の DB テスト 20 回成功。承認との競合は 3 ブラウザーで各 1 回成功|同一キー 12 並列、逆方向の振替、残額の競合、記録失敗時のロールバックを検証。既定の超過禁止設定で TypeScript と Go の応答は 200 と 409 が各 1 件|
|Dev Container|Linux amd64、Dev Containers CLI で起動|Docker-in-Docker で依存サービスを起動。3,000 円の承認、50,000 円の振替後に CSV で残高 1,447,000 円を確認。Windows、実機 iPhone、Codespaces の転送は未検証|
|axe|対象画面で違反 0 件|登録後、予算レポート、予約、申請提出後、モバイルのトップ、デスクトップのデモを走査。WCAG 2.2 AA の手動確認と全画面のキーボード検証は未完了|
|申請一覧|p50 17.51 ms、p95 21.47 ms|同じ VM 上の API。1 万件、25 件ずつ、ウォームアップ 5 回後の逐次 100 回。初期画面の一括取得と多数利用者の同時負荷は測定対象外|
|モバイルのトップ|Performance 77 → 88、LCP 4.51 → 3.61 秒、CLS 0.023、Accessibility 100|Lighthouse 12.8.2 の既定モバイル設定。改善前後に各 1 回測定。小画面用 WebP と日本語フォントの部分配信を使用。LCP は目標 2.5 秒を超過。実利用の INP と他画面は未測定|
|AI|Mock 32/32、49 項目一致|架空の固定入力。外部モデルの精度は未測定。[結果](../08-ai/eval-report.md)|
|復旧|旧版起動 0.43 秒、DB 復元約 0.63 秒|ローカル単体での演習。[手順と限界](../07-operations/runbook.md)|

## 再測定

[起動手順](../../README.md)で依存サービスを用意し、次のコマンドを実行します。Playwright は 3000 番で起動済みのサーバーがあれば再利用します。変更を反映したい場合は古いサーバーを終了してからビルドします。

```sh
pnpm lint && pnpm typecheck
pnpm test --coverage
pnpm openapi && git diff --exit-code -- docs/04-api src/shared/generated.ts
pnpm build && pnpm test:e2e
pnpm eval
```

ブラウザー実行時に登録の制限を受けた場合は応答の Retry-After を待ちます。PR は Chromium、main は 3 ブラウザーで実行します。モバイル計測の JSON は CI 成果物で確認できます。

負荷測定用の DB は復元したローカルの `restore_` で始まる DB に限定します。サーバーと計測プロセスに同じ DATABASE_URL と localhost の BETTER_AUTH_URL を渡し、`pnpm exec tsx scripts/benchmark.ts` を実行します。毎回新しい団体を作ります。

## 運用確認

ヘルス応答で nosniff、same-origin の Referrer-Policy、SAMEORIGIN、カメラ・マイク・位置情報の制限を確認しました。ローカルでログイン、所属、ロール、下書き可視性、RLS、添付の所有者をテストしています。外部公開前の依存関係監査、ASVS 全項目、ブランチ保護と CodeQL の有効化は未確認です。
