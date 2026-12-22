# US Law in Lean 4 Atlas (`law.treedb.dev`)

Zero-server, instant browser search and legal fault atlas for [`lexifina/lean-us-law`](https://github.com/lexifina/lean-us-law), powered by **TreeDB `TreeDB/readonly` WebAssembly (`~5.1 MiB` raw / `~1.4 MiB` gzip)** + **OPFS lazy HTTP `206 Range` caching**.

## What Is Indexed

- **Federal Law Faults** (`results/faults.jsonl`) — 65,288 machine-checked, mechanical, and reading-verified faults across the U.S. Constitution, U.S. Code, Code of Federal Regulations (CFR), Statutes outside the Code, Presidential instruments, Supreme Court holdings, and Agency guidance.
- **State Law Faults** (`results/states/*/faults.jsonl`) — 110,000+ faults across 27 U.S. states.
- **Gödel's Loophole & Lean 4 Kernel** (`Godel/*.lean`, `UsLaw/Kernel/*.lean`) — hand-written Lean 4 formalizations of Kurt Gödel's 1947 constitutional loophole and the `UsLaw` type-theoretic kernel.

## Object-Storage Search Layout

This site is wired to **Object-Storage Search** (`objsearch` + `web/search.config.json`) so branding, facet/tab labels, manifest resolution, and optional plugins are driven declaratively by config:

- [`web/search.config.json`](web/search.config.json) — declarative UI configuration for `law.treedb.dev` (branding, upstream repo URL, facets, tabs, empty state, relative `./release/v1/manifest.json` default, and `"plugins": []`).
- [`web/app.js`](web/app.js) — loads and applies `search.config.json` via `loadSearchConfig` / `applySearchConfig` / `resolveManifestUrl` / `isPluginEnabled` before hydrating the TreeDB WASM worker.
- [`tools/internal/objsearch`](tools/internal/objsearch) — corpus-agnostic `SearchConfig` and `Document` contract (synced locally while `github.com/tree-db/objsearch` propagates to the Go checksum database; see [`PROVENANCE.md`](tools/internal/objsearch/PROVENANCE.md)).
- [`tools/internal/searchdb/adapter.go`](tools/internal/searchdb/adapter.go) — adapts `DeclRecord` and `web/search.config.json` into `objsearch.Document` / `objsearch.SearchConfig`.
- [`tools/treedb-index/main.go`](tools/treedb-index/main.go) — accepts optional `--config <file>` on `build` to validate `search.config.json` before indexing.
