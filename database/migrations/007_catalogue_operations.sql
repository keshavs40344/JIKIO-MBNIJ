BEGIN;
CREATE FUNCTION jikio_save_product(p_id text,p_seller text,p_title text,p_description text,p_price bigint,p_publication text)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 PERFORM 1 FROM jikio_sellers WHERE seller_id=p_seller AND status='approved' FOR SHARE;
 IF NOT FOUND THEN RETURN false; END IF;
 INSERT INTO jikio_products(product_id,seller_id,title,description,price_paise,publication)
 VALUES(p_id,p_seller,p_title,p_description,p_price,p_publication)
 ON CONFLICT(product_id) DO UPDATE SET title=EXCLUDED.title,description=EXCLUDED.description,
 price_paise=EXCLUDED.price_paise,publication=EXCLUDED.publication,moderation='pending'
 WHERE jikio_products.seller_id=EXCLUDED.seller_id;
 RETURN FOUND;
END;
$$;
CREATE FUNCTION jikio_moderate_product(p_id text,p_decision text)
RETURNS boolean LANGUAGE plpgsql AS $$
BEGIN
 IF p_decision IS NULL OR p_decision NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'Invalid moderation decision'; END IF;
 UPDATE jikio_products SET moderation=p_decision WHERE product_id=p_id AND moderation='pending';
 RETURN FOUND;
END;
$$;
COMMIT;
