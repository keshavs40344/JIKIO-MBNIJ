const label = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const reserved = new Set(['www', 'app', 'admin', 'api', 'shop', 'seller', 'mail', 'cdn', 'assets', 'localhost']);
const validHost = (host: string) => host.length <= 253 && host.includes('.') && host.split('.').every(part => label.test(part)) && /[a-z]/.test(host.split('.').at(-1) ?? '');

export const validStoreHandle = (value: string) => label.test(value) && !reserved.has(value);

export function storeSlugFor(name: string, id: string): string {
  const base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 42).replace(/-$/, '');
  const suffix = id.toLowerCase().replace(/[^a-z0-9]/g, '').slice(-16);
  return (base || 'shop') + '-' + suffix;
}

export function storefrontRouting(baseInput: string | undefined, customInput: string | undefined) {
  const base = baseInput?.trim().toLowerCase();
  if (base && !validHost(base)) throw new Error('JIKIO_STOREFRONT_BASE_DOMAIN must be a bare DNS hostname.');
  const custom = new Map<string, string>();
  const mappings: unknown = customInput ? JSON.parse(customInput) : {};
  if (!mappings || typeof mappings !== 'object' || Array.isArray(mappings)) throw new Error('JIKIO_VERIFIED_STOREFRONT_HOSTS must be a JSON object.');
  for (const [name, slug] of Object.entries(mappings)) {
    const host = name.toLowerCase();
    if (!validHost(host) || typeof slug !== 'string' || !label.test(slug) ||
        (base && (host === base || host.endsWith('.' + base))) || custom.has(host)) {
      throw new Error('Invalid or duplicate verified storefront host mapping.');
    }
    custom.set(host, slug);
  }
  const bySlug = new Map<string, string[]>();
  for (const [host, slug] of custom) bySlug.set(slug, [...(bySlug.get(slug) ?? []), host]);
  return {
    canRequest(host: string) {
      return validHost(host) && !custom.has(host) && !(base && (host === base || host.endsWith('.' + base)));
    },
    resolve(hostHeader: string | undefined): string | undefined {
      const host = hostHeader?.toLowerCase().replace(/:\d{1,5}$/, '');
      if (!host || !validHost(host)) return undefined;
      if (custom.has(host)) return custom.get(host);
      if (!base || !host.endsWith('.' + base)) return undefined;
      const slug = host.slice(0, -base.length - 1);
      return label.test(slug) && !reserved.has(slug) ? slug : undefined;
    },
    addresses(slug: string) {
      return {
        subdomain: base && label.test(slug) && !reserved.has(slug) ? `https://${slug}.${base}/` : null,
        customDomains: (bySlug.get(slug) ?? []).map(host => `https://${host}/`),
      };
    },
  };
}

export function listedForChannel(product: { sellerId: string; marketplaceListed?: boolean; storeListed?: boolean }, storefrontSellerId?: string) {
  return storefrontSellerId ? product.sellerId === storefrontSellerId && product.storeListed !== false : product.marketplaceListed !== false;
}
