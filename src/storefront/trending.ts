export const discoveryWindowDays = 7;
export const discoveryMinBuyers = 3;
export const discoveryScanLimit = 5_000;
export const discoverySlots = 4;

export const simulatedPaymentMethods = ["DEMO", "DIRECT", "PAYTM", "ONLINE_PAYTM", "TEST", "MOCK", "SANDBOX"];
const excludedProviders = new Set(simulatedPaymentMethods);

export function verifiedTrendingProviders(value?: string): string[] {
  const entries = (value || "").split(",").map(provider => provider.trim().toUpperCase());
  return [...new Set(entries.filter(provider => /^[A-Z][A-Z0-9_-]{1,29}$/.test(provider) &&
    !excludedProviders.has(provider)))].slice(0, 10);
}

export type DeliveredSale = { productId: string; buyerId: string; quantity: number };

export function rankDeliveredSales(sales: DeliveredSale[]): string[] {
  if (sales.length > discoveryScanLimit) return [];
  const products = new Map<string, { buyers: Set<string>; units: number }>();
  for (const sale of sales) {
    const total = products.get(sale.productId) ?? { buyers: new Set<string>(), units: 0 };
    total.buyers.add(sale.buyerId);
    total.units += sale.quantity;
    products.set(sale.productId, total);
  }
  return [...products].filter(([, total]) => total.buyers.size >= discoveryMinBuyers)
    .sort(([first, a], [second, b]) => b.units - a.units || b.buyers.size - a.buyers.size || first.localeCompare(second))
    .slice(0, discoverySlots).map(([id]) => id);
}
