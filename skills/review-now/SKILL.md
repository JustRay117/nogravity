---
name: review-now
description: Runs an adversarial failure-mode review on the active diff or selected files using a fresh read-only auditor pass to catch fail-open errors, vacuous empty-input false greens, parser quirks, state-clobbering partial updates, multi-value collisions, falsy/boundary bugs, and inherited unsafe patterns, then proves fixes with real offline negative-path unit tests. Use when running /review-now, auditing a new script/module or infra tool before handoff, or trying to break changes before commit.
---

# Adversarial Failure-Mode Review (`/review-now`)

Runs a structured "try to break it" review against your active diff or selected files with **0 always-on tokens** and a fresh read-only auditor pass (`research` subagent when available) so happy-path blind spots, fail-open bugs, and subtle parser/boundary traps are caught and proven with real negative-path tests before handoff or commit.

## Safety Rules
- **Stay strictly in scope:** Audit only files the user explicitly selected or files/lines touched by the active git diff (including newly added untracked source files) — never refactor unrelated code.
- **Never touch production or live state to test:** Prove negative paths and edge cases with isolated offline mocks, temp directories, or stdlib unit tests (`python3 -m unittest`, `node --test`, `pytest`, `go test`, etc.) — never run destructive commands, live cloud mutations, or real cutovers to verify.
- **Independently verify every finding before editing:** Never trust the auditor summary blindly — read the exact code paths and confirm each reported failure mode is real before patching.
- **Respect secret & protected-path guards:** When testing failure cases, use isolated temp fixtures outside `.agents/` and never write synthetic credentials into memory/rule files.
- **Confirm structural/contract changes:** In audit-only requests, make no edits at all. Ask before changing public CLI contracts, shared lint/CI configs, or `check.sh`/`check.ps1` if not already approved.

## Steps

### 1. Define scope (read-only)
Determine the exact file and line scope:
- If the user named specific files, modules, or paths, use those.
- Otherwise, inspect the active git diff against the default branch (or `HEAD` if there is no base branch), including staged changes, unstaged changes, and newly added untracked source files.
- If the repo is clean and no files were specified, report that there are no scoped changes to review and stop.
- **Whole-codebase / untested-repo mode (Map -> Slice):** If the user explicitly asks to audit an entire or lightly tested codebase, **never** dump the whole repo into one pass (context dilution misses subtle logic bugs). Instead:
  1. **Map deterministically first (0 LLM tokens):** Enumerate tracked executable/IaC/UI/config files via `git ls-files` (excluding docs, lockfiles, caches, and gitignored/private files), run native coverage (`node --test --experimental-test-coverage`, `pytest --cov`, `go test -cover`, etc.) or test-file mapping, and use `graphify outline` / `graphify callers` (when `graphify-out/graph.json` exists) to pinpoint exact line ranges and hotspots.
  2. **Smart slicing (split monoliths, bundle simple files):** Split dense monolithic code files (`> ~900 lines`) into contiguous, non-overlapping ~600–900-line sub-slices on class/function boundaries — instructing each sub-slice auditor to also read the file's imports, module globals, and enclosing class header/signatures for context while reporting strictly within its assigned range. Bundle simpler declarative/IaC/template/helper files up to ~1,200–1,500 lines per slice, and group all slices into **Risk Groups** (untested state-mutating/cutover/auth/parsers first -> helpers -> IaC/templates -> existing tests, audited for weak/vacuous assertions).
  3. **Fan out read-only auditors & stay quota-safe:** For **2–6 slices**, launch parallel read-only `research` subagents (one per slice) while 1 coordinator verifies findings and writes fixes/tests sequentially (zero merge conflicts). For **7+ slices** (large repos), use `run_workflow` with capped concurrency (**4–6 workers**), persist `scratch/inventory.md` and per-slice `scratch/slice-<id>.md` outputs (skipping existing non-empty slice files so interrupted runs are 100% resumable), execute **one Risk Group per turn**, and offer **tiered models** (confirm with the user before overriding `inherit`, e.g., lighter model like `flash` on lower-risk/declarative slices while keeping high-risk slices, seam audit, and verification on a stronger tier).
  4. **Cross-Slice Seam Audit:** For multi-slice audits, include a dedicated seam check covering boundaries isolated slices can miss (CLI wrapper flags/env <-> core libraries <-> config templates, IaC variable/output names <-> callers, backend APIs <-> UI, and cross-module imports/mixins).
  5. **Two-stage verification & artifact report:** Deduplicate `scratch/` findings by `file:line`, verify **100% of `CRITICAL` and `HIGH` findings** directly against source lines first, verify `MEDIUM`/`LOW` in focused batches (avoiding context overload), and write a living conversation artifact containing a **100% Coverage Ledger** (every file/line range -> Slice # -> audit status, confirming 0 skipped), a **Master Severity-Ranked Findings Table**, and a **Phased Remediation Roadmap** before applying fixes slice by slice.

### 2. Run a fresh read-only adversarial pass ("try to break it")
Spawn a read-only `research` subagent (if subagents are available; otherwise perform a dedicated read-only adversarial pass yourself before editing) with zero author bias. Instruct it to **assume the code contains hidden production bugs** and interrogate every function, parser, CLI handler, and safety gate against these 7 failure-mode classes:

1. **`FAIL-OPEN`** — Non-zero exits, timeouts, or network/API errors swallowed or coerced into `[]`, `false`, `""`, or `"none"` so a preflight or safety gate reports OK on failure.
2. **`VACUOUS-PASS`** — Empty input, `0` records, or a missing upstream list finishing a loop with `errors == 0` and reporting "safe to proceed".
3. **`PARSER-QUIRK`** — Fragile parsing of external CLI or protocol output (e.g., `+short` CNAME/extra lines, split/quoted strings, naive whitespace splitting, locale/CRLF/stderr nuances).
4. **`STATE-CLOBBER`** — Partial updates overwriting existing fields (TTLs, tags, configs) when optional flags are omitted, or non-idempotent retries failing mid-batch.
5. **`MULTI-VALUE / COLLISION`** — Duplicate keys, multi-IP / round-robin / multi-record sets, ordering assumptions, or partial-batch errors leaving inconsistent state.
6. **`FALSY / BOUNDARY`** — `x or default` / `x || default` clobbering `0`, `""`, or `false`; missing min/max range validation; CLI flag placement before vs. after subcommands (e.g., shared-parent `argparse` default-reset traps); off-by-one bounds.
7. **`INHERITED-UNSAFE`** — Draft helper assumptions or loose error handling copied into a stricter production, cutover, delete, or security gate.

Require each finding to cite exact `file:line`, concrete trigger input/condition, and impact.

### 3. Filter false positives and present the audit
Independently inspect every reported finding in the actual source files:
- Discard false positives, out-of-scope nits, and purely hypothetical concerns already prevented by callers or types.
- Rank confirmed bugs by severity (`CRITICAL`, `HIGH`, `MEDIUM`, `LOW`) and present a concise table:
  `Location | Class | Severity | Failure Mode & Trigger | Proposed Fix & Negative Test`
- If the user asked for an audit only, stop here. Otherwise, confirm any changes that alter public CLI/API contracts, shared lint/CI configs, or `check.sh`/`check.ps1`.

### 4. Fix confirmed bugs and prove with real negative-path tests
- Apply minimal, targeted fixes for confirmed bugs.
- **Execute real negative and boundary tests** (prefer zero-dependency stdlib unit tests such as `python3 -m unittest` or `node --test`, or the repo's existing test runner) that fail *before* the fix and pass *after* — explicitly covering empty inputs, mocked non-zero/timeout external calls, falsy values (`0`, `""`, `false`), partial updates, duplicates, and CLI flag placement (which catches subtle library traps that look right on paper).
- Wire persistent negative-path test suites into `./check.sh` / `./check.ps1` (with user confirmation when modifying shared check/CI configs) so future edits stay protected.

## Verification Step
1. Run the new/updated negative-path tests and `./check.sh` (or `./check.ps1` on Windows) **after** the final edit and confirm a fresh pass (an all-`SKIP` exit `0` is unverified, not a pass).
2. Confirm with `git diff` (when in a git repo) that edits stayed strictly within scope and introduced no regressions.
3. Report a concise summary: confirmed bugs fixed (by class and severity), false positives discarded, negative-path tests added and executed, verification command results, and any remaining failure modes that could not be exercised locally.
