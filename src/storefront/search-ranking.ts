// Only already-approved, channel-scoped public candidates are ranked here.
// The optional local Go worker cannot add items or change prices, inventory or permissions.
import {candidateFor, lexicalScore, queryWords} from "./search-lexical.js";
type Listing = {product:{id:string;title:string;description:string;fabricMaterial:string;occasion?:string;styleTags?:string[]};sellerStoreName:string};
export async function rankCatalogue<T extends Listing>(query: string, rows: T[], worker = process.env.IKIO_SEARCH_WORKER_URL): Promise<T[]> {
  const terms=queryWords(query);
  const q=terms.join(" ");
  if (!q || rows.length < 2) return rows;
  const candidates=rows.map(({product,sellerStoreName})=>candidateFor(product,sellerStoreName));
  const fallback = () => rows.map((row, index) => ({row, index, score: lexicalScore(terms, candidates[index])}))
    .sort((a,b) => b.score - a.score || a.index - b.index).map(x => x.row);
  if (!worker || candidates.length > 500 || q.length > 200) return fallback();
  try {
    const endpoint = new URL(worker);
    if (endpoint.protocol !== "http:" || !["127.0.0.1", "[::1]"].includes(endpoint.hostname) ||
      endpoint.username || endpoint.password || endpoint.pathname !== "/rank" || endpoint.search || endpoint.hash) return fallback();
    const body = JSON.stringify({ query: q, candidates });
    if (Buffer.byteLength(body) > 900_000) return fallback();
    const response = await fetch(endpoint, { method: "POST", headers: { "Content-Type": "application/json" },
      body, redirect: "error", signal: AbortSignal.timeout(150) });
    if (!response.ok) return fallback();
    const result = await response.json() as { ids?: unknown; version?: unknown };
    if(result.version !== 2) return fallback();
    const ids = result.ids;
    const byId = new Map(rows.map(row => [row.product.id, row]));
    if (!Array.isArray(ids) || ids.length !== rows.length || new Set(ids).size !== rows.length ||
        !ids.every(id => typeof id === "string" && byId.has(id))) return fallback();
    return ids.map(id => byId.get(id)!);
  } catch { return fallback(); }
}
