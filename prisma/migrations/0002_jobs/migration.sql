CREATE FUNCTION public.job_tenants() RETURNS TABLE (slug text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog
AS $$ SELECT "orgId" FROM public."Organization" $$;
REVOKE ALL ON FUNCTION public.job_tenants() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.job_tenants() TO campus_app;
