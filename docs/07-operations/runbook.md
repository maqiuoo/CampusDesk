# 配備・切り戻し・復元

運用担当者向け · 2026-12-14

## 個人デモ用の Render Free と Neon Free

1. [配備手順（中文）](demo-zh.md) に沿って、Singapore に専用の Neon PostgreSQL 17 を作り、[Blueprint](../../render.yaml) の `ADMIN_URL` に owner の直接接続 URL を指定します。サービスは Free の Web Service 1 台です。既存 DB に再接続する場合は元の `APP_DB_PASSWORD` と `BETTER_AUTH_SECRET` を引き継ぎます。
2. [起動処理](../../scripts/render.mjs) が SQL で `campus_app` を作り、Prisma のマイグレーションを適用します。デモ団体の初期化は不足時にだけ実行します。Web と Go は一般ロールで接続し、PDF は RLS の対象となる Attachment に格納します。容量は団体ごとに合計 32 MiB です。
3. Render が TLS を終端し、Next.js が公開 URL を認証の起点にします。Go は同一コンテナ内のループバックアドレスで待ち受けます。内部トークンは起動ごとに生成します。どちらかが終了した場合は両方を停止し、コンテナ単位で復旧します。
4. 稼働中は約 1 分ごとに内部から定期処理を起動します。15 分間の無通信で休止し、訪問時に再開します。通知はアプリ内に表示します。休止中の予約解放や通知には遅れが生じます。日次のデータ初期化は行わず、再配備後も編集内容を保持します。
5. 公開 URL の `/api/health`、デモログイン、PDF の取得、予算振替、年度 CSV と Viewer の権限を確認します。更新は CI の成功を確認して Render から手動で配備します。

## S3 と SMTP を使う分散構成（有料サービスを含む）

1. 環境ごとに PostgreSQL 17、非公開の S3 バケット、SMTP を用意します。初回移行では btree_gist、pg_trgm と campus_app ロールを作成する権限が必要です。実行用には NOBYPASSRLS の campus_app を使い、パスワードを環境ごとに設定します。
2. [変数一覧](../../.env.example)に沿って実行環境に DATABASE_URL、HTTPS の BETTER_AUTH_URL、独立したランダムな BETTER_AUTH_SECRET と CRON_SECRET、S3 および SMTP の設定を登録します。S3 には指定バケットの一覧、読み書き権限が必要です。PDF は 3 MiB までで、未使用分を含め団体の会員ごとに 100 件までです。退会・デモ更新後のファイル削除は運用者が参照関係を確認して行います。
3. 通常環境は DEMO=false で運用します。外部モデルは ANTHROPIC_API_KEY と AI_MODEL の両方を設定した時に有効です。デモ環境は専用の DB とバケットを用意し、DEMO=true で初回に `pnpm seed`、毎日 JST 03:00 に専用ジョブで `pnpm demo:refresh` を実行します。更新時に共有デモ内の編集内容が消えます。
4. 旧版の成果物と DB バックアップを確保します。移行用ジョブだけに ADMIN_URL を渡し、対象コミットで `pnpm install --frozen-lockfile` と `pnpm db:migrate` を実行します。既存列を削除する場合は旧版からの参照を先に廃止します。
5. 環境変数を注入して `pnpm build` 後に `pnpm start` を実行します。コンテナでは `docker build -t campusdesk:staging .` で作成したイメージを 3000 番で起動します。TLS 終端側で転送先のホストを固定します。GET /api/health が 200 で DB に接続できることを確認し、デモで申請、承認、予約を試してから切り替えます。
6. 定期処理はソースと依存関係のあるワーカーで `pnpm jobs` を常駐させるか、スケジューラから毎分 GET /api/cron を Bearer 認証で呼びます。期限通知、未提出、空予約解放とメール配送を処理します。SMTP エラー時は notice_delivery_failed の ID を調べます。未送信分は次回再試行されます。

PR の検証は GitHub Actions が担います。AWS に移す場合はコンテナを ECS、DB を RDS、定期処理を EventBridge から呼び出す構成を想定しています。

### Go を別の Private Service に分ける場合

ローカルの Compose で検証した構成を、Render の Web Service と同じリージョンの Private Service に分けます。クラウド上での実行は未検証です。

1. Neon で環境ごとに DB を用意します。移行ジョブは直接接続用 ADMIN_URL、実行プロセスは権限を制限した campus_app の TLS 接続用 DATABASE_URL を使います。初期移行のロール作成権限、拡張機能、バックアップの復元可能期間を確認します。Go は直接接続を最大 8 本使うため、台数と Next.js のプールも含めて接続上限を確認します。
2. 旧版を稼働させたまま移行 0003、0004 を順番に適用します。Entry のインデックス作成は書き込みを待たせるため、大量データの移行には保守時間を確保します。Go は backend をルートに Dockerfile からビルドします。内部ポートは PORT で指定し、GET /health で DB 接続を確認します。
3. 新規に生成したランダムな 32 バイトの値を 16 進文字列にし、両サービスのシークレットに EXPORTS_TOKEN として登録します。Next.js 側の EXPORTS_URL は Go のプライベート接続先に設定します。外部から到達可能な入口は HTTPS の Web Service に限定し、SSE のバッファリングを無効にします。
4. デモで年度を選び、履歴、ダウンロードと Viewer の拒否を確認します。両サービスのログを X-Request-Id で照合します。内部の GET /metrics は Bearer 認証でリクエスト数と 5xx 件数を返します。ワーカーの失敗はジョブ ID と試行番号で調べます。期限を過ぎた CSV は定期処理と次回作成時に削除します。

## 切り戻し

振替導入前へ戻す場合は Web、Go の順に前版へ戻し、更新済みの配分と振替履歴を保持します。業務上の取消は新版で逆方向の振替として記録し、残高を再検査します。

レポート導入前へ戻す場合は先に Web と定期処理を戻し、Go を停止します。追加したテーブルは旧版と共存できます。削除が必要なら CSV の退避後に [逆移行 SQL](../../prisma/rollback/0003_budget_exports.sql) を復元先で検証します。適用済み Prisma 履歴との整合は追加の移行で管理します。

エラー率の上昇や申請の登録失敗を検知したら、新版への切り替えを止めます。新旧で DB の読み書きに互換性があることを確認し、ワーカーとアプリを前版へ戻します。ヘルス応答、ログイン、一覧と直近の更新履歴を確認してから再開します。非互換な変更は書き込みを停止し、修正移行か別 DB への復元と差分移し替えを選びます。

ローカルの別ポートで新版を停止してから旧 standalone が同じポートで DB ヘルス確認に成功するまで 0.43 秒でした。通信経路の切り替え、クラウドの起動と DB 復元はこの時間に含みません。

## バックアップと復元

本番では日次バックアップ、継続アーカイブと S3 のバージョン管理を設定します。復元先は別 DB とし、更新ジョブを停止します。以下はローカル Compose の演習用です。ダンプには会員情報が含まれるため保管先を制限します。

```sh
umask 077
docker compose exec -T db pg_dump -U postgres -Fc campus > campus.dump
docker compose exec -T db createdb -U postgres restore_check
docker compose exec -T db pg_restore --exit-on-error -U postgres -d restore_check < campus.dump
docker compose exec -T db psql -U postgres -d restore_check -c 'SELECT (SELECT count(*) FROM "Organization"), (SELECT count(*) FROM "Member"), (SELECT count(*) FROM "Application"), (SELECT count(*) FROM "Booking")'
```

演習では同じクラスタの空 DB に約 0.63 秒で復元し、元と復元先の団体 11、会員 48、申請 62、予約 21 件が一致しました。別クラスタではロールも事前に用意します。実運用では対象時点以降の更新、添付オブジェクト、監査記録を照合し、切り替え後に旧 DB を保全します。添付復元と時点指定復旧は未演習です。
