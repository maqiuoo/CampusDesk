CREATE TABLE "BudgetTransfer" (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "orgId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  key TEXT NOT NULL,
  "fromId" TEXT NOT NULL,
  "toId" TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount > 0),
  reason TEXT NOT NULL CHECK (length(trim(reason)) BETWEEN 1 AND 120),
  CHECK ("fromId" <> "toId"),
  UNIQUE ("orgId","memberId",key),
  FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id),
  FOREIGN KEY ("orgId","fromId") REFERENCES "Budget"("orgId",id),
  FOREIGN KEY ("orgId","toId") REFERENCES "Budget"("orgId",id)
);
CREATE INDEX transfer_history ON "BudgetTransfer" ("orgId","createdAt" DESC);
ALTER TABLE "BudgetTransfer" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "BudgetTransfer" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT ON "BudgetTransfer" TO campus_app;
