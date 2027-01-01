(async () => {
  try {
    const res = await fetch('http://localhost:3000/api/v1/sellers');
    const d = await res.json();
    console.log('Sellers from HTTP API:');
    console.log('Success:', d.success);
    console.log('Count:', d.data ? d.data.length : 0);
    if (d.data) {
      d.data.forEach((s, idx) => {
        console.log(`[${idx+1}] ID: ${s.id} | Store: ${s.storeName} | Verification: ${s.verificationStatus}`);
      });
    }
  } catch (e) {
    console.error(e);
  }
})();
