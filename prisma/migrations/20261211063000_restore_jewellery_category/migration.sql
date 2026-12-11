-- Preserve all existing taxonomy settings. Fresh databases seed the full shared taxonomy on startup.
INSERT INTO "Category" ("id", "name", "slug", "description", "displayOrder", "isActive", "showOnHomepage", "updatedAt")
SELECT 'cat_royal_jewelry', 'Jewellery', 'jewellery', 'Browse jewellery from approved IKIO sellers.', 8, true, true, CURRENT_TIMESTAMP
WHERE EXISTS (SELECT 1 FROM "Category")
ON CONFLICT DO NOTHING;

INSERT INTO "Subcategory" ("id", "categoryId", "name", "slug")
SELECT item.id, 'cat_royal_jewelry', item.name, item.slug
FROM (VALUES ('sub_jadau', 'Jadau', 'jadau'), ('sub_polki', 'Polki', 'polki')) AS item(id, name, slug)
WHERE EXISTS (SELECT 1 FROM "Category" WHERE "id" = 'cat_royal_jewelry')
ON CONFLICT DO NOTHING;
