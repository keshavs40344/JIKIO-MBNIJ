BEGIN;
CREATE TABLE jikio_products (
 product_id text PRIMARY KEY CHECK (btrim(product_id) <> ''),
 seller_id text NOT NULL REFERENCES jikio_sellers(seller_id),
 title text NOT NULL CHECK (btrim(title) <> ''),
 description text NOT NULL DEFAULT '',
 price_paise bigint NOT NULL CHECK (price_paise >= 0),
 publication text NOT NULL DEFAULT 'draft' CHECK (publication IN ('draft','marketplace','store','both')),
 moderation text NOT NULL DEFAULT 'pending' CHECK (moderation IN ('pending','approved','rejected')),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX jikio_products_seller_idx ON jikio_products(seller_id);
CREATE VIEW jikio_marketplace_catalogue AS
 SELECT p.product_id,p.seller_id,p.title,p.description,p.price_paise
 FROM jikio_products p JOIN jikio_sellers s USING(seller_id)
 WHERE s.status='approved' AND p.moderation='approved' AND p.publication IN ('marketplace','both');
CREATE VIEW jikio_store_catalogue AS
 SELECT p.product_id,p.seller_id,p.title,p.description,p.price_paise
 FROM jikio_products p JOIN jikio_sellers s USING(seller_id)
 WHERE s.status='approved' AND p.moderation='approved' AND p.publication IN ('store','both');
COMMIT;
