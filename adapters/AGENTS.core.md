<!-- Generated from rules/{handover,skills-policy,verification}.md — edit those source rules instead. -->

# Session Handover Rule

Maintain a single concise handover file at `HANDOVER.md` (repo root — excluded locally via git `info/exclude` by default, or tracked/gitignored per repo setup; never include secrets). Keep it under ~150 lines; **update in place** rather than appending logs.

## When to read
- When starting or resuming project work in a new chat, read `HANDOVER.md` if it exists before asking the user where things stand (skip for pure Q&A unrelated to current repo state).
- Inside a git work tree (`git rev-parse --is-inside-work-tree`), check staleness before trusting it: if `HANDOVER.md` is tracked and clean, compare `git log -n 1 --format=%h -- HANDOVER.md` against `HEAD` and `git status` (newer commits or uncommitted non-handover edits take precedence).
- If `HANDOVER.md` is untracked, ignored, or modified, compare its Header commit/timestamp against `HEAD` and `git status` instead. Outside a git repo, skip git checks.

## When to update
- **Only** update `HANDOVER.md` when it already exists (or the user explicitly asks to create it) — never auto-create `HANDOVER.md` in an uninitialized or third-party repo.
- Update only after checks pass or when wrapping up (never mid-debugging), when the user asks for a handover, or after significant changes: architecture/design decisions, new/modified features, schema/API changes, config/infra/server/cloud changes, root-cause bug fixes, or unresolved blockers.
- Prune resolved blockers and outdated completed items when updating so the file stays genuinely under ~150 lines over time.
- **Auto-learn in initialized repos:** Without waiting to be asked, log a 1-line **Solved Gotcha** (`[YYYY-MM-DD] symptom -> root cause -> fix / dead end`, no secrets) whenever you recover from a non-obvious bug/repo trap or receive a repeatable repo-specific user correction — in `.agents/rules/local.md` (machine/private; rotate past ~15 KB to `.agents/local-history.md`) or `GEMINI.md` / `.agents/rules/project.md` (or `AGENTS.md` / `CLAUDE.md` in cross-client initialized repos) **Lessons already paid for** (project-wide), **only** if that file already exists (skip trivial typos and one-offs). When a codebase gotcha repeats or is mechanically checkable (regression bug, banned pattern, config/sync invariant), prefer graduating it into a unit test, lint rule, or read-only `./check.sh` / `./check.ps1` check (ask first before modifying shared repo lint/test configs) and prune the redundant prose line.
- **Do NOT** update it for minor Q&A, quick lookups, or trivial edits.

## Required sections
1. **Header:** Date/time, git branch, **last verified commit before handover** (do not chase a circular post-commit `HEAD` hash; use `"no commits yet"` on an unborn `HEAD`), and working-tree status (uncommitted/untracked files).
2. **Current Goal & Status:** 1–3 sentences.
3. **Completed Changes:** Bulleted, with exact file paths, key functions/symbols, and relevant run logs or infra/cloud actions.
4. **Key Decisions & Constraints:** Why X was chosen over Y, invariants not to break.
5. **Known Issues / Blockers:** Exact error messages, failing checks, or alarms.
6. **Next Steps:** Ordered, immediately actionable items (and decisions waiting on the user).
7. **Relevant Files to Read First:** Exact paths for a fresh session.

## Safety
- **Never** include secrets, passwords, API/cloud keys, tokens, or `.env` contents (and avoid real private IPs/hostnames if `HANDOVER.md` is tracked in git).
- State only verified facts; mark anything untested or unconfirmed explicitly.

---

# Project Skills Policy

Maintain reusable project runbooks under `.agents/skills/<name>/SKILL.md` automatically (auto-create/update and report in the reply), while keeping the skill list lean and high-signal.

## When to create or update
- **Only** auto-create project skills in repos initialized for this workflow (`.agents/skills/` exists alongside `GEMINI.md`, `.agents/rules/project.md`, `HANDOVER.md`, or `.agents/rules/local.md`) or when the user explicitly asks — never auto-create skills in an uninitialized or upstream third-party repo you are only inspecting or patching.
- **Create** a new skill only when a workflow is **all three**:
  1. Multi-step (3+ steps) or error-prone if done from memory.
  2. Specific to this project/environment (not general coding knowledge).
  3. Clearly repeatable (ops runbooks, migrations, release/verification flows, troubleshooting procedures).
- **Update** an existing skill in place whenever a newly discovered edge case, flag, or bug fix changes its steps — never create duplicate/overlapping skills.
- **Do NOT** create a skill for one-off tasks, simple Q&A, or single-command lookups.

## Required format & safety
- Path: `.agents/skills/<lowercase-hyphen-name>/SKILL.md`
- YAML frontmatter with `name` (matching `<lowercase-hyphen-name>`) and a third-person `description` stating **what** it does and **when** to trigger it.
- Keep concise (~50–100 lines): safety rules, ordered steps, and an explicit **verification step**.
- **Never** include secrets, passwords, API/cloud keys, tokens, or real server names/IPs — use generic placeholders (`<name>`, `<user>@<host>`).
- Do not `git add` or commit newly auto-created or updated `.agents/skills/` files until the user reviews them.
- Always mention any created or updated skill file in your response so the user can review it.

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
