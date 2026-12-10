BEGIN;
CREATE TABLE jikio_stock_adjustments (
 adjustment_id text PRIMARY KEY CHECK (btrim(adjustment_id) <> ''),
 seller_id text NOT NULL REFERENCES jikio_sellers(seller_id),
 sku text NOT NULL REFERENCES jikio_inventory(sku),
 delta bigint NOT NULL CHECK (delta <> 0),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE FUNCTION jikio_adjust_stock(p_id text,p_seller text,p_sku text,p_delta bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE prior jikio_stock_adjustments%ROWTYPE;
BEGIN
 IF p_id IS NULL OR btrim(p_id)='' OR p_seller IS NULL OR p_sku IS NULL OR p_delta IS NULL OR p_delta=0 THEN RAISE EXCEPTION 'Invalid adjustment'; END IF;
 PERFORM 1 FROM jikio_sellers WHERE seller_id=p_seller AND status='approved' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended('adjust:' || p_id,0));
 SELECT * INTO prior FROM jikio_stock_adjustments WHERE adjustment_id=p_id;
 IF FOUND THEN
   IF prior.seller_id<>p_seller OR prior.sku<>p_sku OR prior.delta<>p_delta THEN RAISE EXCEPTION 'Adjustment conflict'; END IF;
   RETURN true;
 END IF;
 UPDATE jikio_inventory SET available=(available::numeric+p_delta)::bigint
 WHERE sku=p_sku AND seller_id=p_seller AND available::numeric+p_delta BETWEEN 0 AND 9223372036854775807;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO jikio_stock_adjustments(adjustment_id,seller_id,sku,delta) VALUES(p_id,p_seller,p_sku,p_delta);
 RETURN true;
END;
$$;
COMMIT;
