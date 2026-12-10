BEGIN;
CREATE TABLE IF NOT EXISTS jikio_sellers (
  seller_id text PRIMARY KEY CHECK (btrim(seller_id) <> ''),
  display_name text NOT NULL CHECK (btrim(display_name) <> ''),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','approved','suspended','rejected')),
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE jikio_inventory ADD COLUMN IF NOT EXISTS seller_id text REFERENCES jikio_sellers(seller_id);
CREATE INDEX IF NOT EXISTS jikio_inventory_seller_idx ON jikio_inventory(seller_id);
CREATE OR REPLACE FUNCTION jikio_set_seller_stock(p_seller text,p_sku text,p_available bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
  IF p_available IS NULL OR p_available < 0 OR p_sku IS NULL OR btrim(p_sku) = '' THEN RAISE EXCEPTION 'Invalid stock'; END IF;
  PERFORM 1 FROM jikio_sellers WHERE seller_id=p_seller AND status='approved' FOR SHARE;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO jikio_inventory(sku,available,seller_id) VALUES(p_sku,p_available,p_seller)
  ON CONFLICT(sku) DO NOTHING;
  RETURN FOUND;
END;
$$;
COMMIT;
