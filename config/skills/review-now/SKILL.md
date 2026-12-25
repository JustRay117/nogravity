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
  1. **Map deterministically first:** Run native coverage (`node --test --experimental-test-coverage`, `pytest --cov`, `go test -cover`, etc.) or inventory modules ranked by risk (state-mutating, infra/CLI, parsers, installers, auth/guards) so each slice gets concrete file paths and uncovered line ranges.
  2. **Slice & fan out read-only auditors:** Partition into focused slices of **1–2 related modules** each. For **2–6 slices**, spawn parallel read-only `research` subagents (one per slice) while a single coordinator verifies findings and writes fixes/tests sequentially (zero merge conflicts). For **7+ independent modules**, use programmatic workflow orchestration (`run_workflow` or batched slices) to aggregate one ranked backlog before fixing slice by slice.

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
