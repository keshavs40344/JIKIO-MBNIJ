import { describe, expect, it, vi } from "vitest";
import { FoundationRepository } from "../src/database/repository.js";
import { PrismaMarketplaceRepository } from "../src/database/prisma-repository.js";

describe("seller channel write preconditions", () => {
  it("preserves the last active channel and seller ownership in memory", async () => {
    const repo = new FoundationRepository(undefined, { seedDemoCatalog: true });
    const seller = await repo.findSellerProfileByStoreSlug("banaras-heritage");
    if (!seller) throw new Error("Missing synthetic seller");
    const [{ product }] = await repo.listApprovedProducts({ storefrontSellerId: seller.id });
    const both = { marketplaceListed: true, storeListed: true };
    const market = { marketplaceListed: true, storeListed: false };
    const shop = { marketplaceListed: false, storeListed: true };
    expect(await repo.updateProductChannels(product.id, seller.id, true, true)).toEqual(both);
    expect(await repo.updateProductChannels(product.id, seller.id, true, false)).toEqual(market);
    expect(await repo.updateProductChannels(product.id, seller.id, false)).toBeNull();
    expect(await repo.updateProductChannels(product.id, "other-seller-fixture", false, true)).toBeNull();
    expect(await repo.findProductById(product.id)).toMatchObject(market);
    expect(await repo.updateProductChannels(product.id, seller.id, false, true)).toEqual(shop);
    expect(await repo.updateProductChannels(product.id, seller.id, true)).toEqual(both);
  });

  it("includes the last-channel and ownership conditions in the same Prisma update", async () => {
    const update = vi.fn().mockRejectedValueOnce({ code: "P2025" })
      .mockResolvedValueOnce({ marketplaceListed: true, storeListed: false });
    const repo = new PrismaMarketplaceRepository({ prisma: { product: { update } } });
    expect(await repo.updateProductChannels("listing-fixture", "seller-fixture", false)).toBeNull();
    expect(update).toHaveBeenNthCalledWith(1, {
      where: { id: "listing-fixture", sellerId: "seller-fixture", storeListed: true },
      data: { marketplaceListed: false, updatedAt: expect.any(Date) },
      select: { marketplaceListed: true, storeListed: true },
    });
    expect(await repo.updateProductChannels("listing-fixture", "seller-fixture", true))
      .toEqual({ marketplaceListed: true, storeListed: false });
    expect(update).toHaveBeenNthCalledWith(2, {
      where: { id: "listing-fixture", sellerId: "seller-fixture" },
      data: { marketplaceListed: true, updatedAt: expect.any(Date) },
      select: { marketplaceListed: true, storeListed: true },
    });
    expect(await repo.updateProductChannels("listing-fixture", "seller-fixture", false, false)).toBeNull();
    expect(update).toHaveBeenCalledTimes(2);
  });
});
