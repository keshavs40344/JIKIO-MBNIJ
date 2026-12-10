BEGIN;
INSERT INTO jikio_inventory(sku,available) VALUES ('__jikio_test_sku__',10);
DO $$
BEGIN
  IF NOT jikio_reserve_stock('__jikio_test_a__','__jikio_test_sku__',4) THEN RAISE EXCEPTION 'reserve failed'; END IF;
  IF NOT jikio_reserve_stock('__jikio_test_a__','__jikio_test_sku__',4) THEN RAISE EXCEPTION 'retry failed'; END IF;
  IF (SELECT available FROM jikio_inventory WHERE sku='__jikio_test_sku__') <> 6 THEN RAISE EXCEPTION 'duplicate deduction'; END IF;
  IF jikio_reserve_stock('__jikio_test_b__','__jikio_test_sku__',7) THEN RAISE EXCEPTION 'oversell'; END IF;
  IF NOT jikio_finish_reservation('__jikio_test_a__',false) THEN RAISE EXCEPTION 'release failed'; END IF;
  IF NOT jikio_finish_reservation('__jikio_test_a__',false) THEN RAISE EXCEPTION 'release retry failed'; END IF;
  IF (SELECT available FROM jikio_inventory WHERE sku='__jikio_test_sku__') <> 10 THEN RAISE EXCEPTION 'incorrect restoration'; END IF;
  IF jikio_reserve_stock('__jikio_test_a__','__jikio_test_sku__',4) THEN RAISE EXCEPTION 'released id reused'; END IF;
  IF NOT jikio_reserve_stock('__jikio_test_c__','__jikio_test_sku__',3) THEN RAISE EXCEPTION 'reserve failed'; END IF;
  IF NOT jikio_finish_reservation('__jikio_test_c__',true) THEN RAISE EXCEPTION 'confirmation failed'; END IF;
  IF (SELECT available FROM jikio_inventory WHERE sku='__jikio_test_sku__') <> 7 THEN RAISE EXCEPTION 'incorrect confirmed stock'; END IF;
END;
$$;
ROLLBACK;
