---
trigger: always_on
description: Query graphify-out/graph.json before grepping or reading large source files when a local Graphify graph exists.
---

# Code Navigation (Graphify)

When `graphify-out/graph.json` exists in the workspace root (note: `graphify-out/` is typically gitignored, so check directly rather than relying on gitignore-filtered file listings):

- Before searching or reading large source files (when the target file/line isn't already known), query the graph first:
  `graphify def NAME`, `graphify callers NAME`, `graphify callees NAME`, `graphify chain A B`, `graphify outline FILE`, or `graphify query "<question>"`.
- Then `read_file` only the specific line ranges returned.
- Use `grep` / `read_file` directly for literal strings, error text, config values, or small config/manifest/doc files.
- If no `graphify-out/graph.json` exists, skip this and use normal search/read tools directly.
- If `graphify` is not on `PATH`, errors, fails to find freshly edited uncommitted symbols, or returns stale results/line numbers, fall back directly to `grep` / `read_file` instead of retrying graph queries.
