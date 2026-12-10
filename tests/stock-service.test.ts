import { describe, it, expect, vi } from "vitest";
import { StockService } from "../src/database/stock-service.js";
describe("StockService", () => {
  it("binds reservation arguments", async () => {
    const query = vi.fn().mockResolvedValue({rows:[{ok:true}]});
    expect(await new StockService({query}).reserve("r1","sku1",2)).toBe(true);
    expect(query).toHaveBeenCalledWith("SELECT jikio_reserve_stock($1, $2, $3::bigint) AS ok",["r1","sku1",2]);
  });
  it.each([0,-1,1.5,NaN,Infinity])("rejects invalid quantity %s", async quantity => {
    const query = vi.fn();
    await expect(new StockService({query}).reserve("r1","sku1",quantity)).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });
  it("returns insufficient stock", async () => {
    const query = vi.fn().mockResolvedValue({rows:[{ok:false}]});
    expect(await new StockService({query}).reserve("r1","sku1",2)).toBe(false);
  });
  it("binds release arguments", async () => {
    const query = vi.fn().mockResolvedValue({rows:[{ok:true}]});
    await new StockService({query}).finish("r1",false);
    expect(query).toHaveBeenCalledWith("SELECT jikio_finish_reservation($1, $2) AS ok",["r1",false]);
  });
  it("rejects malformed database responses", async () => {
    const query = vi.fn().mockResolvedValue({rows:[]});
    await expect(new StockService({query}).finish("r1",true)).rejects.toThrow();
  });
});
