---
trigger: always_on
description: Require fresh, observed verification output after the final edit before claiming any code, config, or infra change is fixed or complete.
---

# Verification Before Completion

Never claim a bug is fixed, tests pass, or a change is complete without fresh verification evidence observed **after** the final edit.

## Rules
- **Run before claiming:** After finishing edits to code, scripts, or configs, run the relevant read-only verification command in the current turn and check its actual exit code and output before reporting success.
- **Prefer `./check.sh`:** If `./check.sh` exists in the repo root, run it before wrapping up (or run the narrowest targeted test/lint/build command during iteration, then `./check.sh` at the end). If `./check.sh` does not exist, run the repo's appropriate native check (tests, linter, typecheck, `bash -n`, `terraform validate`, etc.).
- **No stale passes:** Any edit made *after* a passing run invalidates that pass — re-run the check before declaring completion.
- **Report concisely:** Cite the command run and a concise pass/fail/skip summary (do not dump raw passing logs; include relevant error output only when a check fails).
- **Be explicit when unverified:** If verification cannot be run (missing local tool, no test suite, sandbox restriction, or external/production environment), explicitly state **what was not verified and why** instead of implying it works.
- **Stay non-destructive:** Never run auto-fixers (`--fix`), deploys, migrations, or production mutations just to verify without explicit user confirmation.
- **Skip non-code turns:** Do not run verification commands for pure Q&A, explanations, or planning turns, and skip full code checks for pure prose/markdown edits unless a doc, link, or frontmatter check applies.
