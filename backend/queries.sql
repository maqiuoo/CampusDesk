-- name: Admin :one
SELECT id FROM "Member"
WHERE "orgId"=$1 AND "userId"=$2 AND active AND role IN ('Owner','Admin');

-- name: LockCreator :one
SELECT id FROM "Member" WHERE "orgId"=$1 AND "userId"=$2 AND active AND role IN ('Owner','Admin') FOR UPDATE;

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
