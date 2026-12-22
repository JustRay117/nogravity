---
name: graduate-gotchas
description: Audits accumulated Solved Gotchas and Lessons already paid for in .agents/rules/local.md, GEMINI.md, .agents/rules/project.md, AGENTS.md, or CLAUDE.md and graduates repeatable, mechanically checkable codebase invariants into deterministic unit tests, lint rules, or read-only check.sh/check.ps1 checks before pruning redundant prose. Use when prose gotchas accumulate, local.md approaches rotation, or the user wants to convert recurring mistakes into automated checks.
---

# Graduate Solved Gotchas into Deterministic Checks

Converts repeatable, mechanically checkable prose gotchas from `.agents/rules/local.md`, `GEMINI.md`, `.agents/rules/project.md`, `AGENTS.md`, or `CLAUDE.md` into deterministic checks (0 prompt tokens forever, 100% enforcement), then prunes redundant prose.

## Safety Rules
- **Inspect first and confirm before mutating shared configs:** Always read existing tests, linter configs, CI workflows, and `check.sh` / `check.ps1` first, then present the classification table and ask confirmation before editing committed test/lint/CI files or pruning prose entries.
- **Keep checks strictly read-only & non-destructive:** Never add auto-fix flags (`--fix`, `--write`), deploys, migrations, or external mutations to `check.sh` / `check.ps1`.
- **Keep checks fast, hermetic, and secret/privacy-free:** Only graduate invariants that run offline and deterministically without credentials or flaky network calls — and never promote private local metadata (machine paths, internal hostnames/IPs, private ports/topology) from ignored `.agents/rules/local.md` into committed tests, linter configs, or a committed `check.sh` / `check.ps1`.
- **Respect the prose boundary:** Do **not** force non-lintable traps into brittle checks—keep machine/environment quirks, external service caveats, and architectural "why X over Y" rationale in prose.
- **Stay silent if nothing is initialized:** If none of `.agents/rules/local.md`, `GEMINI.md`, `.agents/rules/project.md`, `AGENTS.md`, or `CLAUDE.md` exist, report that and stop without creating new memory files.

## Steps

### 1. Gather prose gotchas and existing checks (read-only)
Read in parallel (skip missing files):
- `.agents/rules/local.md` (**Solved Gotchas & Local Quirks** section and any `[YYYY-MM-DD]` gotcha lines; also note byte size vs. the ~15 KB rotation threshold)
- `GEMINI.md`, `.agents/rules/project.md`, and/or cross-client fallback `AGENTS.md` / `CLAUDE.md` (**Lessons already paid for** section and any hard invariants)
- Existing verification surface: `check.sh`, `check.ps1`, linter/typechecker configs, CI workflow files (e.g., `.github/workflows/`), and relevant unit test files

### 2. Classify every entry
Assign each prose gotcha to exactly one bucket:
1. **`ALREADY ENFORCED`** — Already caught by an existing test, lint rule, CI check, or `check.sh` / `check.ps1` assertion (cite the exact file/check, noting if it runs in CI only and is missing locally). Safe to prune the redundant prose line (or trim it if no architectural "why" is needed).
2. **`GRADUATE`** — Repeatable, mechanically verifiable codebase invariant or **verification blind spot** (regression bug, runtime error that slipped past shallow checks, banned API/pattern, encoding/LF/ASCII constraint, schema/manifest rule, file-sync rule). When a bug slipped past `check.sh` / `check.ps1` (e.g., broken cross-file symbol call or skipped credential-gated branch), graduate the **entire failure class** rather than a single symbol. Pick the **closest deterministic home** in priority order:
   - **Unit / integration test** (best for behavioral regressions, edge cases, and mocked/dry-run coverage of credential-gated or side-effecting paths)
   - **Linter / cross-file typechecker / schema rule** (best for banned patterns, static invariants, and cross-module symbol/import resolution)
   - **Read-only `check.sh` / `check.ps1` check** (best for repo-level hygiene and zero-dep AST/symbol invariants when no typechecker is installed: line endings, ASCII, sync checks, frontmatter, forbidden files/keys — if neither exists yet, ask whether to create one and exclude it via `git info/exclude`, or recommend running `/init-agent-setup` first)
3. **`KEEP AS PROSE`** — Machine-specific environment quirks, external vendor/cloud behavior, human workflow preferences, or architectural rationale that cannot be mechanically asserted.
4. **`PRUNE OBSOLETE`** — Refers to deleted files, removed tools, retired architecture (verify absence in the repo before proposing deletion), or entries already duplicated in another active rule file.

### 3. Present the graduation plan and confirm
Output a concise table before making edits:
- Columns: `Gotcha | Source | Bucket | Proposed Check / Action`
- Ask the user to approve (or adjust) which `GRADUATE`, `ALREADY ENFORCED`, and `PRUNE OBSOLETE` items to execute—especially any edits to committed test suites or linter configs.

### 4. Implement and prove each graduated check
For each approved `GRADUATE` item:
- Implement the narrowest deterministic test, lint rule, or read-only `check.sh` / `check.ps1` assertion (keep PowerShell scripts pure 7-bit ASCII with LF line endings).
- Confirm the new check genuinely catches the failure mode (prefer an isolated unit-test fixture or temp file outside `.agents/`, memory files, and protected paths so you do not trip secret or protected-path hooks; never leave temporary failure-probe edits in tracked files) and passes cleanly on the current workspace.

### 5. Prune graduated and obsolete prose
Only **after** the new or existing deterministic checks pass:
- Remove redundant prose bullets for `GRADUATE` and `ALREADY ENFORCED` items (keep a brief 1-line note only if non-obvious "why" context cannot live as a comment next to the check).
- Remove approved `PRUNE OBSOLETE` bullets.
- Confirm every edited rule file remains under the **24,000-byte** Antigravity cap (and `.agents/rules/local.md` stays healthy under ~15 KB; if it still exceeds ~15 KB after pruning because most entries are `KEEP AS PROSE`, offer to archive the oldest entries into `.agents/local-history.md`).

## Verification Step
1. Run `./check.sh` (or `./check.ps1` on Windows) and any newly added or modified test/lint commands **after** the final edit, confirming fresh passes (an all-`SKIP` exit `0` is unverified, not a pass).
2. Measure updated rule file sizes (`wc -c` on Unix or `(Get-Item ...).Length` in PowerShell) to confirm bytes saved and compliance with the 24,000-byte cap.
3. Report a concise summary: counts for `GRADUATE`, `ALREADY ENFORCED` pruned, `PRUNE OBSOLETE`, and `KEEP AS PROSE`, exact check files added/updated, verification command results, and net bytes removed from prose rules.
