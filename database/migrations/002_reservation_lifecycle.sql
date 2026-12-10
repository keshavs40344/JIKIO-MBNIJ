BEGIN;
ALTER TABLE jikio_stock_reservations ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'reserved' CHECK (status IN ('reserved','confirmed','released'));
CREATE OR REPLACE FUNCTION jikio_finish_reservation(p_id text, p_confirm boolean)
RETURNS boolean LANGUAGE plpgsql AS $$
DECLARE item jikio_stock_reservations%ROWTYPE;
DECLARE target text;
BEGIN
  IF p_id IS NULL OR p_confirm IS NULL THEN RAISE EXCEPTION 'Invalid request'; END IF;
  target := CASE WHEN p_confirm THEN 'confirmed' ELSE 'released' END;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_id, 0));
  SELECT * INTO item FROM jikio_stock_reservations WHERE reservation_id = p_id FOR UPDATE;
  IF NOT FOUND THEN RETURN false; END IF;
  IF item.status = target THEN RETURN true; END IF;
  IF item.status <> 'reserved' THEN RAISE EXCEPTION 'Reservation already finalized'; END IF;
  IF NOT p_confirm THEN
    UPDATE jikio_inventory SET available = available + item.quantity WHERE sku = item.sku;
  END IF;
  UPDATE jikio_stock_reservations SET status = target WHERE reservation_id = p_id;
  RETURN true;
END;
$$;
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
    IF existing.sku <> p_sku OR existing.quantity <> p_quantity THEN RAISE EXCEPTION 'Reservation id conflict'; END IF;
    RETURN existing.status <> 'released';
  END IF;
  UPDATE jikio_inventory SET available = available - p_quantity WHERE sku = p_sku AND available >= p_quantity;
  IF NOT FOUND THEN RETURN false; END IF;
  INSERT INTO jikio_stock_reservations(reservation_id, sku, quantity) VALUES (p_id, p_sku, p_quantity);
  RETURN true;
END;
$$;
COMMIT;
