# US Law in Lean 4 Atlas (`law.treedb.dev`)

Zero-server, instant browser search and legal fault atlas for [`lexifina/lean-us-law`](https://github.com/lexifina/lean-us-law), powered by **TreeDB `TreeDB/readonly` WebAssembly (`~5.1 MiB` raw / `~1.4 MiB` gzip)** + **OPFS lazy HTTP `206 Range` caching**.

## What Is Indexed

- **Federal Law Faults** (`results/faults.jsonl`) — 65,288 machine-checked, mechanical, and reading-verified faults across the U.S. Constitution, U.S. Code, Code of Federal Regulations (CFR), Statutes outside the Code, Presidential instruments, Supreme Court holdings, and Agency guidance.
- **State Law Faults** (`results/states/*/faults.jsonl`) — 110,000+ faults across 27 U.S. states.
- **Gödel's Loophole & Lean 4 Kernel** (`Godel/*.lean`, `UsLaw/Kernel/*.lean`) — hand-written Lean 4 formalizations of Kurt Gödel's 1947 constitutional loophole and the `UsLaw` type-theoretic kernel.
