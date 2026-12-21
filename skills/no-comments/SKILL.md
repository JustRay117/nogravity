---
name: no-comments
description: Audits code diffs or selected files for unnecessary comments, narration, banners, commented-out dead code, lint/type suppressions, and fragile constraint comments using a read-only auditor pass. Strips slop while preserving narrow legitimate exceptions and offering to encode constraint comments into deterministic checks (types, tests, lint, or check.sh/check.ps1). Use when running /no-comments, cleaning AI comment slop before review/commit, or auditing comments in a diff.
---

# No-Comments Audit (`/no-comments`)

Runs a rigorous comment audit modeled on Lauren Tan's `/no-comments` workflow: **0 always-on tokens**, **0 false-positive hook blocks**, and a fresh read-only auditor pass against the active diff or requested files so comment slop never accumulates or teaches future agents bad patterns.

## Safety Rules
- **Stay strictly in scope:** Audit only files the user explicitly selected or lines/files touched by the active git diff (never sweep unrelated files in the repo).
- **Never strip active directives or legal headers:** Do **not** remove license/copyright/SPDX headers, shebangs (`#!/...`), compiler/build tags, code-generator markers, or string/URL/regex contents that merely resemble comment syntax.
- **Never blindly delete suppressions:** Removing `@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `# noqa`, `type: ignore`, `#[allow(...)]`, or `// nolint` without fixing the underlying issue breaks checks—flag them for proper root-cause fixes instead.
- **Never delete constraint comments before encoding them:** Keep prose guardrails like *"do not remove"*, *"must keep in sync"*, or *"talk to X before changing"* until an approved deterministic replacement (type, assertion, test, lint rule, or read-only `check.sh`/`check.ps1` check) is in place and passing.
- **Confirm structural changes:** Ask the user before editing shared test/lint/CI configs, fixing suppressions structurally, or refactoring confusing code blocks. In audit-only requests, make no edits at all.

## Steps

### 1. Define scope (read-only)
Determine the exact file and line scope:
- If the user named specific files or paths, use those.
- Otherwise, inspect the active git diff against the default branch (or `HEAD` if there is no default/base branch), including staged changes, unstaged changes, and newly added untracked source files.
- If the repo is clean and no files were specified, report that there are no scoped changes to audit and stop.

### 2. Run a fresh read-only auditor pass
Spawn a read-only `research` subagent (if subagents are available; otherwise perform the audit read-only yourself before editing) to inspect the scoped diff/files with fresh eyes and zero author bias. Instruct it to report every comment or suppression in scope under exactly one classification:

1. **`DELETE`** — Restates what the code already says, narrative play-by-play, section banners/dividers, changelog/PR prose, workaround sermons, commented-out dead code, or redundant docstrings repeating names and types.
2. **`FLAG SUPPRESSION`** — Lint/type/analyzer suppressions (`@ts-ignore`, `@ts-expect-error`, `eslint-disable`, `# noqa`, `type: ignore`, `#[allow(...)]`, `// nolint`, etc.), noting whether a justification exists and what root cause to fix instead.
3. **`ENCODE CONSTRAINT`** — Fragile prose rules (*"do not remove"*, *"keep in sync with X"*, *"do not change wording"*, *"ask X before editing"*). Propose the cheapest deterministic in-scope replacement in priority order: type constraint, runtime assertion, unit test, lint rule, or read-only `check.sh` / `check.ps1` check.
4. **`REWRITE CODE`** — Comment excusing unclear naming, dead branches, unused parameters, or convoluted control flow; describe the minimal structural cleanup that removes the need for the comment.
5. **`KEEP`** — Narrow legitimate exceptions only:
   - Legal, license, copyright, or SPDX headers and required tool directives (shebangs, build tags, generator markers).
   - Public API / exported contract docs expressing behavior, units, or errors not visible in signatures.
   - Non-obvious external, platform, protocol, or unfixable third-party quirks that code, types, or tests cannot express.
   - Valid invariant/constraint comments pending user approval to encode deterministically.

### 3. Filter false positives and present the plan
Independently verify every flagged item against the actual file (do not trust the subagent summary blindly):
- Reject out-of-scope findings, false positives (URLs, regexes, string literals, active directives, licenses), and deletions of genuine non-obvious "why" invariants.
- Present a concise table: `Location | Class | Comment / Suppression | Proposed Action`
- If the user asked for an audit only, stop here. Otherwise, ask confirmation for any `FLAG SUPPRESSION`, `ENCODE CONSTRAINT`, or `REWRITE CODE` items that modify logic, types, tests, lint configs, or `check.sh`/`check.ps1`.

### 4. Apply accepted cleanups
- Remove accepted `DELETE` comments directly (and keep zero orphaned blank-line clutter).
- For approved `ENCODE CONSTRAINT` items, implement and prove the deterministic check **first**, then delete the redundant prose comment.
- For approved `FLAG SUPPRESSION` and `REWRITE CODE` items, apply the narrowest root-cause fix and remove the suppression/excuse comment.
- Keep `KEEP` items untouched.

## Verification Step
1. If any files were edited, run `./check.sh` (or `./check.ps1` on Windows) or the repo's relevant tests/linter/typechecker **after** the final edit and confirm a fresh pass (an all-`SKIP` exit `0` is unverified, not a pass).
2. Confirm with `git diff` (when in a git repo) that edits stayed strictly within the audited scope and no directives, licenses, or genuine "why" invariants were accidentally dropped.
3. Report a concise summary: counts for `DELETE`, `FLAG SUPPRESSION`, `ENCODE CONSTRAINT`, `REWRITE CODE`, and `KEEP`, files changed, verification command results, and any remaining items waiting on user approval.
