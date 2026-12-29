# Antigravity Init Project Setup (`init-agent-setup`)

Reference guide for the reproducible Antigravity setup installed globally on this machine. Open any new or uninitialized repository in Antigravity and type **`/init-agent-setup`** (or ask in plain text: *"Run init-agent-setup"*) to scaffold the standard layout automatically.

> Do **not** run `/init-agent-setup` on repositories that are already initialized, though it is safe by design and refuses to overwrite existing files without asking.

---

## 1. Two-Layer Architecture

| Layer | Location | Scope | Purpose |
| --- | --- | --- | --- |
| **Global rules & skills** | `~/.gemini/config/plugins/nogravity/` *(plugin)* or<br>`~/.gemini/config/rules/` & `skills/` *(Windows: `%USERPROFILE%\.gemini\config\`)* | Every project on this machine | Universal agent rules (`trigger: always_on`), `/init-agent-setup`, `/graduate-gotchas`, `/no-comments`, `/review-now`, `/dockerize`, `/release-versioning`, `/github-workflow`, and optional deterministic hooks (`hooks.json`). |
| **Project files** | `<repo>/GEMINI.md`<br>`<repo>/HANDOVER.md`<br>`<repo>/.agents/`<br>`<repo>/check.sh` *(or `check.ps1`)* | Single repository | Project-specific memory, rules, runbooks, verification checks, and private local metadata. Workspace rules override global rules on conflict. |

### Global Rules Active in Every Project (`~9.8 KB` core / `~12.6 KB` with both optional rules)

| File | Size | Trigger | What it enforces |
| --- | ---: | --- | --- |
| `~/.gemini/config/rules/handover.md` | ~3.7 KB | `always_on` | Read `HANDOVER.md` when starting or resuming project work (skip pure Q&A; check staleness via `git log -n 1 --format=%h -- HANDOVER.md` when tracked & clean, Header fallback when untracked/ignored/modified, skipping git checks outside a git work tree); update only when it already exists (or user asks), after checks pass or wrap-up (<150 lines, pruned, excluded via git `info/exclude` by default or tracked/gitignored per repo setup, automatic 1-line **Solved Gotcha** logging on non-obvious recoveries or repeatable repo-specific corrections into existing `local.md` rotating past ~15 KB to `.agents/local-history.md`, or `GEMINI.md` / `.agents/rules/project.md` / cross-client `AGENTS.md` / `CLAUDE.md` — preferring graduation into tests, lint rules, or read-only `check.sh`/`check.ps1` checks and pruning prose for repeatable mechanically checkable codebase traps, no secrets or real private IPs/hostnames when tracked). |
| `~/.gemini/config/rules/skills-policy.md` | ~2.0 KB | `always_on` | Auto-create/update `.agents/skills/<name>/SKILL.md` (`name` matching folder) only in initialized repos (`.agents/skills/` alongside `GEMINI.md`, `.agents/rules/project.md`, `HANDOVER.md`, or `.agents/rules/local.md`, excluding inspected/patched third-party repos) or when user asks, and only when workflow is multi-step (3+), project-specific, and repeatable; never `git add`/commit before user review; no secrets or real server names/IPs. |
| `~/.gemini/config/rules/verification.md` | ~4.1 KB | `always_on` | Require observed evidence before making claims or edits (inspect files, cross-file exports/symbols, configs, prove bug root causes, ask when ambiguous) and fresh verification output run directly (without pipe-masking exit codes unless `pipefail` is enabled) after the final edit before claiming code, scripts, or configs are fixed/complete (prefer `./check.sh` or `./check.ps1` on Windows, no stale passes — post-check `HANDOVER.md` or 1-line prose gotcha logs don't invalidate code verification unless doc/frontmatter checks apply, while graduating gotchas into tests/lint/`check.sh` does; concise summary, all-`SKIP` exit `0` counts as unverified, flag syntax/single-file-only unexecuted paths as not runtime-verified, verify negative/boundary failure modes rather than happy paths alone, non-destructive, skip non-code and pure prose/markdown turns). |
| `~/.gemini/config/rules/graphify.md` *(optional)* | ~1.1 KB | `always_on` | When `graphify-out/graph.json` exists (noting `graphify-out/` is typically gitignored), query it first when the target file/line isn't already known (`def`, `callers`, `callees`, `chain`, `outline`, `query`); use `grep`/`read_file` directly for literal strings, error text, config values, or small config/manifest/doc files; falls back immediately on missing CLI, errors, uncommitted symbols, or stale line numbers. Optional if `/init-agent-setup` scaffolds `.agents/rules/graphify.md` per-repo. |
| `~/.gemini/config/rules/git-commands.md` *(optional)* | ~1.7 KB | `always_on` | Keep read-only git commands (`status`, `diff`, `log`, `show`, `rev-parse`, `ls-files`, `check-ignore`, `tag -l`, `branch --list`/`--show-current`, `remote -v`, `config --get`/`--list`) sandboxed; run any other git command writing `.git/` or using the network (confirming destructive variants like `--hard`, `--force`, `clean -f`) plus explicit git-metadata operations (`info/exclude`, `graphify hook install`) directly with `BypassSandbox: true`; separate prefix-matchable commands from workspace root (no `&&` or `;`, no `cd <dir> &&` or `cd <dir>;`, avoid unnecessary `git -C`). |

### Global Skills

| Skill | Path | Purpose |
| --- | --- | --- |
| `/init-agent-setup` | `~/.gemini/config/skills/init-agent-setup/SKILL.md` | Scaffolds the standard project setup below. |
| `/graduate-gotchas` | `~/.gemini/config/skills/graduate-gotchas/SKILL.md` | Audits accumulated Solved Gotchas / Lessons already paid for and graduates checkable ones into tests, lint rules, or `check.sh` / `check.ps1` before pruning prose. |
| `/no-comments` | `~/.gemini/config/skills/no-comments/SKILL.md` | Audits code diffs or selected files for comment slop, lint/type suppressions, and fragile constraint comments using a fresh read-only auditor pass. |
| `/review-now` | `~/.gemini/config/skills/review-now/SKILL.md` | Runs an adversarial failure-mode review on the active diff or selected files using a fresh read-only auditor pass and proves fixes with real offline negative-path unit tests. |
| `/dockerize` | `~/.gemini/config/skills/dockerize/SKILL.md` | Designs, audits, refactors, and verifies production-grade Dockerfiles, `.dockerignore` files, entrypoints, Compose files, and container CI builds across any stack. |
| `/release-versioning` | `~/.gemini/config/skills/release-versioning/SKILL.md` *(+ `references/VERSIONING.md`)* | Standardizes immutable container release versioning, registry least-privilege auth, OCI/`APP_VERSION` + `/health` + `/ready` + `/version.json` contracts, rollback rules, and Swarm / K8s+Argo CD / static CDN delivery adapters. |
| `/github-workflow` | `~/.gemini/config/skills/github-workflow/SKILL.md` *(+ `references/WORKFLOW.md`)* | Designs and hardens 3-stage parallel GitHub Actions CI/CD workflows (TruffleHog, Trivy IaC/image, Opengrep SAST, transitive dep audit, SBOM + `provenance: mode=max`), `.github/dependabot.yml`, `.trivyignore`, and `scripts/ci-local.sh`. |
| `graphify` *(optional / installed separately)* | `~/.gemini/config/skills/graphify/SKILL.md` | Builds and queries a local offline code/knowledge graph in `graphify-out/`. |

---

## 2. What `/init-agent-setup` Does (5 Steps)

1. **Inspect the repository (read-only, from repo root)**
   - Runs from the repository root (`git rev-parse --show-toplevel`) so scaffolded paths align with root-anchored excludes.
   - Checks for existing `GEMINI.md`, `AGENTS.md`, `CLAUDE.md`, `HANDOVER.md`, `plugin.json`, `check.sh`, `check.ps1`, `.gitignore`, `.agents/rules/`, `.agents/skills/`, and `graphify-out/`.
   - Detects stack and tooling (`pyproject.toml`/`requirements.txt`, `package.json`, `go.mod`, `Cargo.toml`, `*.sh`, `*.ps1`, `*.tf`).
   - Checks git branch, HEAD commit, working-tree status, and whether any setup files are already tracked (`git ls-files`); skips git `info/exclude`, `git check-ignore`, and `graphify hook install` if `git rev-parse --is-inside-work-tree` fails.
   - Defaults to **100% local-only mode** via `git rev-parse --git-path info/exclude` without asking (never modifying `.gitignore`, `git status`, or PR diffs); switches to committed mode (`.gitignore` + `.agents/skills/.gitkeep`) only if you explicitly ask to commit the setup.

2. **Scaffold missing core files** (only creates files that do not already exist)
   - **`GEMINI.md`** (excluded via git `info/exclude` by default, or committed only if explicitly requested; non-Antigravity clients via `adapters/` target `AGENTS.md` or `CLAUDE.md` instead): If the repo root is itself an Antigravity plugin (`plugin.json` exists), writes project context to `.agents/rules/project.md` (`trigger: always_on`) instead of root `GEMINI.md` (taking precedence even when `AGENTS.md` also exists) so `agy plugin validate . --strict` stays clean. If `AGENTS.md` already exists, creates a thin Antigravity-only addendum in `GEMINI.md` (or `.agents/rules/project.md` in plugin repos) noting project conventions live in `AGENTS.md` (already auto-loaded — no `@`-include or redundant re-read instruction), plus Antigravity-specific pointers (`.agents/rules/`, `./check.sh` or `./check.ps1` if scaffolded). Otherwise writes a concise summary, **Hard rules**, **Layout** table, **Lessons already paid for**, **Checking changes** (`./check.sh` or `./check.ps1`), and pointers to `.agents/rules/`.
   - **`HANDOVER.md`** (<150 lines): Excluded via git `info/exclude` by default (or committed only if explicitly requested). Pre-filled with the 7 required sections and the last verified commit before handover (or `"no commits yet"` on an unborn `HEAD`).
   - **`.agents/rules/local.md`** (excluded from git, `trigger: model_decision`): Uses a trigger-rich `description` (local paths, hostnames, ports, private topology, machine-specific quirks, solved gotchas) and sections **Environment**, **Private Inventory / Notes**, **Solved Gotchas & Local Quirks** (auto-logged on non-obvious bug recoveries or repeatable repo-specific corrections as 1-line `- [YYYY-MM-DD] <symptom> -> <root cause> -> <fix / dead end>` entries; project-wide findings promote to `GEMINI.md` or `.agents/rules/project.md` / cross-client `AGENTS.md` or `CLAUDE.md` **Lessons already paid for**; repeatable mechanically checkable codebase traps graduate into tests, lint rules, or `check.sh`/`check.ps1` via `/graduate-gotchas` and prune prose; ephemeral session state stays in `HANDOVER.md`). Embeds a 1-line note reminding future sessions to keep it free of raw credentials and, whenever updating the file, check its byte size (`wc -c` on Unix or `(Get-Item .agents/rules/local.md).Length` in PowerShell) and archive entries past ~15 KB to **`.agents/local-history.md`** (ignored, outside `.agents/rules/` so it needs no YAML frontmatter and avoids the 24 KB rule cap and rule-index clutter).
   - **`.agents/skills/`**: Left empty in default local-only `info/exclude` mode (`.gitkeep` is unnecessary); creates `.agents/skills/.gitkeep` only when you explicitly ask to commit the setup so fresh clones keep `.agents/skills/`.
   - **`check.sh` / `check.ps1`** (excluded via git `info/exclude` by default, or committed only if explicitly requested): Strictly **read-only and non-destructive** (no `--fix`, no deploys, no external/prod side effects). Uses `check.sh` (`chmod +x`, LF, `set -uo pipefail`, `--strict`) on Unix/WSL and `check.ps1` (pure 7-bit ASCII PowerShell, `-Strict`) on native Windows. Delegates to existing canonical scripts (`Makefile`, `justfile`, `package.json` including any `pre*`/`post*` npm lifecycle hooks) when present **after inspecting their definitions to confirm they are read-only**; otherwise tailors to installed tools (and optionally adds `gitleaks dir --no-banner` on v8.19+ or `gitleaks detect --no-git --no-banner` / `protect --staged` on older v8). On empty or docs/config-only repos, reports `SKIP` and exits `0` (failing only under strict mode).

3. **Update excludes (git `info/exclude` default, or opt-in `.gitignore`)**
   - **Default (100% local-only — all git repos):** Resolves the exclude file via `git rev-parse --git-path info/exclude` (worktree-safe) and appends root-anchored `/GEMINI.md`, `/HANDOVER.md`, `/.agents/`, `/graphify-out/`, plus newly scaffolded `/check.sh` / `/check.ps1` (leading `/` prevents hiding nested files like `scripts/check.sh`; never adds already-tracked files) so nothing touches `.gitignore`, `git status`, or PR diffs (requires `BypassSandbox: true` when `.git/` is mounted read-only).
   - **Opt-in committed mode (only when explicitly requested):** Appends missing root-anchored entries to `.gitignore`:
     ```gitignore
     /.agents/rules/local.md
     /.agents/local-history.md
     /graphify-out/
     ```
     (Plus `/HANDOVER.md` if keeping handovers local.)

4. **Offer / configure Graphify (by repo size)**
   - **Tiny repos:** Skips Graphify (`grep` + `read_file` is faster).
   - **Medium / large repos:** Checks `sh -c 'command -v graphify'` on Unix (or `Get-Command graphify -ErrorAction SilentlyContinue` in PowerShell on Windows), confirms running the initial build (`graphify .` or `/graphify`) to produce `graphify-out/graph.json`, records `Graphify enabled: graphify-out/graph.json (gitignored)` in `GEMINI.md` (or `.agents/rules/project.md` when `plugin.json` exists — never creating root `GEMINI.md` in a plugin repo), scaffolds `.agents/rules/graphify.md` only if global `graphify.md` is not already installed (avoiding both global token tax and duplicate injection), inspects `git config --get core.hooksPath` and `post-*` files in `git rev-parse --git-path hooks` (worktree-safe; skips or asks if Husky/Lefthook/`pre-commit`/custom hooks are configured), and installs auto-rebuild hooks via `graphify hook install` with **`BypassSandbox: true`** when `.git/` is mounted read-only.

5. **Split bulky domain docs (existing large repos)**
   - Breaks heavy domain specs out into `.agents/rules/<topic>.md` with `trigger: model_decision` and a crisp `description` so they load only when relevant.

---

## 3. Safety Rules & Limits

- **No silent overwrites or opt-in leaks:** Existing `GEMINI.md`, `HANDOVER.md`, `check.sh`, and `.agents/` files are never overwritten without explicit confirmation. Global `handover.md` and `skills-policy.md` will not auto-create `HANDOVER.md` or `.agents/skills/` in uninitialized or third-party repos unless they already exist (or you ask).
- **No secrets in git:** Never writes passwords, API/cloud keys, tokens, `.env` contents, or private IPs into committed files (`GEMINI.md`, `HANDOVER.md`, `.agents/skills/`, or non-local rules).
- **No raw credentials in `local.md` either:** Ignoring prevents *git* leaks, not *model-context* exposure. Keep passwords, API/cloud keys, and tokens in `.env` or a secrets manager; restrict `.agents/rules/local.md` to non-secret private metadata (hostnames, local paths, topology, quirks).
- **Antigravity context limits:**
  - Per-file rule cap: **24,000 bytes**
  - Shared `always_on` + global rules budget: **20,000 tokens**
  - Keep domain rules on `trigger: model_decision` and `always_on` rules lean.

---

## 4. Verification Checklist (Run at the End of Setup)

1. Check per-file sizes (`< 24,000` bytes for every rule) and inspect combined size (total includes `model_decision` rules as a conservative ceiling):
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
2. Verify every `.agents/rules/*.md` and global/plugin rule file has valid YAML frontmatter (`trigger` and `description`), and healthy headroom under the 20,000-token `always_on` budget.
3. Verify `./check.sh` (or `./check.ps1` on Windows) runs cleanly (if scaffolded).
4. If inside a git work tree (`git rev-parse --is-inside-work-tree`), verify excludes/ignores with `git check-ignore -vn` on **only the paths intended to be excluded** (skipping already-tracked files from `git ls-files` and any file not scaffolded, such as `GEMINI.md` in plugin-repo mode; confirm **no output line starts with `::` and no matched pattern starts with `!`**, since `git check-ignore` exits `0` on partial matches and negated rules):
   ```bash
   # Default local-only mode (pass only paths intended to be excluded; add check.sh / check.ps1 if scaffolded):
   git check-ignore -vn GEMINI.md HANDOVER.md .agents/rules/local.md .agents/local-history.md .agents/skills/ graphify-out/graph.json
   ```
   *(In opt-in committed mode, check `.agents/rules/local.md`, `.agents/local-history.md`, `graphify-out/graph.json`, and `HANDOVER.md` if ignored.)* Works identically for `info/exclude` and `.gitignore`; in local-only mode, also confirm `git status --short` shows none of the newly scaffolded files. Only if an **intended** ignored path prints `::`, check `git ls-files <path>` — if accidentally tracked, ask before untracking with `git rm --cached <path>`.
5. Review the summary of created/updated files and whether Graphify hooks were installed or skipped.

---

## 5. How to Use & Replicate

### On this machine (new or uninitialized project)
1. Open the folder in Antigravity.
2. Type `/init-agent-setup` in chat (it appears in the `/` autocomplete menu).
3. Everything is excluded locally via git `info/exclude` by default (ask explicitly if you want it committed); answer if asked about enabling Graphify (medium/large repo).

### On another machine (or sharing with a friend)
Give this markdown file to Antigravity and paste:

> Read `ANTIGRAVITY-INIT-SETUP.md` and create the 12 core files (3 rules + 7 skills, including `references/` files) from Section 6 at their exact paths under `~/.gemini/config/`. Do not overwrite existing files without asking. Ask me first whether to also include the 2 optional rules (`graphify.md`, only needed globally if you run Graphify without `/init-agent-setup`, and `git-commands.md`, only needed when the terminal sandbox mounts `.git/` read-only or blocks network access).

Notes:
- **Graphify is optional:** `/init-agent-setup` scaffolds `.agents/rules/graphify.md` per-repo when Graphify is enabled (paying zero global tokens on other repos). Install `graphify.md` globally only if you run Graphify outside `/init-agent-setup` (it is a safe no-op unless `graphify-out/graph.json` exists). Install the local `graphify` CLI and its skill separately (the Graphify Marketplace plugin is only needed for Graphify's cloud/team MCP service).
- **`git-commands.md` is environment-specific:** include it on machines where the Antigravity terminal sandbox mounts `.git/` read-only and blocks network access.
- **No secrets included:** this file is safe to share or commit to a private dotfiles repo.

---

## 6. Exact File Contents (Copy-Paste Backup)

### 6.1 `~/.gemini/config/rules/handover.md`

````markdown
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
````

### 6.2 `~/.gemini/config/rules/skills-policy.md`

````markdown
---
trigger: always_on
description: Policy for automatically creating and updating project skills in .agents/skills/ without skill bloat.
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
````

### 6.3 `~/.gemini/config/rules/graphify.md` *(optional — global fallback)*

````markdown
---
trigger: always_on
description: Query graphify-out/graph.json before grepping or reading large source files when a local Graphify graph exists.
---

# Code Navigation (Graphify)

When `graphify-out/graph.json` exists in the workspace root (note: `graphify-out/` is typically gitignored, so check directly rather than relying on gitignore-filtered file listings):

- Before searching or reading large source files (when the target file/line isn't already known), query the graph first:
  `graphify def NAME`, `graphify callers NAME`, `graphify callees NAME`, `graphify chain A B`, `graphify outline FILE`, or `graphify query "<question>"`.
- Then `read_file` only the specific line ranges returned.
- Use `grep` / `read_file` directly for literal strings, error text, config values, or small config/manifest/doc files.
- If no `graphify-out/graph.json` exists, skip this and use normal search/read tools directly.
- If `graphify` is not on `PATH`, errors, fails to find freshly edited uncommitted symbols, or returns stale results/line numbers, fall back directly to `grep` / `read_file` instead of retrying graph queries.
````

### 6.4 `~/.gemini/config/rules/git-commands.md` *(optional — sandbox-specific)*

````markdown
---
trigger: always_on
description: Run mutating/network git commands with BypassSandbox: true when the terminal tool exposes it, and keep git add/commit/push separate and unchained.
---

# Git Commands Execution Rule

- **When the terminal tool exposes `BypassSandbox`** (sandboxed IDE mode where `.git/` is mounted read-only and network access is blocked):
  - Keep **read-only git commands** (`status`, `diff`, `log`, `show`, `rev-parse`, `ls-files`, `check-ignore`, `tag -l`, `branch --list`/`--show-current`, `remote -v`, `config --get`/`--list`) in Standard Sandbox Mode (`BypassSandbox: false`).
  - Run **any other git command that writes to `.git/` or uses the network** (e.g., `add`, `commit`, `push`, `pull`, `fetch`, `checkout`/`switch`, `merge`, `rebase`, `reset`, `stash`, `worktree`, or mutating `branch`/`tag`/`remote`/`config` flags) directly with `BypassSandbox: true` instead of attempting it in the sandbox first — still confirm destructive variants (e.g., `--hard`, `--force`, `clean -f`) with the user before running.
  - Also use `BypassSandbox: true` for explicit git-metadata operations (edits to `info/exclude` or trusted hook installers like `graphify hook install`).
- **When no `BypassSandbox` parameter exists** (unsandboxed CLI/host sessions): run git commands directly rather than assuming `.git/` is read-only — only report a sandbox/permission block if a command actually fails.
- Keep `git add`, `git commit`, and `git push` as separate, prefix-matchable commands run directly from the workspace root — do not chain them with `&&` or `;`, do not prefix with `cd <dir> &&` or `cd <dir>;`, and avoid `git -C <dir>` unless targeting a repo outside the workspace root.
````

### 6.5 `~/.gemini/config/rules/verification.md`

````markdown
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
````

### 6.6 `~/.gemini/config/skills/init-agent-setup/SKILL.md`

````markdown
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
````

### 6.7 `~/.gemini/config/skills/graduate-gotchas/SKILL.md`

````markdown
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
````

### 6.8 `~/.gemini/config/skills/no-comments/SKILL.md`

````markdown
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
````

### 6.9 `~/.gemini/config/skills/review-now/SKILL.md`

````markdown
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
  1. **Map deterministically first (0 LLM tokens):** Enumerate tracked executable/IaC/UI/config files via `git ls-files` (excluding docs, lockfiles, caches, and gitignored/private files), run native coverage (`node --test --experimental-test-coverage`, `pytest --cov`, `go test -cover`, etc.) or test-file mapping, and use `graphify outline` / `graphify callers` (when `graphify-out/graph.json` exists) to pinpoint exact line ranges and hotspots.
  2. **Smart slicing (split monoliths, bundle simple files):** Split dense monolithic code files (`> ~900 lines`) into contiguous, non-overlapping ~600–900-line sub-slices on class/function boundaries — instructing each sub-slice auditor to also read the file's imports, module globals, and enclosing class header/signatures for context while reporting strictly within its assigned range. Bundle simpler declarative/IaC/template/helper files up to ~1,200–1,500 lines per slice, and group all slices into **Risk Groups** (untested state-mutating/cutover/auth/parsers first -> helpers -> IaC/templates -> existing tests, audited for weak/vacuous assertions).
  3. **Fan out read-only auditors & stay quota-safe:** For **2–6 slices**, launch parallel read-only `research` subagents (one per slice) while 1 coordinator verifies findings and writes fixes/tests sequentially (zero merge conflicts). For **7+ slices** (large repos), use `run_workflow` with capped concurrency (**4–6 workers**), persist `scratch/inventory.md` and per-slice `scratch/slice-<id>.md` outputs (skipping existing non-empty slice files so interrupted runs are 100% resumable), execute **one Risk Group per turn**, and offer **tiered models** (confirm with the user before overriding `inherit`, e.g., lighter model like `flash` on lower-risk/declarative slices while keeping high-risk slices, seam audit, and verification on a stronger tier).
  4. **Cross-Slice Seam Audit:** For multi-slice audits, include a dedicated seam check covering boundaries isolated slices can miss (CLI wrapper flags/env <-> core libraries <-> config templates, IaC variable/output names <-> callers, backend APIs <-> UI, and cross-module imports/mixins).
  5. **Two-stage verification & artifact report:** Deduplicate `scratch/` findings by `file:line`, verify **100% of `CRITICAL` and `HIGH` findings** directly against source lines first, verify `MEDIUM`/`LOW` in focused batches (avoiding context overload), and write a living conversation artifact containing a **100% Coverage Ledger** (every file/line range -> Slice # -> audit status, confirming 0 skipped), a **Master Severity-Ranked Findings Table**, and a **Phased Remediation Roadmap** before applying fixes slice by slice.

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
````

### 6.10 `~/.gemini/config/skills/dockerize/SKILL.md`

````markdown
---
name: dockerize
description: Designs, audits, refactors, and verifies production-grade Dockerfiles, .dockerignore files, entrypoints, Compose files, and container CI builds across any stack (.NET, Java, Go, Rust, Node, Python, PHP). Use when containerizing an app, creating, reviewing, optimizing, hardening, or debugging container images and builds.
---

# Container & Dockerfile Best Practices (`/dockerize`)

Apply these when containerizing a project or auditing/refactoring a `Dockerfile`, `.dockerignore`, Compose file, or container CI build. For an audit, report findings by severity before changing files. These are defaults: deviate only with a concise `# why:` constraint comment.

## 1. Inspect Before Writing

1. **Existing container contracts:** Read any existing `Dockerfile`, `.dockerignore`, Compose files, CI workflows, and orchestrator manifests (Swarm/K8s/ECS) first. Preserve stage names (`--target`), CI `ARG` names, entrypoint/CMD override semantics, ports, and persisted-volume UID expectations unless the user approves breaking changes.
2. **Build vs runtime config:** Separate compile-time values (`VITE_*`, `NEXT_PUBLIC_*`, which are baked into the bundle and therefore public) from runtime secrets (`DB_*`, `JWT_*`, API keys).
3. **Toolchain versions:** Read `global.json`, `go.mod`, `rust-toolchain.toml`, `.nvmrc`, `engines`, `requires-python`, `composer.json`. Match them; flag end-of-life versions instead of silently upgrading.
4. **Native/libc dependencies:** Check for `glibc` vs `musl` constraints (Rollup/Tailwind Oxide `-gnu`, Python wheels, JNI, CGo).
5. **Runtime files:** Manifests, generated assets, certs, fonts, timezone/ICU data.
6. **Write paths and ports:** What the app writes at runtime and which port it binds (or whether it is a non-HTTP worker/CLI).
7. **Liveness endpoint:** Lightweight, proves the app booted, does **not** query databases or caches. (Do not invent a fake HTTP endpoint for non-HTTP workers or CLIs.)
8. **Ask only what code can't answer:** If the repo does not reveal target runtime/arch (`linux/amd64` vs `linux/arm64`), multi-role usage (web vs worker/cron), private registry access, or breaking UID/port migration constraints on an existing service, ask 2-4 brief questions before writing instead of guessing.

## 2. Standards

### Secrets
- Never `COPY` or generate `.env`, keys, or tokens into any layer. Deleting them later does not remove them from earlier layers.
- Never pass secrets through `ARG` or `ENV`; they can be read back from image history, config, or provenance.
- Build-time secrets (private registries): `RUN --mount=type=secret` or `--mount=type=ssh`. Runtime secrets: inject from the platform.

### Least Privilege
- Run as a numeric non-root user, default `USER 10001:10001` (avoids host UID collisions). Built-in non-root users are also fine (distroless `65532`, .NET `$APP_UID`). When refactoring an existing service, flag UID/port changes that require volume `chown` or ingress/Compose updates instead of changing them silently.
- Shell-less images cannot run `useradd`; a numeric `USER` works without a passwd entry. Set `HOME` to a writable path if the app needs one.
- Code is read-only to the runtime user: `COPY --chown=root:root --chmod=u=rwX,go=rX` (`--chmod=0755` for executables). *Note:* symbolic `--chmod` requires BuildKit (`dockerfile:1.14+`); fall back to octal (`0755`/`0644` splits or builder-stage `chmod`) if building on older Buildah/Podman/Kaniko.
- Grant writes only to explicit runtime directories, e.g. `install -d -o 10001 -g 10001 -m 0750 /app/tmp`. **Never `777`.**
- Listen on a port >= 1024. Design to run with a read-only root filesystem, all capabilities dropped, and `no-new-privileges`.

### Inputs & Attack Surface
- First line: `# syntax=docker/dockerfile:1` (add `# check=error=true` below it when builds should fail on BuildKit lint findings).
- Pin base images to version + OS release (never `latest` or a bare `-slim`), plus the **multi-arch manifest list** `@sha256:` digest (top-level `Digest:` from `docker buildx imagetools inspect`, not a single-platform manifest), updated via Renovate/Dependabot. Never invent a digest.
- Prefer `COPY --from=<official image>` over downloads. Checksum every HTTP(S) download (`ADD --checksum=sha256:...`). No `curl | bash`.
- Production has no SDKs, compilers, `-dev` headers, `git`, tests, or dev dependencies. Add no package managers; if policy forbids the ones a base ships, remove them or use distroless/chiseled.
- Install OS packages and clean up in one `RUN` (`apt-get update && apt-get install -y --no-install-recommends ... && rm -rf /var/lib/apt/lists/*`, or `apk add --no-cache`).

### Stages, Size & Multi-Arch
- Order: builder stage(s) -> optional `development` -> `production` **last**, so a plain `docker build` produces it.
- **Cross-stage copies must be libc-compatible.** JARs, JS/CSS bundles, and portable .NET DLLs can move between distros. Native binaries, addons in `node_modules`, virtualenvs, and PHP extensions must be built for the runtime's libc (glibc no newer than the runtime's), unless statically linked.
- For cross-arch builds (Go, Rust, JS asset bundling), use `FROM --platform=$BUILDPLATFORM` with `$TARGETOS`/`$TARGETARCH` to avoid slow QEMU emulation, while ensuring native artifacts target `$TARGETPLATFORM`.
- Use `COPY --chown`, not a later `RUN chown -R`, which duplicates files into a new layer.

### Caching
- Copy manifests and lockfiles, install, then copy source. Put slow-changing layers first, in the final stage too.
- Use locked installs so CI fails on drift (`npm ci`, `uv sync --locked`, `cargo build --locked`, `dotnet restore --locked-mode` with a lock file).
- Cache mounts (`RUN --mount=type=cache`) are not part of layers or exported cache. Do not force offline or `--no-restore` in a step that depends on a mount filled by an earlier step.
- On ephemeral CI runners, use `--cache-from`/`--cache-to` (`type=gha` or `registry`, `mode=max`).
- `COPY a/ b/ ./` merges contents. Use one `COPY` per directory, or `COPY --parents`.
- Never compile or bundle assets at startup. Exception: cheap caching that depends on runtime env (Laravel `config:cache`).

### Runtime Reliability
- Use JSON (exec) form for `ENTRYPOINT`/`CMD`, running the real process (`node server.js`, not `npm start`).
- Keep entrypoint scripts in `docker/`: `#!/bin/sh`, `set -eu`, passthrough (`if [ "$#" -gt 0 ]; then exec "$@"; fi`), and `exec` the main process. Force LF (`.gitattributes`: `*.sh text eol=lf`) and `COPY --chmod=0755`.
- Use `--init`/`tini` only if the app spawns children it does not reap.
- In stages with piped `RUN`s: `SHELL ["/bin/bash", "-euo", "pipefail", "-c"]` (`/bin/ash` on Alpine).
- `HEALTHCHECK` in JSON form with `--start-period`, using a tool the image has (slim Python/Node lack `curl`/`wget`; use the runtime). Kubernetes ignores it, so define probes there. Shell-less images need a health binary or platform probes; non-HTTP workers use process/queue checks or platform probes.
- Log to stdout/stderr unless the app requires files.

### Compose & CI Configs
- Mirror hardening in Compose: `read_only: true`, `cap_drop: [ALL]`, `security_opt: [no-new-privileges:true]`, explicit `tmpfs` (e.g. `/tmp`) for runtime write paths, and `init: true` only when needed.
- Bind dev-only published ports to localhost (`127.0.0.1:<port>:<port>`) unless external access is required.
- Never use `privileged: true` or mount `/var/run/docker.sock` without explicit justification; never hardcode secrets in `environment:` (use Compose `secrets:`, gitignored `env_file:`, or platform injection).
- Pair `healthcheck:` with `depends_on: { <svc>: { condition: service_healthy } }` for startup ordering, and configure resource limits where supported.
- In CI, default push/publish targets to **Docker Hub (`<org>/<app>`)** unless the repo or user specifies another registry (e.g. GHCR/ECR); pass explicit `--platform`, `--cache-from`/`--cache-to`, and `--sbom=true --provenance=mode=max` on release builds.

## 3. Stack Quick Reference

Example stable/LTS patterns as of December 2026. **Never assume a tag exists or is still current** — keep the repo's version if supported, and always verify exact tags and multi-arch digests via `docker buildx imagetools inspect`.

| Stack | Builder | Production Runtime | Cache First | Gotchas |
|---|---|---|---|---|
| **.NET** | `mcr.microsoft.com/dotnet/sdk:10.0-noble` | `mcr.microsoft.com/dotnet/aspnet:10.0-noble-chiseled` (`-extra` for ICU/tzdata) or `10.0-alpine` | `*.sln`/`*.slnx`, `*.csproj`, `Directory.*.props`, `global.json`, `nuget.config` -> `dotnet restore` | .NET 8/9 are EOL. On Alpine, RID-specific publish must target `linux-musl-*`; globalization needs `icu-libs` + `DOTNET_SYSTEM_GLOBALIZATION_INVARIANT=false`. |
| **Java / Spring** | `eclipse-temurin:25-jdk-noble` | `eclipse-temurin:25-jre-alpine` or `gcr.io/distroless/java25-debian13:nonroot` | `pom.xml`/`build.gradle*` + wrapper -> resolve deps | Extract layers (`java -Djarmode=tools -jar app.jar extract --layers`); set `-XX:MaxRAMPercentage=75.0` via `JAVA_TOOL_OPTIONS`. |
| **Go** | `golang:1.27-trixie` | `gcr.io/distroless/static-debian13:nonroot` or `scratch` | `go.mod`, `go.sum` -> `go mod download` | `CGO_ENABLED=0`, `-trimpath`; `scratch` needs CA certs and tzdata copied in. |
| **Rust** | `rust:1.101-trixie` | `gcr.io/distroless/cc-debian13:nonroot` | `cargo-chef` recipe layer | Match Debian releases; use a static `musl` target for Alpine/`scratch`. |
| **Node / TS** | `node:26-trixie-slim` | `node:26-trixie-slim` or `gcr.io/distroless/nodejs26-debian13:nonroot` (or Alpine for **both** stages) | `package*.json` -> `npm ci` | Install runtime deps (`npm ci --omit=dev`) on the runtime's libc. Next.js `standalone` also needs `.next/static` and `public`. |
| **Python** | `python:3.14-slim-trixie` + `uv` | Same image; copy `.venv` to the same path | `pyproject.toml`, `uv.lock` -> `uv sync --locked --no-dev --no-install-project` | After copying source: `uv sync --locked --no-dev --no-editable`. Set `UV_PYTHON_DOWNLOADS=0`. Prefer `-slim` over Alpine for binary wheels. |
| **PHP / Laravel** | `dunglas/frankenphp:1-php8.5-trixie` + Composer binary from `composer:2` | `dunglas/frankenphp:1-php8.5-trixie` | `composer.json`, `composer.lock` -> `composer install --no-dev --no-scripts --no-autoloader` | After copying source: `composer dump-autoload --no-dev --optimize`. Non-root: `setcap -r /usr/local/bin/frankenphp`, `SERVER_NAME=:8080`, writable `/data/caddy`, `/config/caddy`, `storage`, `bootstrap/cache`. OPcache `validate_timestamps=0`; liveness `/up`. |

## 4. `.dockerignore` Baseline

Patterns are anchored at the context root, so use `**/` to match at any depth.

```gitignore
# VCS and CI
**/.git
**/.github
**/.gitlab-ci.yml
# Secrets
**/.env
**/.env.*
**/.secrets
**/secrets.*
**/*.key
**/*.pem
**/*.p12
**/*.pfx
**/*.jks
**/.npmrc
**/.pypirc
**/auth.json
**/.aws
**/.ssh
# Container files
**/Dockerfile*
**/docker-compose*
**/compose*.y*ml
# IDE, OS, AI
**/.vscode
**/.idea
**/.agents
**/graphify-out
**/.DS_Store
**/Thumbs.db
```

- **Add per stack, after confirming each is not source:** `**/node_modules`, `**/.next`, `**/dist`, `**/bin`, `**/obj`, `**/target`, `**/build`, `**/.venv`, `**/__pycache__`, `**/vendor`, `**/secrets`. (Symfony keeps real scripts in `bin/`; Go projects may commit `vendor/`; apps may have a `src/secrets/` package.)
- Exclude `**/tests` and `**/*.md` only if no build step reads them (test stages, `readme` in `pyproject.toml`, Rust `include_str!`).
- Re-include public CA certs with `!path/to/ca.pem`. Pass public values from `.env.production` as build args. If versioning reads `.git`, pass the version as a build arg.

## 5. Verification Gate (Required Before Finishing)

Run everything that applies. If a tool is unavailable, list the checks not run; **never report them as passed.**

1. **Lint:** `docker build --check --build-arg "BUILDKIT_DOCKERFILE_CHECK=error=true" .`, `hadolint Dockerfile`, `shellcheck -x docker/*.sh`. Zero findings, or an inline ignore with a `# why:` reason.
2. **Context:** Inspect what `COPY . .` receives (bounded output + secret check; substitute a local cached image if offline):
   ```sh
   docker build --no-cache --progress=plain -f- . <<'EOF'
   FROM busybox
   COPY . /ctx
   RUN echo "files: $(find /ctx -type f | wc -l)" \
    && find /ctx -maxdepth 2 \
    && (find /ctx -type f | grep -iE '(^|/)(\.git/|\.env|.*\.(key|pem|p12|pfx|jks)|id_rsa|\.npmrc|\.pypirc|auth\.json)' | head -n 50 || true)
   EOF
   ```
3. **Build:** `docker build --target production -t <app>:prod .` (and `development` if used).
4. **Image:** Confirm `docker image inspect -f '{{.Config.User}}' <app>:prod` is numeric and non-root. Review `docker history --no-trunc <app>:prod`, then run `trivy image --scanners vuln,secret --image-config-scanners secret,misconfig <app>:prod`. Confirm build tools are absent.
5. **Smoke test** with dummy env and no external DB (use an ephemeral localhost port and always clean up the container):
   ```sh
   cid=$(docker run -d --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:0:<port> <app>:prod)
   docker port "$cid" <port>
   ```
   (Add `--tmpfs`/mounts for other documented write paths.) For HTTP apps, confirm liveness and key static assets return `200`; for non-HTTP workers/CLIs, verify process health or dry-run/`--help`. Stop with `docker stop --time 10 "$cid"`, verify the exit code is not `137` (`0` or `143` without hitting the timeout), then run `docker rm -f "$cid"`.
6. **Size:** Record `docker images <app>:prod`, `docker save <app>:prod | gzip -1 | wc -c`, and `docker history --human <app>:prod`.
7. **Release (CI):** Build with `--sbom=true --provenance=mode=max`; block on fixable high/critical vulnerabilities.
````

### 6.11 `~/.gemini/config/skills/release-versioning/SKILL.md`

````markdown
---
name: release-versioning
description: Standardizes container release versioning, immutable digest promotion, registry least-privilege auth, runtime OCI/APP_VERSION and /health+/ready+/version.json contracts, rollback & expand-and-contract DB rules, and deployment adapters across Docker Swarm, Kubernetes + Argo CD GitOps, and static CDN/edge frontends. Use when defining image version tags, /health or /ready endpoints, /version.json, Swarm/K8s/CDN deploy scripts, or release rollback contracts.
---

# Release Versioning & Delivery Standard (`/release-versioning`)

Apply this skill whenever establishing or updating release version tags,
immutable digest promotion, runtime version/probe exposure, registry auth
boundaries, deploy scripts, or rollback contracts across any backend or
frontend repository.

- For full copy-ready templates (OCI metadata block, Swarm `deploy-<service>.sh`,
  Kustomize overlay contract, static CDN/edge `/version.json` check, and
  rollback commands), read [references/VERSIONING.md](./references/VERSIONING.md).
- Pair cleanly with the sibling skills rather than duplicating their rules:
  - **`/dockerize`** owns Dockerfile authoring/hardening, `.dockerignore`,
    entrypoints, Compose, and local container smoke tests.
  - **`/github-workflow`** owns 3-stage parallel GitHub Actions CI/CD workflows
    (`.github/workflows/*.yml`), security scanners, `.github/dependabot.yml`,
    `.trivyignore`, and `scripts/ci-local.sh`.

## Hard Rules

- **One immutable identifier:** `RELEASE_TAG = v<YYYY.MM.DD>.<run_number>-<short_sha>`
  using the commit date (`TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD`,
  overridable via `RELEASE_TZ` in repo config/workflow for a team's local
  timezone), deployed by exact digest `<image-repo>:<RELEASE_TAG>@sha256:<digest>`.
- **Build once, promote anywhere:** Never bake `BUILD_ENV` or environment-specific
  URLs/secrets into backend images. *(Legacy Swarm Exception only for existing
  diverging-branch repos: `<deploy-branch>-v<YYYY.MM.DD>.<run_number>-<short_sha>`;
  never for new or Kubernetes-bound services.)*
- **Docker Hub default & least privilege:** Default to **Docker Hub
  (`<org>/<app>`)** unless the repo or user explicitly specifies another
  registry (e.g. GHCR/ECR). Parameterize `IMAGE_REPO` in workflow `env:` or
  `vars.IMAGE_REPO` (never derived from `secrets.*`, so GitHub Actions never
  masks downstream outputs). Use a scoped Read/Write Access Token (or OIDC) in
  CI and a separate **Read-only** pull token / `imagePullSecret` on Swarm hosts
  and Kubernetes clusters. Use an SLA-backed registry tier for production.
- **No `latest`, no force-overwrites, no self-hosted prod runners:** Never push
  or deploy `latest`/`*-latest`, never `git tag -f` deployed prod tags, never
  tag before deploy verification passes, and never run self-hosted GitHub
  Actions runners on production hosts.
- **No secrets or real hosts in shared templates:** Keep repo-specific values
  (image repo, `RELEASE_TZ`, hosts, service names, overlays) in that repo's
  `GEMINI.md` / `AGENTS.md` / `CLAUDE.md` or CI secrets.

## Procedure

1. **Inspect the target repo first:** Identify stack (`.NET`, Node/TS, Java,
   Go, Python, PHP/Laravel, or static SPA), branching model (trunk vs. legacy
   per-env branches), timezone preference (`UTC` default or team `RELEASE_TZ`),
   and target delivery adapter (**6A Swarm**, **6B K8s + Argo CD**, or
   **6C Static CDN/Edge**).
2. **Add the release-metadata contract to the final Dockerfile stage** (use
   `/dockerize` for base image pinning, non-root `USER`, read-only FS,
   exec-form `ENTRYPOINT`, and distroless/chiseled hardening):
   - Add `ARG APP_VERSION=unknown`, `ARG GIT_SHA=unknown`, `ARG GIT_REPO=unknown`,
     OCI labels (`org.opencontainers.image.version`, `revision`, `source`), and
     `ENV APP_VERSION=$APP_VERSION`.
   - Confirm graceful shutdown (`SIGTERM` drain >= 30s) and no unnecessary
     `curl`/`wget`/`sh` installed in distroless/chiseled images.
3. **Wire runtime version exposure & dual probes:**
   - **Backends:** Log `APP_VERSION` once at startup (structured JSON to
     `stdout`); expose `GET /health` (fast liveness, zero DB/external calls,
     returns `{"status":"Healthy","version":"<APP_VERSION>"}`) and `GET /ready`
     (readiness checking critical DB/external dependencies).
   - **Static frontends:** Keep relative same-origin `/api/*` paths; inject
     `APP_VERSION` before build and emit `/version.json`.
4. **Align CI/CD pipeline contract** (use **`/github-workflow`** to scaffold
   `.github/workflows/workflow.yml`, `.github/dependabot.yml`, `.trivyignore`,
   and `scripts/ci-local.sh`):
   - Enforce parallel Stage 1 security gates -> single environment-agnostic
     build + Trivy image CVE gate -> push with `sbom: true` &
     `provenance: mode=max` -> immutable `IMAGE_REF` promotion -> post-verify
     annotated Git tag.
5. **Configure the target delivery adapter** (from [references/VERSIONING.md](./references/VERSIONING.md)):
   - **Swarm (6A):** Create `deployer/deploy-<service>.sh` from template with
     `--restart-max-attempts 0`, `--update-failure-action=rollback`, no
     unconditional `--publish-add`, pre-flight service check, strict
     tag/digest/repo validation, and post-deploy check of both
     `UpdateStatus.State` and `@sha256:` digest.
   - **Kubernetes / Argo CD (6B):** Bump `newTag` + `digest` in
     `k8s/apps/overlays/<env>/kustomization.yaml` via PR (zero SSH / port 22).
   - **Static CDN / Edge (6C):** Deploy pure static `dist/` (Alibaba Cloud ESA,
     Cloudflare Pages, S3+CloudFront, etc.), purge cached entrypoints
     (`index.html`, `/version.json`), and verify `GET /version.json` before
     tagging.
6. **Confirm DB rollback safety:** Ensure accompanying schema migrations follow
   expand-and-contract (backward-compatible with at least the `N-1` app
   release).

## Verification

Before finishing any release-metadata or deployer change:
1. Lint any Swarm deploy script with `bash -n <script>` and `shellcheck -S warning <script>`.
2. Verify the deploy script rejects missing args, `latest`/`*-latest`, wrong prefixes, cross-repo refs, and malformed digests, and checks both `UpdateStatus.State` and `@sha256:` digest (via offline mocked test or inspection — report explicitly if not runtime-tested).
3. Confirm `/health` returns `version` without DB calls, `/ready` checks critical dependencies, and static frontends emit `/version.json` with relative `/api/*` paths.
4. Confirm zero plaintext secrets, real private IPs/hosts, `:latest` references, or `BUILD_ENV` backend bakes were introduced.
````

### 6.12 `~/.gemini/config/skills/release-versioning/references/VERSIONING.md`

````markdown
# Release Versioning & Delivery Convention

How a project — backend or frontend, in any language — versions, scans, tags,
and delivers its artifacts across **Docker Swarm**, **Kubernetes + Argo CD
GitOps**, and **static CDN / edge frontends**. Follow this reference when
creating or updating a CI/CD pipeline, release metadata contract, or deploy
script.

Put project-specific values (image repo, timezone `RELEASE_TZ`, branches,
servers, service names, overlay paths) in that repo's `GEMINI.md`, `AGENTS.md`,
`CLAUDE.md`, or CI secrets rather than hardcoding them into shared templates.

Placeholders used below:

| Placeholder | Meaning | Example |
| --- | --- | --- |
| `<image-repo>` | Container image repository (Docker Hub default; override for GHCR/ECR if needed) | `myorg/backend-api` |
| `<env>` | Target environment | `dev`, `staging`, `production` |
| `<service>` | Swarm service or Kubernetes workload name | `backend_api_core` |
| `<deployer-dir>` | Folder on a Swarm server holding deploy scripts | `/home/deploy/deployer` |
| `<gitops-repo>` | Repository holding Kubernetes Kustomize overlays | `myorg/k8s-gitops` |

---

## 1. The version string & immutability

### Primary standard (all new, modernized, and Kubernetes-bound services)

Build **once** from a commit, produce one **environment-agnostic** immutable
artifact, and promote that exact digest across environments (`dev` -> `staging`
-> `production`):

```text
RELEASE_TAG = v<YYYY.MM.DD>.<run_number>-<short_sha>
IMAGE_REF   = <image-repo>:<RELEASE_TAG>@sha256:<digest>

example tag = v2026.12.29.45-a1b2c3d
example ref = myorg/backend-api:v2026.12.29.45-a1b2c3d@sha256:9f86d081...
```

| Part | Source | Why |
| --- | --- | --- |
| `YYYY.MM.DD` | Commit date (`TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD`) | Human-readable and deterministic — re-running a failed workflow after midnight produces the exact same date. Defaults to `UTC`; set `RELEASE_TZ` (e.g. `Asia/Jakarta`) in workflow `env:` if your team standardizes on a local timezone. |
| `<run_number>` | `${{ github.run_number }}` | Monotonic per workflow, zero external state to store. |
| `<short_sha>` | `git rev-parse --short=7 HEAD` | Ties any running container directly to its exact Git commit without looking up tags. |
| `@sha256:<digest>` | Output digest from `docker/build-push-action` | Guarantees staging and production run byte-for-byte identical layers. |

- Never bake `BUILD_ENV` or environment-specific URLs/secrets into backend
  images. Supply runtime config via Swarm env/secrets, Kubernetes
  ConfigMaps/Secrets, or a secrets manager.
- Never force-overwrite (`git tag -f` / `git push -f`) a deployed production
  tag.
- Do **not** run CI semver bumps (`npm version patch`, `mvn versions:set`, etc.)
  that commit back to the branch during release builds.

### Legacy Swarm exception (deprecated for new / Kubernetes services)

Only for **existing legacy Swarm repos** that still maintain diverging per-env
branches or build-time environment configs:

```text
RELEASE_TAG = <deploy-branch>-v<YYYY.MM.DD>.<run_number>-<short_sha>
example     = myapp-staging-v2026.12.29.45-a1b2c3d
```

Set `TAG_PREFIX='<deploy-branch>-v'` in the Swarm deploy script. Never use this
mode for new services or anything migrating to Kubernetes.

---

## 2. One identifier everywhere & container registry

`RELEASE_TAG` (paired with its `@sha256:<digest>`) is the **only** release
identifier. Never invent a second version string.

| Place | Value |
| --- | --- |
| Container image | `<image-repo>:<RELEASE_TAG>` (deployed by `<image-repo>:<RELEASE_TAG>@sha256:<digest>`) |
| Git tag on GitHub | `<RELEASE_TAG>` (annotated, pushed **after** first verified deploy) and/or `deployed/<env>/<RELEASE_TAG>` |
| Image metadata | `ENV APP_VERSION` + OCI labels (`version`, `revision`, `source`) |
| Running app | Logged once at startup (JSON to `stdout`); included in `GET /health` |
| GitHub UI | Job `environment:` (Deployments page) + Step Summary |
| Kubernetes GitOps | `images:` entry (`newTag` + `digest`) in `k8s/apps/overlays/<env>/kustomization.yaml` |

### Container registry & least-privilege auth

- **Default to Docker Hub (`<org>/<app>`):** Use Docker Hub by default unless
  the repo or user explicitly specifies another registry. Keep `IMAGE_REPO`
  parameterized in workflow `env:` / `vars.IMAGE_REPO` so overriding to GHCR,
  AWS ECR, GAR, or ACR Enterprise is a two-line change (`IMAGE_REPO` + login
  step).
- **Least privilege:**
  - CI secrets (`REGISTRY_USER`, `REGISTRY_PASS`, or OIDC federation) use a
    scoped **Read/Write** credential (never an account password).
  - Swarm servers (`docker login`) and Kubernetes `imagePullSecret`s use a
    separate **Read-only** pull token (e.g. Docker Hub Read-only Access Token
    or GitHub fine-grained `read:packages`).
- Use an SLA-backed registry tier in production (avoid free/personal tiers
  without pull limits or availability SLAs).

---

## 3. CI pipeline contract (delegated to `/github-workflow`)

Use **`/github-workflow`** (`skills/github-workflow/references/WORKFLOW.md`) to
scaffold `.github/workflows/workflow.yml`, `.github/dependabot.yml`,
`.trivyignore`, and `scripts/ci-local.sh`. Every pipeline must uphold this
release contract:

1. **Stage 1 (parallel fail-fast gates):** Secret scan (full history), IaC/Dockerfile
   config scan, SAST, stack transitive dependency audit, and optional unit tests.
2. **Stage 2 (build once, scan, push immutable digest):** Fail-fast registry
   login (`github.event_name != 'pull_request'`), generate deterministic
   `RELEASE_TAG` from commit date, local build (`load: true`, `push: false`, no
   `BUILD_ENV`), Trivy image CVE gate (`HIGH,CRITICAL`, `exit-code: "1"`), push
   with `sbom: true` + `provenance: mode=max`, and export non-secret
   `IMAGE_REF=<image-repo>:<RELEASE_TAG>@sha256:<digest>` (`IMAGE_REPO` must
   never derive from `secrets.*`).
3. **Stage 3 (promote & tag after verification):** Per-environment
   `concurrency: { cancel-in-progress: false }`, deploy exact `IMAGE_REF` via
   Adapter **6A** (Swarm), **6B** (Kubernetes/Argo CD), or **6C** (Static
   CDN/Edge), create and push the annotated Git tag **only after** deploy
   verification passes, and pass all dynamic values via `env:` / `envs:` (never
   raw `${{ ... }}` inside shell scripts).

---

## 4. Dockerfile release-metadata contract

Use `/dockerize` to author and harden the Dockerfile itself (pinned base
images, multi-stage layout, non-root `USER`, read-only root FS, exec-form
`ENTRYPOINT`, no `curl`/`wget`/`sh` in distroless/chiseled images, and local
verification).

Add this release-metadata block to the **final** stage (`ARG`s do not carry
across multi-stage builds):

```dockerfile
ARG APP_VERSION=unknown
ARG GIT_SHA=unknown
ARG GIT_REPO=unknown

LABEL org.opencontainers.image.version=$APP_VERSION \
      org.opencontainers.image.revision=$GIT_SHA \
      org.opencontainers.image.source=$GIT_REPO

ENV APP_VERSION=$APP_VERSION
```

Ensure graceful shutdown handling (`SIGTERM` received directly by PID 1 via
exec-form `ENTRYPOINT`, with drain timeout >= 30s).

---

## 5. App version exposure & health endpoints

### Backends: runtime `APP_VERSION` + dual probes

Read `APP_VERSION` at runtime, log it once at startup (structured JSON to
`stdout`), and expose **two** lightweight endpoints:

| Endpoint | Purpose | Behavior |
| --- | --- | --- |
| `GET /health` | **Liveness** (Swarm / K8s `livenessProbe`) | Fast, zero DB/external calls; returns `200 OK` `{ "status": "Healthy", "version": "<APP_VERSION>" }`. |
| `GET /ready` | **Readiness** (K8s `readinessProbe` / load balancer) | Checks critical dependencies (e.g., primary DB connectivity). Never wire DB checks into liveness, or a brief DB blip kills every pod. |

| Stack | Read `APP_VERSION` with |
| --- | --- |
| .NET / ASP.NET Core | `configuration["APP_VERSION"] ?? "unknown"` *(or `Environment.GetEnvironmentVariable("APP_VERSION")`)* |
| Node.js | `process.env.APP_VERSION ?? 'unknown'` |
| Java / Spring Boot | `@Value("${APP_VERSION:unknown}") String version;` |
| Go | `os.Getenv("APP_VERSION")` |
| Python | `os.environ.get("APP_VERSION", "unknown")` |
| PHP / Laravel | `config('app.version')` mapped to `env('APP_VERSION', 'unknown')` |

### Static frontends (SPA)

- Use **relative same-origin API paths** (`/api/*`) so a single static `dist/`
  build works across environments without baking environment URLs into JS.
- Before building, write `APP_VERSION` into app metadata and emit a static
  `/version.json` file (`{ "version": "<RELEASE_TAG>", "revision": "<GIT_SHA>" }`)
  so deployments and CDN cache purges can be verified with one HTTP request.
- For local dev builds, fall back to `package.json` version.

---

## 6. Delivery adapters

### 6A. Docker Swarm

Keep one script per service at `<deployer-dir>/deploy-<service>.sh` (tracked
template at `deployer/deploy-<service>.sh`; each server keeps a copy with its
`CONFIG` block set).

The script must:
1. Require `<tag>` or `<image-repo>:<tag>@sha256:<digest>` as `$1` — never
   default to `latest` and reject invalid tags, malformed digests, or
   cross-repo references.
2. Fail fast if `$SERVICE_NAME` does not exist on the host.
3. Pull the exact image, resolve/pin its `@sha256:` digest, and run
   `docker service update` with `--restart-max-attempts 0` (so transient infra
   hiccups self-heal instead of leaving a service stuck at `0/1`) and
   `--update-failure-action=rollback`.
4. Leave ports, mounts, networks, and secrets in the Swarm stack file (do not
   hardcode `--publish-add` in the image deploy script).
5. Verify **both** `UpdateStatus.State` (`completed`) and that the service spec
   now runs the exact `@sha256:<digest>`, exiting non-zero on rollback or pause
   so CI fails and **no Git tag is pushed**.

Template:

```bash
#!/usr/bin/env bash
# Usage: deploy-<service>.sh <image-tag[@sha256:digest]>
set -euo pipefail

# ---------------------------------------------------------------- CONFIG ----
IMAGE_REPO='<image-repo>'        # e.g. myorg/backend-api
SERVICE_NAME='<service>'         # Swarm service name
TAG_PREFIX='v'                   # 'v' for standard; '<deploy-branch>-v' for legacy Swarm only
UPDATE_ORDER='start-first'       # use 'stop-first' if the service binds a host-mode port
HEALTH_CMD=''                    # optional; leave empty for distroless/chiseled images
# ----------------------------------------------------------------------------

current_image() {
  docker service inspect "$SERVICE_NAME" \
    --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'
}

TAG_OR_REF="${1:-}"
if [[ -z "$TAG_OR_REF" ]]; then
  echo "Usage: $0 <image-tag[@sha256:digest]>   (e.g. ${TAG_PREFIX}2026.12.29.45-a1b2c3d)" >&2
  if docker service inspect "$SERVICE_NAME" >/dev/null 2>&1; then
    echo "Currently deployed: $(current_image)" >&2
  fi
  exit 1
fi

if ! docker service inspect "$SERVICE_NAME" >/dev/null 2>&1; then
  echo "ERROR: Swarm service '$SERVICE_NAME' does not exist on this host." >&2
  exit 1
fi

ARG_NORM="${TAG_OR_REF#"$IMAGE_REPO:"}"
TAG_PART="${ARG_NORM%%@*}"
DIGEST_PART=""
if [[ "$ARG_NORM" == *"@"* ]]; then
  DIGEST_PART="${ARG_NORM#*@}"
  if [[ ! "$DIGEST_PART" =~ ^sha256:[0-9a-f]{64}$ ]]; then
    echo "Refusing to deploy '$TAG_OR_REF': invalid digest '$DIGEST_PART'." >&2
    exit 1
  fi
fi

if [[ ! "$TAG_PART" =~ ^[A-Za-z0-9_.-]+$ ]] \
  || [[ "$TAG_PART" == "latest" || "$TAG_PART" == *"-latest" || "$TAG_PART" != "$TAG_PREFIX"* ]]; then
  echo "Refusing to deploy '$TAG_OR_REF': tag '$TAG_PART' must start with '$TAG_PREFIX' and never be 'latest'." >&2
  exit 1
fi

PULL_REF="${IMAGE_REPO}:${TAG_PART}"
if [[ -n "$DIGEST_PART" ]]; then
  PULL_REF="${PULL_REF}@${DIGEST_PART}"
fi

echo "Service : $SERVICE_NAME"
echo "Current : $(current_image)"
echo "Target  : $PULL_REF"

docker pull "$PULL_REF"

if [[ -n "$DIGEST_PART" ]]; then
  TARGET_DIGEST="$DIGEST_PART"
else
  TARGET_DIGEST="$(docker image inspect "$PULL_REF" --format '{{range .RepoDigests}}{{println .}}{{end}}' \
    | awk -F'@' 'NF==2 && $2 ~ /^sha256:[0-9a-f]{64}$/ {print $2; exit}')"
  if [[ -z "$TARGET_DIGEST" ]]; then
    echo "ERROR: could not resolve @sha256 digest for '$PULL_REF'." >&2
    exit 1
  fi
fi
TARGET_REF="${IMAGE_REPO}:${TAG_PART}@${TARGET_DIGEST}"

UPDATE_ARGS=(
  --with-registry-auth=true
  --image="$TARGET_REF"
  --update-order="$UPDATE_ORDER"
  --update-failure-action=rollback
  --update-delay 5s
  --rollback-order=stop-first
  --restart-condition=any
  --restart-delay 5s
  --restart-max-attempts 0
  --restart-window 120s
)
if [[ -n "$HEALTH_CMD" ]]; then
  UPDATE_ARGS+=(
    --health-cmd="$HEALTH_CMD"
    --health-interval 10s
    --health-retries 3
    --health-start-period 60s
    --health-timeout 5s
  )
fi

docker service update "${UPDATE_ARGS[@]}" "$SERVICE_NAME"

UPDATE_STATE="$(docker service inspect "$SERVICE_NAME" --format '{{if .UpdateStatus}}{{.UpdateStatus.State}}{{end}}')"
DEPLOYED="$(current_image)"
if [[ "$UPDATE_STATE" != "completed" && -n "$UPDATE_STATE" ]] || [[ "$DEPLOYED" != *"@${TARGET_DIGEST}" ]]; then
  echo "Deploy FAILED: state='${UPDATE_STATE:-none}', image='$DEPLOYED', expected '*@${TARGET_DIGEST}'." >&2
  exit 1
fi

echo "Deployed $DEPLOYED"
```

Swarm operational note:
- **Disk hygiene:** Unique tags accumulate on Swarm hosts. Schedule periodic
  `docker image prune -a --filter "until=168h" -f` (never `--volumes`, and keep
  recent images for fast rollback).

### 6B. Kubernetes + Argo CD GitOps

Private Kubernetes nodes should require **zero inbound port 22** (no SSH from
GitHub Actions). Instead of SSH push:

1. CI updates `k8s/apps/overlays/<env>/kustomization.yaml` in `<gitops-repo>`:
   ```yaml
   images:
     - name: <image-repo>
       newTag: v2026.12.29.45-a1b2c3d
       digest: sha256:9f86d081...
   ```
2. For `dev`, CI may commit directly; for `staging` and `production`, CI opens a
   **Pull Request** (branch protection + reviewer approval as the change gate).
3. **Argo CD** reconciles the approved manifest, rolls out pods using
   `readinessProbe` (`GET /ready`) + `livenessProbe` (`GET /health`) +
   `PodDisruptionBudget`, and pulls private images via a read-only
   `imagePullSecret` (synced from your secrets manager / SOPS).

### 6C. Static frontend on CDN / Edge (ESA, Cloudflare Pages, S3+CloudFront, etc.)

1. Build pure static `dist/` once (with relative `/api/*` paths and
   `/version.json`).
2. Upload/deploy `dist/` to your CDN/edge platform (e.g. Alibaba Cloud ESA /
   OSS origin, Cloudflare Pages, or S3+CloudFront) and purge cached entrypoints
   (`index.html`, `/version.json`).
3. Verify `curl -fsS https://<site>/version.json` reports the expected
   `RELEASE_TAG` before tagging the commit.

---

## 7. Operating, rollback & schema compatibility

```bash
# --- Docker Swarm ---
# What's running?
docker service inspect <service> --format '{{.Spec.TaskTemplate.ContainerSpec.Image}}'

# Inspect commit / OCI labels
docker image inspect <image-repo>:<tag> --format '{{json .Config.Labels}}'

# Roll back = deploy an older tag/digest
<deployer-dir>/deploy-<service>.sh v<older-version>

# --- Kubernetes / Argo CD ---
# What's running?
kubectl -n <namespace> get deploy <service> -o jsonpath='{.spec.template.spec.containers[0].image}{"\n"}'

# Roll back = revert the GitOps commit/PR in <gitops-repo> (Argo CD syncs automatically)

# --- Git ---
git fetch --tags && git tag -l 'v*' --sort=-creatordate | head
```

**Database schema rule (expand-and-contract):** Every DB migration must remain
backward-compatible with at least the previous (`N-1`) application release
(add new columns/tables before switching code; drop old columns only in a later
release) so image rollback never breaks against a migrated schema.

---

## 8. Don'ts

- Don't push, deploy, or reference `latest` / `*-latest` tags.
- Don't bake `BUILD_ENV` or environment-specific secrets/URLs into backend
  images.
- Don't invent another version format, prefix, or separator per project.
- Don't run self-hosted GitHub Actions runners on production servers.
- Don't use non-SLA/free-tier personal registries in production.
- Don't set `--restart-max-attempts > 0` in Swarm deploy scripts (causes stuck
  `0/1` services).
- Don't force-overwrite (`git tag -f`) deployed production Git tags or tag
  before deploy verification passes.
- Don't interpolate `${{ ... }}` directly inside shell `run:` / `script:` blocks
  (pass via `env:` / `envs:`).
- Don't let a deploy script run without an explicit tag/digest.
- Don't put secrets, internal hostnames, or real IPs in this file; keep them in
  each repo's `GEMINI.md` / `AGENTS.md` / `CLAUDE.md` or CI secrets.
````

### 6.13 `~/.gemini/config/skills/github-workflow/SKILL.md`

````markdown
---
name: github-workflow
description: Designs, scaffolds, audits, and refactors security-first 3-stage GitHub Actions CI/CD pipelines (.github/workflows/*.yml), Dependabot configs (.github/dependabot.yml), time-bounded .trivyignore files, and local CI parity scripts (scripts/ci-local.sh) across Docker Swarm, Kubernetes + Argo CD GitOps, and static CDN/edge SPAs. Use when creating, parallelizing, hardening, or migrating GitHub Actions build/scan/deploy workflows, adding Dependabot, or setting up local pre-push security checks.
---

# Security-First 3-Stage GitHub Actions CI/CD (`/github-workflow`)

Apply this skill whenever creating, auditing, parallelizing, or migrating a
GitHub Actions CI/CD workflow (`.github/workflows/workflow.yml`), Dependabot
configuration (`.github/dependabot.yml`), `.trivyignore`, or local pre-push
parity script (`scripts/ci-local.sh`).

- For full copy-ready templates (3-stage `.github/workflows/workflow.yml`,
  Adapters 3A/3B/3C, `.github/dependabot.yml`, `.trivyignore`, and
  `scripts/ci-local.sh`), read [references/WORKFLOW.md](./references/WORKFLOW.md).
- Pair cleanly with the sibling skills rather than duplicating their rules:
  - **`/dockerize`** owns Dockerfile authoring/hardening, `.dockerignore`,
    entrypoints, Compose, and local container smoke tests.
  - **`/release-versioning`** owns release tag/digest identity, OCI/`APP_VERSION`
    metadata, `/health` + `/ready` + `/version.json`, Swarm `deploy-<service>.sh`,
    and rollback / expand-and-contract DB migration contracts.

## Pipeline Architecture (3 Stages — Build Once, Promote Digest)

1. **Stage 1 (Parallel Security & Quality Gates — fail fast before any build):**
   - `scan-secrets-iac`: TruffleHog full history + Trivy IaC/Dockerfile `config` scan.
   - `scan-sast`: Opengrep language security ruleset.
   - `scan-deps`: Stack transitive dependency vulnerability audit.
   - `test` *(optional)*: Stack unit tests if a test suite exists.
2. **Stage 2 (`build-and-push` — build once, scan image, push immutable digest):**
   - Fail-fast registry login **first** (`if: github.event_name != 'pull_request'`).
   - Deterministic tag `v<YYYY.MM.DD>.<run_number>-<short_sha>` from commit date.
   - Local Buildx build (`load: true`, `push: false`, GHA cache, **no `BUILD_ENV`**).
   - Trivy container image CVE gate (`HIGH,CRITICAL`, `ignore-unfixed: true`, `exit-code: "1"`).
   - Push via Buildx (`push: true`, `sbom: true`, `provenance: mode=max`) -> export
     non-secret `release_tag`, `image_ref` (`<repo>:<tag>@sha256:<digest>`), and `image_digest`.
3. **Stage 3 (Independent Delivery Adapters + Post-Verify Git Tag):**
   - **3A (Docker Swarm SSH):** SHA-pinned `appleboy/ssh-action` (`fingerprint` + `script_stop: true`) calling `<deployer-dir>/deploy-<service>.sh "$IMAGE_REF"`.
   - **3B (Kubernetes + Argo CD GitOps, zero port 22):** update `k8s/apps/overlays/<env>/kustomization.yaml` (direct commit on `dev`, PR on `staging`/`production`).
   - **3C (Static CDN / Edge SPA):** replace Stage 2 Docker build with static `dist/` + `/version.json` build; upload, purge entrypoints, verify `GET /version.json`.
   - Push annotated Git tag **only after** deploy verification passes; write `$GITHUB_STEP_SUMMARY`.

## Hard Rules

1. **Least-privilege permissions & cloud-hosted runners:** Top-level
   `permissions: { contents: read }`. Grant `contents: write` only on the job
   that pushes tags or commits to the same repo. Never use self-hosted GitHub
   Actions runners on production hosts (`ubuntu-latest` only).
2. **Default to Docker Hub & avoid cross-job secret masking:** Default to
   **Docker Hub (`<org>/<app>`)** unless the repo or user explicitly specifies
   another registry (e.g. GHCR/ECR). Store `IMAGE_REPO` in plain workflow `env:`
   or a Repository/Org Variable (`vars.IMAGE_REPO`), **never** derived from
   `secrets.*` — GitHub Actions blanks any job output containing a secret value.
   *(Note: top-level workflow `env:` resolves repo/org `vars.*`, not
   Environment-scoped `vars.*`.)*
3. **No shell injection & pinned supply chain:** Never interpolate `${{ ... }}`
   directly inside `run:` or `script:` blocks — always pass via `env:` / `envs:`.
   Pin third-party Actions to full 40-char commit SHAs with `# vX.Y.Z` comments
   (never `@main`; Dependabot updates SHA pins automatically). Pin Opengrep
   binary version + SHA-256 and pin `opengrep-rules` to a commit SHA in prod.
4. **Immutability & PR safety:** Never bake `BUILD_ENV` into backend images,
   never push/deploy `:latest` or `*-latest`, never `git tag -f` / `git push -f`
   deployed prod tags, and guard login/push/deploy jobs with
   `github.event_name != 'pull_request'`.
5. **Safe concurrency & zero-SSH K8s:** Per-environment
   `concurrency: { group: deploy-<env>, cancel-in-progress: false }` +
   `environment: <env>` (with required reviewers on `production`). Kubernetes
   deploys use GitOps PRs only (zero inbound port 22).

## Stack Parameterization Matrix (Stage 1)

| Stack | Opengrep Ruleset (`opengrep-rules/`) | `scan-deps` (Transitive Audit) | Optional `test` Gate | Dependabot Ecosystem |
| --- | --- | --- | --- | --- |
| **.NET (C#)** | `csharp/lang/security` | `dotnet restore` + `dotnet list <sln-or-csproj> package --vulnerable --include-transitive` (fail if empty or `High\|Critical`) | `dotnet test --no-restore --configuration Release` | `nuget` |
| **Node / TS / SPA** | `javascript/lang/security`, `typescript/lang/security` | `npm ci` + `npm audit --audit-level=high` *(or `pnpm audit`)* | `npm test` (headless) | `npm` |
| **Python** | `python/lang/security` | `pip-audit` *(or `uv`)* | `pytest` | `pip` |
| **Go** | `go/lang/security` | `govulncheck ./...` | `go test ./...` | `gomod` |
| **Rust** | `rust/lang/security` | `cargo audit` | `cargo test` | `cargo` |
| **Java** | `java/lang/security` | `trivy fs --scanners vuln --severity HIGH,CRITICAL --exit-code 1 .` | `mvn test` / `./gradlew test` | `maven` / `gradle` |
| **PHP / Laravel** | `php/lang/security` | `composer audit --abandoned=report` (fail on high/critical) | `php artisan test` | `composer` |

## Hard-Won Gotchas

- **Opengrep Linux binary name:** Use `opengrep_linux_x86` (not `opengrep_manylinux_x86`, which 404s).
- **TruffleHog full history:** Use `fetch-depth: 0`, `--results=verified,unknown` (catches internal/custom keys), and `base: ${{ github.event_name == 'pull_request' && github.event.pull_request.base.sha || '' }}`.
- **`.NET` audit exit `0` trap:** `dotnet list ... --vulnerable --include-transitive` exits `0` even with CVEs — capture output, fail on empty output or zero `.sln`/`.slnx`/`.csproj` targets, and fail on `High|Critical`.
- **`.trivyignore` safety:** Only pass `trivyignores: .trivyignore` when the file exists (keep a header-only `.trivyignore` or omit the option). Every ignored CVE must have a reason comment and expiry (`CVE-YYYY-NNNNN exp:YYYY-MM-DD`) and only cover unpatchable base OS libs (never app-layer CVEs).
- **Exclude non-app folders:** Skip `graphify-out`, `ansible`, `scripts`, `deployer`, `docs`, `work` in Trivy `config` (`skip-dirs`) and Opengrep (`--exclude`).
- **Adapter 3B (`kustomize`):** Do not assume `kustomize` is pre-installed on `ubuntu-latest` — install a pinned `kustomize` release or update `kustomization.yaml` via pre-installed `yq`.
- **Dependabot LTS pinning:** Group `github-actions` updates into one weekly PR and add `ignore` (`version-update:semver-major`) for LTS runtimes/base images.

## Procedure

1. **Inspect the target repo first:** Detect stack, existing `.github/workflows/*`, test suite, branching model, target delivery adapter (**3A Swarm**, **3B K8s + Argo CD**, or **3C Static CDN/Edge**), and timezone preference (`UTC` default or `vars.RELEASE_TZ`).
2. **Scaffold/update `.github/workflows/workflow.yml`** from [references/WORKFLOW.md](./references/WORKFLOW.md) using the matching Stage 1 stack cells and Stage 3 adapter(s).
3. **Scaffold companion files** (only if missing or requested; never silently overwrite):
   - `.github/dependabot.yml` (grouped Actions + stack ecosystem + Docker with LTS major ignores).
   - `.trivyignore` (header-only template with expiry rule).
   - `scripts/ci-local.sh` (local pre-push parity: Hadolint, TruffleHog, pinned Opengrep, transitive dep audit, Trivy `config` + `image`, cleanup trap; ensure `scripts/scan_output.txt` is gitignored).
   - Target delivery adapter files per `/release-versioning`.

## Verification

Before finishing any workflow or companion-file change:
1. **YAML syntax:** Parse `.github/workflows/*.yml` and `.github/dependabot.yml` (`python3 -c 'import yaml, sys; yaml.safe_load(open(sys.argv[1]))' <file>`; also run `actionlint` if installed).
2. **Permissions & PR safety:** Confirm top-level `contents: read`, `contents: write` only on tag/PR jobs, and `github.event_name != 'pull_request'` on login/push/deploy.
3. **Zero masking / injection / mutability bugs:** Confirm no job `outputs:` derives from `secrets.*`, zero raw `${{ ... }}` inside `run:`/`script:`, zero `:latest` or `BUILD_ENV` bakes, zero `git tag -f`, and `@sha256:` digest validation before deploy.
4. **Supply-chain pins:** Confirm third-party Actions are SHA-pinned (or clearly marked for pinning before prod) and Opengrep binary + rules are pinned.
5. **Script lint:** Run `bash -n` and `shellcheck -S warning` on `scripts/ci-local.sh` and any deploy script.
````

### 6.14 `~/.gemini/config/skills/github-workflow/references/WORKFLOW.md`

````markdown
# Security-First 3-Stage GitHub Actions Reference

Copy-ready templates for `.github/workflows/workflow.yml`,
`.github/dependabot.yml`, `.trivyignore`, and `scripts/ci-local.sh`.

- Pair with `/dockerize` for Dockerfile, `.dockerignore`, and Compose hardening.
- Pair with `/release-versioning` for OCI/`APP_VERSION` metadata, `/health` +
  `/ready` + `/version.json`, Swarm `deploy-<service>.sh`, and rollback rules.

---

## 1. Required GitHub Secrets & Repository Variables

### Secrets (least-privilege only)

| Secret | Scope | Purpose |
| --- | --- | --- |
| `REGISTRY_USER` | Repo | Docker Hub username/org by default (only omit if explicitly overriding to GHCR `github.actor`) |
| `REGISTRY_PASS` | Repo | Scoped **Read/Write** Docker Hub Access Token by default (never account password; only omit if explicitly overriding to GHCR `GITHUB_TOKEN`) |
| `SWARM_SSH_HOST`, `SWARM_SSH_USER`, `SWARM_SSH_KEY`, `SWARM_SSH_FINGERPRINT` *(+ optional `SWARM_SSH_PORT`)* | Environment (`dev`/`staging`/`production`) | **Adapter 3A (Swarm) only** — dedicated deploy key + verified host key fingerprint |
| `GITOPS_TOKEN` *(or GitHub App `APP_ID` + `APP_PRIVATE_KEY`)* | Repo / Env | **Adapter 3B (K8s + Argo CD) only** — scoped `contents: write` + `pull_requests: write` on `<gitops-repo>` |
| `EDGE_DEPLOY_TOKEN` *(or OIDC / scoped cloud key)* | Environment | **Adapter 3C (Static CDN/Edge) only** — scoped upload & cache-purge credential |

### Variables (non-secret — prevents GitHub cross-job secret masking!)

| Variable | Example | Purpose |
| --- | --- | --- |
| `IMAGE_REPO` | `myorg/backend-api` *(Docker Hub default)* | Repo/Org variable (not Environment-scoped if referenced in top-level `env:`) |
| `RELEASE_TZ` | `UTC` *(or team TZ, e.g. `Asia/Jakarta`)* | Timezone for commit-date portion of `RELEASE_TAG` |
| `DEPLOYER_DIR` | `/home/deploy/deployer` | **Adapter 3A only** — remote Swarm deploy script folder |
| `GITOPS_REPO` | `myorg/k8s-gitops` | **Adapter 3B only** — Argo CD manifest repository |

---

## 2. 3-Stage Workflow Template (`.github/workflows/workflow.yml`)

Example shown for a `.NET 10` backend (swap Stage 1 cells using the Stack
Parameterization Matrix in `SKILL.md` for Node/TS, Python, Go, Rust, Java, or
PHP). Before using in production:

1. Replace placeholder action version tags with full 40-char commit SHAs
   (keeping the `# vX.Y.Z` trailing comment so Dependabot updates them).
2. Pin `OPENGREP_VERSION`, `OPENGREP_SHA256`, and `OPENGREP_RULES_SHA`.
3. Set `vars.IMAGE_REPO` (Repo/Org variable) and required Secrets.

```yaml
name: Build & Deploy

on:
  push:
    branches: ["main"]
  # Uncomment when team uses PRs (login, push, and deploy jobs are already PR-safe):
  # pull_request:
  #   branches: ["main"]
  workflow_dispatch:

permissions:
  contents: read

env:
  # Repo/Org variables only in top-level env (never derive IMAGE_REPO from secrets.*).
  IMAGE_REPO: ${{ vars.IMAGE_REPO || 'myorg/backend-service' }}
  RELEASE_TZ: ${{ vars.RELEASE_TZ || 'UTC' }}
  OPENGREP_VERSION: v1.2.1
  OPENGREP_SHA256: "<sha256-of-opengrep_linux_x86>"
  OPENGREP_RULES_SHA: "<40-char-opengrep-rules-commit-sha>"
  DOTNET_VERSION: "10.0.x"

jobs:
  # ==================== Stage 1: Parallel Security & Quality Gates ====================
  scan-secrets-iac:
    name: Scan Secrets & IaC (TruffleHog + Trivy)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository (full history for TruffleHog)
        uses: actions/checkout@v7 # pin to 40-char SHA in prod
        with:
          fetch-depth: 0

      - name: Secret scan (TruffleHog)
        uses: trufflesecurity/trufflehog@v3 # MUST pin to 40-char SHA in prod (never @main)
        with:
          path: ./
          base: ${{ github.event_name == 'pull_request' && github.event.pull_request.base.sha || '' }}
          head: HEAD
          extra_args: --results=verified,unknown

      - name: IaC & Dockerfile config scan (Trivy)
        uses: aquasecurity/trivy-action@v0.36.0 # pin to 40-char SHA in prod
        with:
          scan-type: config
          scan-ref: .
          skip-dirs: graphify-out,ansible,scripts,deployer,docs,work
          severity: HIGH,CRITICAL
          exit-code: "1"

  scan-sast:
    name: Scan SAST (Opengrep)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: SAST scan (Opengrep)
        run: |
          set -euo pipefail
          curl -fsSL -o /tmp/opengrep \
            "https://github.com/opengrep/opengrep/releases/download/${OPENGREP_VERSION}/opengrep_linux_x86"
          if [[ "$OPENGREP_SHA256" != "<"* ]]; then
            printf '%s  /tmp/opengrep\n' "$OPENGREP_SHA256" | sha256sum -c -
          fi
          chmod +x /tmp/opengrep
          git init -q /tmp/opengrep-rules
          git -C /tmp/opengrep-rules remote add origin https://github.com/opengrep/opengrep-rules.git
          if [[ "$OPENGREP_RULES_SHA" != "<"* ]]; then
            git -C /tmp/opengrep-rules fetch --depth 1 origin "$OPENGREP_RULES_SHA"
            git -C /tmp/opengrep-rules checkout -q FETCH_HEAD
          else
            git -C /tmp/opengrep-rules fetch --depth 1 origin main
            git -C /tmp/opengrep-rules checkout -q FETCH_HEAD
          fi
          /tmp/opengrep scan \
            --config /tmp/opengrep-rules/csharp/lang/security \
            --exclude "graphify-out" \
            --exclude "ansible" \
            --exclude "scripts" \
            --exclude "deployer" \
            --exclude "docs" \
            --exclude "work" \
            --severity ERROR \
            --error \
            .

  scan-deps:
    name: Audit Dependencies (Transitive CVEs)
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: Setup .NET
        uses: actions/setup-dotnet@v6 # pin to 40-char SHA in prod
        with:
          dotnet-version: ${{ env.DOTNET_VERSION }}

      - name: Restore & transitive vulnerability audit
        run: |
          set -euo pipefail
          shopt -s nullglob
          TARGETS=( *.sln *.slnx )
          if [ "${#TARGETS[@]}" -eq 0 ]; then
            TARGETS=( *.csproj )
          fi
          if [ "${#TARGETS[@]}" -eq 0 ]; then
            echo "::error::No .sln, .slnx, or .csproj file found at repository root."
            exit 1
          fi
          for TARGET in "${TARGETS[@]}"; do
            echo "=== Auditing ${TARGET} ==="
            dotnet restore "$TARGET"
            OUT="$(dotnet list "$TARGET" package --vulnerable --include-transitive)"
            echo "$OUT"
            if [ -z "$OUT" ]; then
              echo "::error::Empty output from dotnet list for ${TARGET}"
              exit 1
            fi
            if echo "$OUT" | grep -qE "High|Critical"; then
              echo "::error::High or Critical NuGet vulnerabilities detected in ${TARGET}!"
              exit 1
            fi
          done

  # ==================== Stage 2: Build Once, Scan Image & Push Digest ====================
  build-and-push:
    name: Build, Trivy Image Scan & Push (Immutable Digest)
    if: github.event_name == 'pull_request' || github.ref == 'refs/heads/main'
    needs: [scan-secrets-iac, scan-sast, scan-deps]
    runs-on: ubuntu-latest
    outputs:
      release_tag: ${{ steps.version.outputs.release_tag }}
      image_ref: ${{ steps.ref.outputs.image_ref }}
      image_digest: ${{ steps.push.outputs.digest }}

    steps:
      # Fail fast on expired/bad registry credentials before spending time building
      - name: Log in to Docker Hub
        if: github.event_name != 'pull_request'
        uses: docker/login-action@v4 # pin to 40-char SHA in prod
        with:
          # Docker Hub is the default (no `registry:` needed).
          # Only override with `registry: ghcr.io` (or ECR/etc.) if explicitly requested.
          username: ${{ secrets.REGISTRY_USER }}
          password: ${{ secrets.REGISTRY_PASS }}

      - name: Checkout repository
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: Generate deterministic release tag
        id: version
        env:
          RUN_NUMBER: ${{ github.run_number }}
        run: |
          set -euo pipefail
          COMMIT_DATE="$(TZ="${RELEASE_TZ:-UTC}" git show -s --date=format-local:%Y.%m.%d --format=%cd HEAD)"
          SHORT_SHA="$(git rev-parse --short=7 HEAD)"
          RELEASE_TAG="v${COMMIT_DATE}.${RUN_NUMBER}-${SHORT_SHA}"
          echo "release_tag=${RELEASE_TAG}" >> "$GITHUB_OUTPUT"
          echo "Release tag: ${RELEASE_TAG}"

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v4 # pin to 40-char SHA in prod

      - name: Build environment-agnostic image locally (for Trivy scan)
        uses: docker/build-push-action@v7 # pin to 40-char SHA in prod
        with:
          context: .
          load: true
          push: false
          tags: local/scan:${{ steps.version.outputs.release_tag }}
          build-args: |
            APP_VERSION=${{ steps.version.outputs.release_tag }}
            GIT_SHA=${{ github.sha }}
            GIT_REPO=${{ github.server_url }}/${{ github.repository }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Container image CVE scan (Trivy)
        uses: aquasecurity/trivy-action@v0.36.0 # pin to 40-char SHA in prod
        with:
          image-ref: local/scan:${{ steps.version.outputs.release_tag }}
          scan-type: image
          format: table
          severity: HIGH,CRITICAL
          ignore-unfixed: true
          # Keep a header-only .trivyignore in the repo (or omit this line if unused)
          trivyignores: .trivyignore
          exit-code: "1"

      - name: Push scanned image with SBOM & provenance
        id: push
        if: github.event_name != 'pull_request'
        uses: docker/build-push-action@v7 # pin to 40-char SHA in prod
        with:
          context: .
          push: true
          sbom: true
          provenance: mode=max
          tags: ${{ env.IMAGE_REPO }}:${{ steps.version.outputs.release_tag }}
          build-args: |
            APP_VERSION=${{ steps.version.outputs.release_tag }}
            GIT_SHA=${{ github.sha }}
            GIT_REPO=${{ github.server_url }}/${{ github.repository }}
          cache-from: type=gha

      - name: Export immutable image reference
        id: ref
        if: github.event_name != 'pull_request'
        env:
          RELEASE_TAG: ${{ steps.version.outputs.release_tag }}
          DIGEST: ${{ steps.push.outputs.digest }}
        run: |
          set -euo pipefail
          if [[ ! "$DIGEST" =~ ^sha256:[0-9a-f]{64}$ ]]; then
            echo "::error::Invalid or empty image digest: '${DIGEST}'"
            exit 1
          fi
          IMAGE_REF="${IMAGE_REPO}:${RELEASE_TAG}@${DIGEST}"
          echo "image_ref=${IMAGE_REF}" >> "$GITHUB_OUTPUT"
          echo "Immutable ref: ${IMAGE_REF}"

  # ==================== Stage 3A: Deploy to Docker Swarm & Tag ====================
  # Swap this job for Stage 3B (Kubernetes + Argo CD GitOps) without touching Stage 1 or 2.
  deploy-dev-swarm:
    name: Deploy to Dev (Swarm) & Tag
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: build-and-push
    runs-on: ubuntu-latest
    environment: dev
    concurrency:
      group: deploy-dev
      cancel-in-progress: false
    permissions:
      contents: write
    env:
      RELEASE_TAG: ${{ needs.build-and-push.outputs.release_tag }}
      IMAGE_REF: ${{ needs.build-and-push.outputs.image_ref }}
      DEPLOYER_DIR: ${{ vars.DEPLOYER_DIR || '/home/deploy/deployer' }}
      SERVICE_SCRIPT: deploy-backend_api.sh

    steps:
      - name: Deploy immutable digest to Swarm
        uses: appleboy/ssh-action@v1 # pin to 40-char SHA in prod
        with:
          host: ${{ secrets.SWARM_SSH_HOST }}
          port: ${{ secrets.SWARM_SSH_PORT || 22 }}
          username: ${{ secrets.SWARM_SSH_USER }}
          key: ${{ secrets.SWARM_SSH_KEY }}
          fingerprint: ${{ secrets.SWARM_SSH_FINGERPRINT }}
          script_stop: true
          envs: IMAGE_REF,DEPLOYER_DIR,SERVICE_SCRIPT
          script: |
            "${DEPLOYER_DIR}/${SERVICE_SCRIPT}" "${IMAGE_REF}"

      - name: Checkout repository (for annotated git tag)
        uses: actions/checkout@v7 # pin to 40-char SHA in prod

      - name: Tag deployed commit (never force-overwrite)
        run: |
          set -euo pipefail
          git config user.name "github-actions[bot]"
          git config user.email "41898283+github-actions[bot]@users.noreply.github.com"
          if ! git rev-parse -q --verify "refs/tags/${RELEASE_TAG}" >/dev/null; then
            git tag -a "$RELEASE_TAG" -m "Deployed to dev: ${IMAGE_REF}"
            git push origin "refs/tags/${RELEASE_TAG}"
          fi

      - name: Summary
        env:
          COMMIT_SHA: ${{ github.sha }}
        run: |
          {
            echo "### Deployed \`${RELEASE_TAG}\` to \`dev\` (Swarm)"
            echo "| | |"
            echo "|---|---|"
            echo "| Image | \`${IMAGE_REF}\` |"
            echo "| Commit | \`${COMMIT_SHA}\` |"
          } >> "$GITHUB_STEP_SUMMARY"
```

---

## 3. Alternative Stage 3 Adapters

### Adapter 3B — Kubernetes + Argo CD GitOps (Zero Inbound Port 22)

Updates `k8s/apps/overlays/<env>/kustomization.yaml` using `yq` (pre-installed
on `ubuntu-latest`, avoiding unpinned `kustomize` installs) and opens a PR for
`staging`/`production` (or commits directly for `dev`):

```yaml
  deploy-k8s-production:
    name: Open Argo CD GitOps PR (production)
    if: github.event_name != 'pull_request' && github.ref == 'refs/heads/main'
    needs: [build-and-push] # add deploy-staging when promoting sequentially
    runs-on: ubuntu-latest
    environment: production # configure required reviewers in GitHub Settings
    concurrency:
      group: deploy-production
      cancel-in-progress: false
    permissions:
      contents: read
    env:
      RELEASE_TAG: ${{ needs.build-and-push.outputs.release_tag }}
      IMAGE_REF: ${{ needs.build-and-push.outputs.image_ref }}
      IMAGE_DIGEST: ${{ needs.build-and-push.outputs.image_digest }}
      OVERLAY_FILE: k8s/apps/overlays/production/kustomization.yaml
    steps:
      - name: Checkout GitOps repo
        uses: actions/checkout@v7 # pin to 40-char SHA in prod
        with:
          repository: ${{ vars.GITOPS_REPO }}
          token: ${{ secrets.GITOPS_TOKEN }}

      - name: Pin immutable tag and digest in Kustomize overlay
        run: |
          set -euo pipefail
          test -f "$OVERLAY_FILE"
          yq -i '(.images[] | select(.name == strenv(IMAGE_REPO))).newTag = strenv(RELEASE_TAG)' "$OVERLAY_FILE"
          yq -i '(.images[] | select(.name == strenv(IMAGE_REPO))).digest = strenv(IMAGE_DIGEST)' "$OVERLAY_FILE"
          git diff --exit-code "$OVERLAY_FILE" && { echo "::error::No matching images[] entry for ${IMAGE_REPO} in ${OVERLAY_FILE}"; exit 1; } || true

      - name: Open GitOps Pull Request for Argo CD
        uses: peter-evans/create-pull-request@v7 # pin to 40-char SHA in prod
        with:
          token: ${{ secrets.GITOPS_TOKEN }}
          branch: release/${{ env.RELEASE_TAG }}
          title: "chore(prod): promote ${{ env.IMAGE_REPO }} to ${{ env.RELEASE_TAG }}"
          body: "Promotes verified immutable digest `${{ env.IMAGE_REF }}` from commit `${{ github.sha }}`."
          commit-message: "chore(prod): bump image to ${{ env.RELEASE_TAG }}"
```

*(Note: when using Adapter 3B without 3A, push the annotated Git tag on the
first verified environment promotion or via a post-sync workflow.)*

### Adapter 3C — Static Frontend SPA (CDN / Edge: ESA, Cloudflare Pages, S3+CloudFront)

Replace Stage 2 Docker build/push with:
1. Generate `RELEASE_TAG` (same commit-date formula), inject `APP_VERSION`,
   build pure static `dist/` with relative `/api/*` API paths, and write
   `dist/version.json` (`{"version":"<RELEASE_TAG>","revision":"<GIT_SHA>"}`).
2. Upload `dist/` to the CDN/edge origin using a scoped token/OIDC credential.
3. Purge cached entrypoints (`index.html`, `/version.json`).
4. Verify `curl -fsS "https://${SITE_HOST}/version.json"` matches `RELEASE_TAG`
   before pushing the annotated Git tag.

---

## 4. Companion File Templates

### `.github/dependabot.yml`

```yaml
version: 2
updates:
  - package-ecosystem: "github-actions"
    directory: "/"
    schedule:
      interval: "weekly"
    groups:
      actions:
        patterns: ["*"]

  - package-ecosystem: "docker"
    directory: "/"
    schedule:
      interval: "weekly"
    ignore:
      # Block noisy major bumps on LTS base images; upgrade intentionally.
      - dependency-name: "*"
        update-types: ["version-update:semver-major"]

  # Add the repo's stack ecosystem (nuget, npm, pip, gomod, cargo, maven, gradle, composer):
  - package-ecosystem: "nuget"
    directory: "/"
    schedule:
      interval: "weekly"
    ignore:
      - dependency-name: "Microsoft.*"
        update-types: ["version-update:semver-major"]
```

### `.trivyignore`

```text
# Time-bounded Trivy CVE ignores (unpatchable base OS libs ONLY — never app-layer CVEs).
# Required format:
#   # Reason why unpatchable + tracking link
#   CVE-YYYY-NNNNN exp:YYYY-MM-DD
```

### `scripts/ci-local.sh` (Local Pre-Push Parity — No Push, No Deploy)

Ensure `scripts/scan_output.txt` is listed in `.gitignore`.

```bash
#!/usr/bin/env bash
set -euo pipefail

# Local pre-push CI parity script (read-only scans + local image build, no push/deploy).
# Customize OPENGREP_RULESET and run_dep_audit() for your repo's stack.

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REPO_ROOT="$(cd -- "${SCRIPT_DIR}/.." && pwd -P)"
cd "$REPO_ROOT"

LOG_FILE="${SCRIPT_DIR}/scan_output.txt"
exec > >(tee "$LOG_FILE") 2>&1

CACHE_DIR="${HOME}/.cache/ci-local"
OPENGREP_VERSION="${OPENGREP_VERSION:-v1.2.1}"
OPENGREP_RULESET="${OPENGREP_RULESET:-csharp/lang/security}"
LOCAL_IMAGE="local-ci-scan:$(date +%s)-$$"

cleanup() {
  docker image rm -f "$LOCAL_IMAGE" >/dev/null 2>&1 || true
}
trap cleanup EXIT

mkdir -p "$CACHE_DIR"

echo "=== 1/6 Hadolint ==="
if [ -f Dockerfile ]; then
  docker run --rm --pull=always -i hadolint/hadolint < Dockerfile
fi

echo "=== 2/6 TruffleHog (full git history) ==="
docker run --rm --pull=always -v "${REPO_ROOT}:/pwd:ro" \
  trufflesecurity/trufflehog:latest filesystem /pwd --results=verified,unknown --fail

echo "=== 3/6 Opengrep SAST ==="
OPENGREP_BIN="${CACHE_DIR}/opengrep-${OPENGREP_VERSION}"
if [ ! -x "$OPENGREP_BIN" ]; then
  curl -fsSL -o "$OPENGREP_BIN" \
    "https://github.com/opengrep/opengrep/releases/download/${OPENGREP_VERSION}/opengrep_linux_x86"
  chmod +x "$OPENGREP_BIN"
fi
RULES_DIR="${CACHE_DIR}/opengrep-rules"
if [ ! -d "${RULES_DIR}/.git" ]; then
  git clone --depth 1 https://github.com/opengrep/opengrep-rules.git "$RULES_DIR"
fi
"$OPENGREP_BIN" scan \
  --config "${RULES_DIR}/${OPENGREP_RULESET}" \
  --exclude "graphify-out" --exclude "ansible" --exclude "scripts" \
  --exclude "deployer" --exclude "docs" --exclude "work" \
  --severity ERROR --error .

echo "=== 4/6 Transitive Dependency Audit ==="
# Replace with your stack's transitive audit command from SKILL.md (e.g. npm audit, pip-audit, govulncheck).
echo "TODO: wire stack-specific transitive dependency audit here."

echo "=== 5/6 Trivy IaC / Dockerfile Config Scan ==="
docker run --rm --pull=always -v "${REPO_ROOT}:/src:ro" \
  aquasec/trivy:latest config /src \
  --skip-dirs /src/graphify-out,/src/ansible,/src/scripts,/src/deployer,/src/docs,/src/work \
  --severity HIGH,CRITICAL --exit-code 1

echo "=== 6/6 Local Docker Build + Trivy Image Scan ==="
if [ -f Dockerfile ]; then
  docker build --pull \
    --build-arg APP_VERSION=local-dev \
    --build-arg GIT_SHA="$(git rev-parse HEAD 2>/dev/null || echo unknown)" \
    --build-arg GIT_REPO=local \
    -t "$LOCAL_IMAGE" .
  TRIVY_ARGS=(image --severity "HIGH,CRITICAL" --ignore-unfixed --exit-code 1)
  if [ -f .trivyignore ]; then
    TRIVY_ARGS+=(--ignorefile /src/.trivyignore)
  fi
  docker run --rm --pull=always \
    -v /var/run/docker.sock:/var/run/docker.sock \
    -v "${REPO_ROOT}:/src:ro" \
    aquasec/trivy:latest "${TRIVY_ARGS[@]}" "$LOCAL_IMAGE"
fi

echo "All local CI checks passed."
```
````
