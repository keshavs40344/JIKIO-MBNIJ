BEGIN;
CREATE TABLE IF NOT EXISTS jikio_inventory (
  sku text PRIMARY KEY,
  available bigint NOT NULL CHECK (available >= 0)
);
CREATE TABLE IF NOT EXISTS jikio_stock_reservations (
  reservation_id text PRIMARY KEY,
  sku text NOT NULL REFERENCES jikio_inventory(sku),
  quantity bigint NOT NULL CHECK (quantity > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE FUNCTION jikio_reserve_stock(p_id text, p_sku text, p_quantity bigint)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE existing jikio_stock_reservations%ROWTYPE;
BEGIN
  IF p_id IS NULL OR btrim(p_id) = '' OR p_sku IS NULL OR btrim(p_sku) = '' OR p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'Invalid reservation';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id, 0));
  SELECT * INTO existing FROM jikio_stock_reservations WHERE reservation_id = p_id;
  IF FOUND THEN
    IF existing.sku <> p_sku OR existing.quantity <> p_quantity THEN
      RAISE EXCEPTION 'Reservation id conflict';
    END IF;
    RETURN true;
  END IF;
  UPDATE jikio_inventory SET available = available - p_quantity
    WHERE sku = p_sku AND available >= p_quantity;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO jikio_stock_reservations(reservation_id, sku, quantity)
    VALUES (p_id, p_sku, p_quantity);
  RETURN true;
END;
$$;
COMMIT;
