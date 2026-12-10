BEGIN;
CREATE TABLE jikio_categories (
 category_id text PRIMARY KEY CHECK(btrim(category_id)<>''),
 name text NOT NULL CHECK(btrim(name)<>''),
 parent_id text REFERENCES jikio_categories(category_id),
 CHECK(parent_id IS DISTINCT FROM category_id)
);
CREATE TABLE jikio_brands (
 brand_id text PRIMARY KEY CHECK(btrim(brand_id)<>''),
 name text NOT NULL CHECK(btrim(name)<>'')
);
ALTER TABLE jikio_products ADD COLUMN category_id text REFERENCES jikio_categories(category_id);
ALTER TABLE jikio_products ADD COLUMN brand_id text REFERENCES jikio_brands(brand_id);
CREATE INDEX jikio_products_category_idx ON jikio_products(category_id);
CREATE INDEX jikio_products_brand_idx ON jikio_products(brand_id);
CREATE INDEX jikio_products_search_idx ON jikio_products USING gin(to_tsvector('simple',title || ' ' || description));
CREATE FUNCTION jikio_search_catalogue(p_query text,p_category text DEFAULT NULL,p_brand text DEFAULT NULL,p_min bigint DEFAULT NULL,p_max bigint DEFAULT NULL,p_limit integer DEFAULT 30,p_offset integer DEFAULT 0)
RETURNS TABLE(product_id text,seller_id text,title text,price_paise bigint)
LANGUAGE sql STABLE AS $$
 SELECT p.product_id,p.seller_id,p.title,p.price_paise
 FROM jikio_products p JOIN jikio_sellers s USING(seller_id)
 WHERE s.status='approved' AND p.moderation='approved' AND p.publication IN ('marketplace','both')
 AND (COALESCE(btrim(p_query),'')='' OR to_tsvector('simple',p.title || ' ' || p.description) @@ websearch_to_tsquery('simple',p_query))
 AND (p_category IS NULL OR p.category_id=p_category)
 AND (p_brand IS NULL OR p.brand_id=p_brand)
 AND (p_min IS NULL OR p.price_paise>=p_min)
 AND (p_max IS NULL OR p.price_paise<=p_max)
 ORDER BY CASE WHEN COALESCE(btrim(p_query),'')='' THEN 0 ELSE ts_rank(to_tsvector('simple',p.title || ' ' || p.description),websearch_to_tsquery('simple',p_query)) END DESC,p.product_id
 LIMIT LEAST(GREATEST(COALESCE(p_limit,30),1),100) OFFSET GREATEST(COALESCE(p_offset,0),0);
$$;
COMMIT;
