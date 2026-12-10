BEGIN;
DO $$
DECLARE x record;
BEGIN
 FOR x IN SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename LIKE 'jikio_%' LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',x.tablename);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',x.tablename);
 END LOOP;
 FOR x IN SELECT viewname FROM pg_views WHERE schemaname='public' AND viewname LIKE 'jikio_%' LOOP
  EXECUTE format('ALTER VIEW public.%I SET (security_invoker=true)',x.viewname);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC',x.viewname);
 END LOOP;
 FOR x IN SELECT p.oid::regprocedure AS signature FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='public' AND p.proname LIKE 'jikio_%' LOOP
  EXECUTE format('ALTER FUNCTION %s SET search_path TO pg_catalog, public, pg_temp',x.signature);
  EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC',x.signature);
 END LOOP;
 FOR x IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon','authenticated') LOOP
  -- Supabase roles exist only on hosted environments.
  EXECUTE format('REVOKE ALL ON public.jikio_products, public.jikio_sellers, public.jikio_inventory, public.jikio_stock_reservations, public.jikio_stock_adjustments, public.jikio_product_variants, public.jikio_product_images, public.jikio_categories, public.jikio_brands, public.jikio_marketplace_catalogue, public.jikio_store_catalogue, public.jikio_marketplace_variants FROM %I',x.rolname);
  EXECUTE format('REVOKE EXECUTE ON FUNCTION public.jikio_search_catalogue(text,text,text,bigint,bigint,integer,integer), public.jikio_reserve_stock(text,text,bigint), public.jikio_finish_reservation(text,boolean), public.jikio_set_seller_stock(text,text,bigint), public.jikio_adjust_stock(text,text,text,bigint), public.jikio_save_product(text,text,text,text,bigint,text), public.jikio_moderate_product(text,text) FROM %I',x.rolname);
 END LOOP;
END $$;
COMMIT;
