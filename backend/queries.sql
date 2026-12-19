-- name: Admin :one
SELECT id FROM "Member"
WHERE "orgId"=$1 AND "userId"=$2 AND active AND role IN ('Owner','Admin');

-- name: LockCreator :one
-- Allow concurrent FK checks (e.g. approval audit) while serializing admin writes.
SELECT id FROM "Member" WHERE "orgId"=$1 AND "userId"=$2 AND active AND role IN ('Owner','Admin') FOR NO KEY UPDATE;

-- name: TransferByKey :one
SELECT id,"fromId","toId",amount,reason FROM "BudgetTransfer"
WHERE "orgId"=$1 AND "memberId"=$2 AND key=$3;

-- name: LockBudget :execrows
-- Same transaction lock as TypeScript's decide(). Never lock an unrelated tenant.
SELECT pg_advisory_xact_lock(hashtextextended(id,0))
FROM "Budget" WHERE "orgId"=$1 AND id=$2;

-- name: Allocation :one
SELECT b.name,b.year,b.total FROM "Budget" b WHERE b."orgId"=$1 AND b.id=$2;

-- name: CommittedAndSpent :one
SELECT coalesce(sum(CASE kind WHEN 'release' THEN -amount ELSE amount END),0)::bigint AS used
FROM "Entry" WHERE "orgId"=$1 AND "budgetId"=$2;

-- name: MoveAllocation :execrows
UPDATE "Budget" SET total = total + CASE id WHEN sqlc.arg(source)::text THEN -sqlc.arg(amount)::integer ELSE sqlc.arg(amount) END
WHERE "orgId"=$1 AND id IN (sqlc.arg(source),sqlc.arg(destination)::text);

-- name: RecordTransfer :one
INSERT INTO "BudgetTransfer" ("orgId","memberId",key,"fromId","toId",amount,reason)
VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id;

-- name: AuditTransfer :exec
INSERT INTO "Audit" (id,"orgId","memberId",action,target,before,after)
VALUES (gen_random_uuid()::text,$1,$2,'budget.transfer',$3,$4,$5);

-- name: PurgeOld :exec
DELETE FROM "BudgetExport" WHERE "orgId"=$1 AND "memberId"=$2 AND "createdAt" <= now()-interval '24 hours';

-- name: ByKey :one
SELECT id,year,status,rows,"createdAt" FROM "BudgetExport"
WHERE "orgId"=$1 AND "memberId"=$2 AND key=$3;

-- name: CountRecent :one
SELECT count(*) FROM "BudgetExport" WHERE "orgId"=$1 AND "memberId"=$2;

-- name: HasYear :one
SELECT EXISTS(SELECT 1 FROM "Budget" WHERE "orgId"=$1 AND year=$2);

-- name: Enqueue :one
INSERT INTO "BudgetExport" ("orgId","memberId",key,year)
VALUES ($1,$2,$3,$4) RETURNING id,year,status,rows,"createdAt";

-- name: Audit :exec
INSERT INTO "Audit" (id,"orgId","memberId",action,target,before,after)
VALUES (gen_random_uuid()::text,$1,$2,'budget.export',$3,'',$4);

-- name: History :many
SELECT id,year,status,rows,"createdAt" FROM "BudgetExport"
WHERE "orgId"=$1 AND "memberId"=$2 AND "createdAt">now()-interval '24 hours'
AND (sqlc.arg(filter_year)::int=0 OR year=sqlc.arg(filter_year))
ORDER BY "createdAt" DESC, id DESC LIMIT sqlc.arg(page_size) OFFSET sqlc.arg(page_offset);

-- name: Job :one
SELECT id,year,status,rows,"createdAt" FROM "BudgetExport"
WHERE "orgId"=$1 AND "memberId"=$2 AND id=$3 AND "createdAt">now()-interval '24 hours';

-- name: Download :one
SELECT year,status,csv FROM "BudgetExport"
WHERE "orgId"=$1 AND "memberId"=$2 AND id=$3 AND "createdAt">now()-interval '24 hours';

-- name: Claim :one
WITH candidate AS (
  SELECT q.id FROM "BudgetExport" q WHERE q."orgId"=$1 AND status IN ('queued','running')
  AND "availableAt" <= now() ORDER BY "availableAt",id LIMIT 1 FOR UPDATE SKIP LOCKED
)
UPDATE "BudgetExport" AS j
SET status=CASE WHEN attempts=3 THEN 'failed' ELSE 'running' END,
    attempts=least(attempts+1,3), "availableAt"=now()+interval '30 seconds'
FROM candidate WHERE j.id=candidate.id
RETURNING j.id,j."orgId",j."memberId",j.year,j.attempts,j.status;

-- name: Finish :execrows
UPDATE "BudgetExport" SET status='ready',csv=$1,rows=$2
WHERE id=$3 AND attempts=$4 AND status='running';

-- name: Retry :execrows
UPDATE "BudgetExport" SET status=CASE WHEN attempts=3 THEN 'failed' ELSE 'queued' END,
  "availableAt"=now()+make_interval(secs => (1 << attempts))
WHERE id=$1 AND attempts=$2 AND status='running';

-- name: Summary :many
-- Bound aggregation to the selected year and use both columns of entry_budget
-- even immediately after an import, when table statistics can be stale.
SELECT b.id,b.name,b.total,ledger.planned::bigint AS planned,ledger.actual::bigint AS actual
FROM (
  SELECT id,"orgId",name,total FROM "Budget" AS budget
  WHERE budget."orgId"=$1 AND budget.year=$2 ORDER BY name,id LIMIT 5001
) b
CROSS JOIN LATERAL (
  SELECT coalesce(sum(CASE e.kind WHEN 'commit' THEN e.amount WHEN 'release' THEN -e.amount ELSE 0 END),0) AS planned,
         coalesce(sum(e.amount) FILTER (WHERE e.kind='actual'),0) AS actual
  FROM "Entry" e WHERE e."orgId"=b."orgId" AND e."budgetId"=b.id
) ledger
ORDER BY b.name,b.id;
