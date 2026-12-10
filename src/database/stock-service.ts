export interface SqlExecutor {
  query(sql: string, values: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
}
export class StockService {
  constructor(private readonly db: SqlExecutor) {}
  async reserve(id: string, sku: string, quantity: number): Promise<boolean> {
    if (!id.trim() || !sku.trim() || !Number.isSafeInteger(quantity) || quantity <= 0) throw new Error("Invalid reservation");
    const result = await this.db.query("SELECT jikio_reserve_stock($1, $2, $3::bigint) AS ok", [id, sku, quantity]);
    if (typeof result.rows[0]?.ok !== "boolean") throw new Error("Unexpected database response");
    return result.rows[0].ok;
  }
  async finish(id: string, confirm: boolean): Promise<boolean> {
    if (!id.trim() || typeof confirm !== "boolean") throw new Error("Invalid reservation transition");
    const result = await this.db.query("SELECT jikio_finish_reservation($1, $2) AS ok", [id, confirm]);
    if (typeof result.rows[0]?.ok !== "boolean") throw new Error("Unexpected database response");
    return result.rows[0].ok;
  }
}
