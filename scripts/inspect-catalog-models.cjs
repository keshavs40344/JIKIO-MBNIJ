(async () => {
  const res = await fetch('http://localhost:3000/api/v1/products');
  const d = await res.json();
  console.log('Total products count:', d.count);
  d.data.forEach((item, idx) => {
    const p = item.product;
    console.log(`\n[${idx+1}] ID: ${p.id} | Slug: ${p.slug}`);
    console.log(`Title: ${p.title}`);
    console.log(`Category: ${p.categoryId} | Subcategory: ${p.subcategoryId} | Audience: ${p.audience}`);
    console.log(`Fabric: ${p.fabricMaterial} | Occasion: ${p.occasion} | Fit: ${p.fit}`);
    console.log(`Lead Days: ${p.dispatchLeadDays} | Serviceable: ${p.serviceableRegions.join(', ')}`);
    console.log(`Images (${p.images.length}):`, p.images);
    console.log(`Seller: ${item.sellerStoreName} (${p.sellerId})`);
    console.log(`Variants count: ${item.variants.length}`);
    item.variants.forEach(v => {
      console.log(`  - ID: ${v.id} | SKU: ${v.sku} | Size: ${v.sizeName} | Color: ${v.colorName} (${v.colorHex}) | Price: Rs.${v.price} | MRP: Rs.${v.mrp} | Stock: ${v.availableStock}`);
    });
  });
})();
