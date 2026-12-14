-- Run only after archiving reports and stopping export workers.
BEGIN;
DROP FUNCTION public.export_tenants();
DROP TABLE "BudgetExport";
DROP INDEX entry_budget;
COMMIT;
