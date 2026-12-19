CREATE TABLE "BudgetExport" (
  id TEXT PRIMARY KEY DEFAULT gen_random_uuid()::text,
  "orgId" TEXT NOT NULL,
  "memberId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  "availableAt" TIMESTAMPTZ NOT NULL DEFAULT now(),
  key TEXT NOT NULL,
  year INTEGER NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','ready','failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  rows INTEGER NOT NULL DEFAULT 0,
  csv BYTEA,
  CHECK ((status = 'ready') = (csv IS NOT NULL)),
  UNIQUE ("orgId","memberId",key),
  FOREIGN KEY ("orgId","memberId") REFERENCES "Member"("orgId",id)
);
CREATE INDEX export_history ON "BudgetExport" ("orgId","memberId","createdAt" DESC);
CREATE INDEX export_due ON "BudgetExport" ("availableAt","orgId") WHERE status IN ('queued','running');
CREATE INDEX entry_budget ON "Entry" ("orgId","budgetId");
ALTER TABLE "BudgetExport" ENABLE ROW LEVEL SECURITY;
CREATE POLICY isolate ON "BudgetExport" USING ("orgId"=current_setting('app.org_id',true));
GRANT SELECT, INSERT, UPDATE, DELETE ON "BudgetExport" TO campus_app;

-- Discover work without giving the worker cross-tenant access to report contents.
CREATE FUNCTION public.export_tenants() RETURNS TABLE (slug text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog AS $$
  SELECT DISTINCT "orgId" FROM public."BudgetExport"
  WHERE status IN ('queued','running') AND "availableAt" <= now()
$$;
REVOKE ALL ON FUNCTION public.export_tenants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.export_tenants() TO campus_app;
