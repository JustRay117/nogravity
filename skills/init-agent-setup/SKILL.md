---
name: init-agent-setup
description: Scaffolds the standard reproducible Antigravity project setup (GEMINI.md, HANDOVER.md, .agents/rules/local.md, .agents/skills/, check.sh, local git info/exclude entries, and optional Graphify setup) into a new or existing repository. Use when the user asks to initialize, bootstrap, or reproduce their Antigravity markdown/rules/skills setup in a project.
---

# Initialize Antigravity Project Setup

Sets up a project with the standard Antigravity memory, rules, skills, verification, and optional Graphify layout without overwriting existing files.

## Safety Rules
- **Never overwrite** existing `GEMINI.md`, `HANDOVER.md`, `check.sh`, `check.ps1`, or `.agents/` files without explicit user confirmation — inspect first and only fill missing pieces or propose diffs.
- **Never** write secrets, passwords, API/cloud keys, tokens, `.env` values, or private IPs into committed files (`GEMINI.md`, `HANDOVER.md`, `.agents/skills/`, or non-local rules).
- **Never** put raw passwords, API/cloud keys, or tokens into `.agents/rules/local.md` either — gitignoring prevents git leaks, not model-context exposure. Keep credentials in `.env` or a secrets manager; restrict `local.md` to non-secret private metadata.
- Keep every rule file strictly under **24,000 bytes** (Antigravity per-file cap) and keep `always_on` rules lean to protect the shared **20,000-token** budget.

## Steps

### 1. Inspect the repository
Run from the repository root (verify via `git rev-parse --show-toplevel` when inside a git work tree so scaffolded paths align with root-anchored excludes). Check in parallel:
- Existing files: `GEMINI.md`, `AGENTS.md`, `CLAUDE.md`, `HANDOVER.md`, `plugin.json`, `check.sh`, `check.ps1`, `.gitignore`, `.agents/rules/`, `.agents/skills/`, `graphify-out/`.
- Stack & tooling (e.g., `pyproject.toml`/`requirements.txt`, `package.json`, `go.mod`, `Cargo.toml`, `*.sh`, `*.ps1`, `*.tf`).
- Git state (read-only): branch, HEAD commit hash, working-tree status, and whether any setup files (`GEMINI.md`, `HANDOVER.md`, `check.sh`, `check.ps1`) are already tracked (`git ls-files`). If not inside a git work tree (`git rev-parse --is-inside-work-tree` fails, e.g., pre-`git init`), skip git `info/exclude`, `git check-ignore`, and `graphify hook install` (and note to add excludes once `git init` is run).
- **Git-tracking default (100% local-only):** Default to keeping **all** newly generated setup files out of git via `git rev-parse --git-path info/exclude` without asking (never touching `.gitignore`, `git status`, or PR diffs on solo or team repos). Only use committed mode (`.gitignore` + `.agents/skills/.gitkeep`) when the user **explicitly asks** to commit the setup to git.

### 2. Scaffold missing core files
Only create files that do not already exist:

1. **`GEMINI.md`** (repo root, concise; excluded locally via git `info/exclude` by default, or committed only if explicitly requested; in non-Antigravity clients via `adapters/` — Claude Code, Codex, OpenCode, Cursor — target `AGENTS.md` or `CLAUDE.md` instead unless the user wants Antigravity files too):
   - **If the repo root is itself an Antigravity plugin (`plugin.json` exists):** write project context to `.agents/rules/project.md` (`trigger: always_on`) instead of root `GEMINI.md` (takes precedence even if `AGENTS.md` also exists), because `agy plugin validate . --strict` warns on a root `GEMINI.md` inside a plugin directory.
   - **If `AGENTS.md` already exists:** make the project context file (`GEMINI.md`, or `.agents/rules/project.md` when `plugin.json` exists) a thin Antigravity-only addendum noting that project conventions live in `AGENTS.md` (already auto-loaded — do **not** `@`-include `AGENTS.md` or instruct the agent to re-read it), plus Antigravity-specific pointers (`.agents/rules/`, `./check.sh` or `./check.ps1` if scaffolded), instead of duplicating project rules.
   - Otherwise include: brief 1–2 line project summary, **Hard rules** (safety boundaries specific to the project), **Layout** table (key files/folders), **Lessons already paid for** (initially empty or 1–2 real findings from inspection), **Checking changes** pointing to `./check.sh` (or `./check.ps1` on Windows), and a note that domain rules live in `.agents/rules/*.md` (`trigger: model_decision`) and private metadata in `.agents/rules/local.md` (excluded from git).
2. **`HANDOVER.md`** (repo root, <150 lines; excluded locally via git `info/exclude` by default, or committed only if explicitly requested):
   - Use the 7 required sections from the `handover.md` rule: Header (timestamp, branch, last verified commit before handover — or `"no commits yet"` on an unborn `HEAD` — working tree), Current Goal & Status, Completed Changes, Key Decisions & Constraints, Known Issues / Blockers, Next Steps, Relevant Files to Read First.
   - Pre-fill with accurate git state and initial repo facts; mark unknowns explicitly.
3. **`.agents/rules/local.md`** (excluded from git, `trigger: model_decision`):
   - YAML frontmatter: `trigger: model_decision` and a trigger-rich `description` such as: `"Load when referencing local paths, hostnames, ports, private infrastructure topology, machine-specific quirks, or non-obvious solved gotchas in this repo."`
   - Embed a 1-line rotation & secret note at the top of the file so future sessions enforce it: *"Non-secret private metadata only (no passwords/keys/tokens). Whenever updating this file, if its size exceeds ~15 KB (check with `wc -c` on Unix or `(Get-Item .agents/rules/local.md).Length` in PowerShell), archive older entries to `.agents/local-history.md` (ignored, outside `.agents/rules/` so it needs no YAML frontmatter and avoids the 24 KB rule cap and rule-index clutter)."*
   - Sections: **Environment**, **Private Inventory / Notes**, **Solved Gotchas & Local Quirks** (auto-logged on non-obvious bug recoveries or repeatable repo-specific corrections as 1-line entries: `- [YYYY-MM-DD] <symptom> -> <root cause> -> <fix / dead end>`; promote project-wide non-secret findings to `GEMINI.md` or `.agents/rules/project.md` (or `AGENTS.md` / `CLAUDE.md` in cross-client setups) **Lessons already paid for**, graduate repeatable mechanically checkable codebase traps into tests, lint rules, or `check.sh`/`check.ps1` via `/graduate-gotchas` and prune the prose, and keep ephemeral session state in `HANDOVER.md`).
4. **`.agents/skills/`** directory:
   - By default (local-only `info/exclude` mode), leave it empty (`.gitkeep` is unnecessary). Only when the user **explicitly asks** to commit the setup to git, create `.agents/skills/.gitkeep` so fresh clones keep `.agents/skills/` (otherwise Git drops the empty directory and silently disables `skills-policy.md`).
5. **`check.sh` / `check.ps1`** (excluded locally via git `info/exclude` by default; skip if declined by the user):
   - Must be strictly **read-only and non-destructive** (no auto-fix flags like `--fix`, no deploys, no external or production side effects).
   - **On Linux / macOS / WSL:** scaffold `check.sh` (`chmod +x`, LF line endings, **`set -uo pipefail`** without `-e` so a failing check does not abort before printing the summary, supporting `--strict`).
   - **On native Windows:** scaffold `check.ps1` (PowerShell, pure 7-bit ASCII for PS 5.1/7 compatibility, strictly read-only, supporting `-Strict`, accumulating pass/fail/skip counts rather than stopping on the first failure). On cross-platform repos, scaffold both or delegate to the repo's cross-platform runner when appropriate — and when targeting multiple OSes or runtimes, keep shared validation logic in one cross-platform script (e.g., `scripts/validate.mjs`) invoked by both local `check.sh`/`check.ps1` and CI rather than duplicating inline checks.
   - Delegate to existing canonical lint/test scripts (`Makefile`, `justfile`, `package.json` scripts — including any `pre*`/`post*` npm lifecycle hooks) when present **after inspecting their definitions to confirm they are read-only** instead of duplicating flags; otherwise tailor to installed tools for the detected stack across **three verification tiers** so multi-file code never passes with a syntax-only false green:
     1. *Syntax baseline:* e.g., Python `py_compile`, Shell `bash -n`, PowerShell parser AST, JS `node --check`, Terraform `fmt -check`.
     2. *Cross-file symbol/type resolution (do not stop at single-file linters like `pyflakes` or plain `shellcheck` on multi-file repos):* e.g., Python `pyright`/`basedpyright`/`mypy`/`pylint` (or a tiny zero-dependency Python `ast` cross-module export/attribute check when none is installed), JS/TS `tsc --noEmit` (with `--allowJs --checkJs` for plain JS) or import-resolving lint, Shell `shellcheck -x` (follow `source`d files), Go `go vet`/`go test`, Rust `cargo check`, Terraform `validate`.
     3. *Behavioral tests (happy + sad paths, auto-discovered with 0-test guard):* Always wire a Tier 3 test-runner block into `check.sh` / `check.ps1` for the detected stack (`pytest`, `python3 -m unittest discover`, `node --test`, `go test`, etc.) — using zero-dependency stdlib runners when no external framework is installed. **Guard against vacuous 0-test passes:** confirm matching test files exist (or >0 tests executed, since e.g. `python3 -m unittest discover` exits `0` on `Ran 0 tests`); if none exist yet, emit `SKIP` (`"no unit tests yet"`) so normal runs stay usable on day 1 while `--strict` / `-Strict` flags missing coverage. Expect tests to exercise **both** happy paths (including offline mocked/dry-run external-API branches) **and** sad/negative paths (empty inputs, non-zero command exits/timeouts, falsy values, partial updates, duplicates, CLI arg ordering) so logic bugs are caught locally.
   - If `gitleaks` is installed, optionally add a read-only secret scan (`gitleaks dir --no-banner` on v8.19+, or `gitleaks detect --no-git --no-banner` / `gitleaks protect --staged --no-banner` on older v8 installs).
   - Print a clear pass/fail/skip summary and fail on skipped checks only under `--strict` / `-Strict`. On an empty or docs/config-only repo with no applicable checks, report `SKIP` and exit `0` (failing only under strict mode).

### 3. Update excludes (git `info/exclude` default, or opt-in `.gitignore`)
- **Default (100% local-only — all git repos):** Resolve the exclude file with `git rev-parse --git-path info/exclude` (works in both standard repos and linked worktrees) and append missing **root-anchored** entries (leading `/`, so nested files like `scripts/check.sh` are never hidden) without disturbing existing lines (never add files already tracked in `git ls-files`):
  ```gitignore
  /GEMINI.md
  /HANDOVER.md
  /.agents/
  /graphify-out/
  ```
  Also append `/check.sh` and/or `/check.ps1` if newly scaffolded by this setup (or `/AGENTS.md` / `/CLAUDE.md` only if newly created in a cross-client local-only setup). This keeps the entire setup out of `git status`, `.gitignore`, and PR diffs. (Writing `info/exclude` touches git metadata, so run it with `BypassSandbox: true` when `.git/` is mounted read-only.)
- **Opt-in committed mode (only when the user explicitly asks to commit the setup):** Append missing root-anchored entries to `.gitignore` (create `.gitignore` if absent), without disturbing existing lines:
  ```gitignore
  /.agents/rules/local.md
  /.agents/local-history.md
  /graphify-out/
  ```
  (Plus `/HANDOVER.md` if the user wants handovers kept local.)

### 4. Offer / configure Graphify (repo-size dependent)
- **Skip** building a graph for tiny repos (few small files) where `grep` + `read_file` is faster.
- For **medium/large multi-file repos**, confirm with the user (or run if requested):
  - Check `sh -c 'command -v graphify'` on Unix (non-login shell, closer to git hook environments) or `Get-Command graphify -ErrorAction SilentlyContinue` in PowerShell on Windows.
  - Run initial code-only or full graph build (`graphify .` or `/graphify`) so `graphify-out/graph.json` exists.
  - Record a one-liner in the project context file (`GEMINI.md`, or `.agents/rules/project.md` when `plugin.json` exists — never create a root `GEMINI.md` in a plugin repo): `Graphify enabled: graphify-out/graph.json (gitignored)` so agents know the graph exists even when search tools filter `.gitignore`.
  - If global `graphify.md` (`~/.gemini/config/rules/graphify.md`, or `%USERPROFILE%\.gemini\config\rules\graphify.md` on Windows) is **not** installed, scaffold `.agents/rules/graphify.md` (`trigger: always_on`, instructing the agent to query `graphify-out/graph.json` first and fall back to `grep`/`read_file` if `graphify` is missing, errors, or returns stale results) so non-Graphify repos pay zero global token cost without double-injecting the rule.
  - Before installing hooks (when inside a git work tree), inspect `git config --get core.hooksPath` and any existing `post-*` files in the directory returned by `git rev-parse --git-path hooks` (works in both standard repos and linked worktrees); if Husky, Lefthook, `pre-commit`, or custom hooks are configured, skip or ask the user first.
  - Install auto-rebuild git hooks with `graphify hook install` (`post-commit`, `post-checkout`, `post-merge`, `post-rewrite`). Run with **`BypassSandbox: true`** when `.git/` is mounted read-only, since it writes directly into git hooks. If hooks ever fail in a minimal shell, verify the hook's Python environment can `import graphify`.

### 5. Domain rule splitting (existing large repos)
If the project has heavy domain docs/specs that shouldn't always be in context:
- Split them into `.agents/rules/<topic>.md` with `trigger: model_decision` and a crisp `description`.
- Keep every individual file under **24,000 bytes**.

## Verification Step
1. Confirm per-file sizes (`< 24,000` bytes for every rule) and inspect combined size (total includes `model_decision` rules as a conservative ceiling; in non-Antigravity clients, swap the global paths for `~/.claude/rules/`, `~/.codex/AGENTS.md`, etc.):
   - **Unix (POSIX-safe across `bash`, `zsh`, and `sh`):**
     ```sh
     sh -c 'set --; for f in "$HOME"/.gemini/config/rules/*.md "$HOME"/.gemini/config/plugins/nogravity/rules/*.md .agents/rules/*.md GEMINI.md; do [ -f "$f" ] && set -- "$@" "$f"; done; [ "$#" -gt 0 ] && wc -c "$@"'
     ```
   - **Windows (PowerShell):**
     ```powershell
     $files = Get-ChildItem "$env:USERPROFILE\.gemini\config\rules\*.md","$env:USERPROFILE\.gemini\config\plugins\nogravity\rules\*.md",".agents\rules\*.md","GEMINI.md" -ErrorAction SilentlyContinue
     $files | Select-Object FullName,Length
     ($files | Measure-Object Length -Sum).Sum
     ```
2. Confirm every `.agents/rules/*.md` and global/plugin rule file has valid YAML frontmatter (`trigger` and `description`), and verify healthy headroom under the shared 20,000-token `always_on` budget.
3. Confirm `check.sh` (or `check.ps1` on Windows) runs cleanly (if scaffolded).
4. If inside a git work tree (`git rev-parse --is-inside-work-tree`), confirm excludes/ignores work with `git check-ignore -vn` on **only the paths intended to be excluded** (skipping already-tracked files from `git ls-files` and any file not scaffolded, such as `GEMINI.md` in plugin-repo mode; confirm **no output line starts with `::` and no matched pattern starts with `!`**, since `git check-ignore` exits `0` on partial matches and negated rules):
   ```bash
   # Default local-only mode (pass only paths intended to be excluded; add check.sh / check.ps1 if scaffolded):
   git check-ignore -vn GEMINI.md HANDOVER.md .agents/rules/local.md .agents/local-history.md .agents/skills/ graphify-out/graph.json
   ```
   *(In opt-in committed mode, check `.agents/rules/local.md`, `.agents/local-history.md`, `graphify-out/graph.json`, and `HANDOVER.md` if ignored.)* Works identically for `info/exclude` and `.gitignore`. In local-only mode, also confirm via `git status --short` that none of the newly scaffolded files appear as untracked. Only if an **intended** ignored path prints `::`, check `git ls-files <path>` — if it was accidentally tracked, ask before untracking with `git rm --cached <path>`.
5. Report every created/updated file and note whether Graphify hooks were installed or skipped.
