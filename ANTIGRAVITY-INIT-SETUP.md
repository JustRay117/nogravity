# Antigravity Init Project Setup (`init-agent-setup`)

Reference guide for the reproducible Antigravity setup installed globally on this machine. Open any new or uninitialized repository in Antigravity and type **`/init-agent-setup`** (or ask in plain text: *"Run init-agent-setup"*) to scaffold the standard layout automatically.

> Do **not** run `/init-agent-setup` on repositories that are already initialized, though it is safe by design and refuses to overwrite existing files without asking.

---

## 1. Two-Layer Architecture

| Layer | Location | Scope | Purpose |
| --- | --- | --- | --- |
| **Global rules & skills** | `~/.gemini/config/rules/`<br>`~/.gemini/config/skills/` | Every project on this machine | Universal agent rules loaded automatically (`trigger: always_on`) plus reusable skills like `/init-agent-setup` and `graphify`. |
| **Project files** | `<repo>/GEMINI.md`<br>`<repo>/HANDOVER.md`<br>`<repo>/.agents/`<br>`<repo>/check.sh` | Single repository | Project-specific memory, rules, runbooks, verification checks, and private local metadata. Workspace rules override global rules on conflict. |

### Global Rules Active in Every Project (`~8.7 KB` total)

| File | Size | Trigger | What it enforces |
| --- | ---: | --- | --- |
| `~/.gemini/config/rules/handover.md` | ~2.9 KB | `always_on` | Read `HANDOVER.md` if it exists (checking staleness via `git log -n 1 --format=%h -- HANDOVER.md` when tracked & clean, Header fallback when untracked/gitignored/modified, skipping git checks outside a git work tree); update only when it already exists (or user asks), after checks pass or wrap-up (<150 lines, pruned, solo-commit or shared-gitignore, no secrets). |
| `~/.gemini/config/rules/skills-policy.md` | ~1.8 KB | `always_on` | Auto-create/update `.agents/skills/<name>/SKILL.md` only when `.agents/` already exists (or user asks) and workflow is multi-step (3+), project-specific, and repeatable; never `git add`/commit before user review; no secrets or real server names/IPs. |
| `~/.gemini/config/rules/graphify.md` | ~0.9 KB | `always_on` | When `graphify-out/graph.json` exists, query it first (`def`, `callers`, `callees`, `chain`, `outline`, `query`); falls back to `grep` / `read_file` if `graphify` is missing, errors, misses uncommitted symbols, or returns stale results/line numbers. |
| `~/.gemini/config/rules/git-commands.md` | ~1.3 KB | `always_on` | Run any command that writes to `.git/` (including git mutating subcommands, branch creation, `clone`, `remote add\|set-url`, `worktree`, `submodule`, `graphify hook install`, `.git/info/exclude`) or uses git networking directly with `BypassSandbox: true`; keep read-only git (`tag -l`, `branch --list` / `--show-current`) sandboxed; no `&&` chaining or `cd <dir> &&` prefix. |
| `~/.gemini/config/rules/verification.md` | ~1.8 KB | `always_on` | Require fresh verification output after the final edit before claiming code, scripts, or configs are fixed/complete (prefer `./check.sh`, no stale passes, concise command + pass/fail/skip summary, explicit when unverified, non-destructive, skip non-code and pure prose/markdown turns). |

### Global Skills

| Skill | Path | Purpose |
| --- | --- | --- |
| `/init-agent-setup` | `~/.gemini/config/skills/init-agent-setup/SKILL.md` | Scaffolds the standard project setup below. |
| `graphify` | `~/.gemini/config/skills/graphify/SKILL.md` | Builds and queries a local offline code/knowledge graph in `graphify-out/`. |

---

## 2. What `/init-agent-setup` Does (5 Steps)

1. **Inspect the repository (read-only)**
   - Checks for existing `GEMINI.md`, `AGENTS.md`, `HANDOVER.md`, `check.sh`, `.gitignore`, `.agents/rules/`, `.agents/skills/`, and `graphify-out/`.
   - Detects stack and tooling (`pyproject.toml`/`requirements.txt`, `package.json`, `go.mod`, `Cargo.toml`, `*.sh`, `*.tf`).
   - Checks git branch, HEAD commit, working-tree status, and whether multiple contributors/branches appear active (skips `.git/info/exclude`, `git check-ignore`, and `graphify hook install` if `git rev-parse --is-inside-work-tree` fails).
   - If multiple contributors/branches appear active, asks upfront (single-pass) whether to commit via `.gitignore` (and whether `HANDOVER.md` stays committed/local) or keep the whole setup local in `.git/info/exclude` (and whether to skip `check.sh`).

2. **Scaffold missing core files** (only creates files that do not already exist)
   - **`GEMINI.md`** (committed or local per Step 1): If `AGENTS.md` already exists, creates a thin Antigravity-specific wrapper instructing the agent to **read `AGENTS.md` first**, plus Antigravity-only pointers (`.agents/rules/`, `./check.sh` if scaffolded). Otherwise writes a concise summary, **Hard rules**, **Layout** table, **Lessons already paid for**, **Checking changes** (`./check.sh`), and pointers to `.agents/rules/`.
   - **`HANDOVER.md`** (<150 lines): Committed or local per Step 1. Pre-filled with the 7 required sections and the last verified commit before handover (or `"no commits yet"` on an unborn `HEAD`).
   - **`.agents/rules/local.md`** (ignored, `trigger: model_decision`): Uses a trigger-rich `description` (local paths, hostnames, ports, private topology, machine-specific quirks) and sections **Environment**, **Private Inventory / Notes**, **Local Quirks / Gotchas** (ephemeral session state stays in `HANDOVER.md`). Embeds a 1-line note reminding future sessions to keep it free of raw credentials and archive entries past ~15 KB to **`.agents/local-history.md`** (ignored, outside `.agents/rules/` so it needs no YAML frontmatter and avoids the 24 KB rule cap and rule-index clutter).
   - **`.agents/skills/`**: Creates `.agents/skills/.gitkeep` on committed setups so fresh clones keep `.agents/` (otherwise Git drops the empty dir and silently disables `skills-policy.md`); left empty on personal `.git/info/exclude` setups.
   - **`check.sh`** (committed or local per Step 1, `chmod +x`, LF line endings): Strictly **read-only and non-destructive** (no `--fix`, no deploys, no external/prod side effects). Uses **`set -uo pipefail`** (no `-e`) so failing checks never skip the summary. Delegates to existing canonical scripts (`Makefile`, `justfile`, `package.json`) when present; otherwise tailors to installed tools with `--strict`. On empty or docs/config-only repos, reports `SKIP` and exits `0` (failing only under `--strict`).

3. **Update ignores (`.gitignore` or `.git/info/exclude`)**
   - On solo repos (or shared repos standardized on Antigravity), appends missing entries to `.gitignore`:
     ```gitignore
     .agents/rules/local.md
     .agents/local-history.md
     graphify-out/
     ```
     (Plus `HANDOVER.md` if kept local on a shared/multi-branch repo.)
   - On personal local-only shared repos (chosen in Step 1), writes `GEMINI.md`, `HANDOVER.md`, `.agents/`, `graphify-out/`, and `check.sh` (if scaffolded) to **`.git/info/exclude`** instead of `.gitignore` to avoid polluting team `git status` and PR diffs (requires `BypassSandbox: true` when `.git/` is mounted read-only).

4. **Offer / configure Graphify (by repo size)**
   - **Tiny repos:** Skips Graphify (`grep` + `read_file` is faster).
   - **Medium / large repos:** Checks `sh -c 'command -v graphify'` (non-login shell, closer to git hook environments), confirms running the initial build (`graphify .` or `/graphify`) to produce `graphify-out/graph.json`, inspects `git config --get core.hooksPath` and existing `.git/hooks/post-*` files first (skips or asks if Husky/Lefthook/`pre-commit`/custom hooks are configured), and installs auto-rebuild hooks via `graphify hook install` with **`BypassSandbox: true`** when `.git/` is mounted read-only.
   - Once `graphify-out/graph.json` exists, `~/.gemini/config/rules/graphify.md` activates automatically.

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
   ```bash
   wc -c ~/.gemini/config/rules/*.md .agents/rules/*.md GEMINI.md 2>/dev/null
   ```
2. Verify every `.agents/rules/*.md` and `~/.gemini/config/rules/*.md` file has valid YAML frontmatter (`trigger` and `description`), and healthy headroom under the 20,000-token `always_on` budget.
3. Verify `./check.sh` is executable and runs cleanly (if scaffolded).
4. If inside a git work tree (`git rev-parse --is-inside-work-tree`), verify ignores with `git check-ignore -vn` (confirm **no output line starts with `::` and no matched pattern starts with `!`**, since `git check-ignore` exits `0` on partial matches and negated rules):
   ```bash
   git check-ignore -vn .agents/rules/local.md .agents/local-history.md graphify-out/graph.json
   ```
   Include any other entries added to `.gitignore` or `.git/info/exclude`; works identically for both. If an intended ignored path prints `::`, check `git ls-files <path>` — if tracked, untrack with `git rm --cached <path>` (ask first on shared repos).
5. Review the summary of created/updated files and whether Graphify hooks were installed or skipped.

---

## 5. How to Use & Replicate

### On this machine (new or uninitialized project)
1. Open the folder in Antigravity.
2. Type `/init-agent-setup` in chat (it appears in the `/` autocomplete menu).
3. Answer if asked about shared-repo ignores (`HANDOVER.md` / `.git/info/exclude`) or enabling Graphify (medium/large repo).

### On another machine (or sharing with a friend)
Give this markdown file to Antigravity and paste:

> Read `ANTIGRAVITY-INIT-SETUP.md` and create all 6 files from Section 6 at their exact paths under `~/.gemini/config/`. Do not overwrite existing files without asking. Ask me whether to include `git-commands.md` (only needed when the terminal sandbox mounts `.git/` read-only or blocks network access).

Notes:
- **Graphify is optional:** `graphify.md` is a safe no-op unless `graphify-out/graph.json` exists. To use Graphify on a new machine, install the local `graphify` CLI and its skill separately (the Graphify Marketplace plugin is only needed for Graphify's cloud/team MCP service).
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

Maintain a single concise handover file at `HANDOVER.md` (repo root — committed on solo repos, or gitignored on multi-contributor/multi-branch repos to avoid merge conflicts; never include secrets). Keep it under ~150 lines; **update in place** rather than appending logs.

## When to read
- At the start of a new chat (or when picking up prior work), read `HANDOVER.md` if it exists before asking the user where things stand.
- If inside a git work tree (`git rev-parse --is-inside-work-tree`), check staleness before trusting `HANDOVER.md`: when `HANDOVER.md` is tracked and clean, compare `git log -n 1 --format=%h -- HANDOVER.md` against `HEAD` and `git status` — treat commits *after* that commit or uncommitted edits to non-handover files as newer (if `HANDOVER.md` is untracked, gitignored, or has uncommitted modifications in `git status`, compare its Header hash/timestamp against `HEAD` and `git status` instead). On a brand-new repo with no commits yet, `git log` fails — record `"no commits yet"`. Outside a git repo, skip git checks.

## When to update
- **Only** update `HANDOVER.md` when it already exists (or the user explicitly asks to create it) — never auto-create `HANDOVER.md` in an uninitialized or third-party repo.
- Update only after checks pass or when wrapping up (never mid-debugging), when the user asks for a handover, or after significant changes: architecture/design decisions, new/modified features, schema/API changes, config/infra/server/cloud changes, root-cause bug fixes, or unresolved blockers.
- Prune resolved blockers and outdated completed items when updating so the file stays genuinely under ~150 lines over time.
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
- **Never** include secrets, passwords, API/cloud keys, tokens, or `.env` contents.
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
- **Only** auto-create project skills when `.agents/` already exists in the repo (or the user explicitly asks) — never auto-create `.agents/skills/` in an uninitialized or third-party repo.
- **Create** a new skill only when a workflow is **all three**:
  1. Multi-step (3+ steps) or error-prone if done from memory.
  2. Specific to this project/environment (not general coding knowledge).
  3. Clearly repeatable (ops runbooks, migrations, release/verification flows, troubleshooting procedures).
- **Update** an existing skill in place whenever a newly discovered edge case, flag, or bug fix changes its steps — never create duplicate/overlapping skills.
- **Do NOT** create a skill for one-off tasks, simple Q&A, or single-command lookups.

## Required format & safety
- Path: `.agents/skills/<lowercase-hyphen-name>/SKILL.md`
- YAML frontmatter with `name` and a third-person `description` stating **what** it does and **when** to trigger it.
- Keep concise (~50–100 lines): safety rules, ordered steps, and an explicit **verification step**.
- **Never** include secrets, passwords, API/cloud keys, tokens, or real server names/IPs — use generic placeholders (`<name>`, `<user>@<host>`).
- Do not `git add` or commit newly auto-created or updated `.agents/skills/` files until the user reviews them.
- Always mention any created or updated skill file in your response so the user can review it.
````

### 6.3 `~/.gemini/config/rules/graphify.md`

````markdown
---
trigger: always_on
description: Query graphify-out/graph.json before grepping or reading large source files when a local Graphify graph exists.
---

# Code Navigation (Graphify)

When `graphify-out/graph.json` exists in the workspace root:

- Before searching or reading large source files, query the graph first:
  `graphify def NAME`, `graphify callers NAME`, `graphify callees NAME`, `graphify chain A B`, `graphify outline FILE`, or `graphify query "<question>"`.
- Then `read_file` only the specific line ranges returned.
- Use `grep` only for literal strings, error text, or config values.
- If no `graphify-out/graph.json` exists, skip this and use normal search/read tools directly.
- If `graphify` is not on `PATH`, errors, fails to find freshly edited uncommitted symbols, or returns stale results/line numbers, fall back directly to `grep` / `read_file` instead of retrying graph queries.
````

### 6.4 `~/.gemini/config/rules/git-commands.md` *(optional — sandbox-specific)*

````markdown
---
trigger: always_on
description: Run any command that writes to .git/ or uses git networking directly with BypassSandbox=true.
---

# Git Commands Execution Rule

On this machine, the terminal sandbox mounts `.git/` read-only and blocks network access.

- Run **any git command that writes to `.git/` or uses the network** directly with `BypassSandbox: true` instead of attempting it in the sandbox first — including `add`, `commit`, `push`, `pull`, `fetch`, `clone`, `checkout`, `switch`, `merge`, `rebase`, `reset`, `revert`, `mv`, `restore --staged`, `stash`, `tag <name>`, `tag -d`, `rm`, `cherry-pick`, `init`, `config --local`, `remote add|set-url`, `worktree`, `submodule`, creating a branch (`git branch <new-branch>`), and mutating branch flags (`git branch -d/-D/-m`).
- Also use `BypassSandbox: true` for non-git commands that write inside `.git/` (e.g., `graphify hook install` writing `.git/hooks/`, or edits to `.git/info/exclude`).
- Keep **read-only git commands** (`git status`, `git diff`, `git log`, `git show`, `git tag -l`, and read-only `git branch --list` / `git branch --show-current`) in Standard Sandbox Mode (`BypassSandbox: false`).
- Keep `git add`, `git commit`, and `git push` as separate, prefix-matchable commands (do not chain them with `&&`, and do not prefix with `cd <dir> &&`).
````

### 6.5 `~/.gemini/config/rules/verification.md`

````markdown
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
````

### 6.6 `~/.gemini/config/skills/init-agent-setup/SKILL.md`

````markdown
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
````
