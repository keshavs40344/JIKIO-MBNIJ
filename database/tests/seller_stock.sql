BEGIN;
INSERT INTO jikio_sellers(seller_id,display_name,status) VALUES ('test-seller-a','Test A','approved'),('test-seller-b','Test B','approved'),('test-seller-c','Test C','pending');
DO $$
BEGIN
 IF NOT jikio_set_seller_stock('test-seller-a','test-seller-sku',10) THEN RAISE EXCEPTION 'registration failed'; END IF;
 IF jikio_set_seller_stock('test-seller-b','test-seller-sku',99) THEN RAISE EXCEPTION 'SKU overwritten'; END IF;
 IF jikio_set_seller_stock('test-seller-c','test-pending-sku',10) THEN RAISE EXCEPTION 'pending seller allowed'; END IF;
 IF jikio_adjust_stock('test-adjust-b','test-seller-b','test-seller-sku',1) THEN RAISE EXCEPTION 'cross-seller adjustment'; END IF;
 IF NOT jikio_adjust_stock('test-adjust-a','test-seller-a','test-seller-sku',5) THEN RAISE EXCEPTION 'adjustment failed'; END IF;
 IF NOT jikio_adjust_stock('test-adjust-a','test-seller-a','test-seller-sku',5) THEN RAISE EXCEPTION 'retry failed'; END IF;
 IF jikio_adjust_stock('test-adjust-negative','test-seller-a','test-seller-sku',-16) THEN RAISE EXCEPTION 'negative stock allowed'; END IF;
 IF (SELECT available FROM jikio_inventory WHERE sku='test-seller-sku') <> 15 THEN RAISE EXCEPTION 'incorrect stock'; END IF;
 UPDATE jikio_sellers SET status='suspended' WHERE seller_id='test-seller-a';
 IF jikio_adjust_stock('test-adjust-suspended','test-seller-a','test-seller-sku',1) THEN RAISE EXCEPTION 'suspended seller allowed'; END IF;
END;
$$;
ROLLBACK;
