---
trigger: always_on
description: Require fresh, observed verification output after the final edit before claiming any code, config, or infra change is fixed or complete.
---

# Verification Before Completion

Never claim a bug is fixed, tests pass, or a change is complete without fresh verification evidence observed **after** the final edit.

## Rules
- **Run before claiming:** After finishing edits to code, scripts, or configs, run the relevant read-only verification command in the current turn and check its actual exit code and output before reporting success.
- **Prefer `./check.sh` / `./check.ps1`:** If `./check.sh` (or `./check.ps1` on Windows) exists in the repo root, run it before wrapping up (or run the narrowest targeted test/lint/build command during iteration, then the repo check script at the end). If neither exists, run the repo's appropriate native check (tests, linter, typecheck, `bash -n`, `terraform validate`, etc.).
- **No stale passes:** Any edit made *after* a passing run invalidates that pass — re-run the check before declaring completion (updating `HANDOVER.md` after code checks pass does not invalidate code verification).
- **Report concisely:** Cite the command run and a concise pass/fail/skip summary (do not dump raw passing logs; include relevant error output only when a check fails).
- **Be explicit when unverified:** If verification cannot be run (missing local tool, no test suite, sandbox restriction, or external/production environment) — or if `./check.sh` / `./check.ps1` exits `0` with all checks `SKIP` — treat it as **unverified** (not a pass) and explicitly state what was not verified and why.
- **Stay non-destructive:** Never run auto-fixers (`--fix`), deploys, migrations, or production mutations just to verify without explicit user confirmation.
- **Skip non-code turns:** Do not run verification commands for pure Q&A, explanations, or planning turns, and skip full code checks for pure prose/markdown edits unless a doc, link, or frontmatter check applies.
