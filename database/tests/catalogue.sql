BEGIN;
INSERT INTO jikio_sellers(seller_id,display_name,status) VALUES ('cat-a','A','approved'),('cat-b','B','approved');
DO $$
BEGIN
 IF NOT jikio_save_product('cat-p','cat-a','Silk Saree','Handwoven',150000,'both') THEN RAISE EXCEPTION 'save failed'; END IF;
 IF jikio_save_product('cat-p','cat-b','Wrong','',1,'both') THEN RAISE EXCEPTION 'ownership violated'; END IF;
 IF EXISTS(SELECT 1 FROM jikio_marketplace_catalogue WHERE product_id='cat-p') THEN RAISE EXCEPTION 'pending visible'; END IF;
 IF NOT jikio_moderate_product('cat-p','approved') THEN RAISE EXCEPTION 'approval failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jikio_search_catalogue('silk') WHERE product_id='cat-p') THEN RAISE EXCEPTION 'search failed'; END IF;
 IF EXISTS(SELECT 1 FROM jikio_search_catalogue('silk',NULL,NULL,200000) WHERE product_id='cat-p') THEN RAISE EXCEPTION 'price filter failed'; END IF;
 IF NOT EXISTS(SELECT 1 FROM jikio_store_catalogue WHERE product_id='cat-p') THEN RAISE EXCEPTION 'store publication failed'; END IF;
 IF NOT jikio_set_seller_stock('cat-a','cat-sku',5) THEN RAISE EXCEPTION 'stock failed'; END IF;
 INSERT INTO jikio_product_variants(sku,product_id,seller_id,size_label) VALUES ('cat-sku','cat-p','cat-a','Free');
 IF NOT EXISTS(SELECT 1 FROM jikio_marketplace_variants WHERE sku='cat-sku' AND in_stock) THEN RAISE EXCEPTION 'variant failed'; END IF;
 UPDATE jikio_sellers SET status='suspended' WHERE seller_id='cat-a';
 IF EXISTS(SELECT 1 FROM jikio_search_catalogue('silk') WHERE product_id='cat-p') THEN RAISE EXCEPTION 'suspended seller visible'; END IF;
END;
$$;
ROLLBACK;
