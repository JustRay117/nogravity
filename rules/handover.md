---
trigger: always_on
description: Session handover rule — read HANDOVER.md at the start of a new chat and update it in place after significant changes.
---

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
