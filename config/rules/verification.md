---
trigger: always_on
description: Require observed evidence before making claims or edits, and fresh verification output after the final edit before claiming any change is fixed or complete.
---

# Verification & Evidence

Never guess facts you can inspect, and never claim a bug is fixed, tests pass, or a change is complete without fresh verification evidence observed **after** the final edit.

## Evidence Before Claims
- **Inspect before asserting or editing:** Read the relevant file, symbol, config, or command output before editing or stating how code/tools behave — never guess file paths, line numbers, cross-file exports/symbols (imported helpers, sourced functions), API signatures, or CLI flags, and never assume a prior summary's environment blocker still holds without verifying it in the current session.
- **Prove root causes:** For bugs, confirm the failure or trace the exact cause in code/logs before patching; when requirements or intent are genuinely ambiguous, ask instead of assuming silently.

## Verification Before Completion
- **Run before claiming:** After finishing edits to code, scripts, or configs, run the relevant read-only verification command directly (without piping output in ways that mask exit codes, unless `pipefail` is enabled) in the current turn and check its actual exit code and output before reporting success.
- **Prefer `./check.sh` / `./check.ps1`:** If `./check.sh` (or `./check.ps1` on Windows) exists in the repo root, run it before wrapping up (or run the narrowest targeted test/lint/build command during iteration, then the repo check script at the end). If neither exists, run the repo's appropriate native check (tests, linter, typecheck, `bash -n`, `terraform validate`, etc.).
- **No stale passes:** Any edit made *after* a passing run invalidates that pass — re-run the check before declaring completion (updating `HANDOVER.md` or logging 1-line prose gotchas in `.agents/rules/local.md`, `GEMINI.md`, or `.agents/rules/project.md` after code checks pass does not invalidate code verification unless a doc/frontmatter check applies; graduating a gotcha into tests, lint rules, or `check.sh`/`check.ps1` **does** require re-running checks).
- **Report concisely:** Cite the command run and a concise pass/fail/skip summary (do not dump raw passing logs; include relevant error output only when a check fails).
- **Be explicit when unverified (no false greens):** If verification cannot be run (missing local tool, no test suite, sandbox restriction, or external/production environment) — or if `./check.sh` / `./check.ps1` exits `0` with all checks `SKIP` — treat it as **unverified** (not a pass) and explicitly state what was not verified and why. Likewise, passing syntax or single-file lint checks does not prove unexecuted branches (e.g., credential-gated or external-API paths): if a modified code path was neither cross-file type/symbol-checked nor executed by a test (or mocked/dry-run seam), explicitly report that path as not runtime-verified.
- **Verify failure modes, not just happy paths:** For new scripts, modules, or state-changing/infra logic, do not stop at static checks or a happy-path run. Check and test negative/boundary cases (using offline mocked/dry-run unit tests when live services are involved): **(1) empty / 0-item inputs** (no vacuous pass), **(2) external command/API errors & timeouts** (fail closed; never coerce non-zero exits into `[]`/`false`/"none"), **(3) falsy values (`0`, `""`, `false` vs. unset) & partial updates** (preserve existing fields), and **(4) multi-value/duplicate, parser-output, & CLI flag-ordering edges**. Explicitly report any failure mode that was not exercised.
- **Stay non-destructive:** Never run auto-fixers (`--fix`), deploys, migrations, or production mutations just to verify without explicit user confirmation.
- **Skip non-code turns:** Do not run verification commands for pure Q&A, explanations, or planning turns, and skip full code checks for pure prose/markdown edits unless a doc, link, or frontmatter check applies.
