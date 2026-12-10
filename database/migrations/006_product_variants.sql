BEGIN;
ALTER TABLE jikio_products ADD CONSTRAINT jikio_product_seller_unique UNIQUE(product_id,seller_id);
ALTER TABLE jikio_inventory ADD CONSTRAINT jikio_inventory_seller_unique UNIQUE(sku,seller_id);
CREATE TABLE jikio_product_variants (
 sku text PRIMARY KEY,
 product_id text NOT NULL,
 seller_id text NOT NULL,
 size_label text NOT NULL DEFAULT '',
 colour_label text NOT NULL DEFAULT '',
 price_override_paise bigint CHECK(price_override_paise >= 0),
 active boolean NOT NULL DEFAULT true,
 FOREIGN KEY(product_id,seller_id) REFERENCES jikio_products(product_id,seller_id),
 FOREIGN KEY(sku,seller_id) REFERENCES jikio_inventory(sku,seller_id),
 UNIQUE(product_id,size_label,colour_label)
);
CREATE TABLE jikio_product_images (
 product_id text NOT NULL REFERENCES jikio_products(product_id) ON DELETE CASCADE,
 position integer NOT NULL CHECK(position >= 0),
 storage_key text NOT NULL CHECK(btrim(storage_key) <> ''),
 alt_text text NOT NULL DEFAULT '',
 PRIMARY KEY(product_id,position)
);
CREATE VIEW jikio_marketplace_variants AS
 SELECT v.sku,v.product_id,v.size_label,v.colour_label,
 COALESCE(v.price_override_paise,p.price_paise) AS price_paise,
 i.available > 0 AS in_stock
 FROM jikio_product_variants v JOIN jikio_marketplace_catalogue p USING(product_id,seller_id)
 JOIN jikio_inventory i USING(sku,seller_id) WHERE v.active;
COMMIT;
