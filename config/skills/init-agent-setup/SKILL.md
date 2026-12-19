---
name: init-agent-setup
description: Scaffolds the standard reproducible Antigravity project setup (GEMINI.md, HANDOVER.md, .agents/rules/local.md, .agents/skills/, check.sh, .gitignore entries, and optional Graphify setup) into a new or existing repository. Use when the user asks to initialize, bootstrap, or reproduce their Antigravity markdown/rules/skills setup in a project.
---

# Initialize Antigravity Project Setup

Sets up a project with the standard Antigravity memory, rules, skills, verification, and optional Graphify layout without overwriting existing files.

## Safety Rules
- **Never overwrite** existing `GEMINI.md`, `HANDOVER.md`, `check.sh`, or `.agents/` files without explicit user confirmation — inspect first and only fill missing pieces or propose diffs.
- **Never** write secrets, passwords, API/cloud keys, tokens, `.env` values, or private IPs into committed files (`GEMINI.md`, `HANDOVER.md`, `.agents/skills/`, or non-local rules).
- **Never** put raw passwords, API/cloud keys, or tokens into `.agents/rules/local.md` either — gitignoring prevents git leaks, not model-context exposure. Keep credentials in `.env` or a secrets manager; restrict `local.md` to non-secret private metadata.
- Keep every rule file strictly under **24,000 bytes** (Antigravity per-file cap) and keep `always_on` rules lean to protect the shared **20,000-token** budget.

## Steps

### 1. Inspect the repository
Check in parallel:
- Existing files: `GEMINI.md`, `AGENTS.md`, `HANDOVER.md`, `check.sh`, `.gitignore`, `.agents/rules/`, `.agents/skills/`, `graphify-out/`.
- Stack & tooling (e.g., `pyproject.toml`/`requirements.txt`, `package.json`, `go.mod`, `Cargo.toml`, `*.sh`, `*.tf`).
- Git state (read-only): branch, HEAD commit hash, working-tree status, and whether multiple contributors/branches appear active. If not inside a git work tree (`git rev-parse --is-inside-work-tree` fails, e.g., pre-`git init`), skip `.git/info/exclude`, `git check-ignore`, and `graphify hook install`.
- **Shared-repo decision (single-pass):** Only if multiple contributors/branches appear active (and the user has not already specified), ask **here** before Step 2 whether to commit the setup using `.gitignore` (and whether `HANDOVER.md` stays committed or local) or keep the whole setup personal/local via `.git/info/exclude` (and whether to include or skip `check.sh` if the repo already has its own lint/test script).

### 2. Scaffold missing core files
Only create files that do not already exist:

1. **`GEMINI.md`** (repo root, concise; committed or local per Step 1):
   - **If `AGENTS.md` already exists:** make `GEMINI.md` a thin Antigravity-specific wrapper that explicitly instructs the agent to **read `AGENTS.md` first**, plus Antigravity-only pointers (`.agents/rules/`, `./check.sh` if scaffolded), instead of duplicating project rules.
   - Otherwise include: brief 1–2 line project summary, **Hard rules** (safety boundaries specific to the project), **Layout** table (key files/folders), **Lessons already paid for** (initially empty or 1–2 real findings from inspection), **Checking changes** pointing to `./check.sh`, and a note that domain rules live in `.agents/rules/*.md` (`trigger: model_decision`) and private metadata in `.agents/rules/local.md` (gitignored).
2. **`HANDOVER.md`** (repo root, <150 lines; committed or local per Step 1):
   - Use the 7 required sections from the `handover.md` rule: Header (timestamp, branch, last verified commit before handover — or `"no commits yet"` on an unborn `HEAD` — working tree), Current Goal & Status, Completed Changes, Key Decisions & Constraints, Known Issues / Blockers, Next Steps, Relevant Files to Read First.
   - Pre-fill with accurate git state and initial repo facts; mark unknowns explicitly.
3. **`.agents/rules/local.md`** (gitignored, `trigger: model_decision`):
   - YAML frontmatter: `trigger: model_decision` and a trigger-rich `description` such as: `"Load when referencing local paths, hostnames, ports, private infrastructure topology, or machine-specific quirks in this repo."`
   - Embed a 1-line rotation & secret note at the top of the file so future sessions enforce it: *"Non-secret private metadata only (no passwords/keys/tokens). When this file exceeds ~15 KB (check with `wc -c`), archive older entries to `.agents/local-history.md` (ignored, outside `.agents/rules/` so it needs no YAML frontmatter and avoids the 24 KB rule cap and rule-index clutter)."*
   - Sections: **Environment**, **Private Inventory / Notes**, **Local Quirks / Gotchas** (keep ephemeral session state in `HANDOVER.md`, never duplicate it here).
4. **`.agents/skills/`** directory:
   - On setups **committed to git**, create `.agents/skills/.gitkeep` by default so fresh clones keep `.agents/` (otherwise Git drops the empty directory and silently disables `skills-policy.md`). On personal local-only setups using `.git/info/exclude`, leave it empty (`.gitkeep` is unnecessary).
5. **`check.sh`** (executable `chmod +x`, LF line endings; skip if declined in Step 1):
   - Must be strictly **read-only and non-destructive** (no auto-fix flags like `--fix`, no deploys, no external or production side effects).
   - Use **`set -uo pipefail`** (without `-e`) so a single failing check does not abort before printing the pass/fail/skip summary.
   - Delegate to existing canonical lint/test scripts (`Makefile`, `justfile`, `package.json` scripts) when present instead of duplicating flags; otherwise tailor to installed tools for the detected stack (e.g., Python `py_compile`/`pyflakes`/`pytest`, Shell `bash -n`/`shellcheck`, JS/TS lint/typecheck/test, Go `go vet`/`go test`, Terraform `fmt -check`/`validate`).
   - Print a clear pass/fail/skip summary and support `--strict` to fail on skipped checks. On an empty or docs/config-only repo with no applicable checks, report `SKIP` and exit `0` (failing only under `--strict`).

### 3. Update ignores (`.gitignore` or `.git/info/exclude`)
- On **solo repos** (or shared repos that standardize on Antigravity), append missing entries to `.gitignore` (create `.gitignore` if absent), without disturbing existing lines:
  ```gitignore
  .agents/rules/local.md
  .agents/local-history.md
  graphify-out/
  ```
  If Step 1 chose to keep `HANDOVER.md` local on a shared/multi-branch repo, also append `HANDOVER.md`.
- On **personal local-only shared repos** (chosen in Step 1), write `GEMINI.md`, `HANDOVER.md`, `.agents/`, `graphify-out/`, and `check.sh` (if scaffolded) to **`.git/info/exclude`** instead of `.gitignore` to avoid polluting team `git status` and PR diffs. (Writing `.git/info/exclude` touches `.git/`, so run it with `BypassSandbox: true` when `.git/` is mounted read-only.)

### 4. Offer / configure Graphify (repo-size dependent)
- **Skip** building a graph for tiny repos (few small files) where `grep` + `read_file` is faster.
- For **medium/large multi-file repos**, confirm with the user (or run if requested):
  - Check `sh -c 'command -v graphify'` (non-login shell, closer to git hook environments).
  - Run initial code-only or full graph build (`graphify .` or `/graphify`) so `graphify-out/graph.json` exists.
  - Before installing hooks (when inside a git work tree), inspect `git config --get core.hooksPath` and existing `.git/hooks/post-*` files; if Husky, Lefthook, `pre-commit`, or custom hooks are configured, skip or ask the user first.
  - Install auto-rebuild git hooks with `graphify hook install` (`post-commit`, `post-checkout`, `post-merge`, `post-rewrite`). Run with **`BypassSandbox: true`** when `.git/` is mounted read-only, since it writes directly to `.git/hooks/`. If hooks ever fail in a minimal shell, verify the hook's Python environment can `import graphify`.
- Remind the user that the global rule `~/.gemini/config/rules/graphify.md` automatically activates whenever `graphify-out/graph.json` exists.

### 5. Domain rule splitting (existing large repos)
If the project has heavy domain docs/specs that shouldn't always be in context:
- Split them into `.agents/rules/<topic>.md` with `trigger: model_decision` and a crisp `description`.
- Keep every individual file under **24,000 bytes**.

## Verification Step
1. Confirm per-file sizes (`< 24,000` bytes for every rule) and inspect combined size (total includes `model_decision` rules as a conservative ceiling):
   ```bash
   wc -c ~/.gemini/config/rules/*.md .agents/rules/*.md GEMINI.md 2>/dev/null
   ```
2. Confirm every `.agents/rules/*.md` and `~/.gemini/config/rules/*.md` file has valid YAML frontmatter (`trigger` and `description`), and verify healthy headroom under the shared 20,000-token `always_on` budget.
3. Confirm `check.sh` is executable and runs cleanly (`./check.sh`, if scaffolded).
4. If inside a git work tree (`git rev-parse --is-inside-work-tree`), confirm ignores work with `git check-ignore -vn` (confirm **no output line starts with `::` and no matched pattern starts with `!`**, since `git check-ignore` exits `0` on partial matches and negated rules):
   ```bash
   git check-ignore -vn .agents/rules/local.md .agents/local-history.md graphify-out/graph.json
   ```
   Include any other entries added to `.gitignore` or `.git/info/exclude`. Works identically for both. If an intended ignored path prints `::`, check `git ls-files <path>` — if it is already tracked, untrack it with `git rm --cached <path>` (ask first on shared repos).
5. Report every created/updated file and note whether Graphify hooks were installed or skipped.
