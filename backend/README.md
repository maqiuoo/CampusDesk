# Go 予算サービス

架空の研究室で、教員が承認済みの購入と検収済みの支出を年度末に照合する場面を想定しました。デモの owner で「予算」を開きます。生成した時点の CSV を保存し、別の年度や団体に切り替えて履歴の範囲を確認できます。

## 予算の振替

管理者が「備品・消耗品費」から「旅費」に 50,000 円を振り替える例です。備品の配分が 1,500,000 円、購入の見込が 3,000 円なら、振替後の配分は 1,450,000 円、残高は 1,447,000 円です。旅費の配分は 100,000 円から 150,000 円に増えます。振替自体は支出に含めません。

1. `POST /api/v1/{org}/transfers` に UUID の `Idempotency-Key` と `fromId`、`toId`、`amount`、`reason` を送ります。Next.js が利用者を特定し、Go が有効な Owner / Admin の行を FOR NO KEY UPDATE でロックします。監査ログの外部キー検査とは共存できます。
2. 同じ団体・会員・キーの振替があれば、内容が一致したときだけ既存の ID を返します。内容が異なる場合は 409 です。画面はフォームを開いている間、直前に失敗した同じ内容の再送にキーを再利用します。
3. [振替処理](internal/budget/transfer.go)が両費目を ID 順にロックします。[TypeScript の承認処理](../src/server/services/requests.ts)も同じ PostgreSQL のトランザクション単位の advisory lock を取ります。READ COMMITTED で待機後の変更を参照するため、ロック取得後に別の SQL で配分と分録を読み直します。
4. 同一年度を確認し、配分から見込と実績を引いた残高を超える場合や、振替先が整数の上限を超える場合は 409 を返します。両費目の更新、振替記録、監査ログを一括でコミットします。処理済みの CSV は保存時の内容を保つため、振替後に再作成します。

[PostgreSQL テスト](internal/budget/transfer_test.go)は同一キーでの再送、逆方向の同時振替、最後の残高の取り合い、団体と年度の境界を確認します。両費目の更新後に存在しない会員 ID で振替記録の挿入を失敗させ、元の配分と記録件数を照合します。[承認と振替の競合テスト](../e2e/flows.spec.ts)は予算超過を禁止した団体で実行します。超過を許す団体では承認側の設定が優先されますが、振替額は常に残高以内に制限します。

## 年度別レポートの処理の流れ

```mermaid
sequenceDiagram
  actor Admin
  participant Next as Next.js
  participant Go as Chi
  participant DB as PostgreSQL
  participant W as Worker
  Admin->>Next: POST /api/v1/{org}/exports + UUID + year
  Next->>Next: Origin、セッション、入力を確認
  Next->>Go: 内部認証、user ID、request ID
  Go->>DB: 管理者行をロック、既存キーと件数を確認
  Go->>DB: ジョブと監査を同じ取引で記録
  Go-->>Next: 202 + Job
  Next-->>Admin: 受付済み
  W->>DB: SKIP LOCKED で 1 件取得しコミット
  Admin->>Next: GET .../{id}/events
  Next->>Go: SSE 接続
  W->>DB: 年度集計、取得時と同じ試行番号なら CSV を確定
  Go-->>Next: ready
  Next-->>Admin: 完了通知
  Admin->>Next: GET .../{id}/file
  Next->>Go: 本人の権限を再確認
  Go-->>Next: CSV
  Next-->>Admin: ファイル保存
```

[HTTP](internal/httpapi/router.go) は Chi のミドルウェアで内部認証を行い、リクエストに団体とユーザーを設定します。[サービス](internal/budget/service.go) は pgxpool の接続をトランザクション内で借り、毎回 RLS 用の団体を指定します。SQL は [queries.sql](queries.sql) から sqlc で生成します。ブラウザー向けの仕様は [OpenAPI](../docs/04-api/openapi.json) にあります。

- 作成者は有効な Owner または Admin に限ります。同一会員の作成だけを行ロックで直列化します。同じ UUID と年度なら同じ ID を返し、年度の変更は 409 です。過去 24 時間に 20 件まで作成できます。
- [ワーカー](internal/budget/worker.go) は 2 本です。チャネルはコミット後の起床通知に使い、2 秒ごとにもキューを確認します。DB 関数は処理待ちの団体 ID だけを返します。受け取った団体ごとに 1 件ずつ取得します。
- 1 回の処理期限は 15 秒です。失敗すると 2 秒、4 秒の待機を挟み、3 回目の失敗で終了します。プロセスが停止しても、30 秒のリース期限後に回収します。遅れた処理が新しい結果を上書きしないよう、更新時に試行番号と running 状態を照合します。
- 見込額は確保額から解放額を引いた金額、残高は配分から見込と実績を引いた金額です。集計対象はワーカーの SELECT 開始時点で確定済みの分録です。5,001 件目があれば失敗扱いにします。CSV は UTF-8 BOM、CRLF、日本語見出しで、式として解釈される費目名の先頭に引用符を付けます。
- SSE は接続時に最新状態を返し、以後 1 秒ごとに状態変化かハートビートを送ります。25 秒で接続を更新し、再接続時にも認証します。画面は処理中に 10 秒ごとに履歴も確認します。完了または失敗で購読を終了します。

## 再現手順

リポジトリ直下で [初期設定](../README.md) を済ませます。Compose では Go をコンテナ内でビルドします。コードを変えたら `docker compose up -d --build --wait reports` で反映します。以下はローカルの Go 1.26 と sqlc 1.30.0 を使う例です。テスト用 DB は初回に作成します。

```sh
docker compose exec -T db createdb -U postgres reports_test
ADMIN_URL=postgresql://postgres:local@127.0.0.1:5432/reports_test pnpm db:migrate
cd backend
sqlc generate
go vet ./...
TEST_DATABASE_URL=postgresql://campus_app:campus_local@127.0.0.1:5432/reports_test go test -race -count=1 -cover ./...
go build ./...
go test -run '^$' -bench BenchmarkCSV -benchmem -count=3 -cpuprofile=/tmp/export.cpu -memprofile=/tmp/export.mem -o /tmp/exports.test ./internal/budget
go tool pprof -top /tmp/exports.test /tmp/export.mem
```

[DB テスト](internal/budget/service_test.go) は実行ごとに架空の団体を作成します。環境変数を省略した場合はこのテストをスキップします。CI では専用 DB で実行します。テスト対象には同一キーの 12 並列、2 本の取得競合、期限切れの回収、遅延書き込み、失敗時の再試行、上限、同じ団体の別管理者と別団体からの参照拒否が含まれます。

## 集計と CSV 生成の計測

2026-12-14、Linux amd64、Go 1.26、PostgreSQL 17 のローカル環境です。SQL 実行とメモリ上のエンコードを別々に測りました。

|測定|変更前|変更後|
|---|---:|---:|
|集計 SQL の実行時間|16,286 ms（1 回）|58.34、37.37、26.42 ms（3 回）|
|5,000 費目の CSV 生成時間、3 回の中央値|1.64 ms|1.33 ms|
|1 回の割り当て、3 回の中央値|1,469,049 B|647,477 B|
|割り当て回数|25,011|20,004|

**クエリ計画**　ローカルの桜坂情報研究室でトランザクションを開始し、2026 年度に 999 費目を追加して合計 1,000 費目にしました。追加した費目に 5 万件の確保分録を均等に振り分け、統計更新前に campus_app と団体の RLS が有効な状態で Summary を `EXPLAIN (ANALYZE, BUFFERS)` で測定し、ロールバックしました。

元の LEFT JOIN は対象行を 1 行と見積もり、団体全体の 5 万行を費目ごとに読み直しました。結合条件で除外された行は 4,995 万行です。年度の費目を先に絞り、LATERAL で費目単位に合計すると、entry_budget の orgId と budgetId を両方使う計画に変わりました。DB への問い合わせは 1 回です。数値は一括投入直後の事例で、通常負荷の応答保証には使えません。

**メモリ**　固定長 UUID と日本語の費目名を持つ 5,000 行で計測しました。pprof の alloc_space で変更前は bytes.growSlice が 87.76% を占めました。1 行 96 バイトを目安にバッファーを確保し、年度の文字列変換をループ外に移しました。
