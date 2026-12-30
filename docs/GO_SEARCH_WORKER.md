# IKIO optional Go catalogue ranking worker

The existing TypeScript commerce service remains authoritative. No database credentials or customer records are sent to this worker. It reorders previously approved, channel-scoped product candidates by deterministic relevance, and cannot add products or alter stock or price. Explicit sort selections are preserved. This is not a full search index: candidate retrieval remains unchanged.

Run locally:
```sh
cd services/search-ranker
go test ./...
go run .
```
Set IKIO_SEARCH_WORKER_URL=http://127.0.0.1:38181/rank on the main server only when running the worker on the same host. Default behavior uses TypeScript relevance ranking with no separate process. HTTP errors, invalid permutations, and requests exceeding the bounded worker budget fall back to local ranking. No new paid provider is required. Do not expose the worker port publicly. Benchmark end-to-end latency, throughput and memory before enabling in production; Go is not automatically faster than the local fallback.

Future language roles: TypeScript for commerce and a server-first Next.js frontend; Python for offline analytics and recommendations when sufficient verified data exists. Python and Next.js are not implemented by this change.
