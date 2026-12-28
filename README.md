# nogravity

**A weightless, verifiable agent harness for Google Antigravity** (with thin adapters for **Claude Code, OpenAI Codex CLI, OpenCode, and Cursor**) — native plugin (`plugin.json`), deterministic zero-dependency Node.js lifecycle hooks (`hooks.json`), rolling handovers, repo-scoped auto-learning & gotcha graduation, evidence-first rules, adversarial failure-mode review (`/review-now`), and read-only verification in **~9.8 KB core** (~12.6 KB with both optional rules), tested live across **Linux, macOS, WSL, and native Windows**.

Run `/init-agent-setup` in any repository to scaffold bounded project memory, session handovers, private local topology & solved gotchas, repeatable project skills, and a non-destructive `check.sh` / `check.ps1`—without bloating your context window, overwriting existing files, or polluting shared git repos.

---

## What Makes `nogravity` Stand Out

Most community agent harnesses grow into heavy token sinks—loading 15k–100k+ startup tokens, forcing multi-agent swarms on trivial edits, or dropping opinionated `.planning/` trees into team repositories. **`nogravity`** is built around five strict engineering principles—**effectiveness, token efficiency, provable evidence, deterministic safety, and learning from mistakes**:

- **Weightless & prompt-cache stable (~9.8 KB core):** All 3 universal `always_on` rules total **~9.8 KB (~2.3k–2.7k tokens)**—roughly 12–14% of Antigravity's 20,000-token `always_on` budget—and stay static after turn 1 so prompt caching works cleanly.
- **Deterministic guardrails at 0 prompt tokens (`hooks.json`):** Four zero-dependency Node.js modules (`hooks/*.mjs`, ~126.6 KB on disk, **0 context tokens**) enforce the highest-value invariants out of band: blocking raw secrets in memory/rule writes (including symlinks and shell redirects), guarding sensitive config/credential files, catching obfuscated destructive commands (with optional `dcg` / `gitleaks` boosters and process-tree timeout enforcement under the 5s hook ceiling), gating `.agents/skills/` staging, and nudging once on `Stop` when code edits remain unverified or when a substantial new non-test module (≥150 lines) is created without tests.
- **Zero opt-in leaks & zero git footprint by default:** Global rules and hooks stay silent in untouched or third-party repositories (even upstream OSS repos that already ship `.agents/`, `AGENTS.md`, or `CLAUDE.md`). `/init-agent-setup` defaults to 100% local-only mode via worktree-safe `git rev-parse --git-path info/exclude` (root-anchored entries), keeping every generated file out of `git status`, `.gitignore`, and PR diffs unless you explicitly ask to commit them.
- **Evidence-first verification that catches stale passes & shell edits:** `verification.md` forbids guessing inspectable facts, repeating stale blocker claims across compactions without re-checking, or dumping raw passing logs. `hooks/post-tool.mjs` detects both direct editor writes (`write_file`, `edit_file`, `apply_patch` including deletes) and shell-based code edits (`sed -i`, scripts, redirects) via content-only SHA-256 worktree fingerprinting (so `git add` / `git commit` after passing checks never false-dirty), and clears dirty state only when a real top-level read-only verification command succeeds without pipe-masking or error-swallowing tails.
- **Self-improving memory that shrinks instead of rotting:** Keeps `HANDOVER.md` under ~150 lines (updated in place with git-staleness checks), automatically distills non-obvious failure recoveries into 1-line **Solved Gotchas** in `.agents/rules/local.md` (rotating past ~15 KB to `.agents/local-history.md`) or project-wide **Lessons already paid for**, and uses **`/graduate-gotchas`** to convert recurring, mechanically checkable traps into unit tests, lint rules, or `check.sh`/`check.ps1` checks—shrinking prose back to **0 tokens with 100% deterministic enforcement**.
- **Verified cross-platform & cross-client:** Ships native POSIX (`install.sh`) and Windows PowerShell 5.1/7+ (`install.ps1`, pure 7-bit ASCII, zero module dependencies) installers, LF-enforced `.gitattributes`, dual Antigravity + Claude Code/Codex wire-protocol hooks, and a shared zero-dependency validator (`scripts/validate.mjs`) tested on every push across **Linux (Node 18/20/22)** and **Windows (PowerShell 5.1/7 + Node 22)**.

---

## Who `nogravity` Is For (and When to Skip It)

### Built for
- **Everyday daily-driver engineers** who want session continuity, evidence-backed fixes, and a safety seatbelt across real multi-session projects (backend, frontend, full-stack, libraries, data, or DevOps/infra) **without** paying heavy ceremony or quota multipliers on routine tasks.
- **Contributors in shared, team, or open-source repositories** who cannot commit agent config trees or touch `.gitignore`, and need a harness that stays completely invisible in third-party checkouts.
- **Cross-platform & multi-client developers** switching between Linux, macOS, WSL, and native Windows—or sharing one consistent discipline layer across Google Antigravity, Claude Code, OpenAI Codex CLI, OpenCode, and Cursor.
- **Engineers tired of agents repeating the same repo mistakes**—who want mistakes captured automatically and graduated into deterministic tests/checks instead of endlessly growing prompt files.

### Not trying to be (skip or pair instead)
- **Throwaway 1-file scripts or quick experiments:** Skip `/init-agent-setup`; the global layer stays out of your way automatically while keeping secret, destructive-command, and verification guardrails active.
- **Multi-hour autonomous swarms or rigid Agile/TDD process engines:** `nogravity` intentionally avoids forced subagent loops to protect speed and quota. Pair it as a composable base layer underneath Antigravity's built-in `/plan`, `/grill-me`, and `/teamwork` commands, or alongside OpenSpec / selective Superpowers skills.
- **A kernel/OS firewall:** `PreToolUse` hooks are a fast 0-token seatbelt against accidental mistakes and common prompt-injection vectors—not hard process isolation. Pair with OS-level sandboxing (Antigravity's sandbox, `@anthropic-ai/sandbox-runtime` / `srt`, or containers) when hard filesystem/network isolation is required.

---

## Token Footprint

*(Sizes measured in decimal KB, `1 KB = 1,000 B`, matching the 24,000-byte rule cap; token estimates assume ~3.6–4.2 bytes/token.)*

| Layer | Size on Disk | Est. Prompt Tokens | When It Loads |
| --- | ---: | ---: | --- |
| Core `always_on` rules (`handover`, `skills-policy`, `verification`) | ~9.8 KB | ~2.3k–2.7k | Every session (prompt-cached after turn 1) |
| Optional loose rules (`graphify.md` + `git-commands.md`) | ~2.8 KB | ~0.7k–0.8k | Only if installed (~12.6 KB / ~3.0k–3.5k tok w/ core) |
| Deterministic hooks (`hooks.json` + 4 `hooks/*.mjs` modules) | ~127.4 KB | **0** | Runs out-of-band on matching tool/stop events (fails open if `node` absent) |
| `init-agent-setup/SKILL.md` | ~16.3 KB | ~3.9k–4.5k | On demand only, when running `/init-agent-setup` |
| `graduate-gotchas/SKILL.md` | ~6.8 KB | ~1.6k–1.9k | On demand only, when running `/graduate-gotchas` |
| `no-comments/SKILL.md` | ~6.0 KB | ~1.4k–1.7k | On demand only, when running `/no-comments` |
| `review-now/SKILL.md` | ~9.1 KB | ~2.2k–2.5k | On demand only, when running `/review-now` |
| `dockerize/SKILL.md` | ~13.7 KB | ~3.3k–3.8k | On demand only, when running `/dockerize` |
| `.agents/rules/local.md` (`model_decision`) | ≤15 KB cap | On demand | Only when local paths, topology, or solved gotchas are needed (rotates to `.agents/local-history.md`) |
| `GEMINI.md` / `.agents/rules/project.md` + `HANDOVER.md` (<150 lines) | Varies | ~0.8k–2.0k | Only in initialized repositories |
| `ANTIGRAVITY-INIT-SETUP.md` & `adapters/` (4 files) | ~83.7 KB / ~17.3 KB | **0** | Reference copy-paste backup & cross-client adapters (not loaded by Antigravity) |

---

## How `nogravity` Compares

`nogravity` is designed as a **composable weightless base layer**, not a heavy SDLC or swarm replacement:

| Harness Category | Examples | Typical Startup / Loop Overhead | Runtime Hooks | Shared / 3rd-Party Repo Etiquette | Best Fit & Composability |
| --- | --- | --- | --- | --- | --- |
| **Weightless Base Layer** | **`nogravity`** | **~9.8 KB (~2.3k–2.7k tok)** static; 0 forced subagents | 3 zero-dep Node hooks (`PreToolUse`, `PostToolUse`, `Stop`) | Silent in uninitialized/3rd-party repos; worktree-safe `info/exclude` local mode | Everyday daily driver on any repo; composes cleanly with `/plan`, `/teamwork`, OpenSpec, or selective Superpowers skills |
| **Process / TDD Frameworks** | `obra/superpowers` | Low–medium idle; medium–high per active playbook | Mostly `SessionStart` prompt bootstrap | Global skills; plans can add ceremony on small edits | Complex greenfield work where mandatory brainstorm → TDD → review is desired |
| **Maximalist Toolkits** | `everything-claude-code` (ECC) | 15k–100k+ startup tokens when unpruned (70+ agents, 300+ skills) | Broad multi-event hooks + `AgentShield` | Requires manual pruning & repo config | Teams wanting a massive pre-built specialist catalog and willing to curate it |
| **Subagent / Agile Orchestrators** | `get-shit-done` (`gsd-core`), `BMAD-METHOD`, `oh-my-opencode` | High cumulative token burn across subagent rehydration & personas | Git hooks / phase gates / background swarm loops | Expects dedicated repo trees (`.planning/`, agile artifacts) | Long autonomous multi-phase builds where token spend and repo trees are acceptable |
| **Spec-Driven Toolkits** | `github/spec-kit`, `Fission-AI/OpenSpec` | Low–medium per spec phase | Minimal runtime hooks (upstream of coding) | Adds spec/proposal directories to repo | Locking requirements before implementation; **pairs well with `nogravity`** for runtime safety + verification |

---

## Requirements

- **Linux, macOS, WSL, or native Windows (PowerShell 5.1 / 7+)** — CI-verified across Linux and Windows.
- **Google Antigravity** with access to `~/.gemini/config/` (Windows: `%USERPROFILE%\.gemini\config\`) — or **Claude Code, OpenAI Codex CLI, OpenCode, or Cursor** via `adapters/`.
- **Optional — Node.js 18+** (CI-tested on Node 18, 20, and 22) for deterministic lifecycle hooks (`hooks.json`). If `node` is not installed, Antigravity hooks fail open gracefully and all prompt rules continue working normally.

---

## Repository Structure

```text
.
├── .github/workflows/
│   ├── ci.yml                       # Runs Linux (Node 18/20/22) & Windows (PS 5.1/7 AST + Node 22) CI
│   └── release.yml                  # Reuses ci.yml (read-only), packages archives/SHA256SUMS, publishes Releases
├── .gitattributes                   # Enforces LF line endings across Windows/macOS/Linux clones
├── plugin.json                      # Native Antigravity plugin manifest (validated via agy plugin validate --strict)
├── hooks.json                       # Deterministic PreToolUse / PostToolUse / Stop lifecycle hooks
├── assets/
│   └── logo.svg                     # Plugin icon (square transparent SVG)
├── hooks/
│   ├── lib.mjs                      # Shared cross-platform/cross-client parser, secret, guard, snapshot & tree-kill helpers
│   ├── pre-tool.mjs                 # Secret deny + protected-path guard + destructive-cmd ask + .agents/skills/ gate
│   ├── post-tool.mjs                # Tracks editor/shell code edits, new modules, passing checks, and failure -> recovery cycles
│   └── stop-verify.mjs              # Nudges once on Stop for unverified edits, >=150-line new modules w/o tests, or failure recovery
├── rules/                           # Plugin-bundled universal core rules (CI-synced with config/rules/)
│   ├── handover.md                  # ~3.7 KB — rolling handover + repo-scoped auto-learning & graduation
│   ├── skills-policy.md             # ~2.0 KB — anti-bloat policy for project skills (silent in 3rd-party repos)
│   └── verification.md              # ~4.1 KB — evidence before claims, no false greens, negative-path verification
├── skills/
│   ├── dockerize/
│   │   └── SKILL.md                 # ~13.7 KB — /dockerize Dockerfile, .dockerignore, Compose & CI best practices
│   ├── graduate-gotchas/
│   │   └── SKILL.md                 # ~6.8 KB — /graduate-gotchas audit & prose-to-check graduation workflow
│   ├── init-agent-setup/
│   │   └── SKILL.md                 # ~16.3 KB — /init-agent-setup repo scaffolding & 3-tier verification workflow
│   ├── no-comments/
│   │   └── SKILL.md                 # ~6.0 KB — /no-comments read-only diff comment & suppression audit
│   └── review-now/
│       └── SKILL.md                 # ~9.1 KB — /review-now adversarial failure-mode review & Map->Slice audit
├── adapters/                        # Thin cross-client adapters (never copied into Antigravity plugin installs)
│   ├── README.md                    # Setup guide for Claude Code, OpenAI Codex CLI, OpenCode, and Cursor
│   ├── AGENTS.core.md               # ~9.4 KB — frontmatter-stripped core rules (CI-synced with rules/)
│   ├── claude-code/
│   │   └── settings.hooks.json      # Drop-in hooks snippet for ~/.claude/settings.json
│   └── codex/
│       └── hooks.json               # Drop-in hooks config for ~/.codex/hooks.json
├── config/                          # Classic 1.x loose-file layout (backwards compatible)
│   ├── rules/
│   │   ├── handover.md              # Core (~3.7 KB)
│   │   ├── skills-policy.md         # Core (~2.0 KB)
│   │   ├── verification.md          # Core (~4.1 KB)
│   │   ├── graphify.md              # Optional (~1.1 KB): global code-graph navigation fallback
│   │   └── git-commands.md          # Optional (~1.7 KB): conditional BypassSandbox + unchained git commands
│   └── skills/
│       ├── dockerize/
│       │   └── SKILL.md
│       ├── graduate-gotchas/
│       │   └── SKILL.md
│       ├── init-agent-setup/
│       │   └── SKILL.md
│       ├── no-comments/
│       │   └── SKILL.md
│       └── review-now/
│           └── SKILL.md
├── scripts/
│   └── validate.mjs                 # Shared zero-dep Node 18+ validator (LF/ASCII, manifests, installer parity, 4-way sync)
├── tests/                           # 45 automated node:test cases (0 external dependencies)
│   ├── hooks.test.mjs               # 17 tests — Antigravity + Claude Code/Codex hook lifecycles, review nudges & regressions
│   ├── guardrails-redteam.test.mjs  # 8 tests — 4-layer evasion matrix, benign FP corpus, git state, bridge & timeout chaos
│   ├── installer.test.mjs           # 7 tests — POSIX install.sh + static & live Windows PS 5.1 install.ps1 smoke tests
│   └── validate.test.mjs            # 5 tests — scripts/validate.mjs failure-mode & drift regressions
├── install.sh                       # Non-destructive Unix/WSL installer (--plugin, --symlink, --uninstall, --target)
├── install.ps1                      # Non-destructive Windows PowerShell 5.1/7+ installer (pure 7-bit ASCII, .NET SHA256)
├── ANTIGRAVITY-INIT-SETUP.md        # ~83.7 KB — single-file reference & copy-paste backup (drift-checked in CI)
├── LICENSE                          # MIT License
└── README.md
```

---

## Quick Install

Pin installs to a release tag (e.g., `v1.6.0`) so future changes on `main` don't surprise you. See [Releases](https://github.com/JustRay117/nogravity/releases) for `.tar.gz`/`.zip` archives (directly valid as Antigravity plugins) and `SHA256SUMS`.

### Option 1: Native Antigravity Plugin (Recommended — Linux, macOS, WSL, Windows)

Installs the universal core rules, `/init-agent-setup`, `/graduate-gotchas`, `/no-comments`, `/review-now`, and `/dockerize` skills, and deterministic `hooks.json` as a single toggleable plugin under `plugins/nogravity/` (manageable from Antigravity's **Customizations / Plugins** UI or `agy plugin`).

**Via Antigravity CLI (`agy`):**

```bash
git clone --branch v1.6.0 --depth 1 https://github.com/JustRay117/nogravity.git
agy plugin install ./nogravity
```

**Or via the non-destructive installer scripts:**

Linux / macOS / WSL:

```bash
git clone --branch v1.6.0 --depth 1 https://github.com/JustRay117/nogravity.git
cd nogravity
./install.sh --plugin --dry-run
./install.sh --plugin

# Optional: also add loose git-commands.md (for RO .git/ IDE sandboxes)
./install.sh --plugin --with-git-commands
```

Windows (PowerShell 5.1 or 7+):

```powershell
git clone --branch v1.6.0 --depth 1 https://github.com/JustRay117/nogravity.git
Set-Location nogravity
.\install.ps1 -Plugin -DryRun
.\install.ps1 -Plugin
```

> **Migrating from a v1.0.x loose-file install?** Run `./install.sh --uninstall` (or `.\install.ps1 -Uninstall`) first so the 3 core rules aren't loaded from both `rules/` and `plugins/nogravity/rules/`.

**Want `git pull` upgrades?** Clone `main` (without `--branch`, which leaves a detached `HEAD`) and install with `--symlink` (on Windows, symlinks require Developer Mode or Administrator):

```bash
git clone https://github.com/JustRay117/nogravity.git
cd nogravity
./install.sh --plugin --symlink
# Later, to update:
git pull
```

*(If you cloned a pinned tag instead, upgrade via `git fetch --tags && git checkout <tag>`.)*

**Uninstall plugin:**

```bash
# Via CLI or UI:
agy plugin uninstall nogravity

# Or via installer (skips modified files unless --force / -Force; pass --with-git-commands / --with-graphify / --all to remove optional loose rules too):
./install.sh --plugin --uninstall
.\install.ps1 -Plugin -Uninstall
```

### Option 2: Classic Loose-File Install (1.x compatible, rules + skills without hooks)

Linux / macOS / WSL:

```bash
git clone --branch v1.6.0 --depth 1 https://github.com/JustRay117/nogravity.git
cd nogravity
./install.sh --dry-run
./install.sh

# Optional rules:
./install.sh --with-graphify
./install.sh --with-git-commands
./install.sh --all

# Safe uninstall:
./install.sh --uninstall --dry-run
./install.sh --uninstall
```

Windows (PowerShell 5.1 or 7+):

```powershell
git clone --branch v1.6.0 --depth 1 https://github.com/JustRay117/nogravity.git
Set-Location nogravity
.\install.ps1 -DryRun
.\install.ps1

# Optional rules / uninstall:
.\install.ps1 -WithGraphify
.\install.ps1 -Uninstall
```

Both installers skip differing files by default (pass `--force` / `-Force` only after reviewing), reject flag-like `--target` / `-Target` paths, protect linked checkouts during symlink-to-copy transitions, and record the installed version in `.nogravity-version`.

### Option 3: Let Antigravity install it for you

Give `ANTIGRAVITY-INIT-SETUP.md` to Antigravity and paste:

> Read `ANTIGRAVITY-INIT-SETUP.md` and create the 8 core files (3 rules + 5 skills) from Section 6 at their exact paths under `~/.gemini/config/` (`%USERPROFILE%\.gemini\config\` on Windows). Do not overwrite existing files without asking. Ask me first whether to also include the 2 optional rules (`graphify.md`, only needed globally if you run Graphify without `/init-agent-setup`, and `git-commands.md`, only needed when using a sandboxed IDE terminal that mounts `.git/` read-only or blocks network access).

### Option 4: Cross-Client Adapters (Claude Code, OpenAI Codex CLI, OpenCode, Cursor)

`nogravity`'s core rules (`adapters/AGENTS.core.md` or `rules/*.md`), skills (`/init-agent-setup`, `/graduate-gotchas`, `/no-comments`, `/review-now`, `/dockerize`), and dual-protocol `hooks/*.mjs` scripts work out of the box across other coding agents without adding any overhead to Antigravity:

- **Claude Code:** copy `rules/{handover,skills-policy,verification}.md` into `~/.claude/rules/` (plus `skills/{init-agent-setup,graduate-gotchas,no-comments,review-now,dockerize}/SKILL.md` into `~/.claude/skills/`) and merge `adapters/claude-code/settings.hooks.json` into `~/.claude/settings.json`.
- **OpenAI Codex CLI:** copy `adapters/AGENTS.core.md` into `~/.codex/AGENTS.md` (plus `skills/{init-agent-setup,graduate-gotchas,no-comments,review-now,dockerize}/SKILL.md` into `~/.agents/skills/`) and install `adapters/codex/hooks.json` as `~/.codex/hooks.json`.
- **OpenCode & Cursor:** use `adapters/AGENTS.core.md` (`~/.config/opencode/AGENTS.md` or project `AGENTS.md`) and `.agents/skills/{init-agent-setup,graduate-gotchas,no-comments,review-now,dockerize}/SKILL.md`.

See [`adapters/README.md`](adapters/README.md) for exact commands and protocol details.

---

## Deterministic Lifecycle Hooks (`hooks.json`)

When installed as a plugin (or wired through `adapters/`), `nogravity` runs three narrow, zero-dependency Node.js hooks (`node hooks/*.mjs`, running identically across POSIX and Windows) with automatic Antigravity + Claude Code/Codex wire-protocol detection and a shared **3.6s wall-clock subprocess budget** (with full process-tree kill on timeout—`taskkill.exe /T /F` on Windows, negative-PGID `SIGKILL` on POSIX—so hanging external tools never breach `hooks.json`'s 5s timeout):

| Event | Matcher | What it enforces |
| --- | --- | --- |
| `PreToolUse` | File write/edit tools & shell commands (`run_command` / `Bash`) | **Secret guard (`deny`):** blocks writes (including symlink aliases and shell `>`/`>>`/`tee` redirects) containing canonical credential patterns (PEM/encrypted private keys, AWS `AKIA`/`ASIA`, GitHub, GitLab `glpat-`, Hugging Face `hf_`, Google `AIza`, OpenAI `sk-`/`sk-svcacct-`, Stripe `sk_live_`/`sk_test_`/`rk_live_`/`whsec_`, SendGrid, npm/PyPI, Slack, JWTs, credential-bearing DB/cache URLs, `Authorization: Bearer`, and quoted/unquoted high-entropy sensitive key assignments—plus copying `.env`/`~/.ssh`/`~/.aws`/`~/.docker/config.json`/`.git-credentials`—while ignoring safe doc/env placeholders) to `HANDOVER.md`, `GEMINI.md`, `CLAUDE.md`, `AGENTS.md`, `.agents/`, `.claude/`, `.codex/`, or `.cursor/rules/`. Optionally delegates to `gitleaks stdin` when installed on `PATH`.<br>**Protected-path guard (`deny` / `ask`):** blocks writes/redirects to `~/.gemini/config/config.json` (`deny`, always prioritized over `ask` on multi-target commands) and prompts before modifying `~/.gemini/config/plugins/nogravity/`, `~/.ssh/`, `~/.aws/`, `~/.gnupg/`, `~/.docker/config.json`, `~/.git-credentials`, or `.git/hooks/` (`ask`).<br>**Destructive & capability guard (`ask`):** recursively parses subshells `(...)`/`{...}`, `$(...)`, backticks, `&`, wrappers (`sudo`/`doas`/`env`/`timeout`/`nice`/`xargs`/`eval`/`su`), backslash-escaped commands, and `sh -ec`/`cmd /c`/`pwsh -Command` to prompt before destructive `git` (`push --force`/`--mirror`, `reset --hard`, `clean -f`, `checkout .`, `switch -f`, `restore .`, `branch -D`, `stash clear`, `filter-branch`), broad/traversal `rm` / `Remove-Item` / `rd /s`, `find -delete`/`-exec`/`-ok`/`-okdir`/`-fprint*`/`-fls`, broad `chmod`/`chown`/`rsync --delete`, inline `shutil.rmtree`/`fs.rmSync`, RCE pipes (`curl \| bash`, `iwr \| iex`, `bash <(curl ...)`), credential-exfil patterns (`.env`/`~/.ssh`/`~/.aws`/`~/.docker/config.json`/`.git-credentials` + egress), infra/container/DB destruction (`terraform destroy`, `kubectl delete --all`, `docker system prune --volumes`, `DROP`/`TRUNCATE`/unscoped `DELETE FROM`, `FLUSHALL`), and fails-ask on malformed JSON payloads. Optionally delegates to `dcg` when installed on `PATH`.<br>**Skills review gate (`ask`):** prompts whenever `git add` / `git stage` / `git commit` (including `./`, `*`, `:/`, `.agents/*`, `.*`, `-C`/`--work-tree`, or wrapped/subshell/`eval`/`su -c` forms) stages or commits non-`.gitkeep` files under `.agents/skills/`. |
| `PostToolUse` | File write/edit tools & shell commands | Tracks edited code/config files per conversation/session—including `apply_patch` (`*** Delete File:` / `Move to:`) and shell-based code edits (`sed -i`, `python -c`, redirects) via content-only SHA-256 git worktree fingerprinting (ignoring pure prose/markdown edits like `HANDOVER.md` and never re-dirtying on `git add` / `git commit`)—clears the dirty list only when a parsed top-level read-only verification command succeeds (rejecting spoofed `echo pytest`/commit messages, `--fix`/`--collect-only`, non-`pipefail` exit-masking pipes like `\| tail`, chained post-verify mutations like `npm test && sed -i ...`, and error-swallowing tails like `\|\| true` or `; true`), recognizes interrupted runs, and tracks executable-matched non-probe shell failure → recovery cycles (redacting secrets from summaries). |
| `Stop` | Turn completion | **1. Verification guard:** if edited code/config files remain unverified on normal turn completion, nudges the agent **once** (`continue` in Antigravity, `block` in Claude Code/Codex) to run `./check.sh` / `./check.ps1` (or state explicitly what could not be verified), and tracks revision keys so acknowledged unverified edits never re-nag on subsequent pure Q&A turns.<br>**2. Substantial new-module adversarial-review nudge:** once verified, if a brand-new non-test code module (≥150 lines, excluding data/lock/generated files and edits to existing files) was created in the session with no test file touched, nudges **once** per file to run `/review-now` (or verify negative paths and add offline mocked unit tests, or note which failure modes remain untested).<br>**3. Repo-scoped auto-learning & graduation reflection:** once verified, if the session recovered from non-trivial command failures (≥2 non-probe failures or a failed check after editing) and hasn't already logged a lesson, nudges **once** in initialized repos (`.agents/rules/local.md`, `GEMINI.md`, `.agents/rules/project.md`, or explicitly opted-in `CLAUDE.md`/`AGENTS.md` paired with `HANDOVER.md` or a gotcha/lessons heading) to graduate repeatable, mechanically checkable codebase traps into a test, lint rule, or `./check.sh`/`./check.ps1` check—or log a 1-line Solved Gotcha / update `.agents/skills/` (skipping trivial typos). Automatically appends a `/graduate-gotchas` hint once ≥8 prose gotchas accumulate or `.agents/rules/local.md` reaches ~12 KB. Never loops (`continuationActive` / `stop_hook_active` + cycle reset guarded) and stays silent in uninitialized repos. |

Hooks are intentionally narrow (never `"matcher": "*"` or `PreInvocation`) to avoid per-step latency, emit `{}` on Claude Code pass-through so host permission prompts stay intact, and fail open if `node` is unavailable.

---

## Usage

Open any new or uninitialized repository in Antigravity and run:

```text
/init-agent-setup
```

*(Or ask in plain text: `Run init-agent-setup`.)*

### What `/init-agent-setup` Scaffolds

| Artifact | Purpose | Git Handling |
| --- | --- | --- |
| `GEMINI.md` *(or `.agents/rules/project.md` in plugin repos)* | Project summary, hard safety rules, layout table, **Lessons already paid for**, and pointers to `.agents/rules/`. Becomes a thin Antigravity-only addendum if `AGENTS.md` already exists. | Excluded locally via git `info/exclude` by default *(commit only if asked)* |
| `HANDOVER.md` | Rolling `<150`-line, 7-section session snapshot updated in place after checks pass or wrap-up; paired with automatic 1-line **Solved Gotcha** logging into existing `local.md` / `GEMINI.md`. | Excluded locally via git `info/exclude` by default *(commit only if asked)* |
| `.agents/rules/local.md` | `model_decision` rule for non-secret local paths, hostnames, ports, machine quirks, and auto-logged 1-line **Solved Gotchas** (`[YYYY-MM-DD] symptom -> root cause -> fix / dead end`). Rotates past ~15 KB to `.agents/local-history.md`. | Always excluded (`info/exclude` or `.gitignore`) |
| `.agents/skills/` | Project-specific repeatable runbooks (3+ step workflows), auto-maintained with review-before-commit safety. | Excluded locally by default *(creates `.gitkeep` only when committing)* |
| `check.sh` / `check.ps1` | Strictly read-only 3-tier verification script (`--strict` / `-Strict` flag: syntax baseline, cross-file symbol/type resolution, and offline behavioral tests). Delegates to `Makefile`, `justfile`, or `package.json` after confirming read-only definitions (or a shared cross-platform validator script on multi-OS repos). | Excluded locally via git `info/exclude` by default *(commit only if asked)* |
| `graphify-out/` *(optional)* | Offered on medium/large repos for symbol/call-graph navigation (`def`, `callers`, `callees`, `chain`) with per-repo `.agents/rules/graphify.md` (when not installed globally) and worktree-safe hook detection (Husky, Lefthook, `pre-commit`). | Always excluded (`info/exclude` or `.gitignore`) |

At the end of setup, the skill verifies rule byte caps (`< 24,000` bytes) across Unix and PowerShell, YAML frontmatter, check-script execution, and ignore patterns via `git check-ignore -vn` (checking for both `::` misses and `!` negations).

### Graduating Recurring Gotchas (`/graduate-gotchas`)

Over time, auto-logged **Solved Gotchas** in `.agents/rules/local.md` and **Lessons already paid for** in `GEMINI.md` / `.agents/rules/project.md` naturally accumulate. Run **`/graduate-gotchas`** periodically (or when the `Stop` reflection hook hints that ≥8 prose gotchas or ≥12 KB of `local.md` have accumulated) to:

1. Inspect existing prose gotchas alongside your tests, linters, CI workflows, and `check.sh` / `check.ps1`.
2. Classify each entry as **`ALREADY ENFORCED`**, **`GRADUATE`** (convert to a unit test, lint rule, or read-only check), **`KEEP AS PROSE`** (non-lintable machine/env/architecture quirk), or **`PRUNE OBSOLETE`**.
3. Confirm the plan with you, implement & verify the deterministic checks (using isolated fixtures outside `.agents/` when testing secret/protected-path guards), and prune the redundant prose lines—turning probabilistic prompt reminders into **0-token, 100%-enforced checks**.

### Auditing Comment Slop (`/no-comments`)

Modeled on Lauren Tan's `/no-comments` workflow (0 always-on tokens, 0 false-positive hook blocks), **`/no-comments`** audits your active git diff or selected files with a fresh read-only auditor pass (`research` subagent when available):

1. Flags narration, section banners, dead commented-out code, and redundant docstrings as **`DELETE`**.
2. Flags lint/type suppressions (`@ts-ignore`, `eslint-disable`, `# noqa`, `type: ignore`, etc.) for root-cause fixes instead of blind deletion.
3. Identifies fragile constraint comments (*"do not remove"*, *"keep in sync"*) and offers to encode them deterministically (types, assertions, tests, lint, or `check.sh`/`check.ps1`) before removing the prose.
4. Preserves narrow legitimate exceptions (license headers, required tool directives, exported API contracts, and non-obvious external/platform "why" invariants).

### Adversarial Failure-Mode Review (`/review-now`)

Static linters and happy-path smoke tests still miss silent logic bugs. **`/review-now`** (0 always-on tokens) runs a fresh read-only "try to break it" pass (`research` subagent when available) against your active diff or selected files:

1. Interrogates every function, parser, CLI handler, and safety gate across 7 failure classes: **`FAIL-OPEN`**, **`VACUOUS-PASS`**, **`PARSER-QUIRK`**, **`STATE-CLOBBER`**, **`MULTI-VALUE / COLLISION`**, **`FALSY / BOUNDARY`**, and **`INHERITED-UNSAFE`**.
2. Independently verifies every finding against source code, discards false positives, and ranks real bugs by severity.
3. Fixes confirmed bugs and **proves them with real offline negative-path unit tests** (zero-dependency stdlib runners like `python3 -m unittest` / `node --test` or the repo's test suite), wired into `./check.sh` / `./check.ps1`.
4. **Whole-codebase / untested-repo mode (Map -> Slice):** Deterministically maps tracked files (`git ls-files`, native coverage, and `graphify` when present), splits dense monoliths (>~900 lines with header context) while bundling simple files, runs resumable `scratch/`-checkpointed Risk-Group batches with optional tiered models and a dedicated **Cross-Slice Seam Audit**, and verifies findings in two stages into a Coverage Ledger artifact before fixing slice by slice.

### Containerizing & Hardening Images (`/dockerize`)

Run **`/dockerize`** (0 always-on tokens) when containerizing a new app or auditing/refactoring an existing `Dockerfile`, `.dockerignore`, Compose file, or container CI build across `.NET`, `Java`, `Go`, `Rust`, `Node/TS`, `Python`, and `PHP/Laravel`:

1. **Inspects existing contracts first:** Reads toolchains, libc constraints, runtime write paths, ports, and existing CI/Compose/orchestrator contracts before changing anything—asking only what the codebase cannot answer.
2. **Enforces production standards:** Multi-stage builds with `production` last, non-root numeric `USER` and read-only code layers, multi-arch manifest-list `@sha256:` pinning, BuildKit secret/cache mounts, `FROM --platform=$BUILDPLATFORM` cross-arch support, hardened Compose defaults, and leak-safe `.dockerignore` baselines.
3. **Requires a full verification gate:** Strict `docker build --check`, bounded build-context secret scan, non-root + `docker history` + `trivy` (`vuln,secret` + `secret,misconfig`) checks, read-only/all-caps-dropped ephemeral localhost smoke test with clean `SIGTERM` shutdown (`!= 137`) and container cleanup, and image size reporting.

---

## Optional Integrations

- **Graphify:** `/init-agent-setup` scaffolds `.agents/rules/graphify.md` per-repo when Graphify is enabled (paying zero global tokens in non-Graphify repos). Install `config/rules/graphify.md` globally only if you run Graphify outside `/init-agent-setup` (it is a safe no-op unless `graphify-out/graph.json` exists). Install the local `graphify` CLI separately for offline code-graph navigation.
- **Sandbox Git Rule (`config/rules/git-commands.md`):** Intentionally kept out of the universal plugin—install it (`./install.sh --plugin --with-git-commands`) if you work in sandboxed IDE terminals that expose `BypassSandbox` with a read-only `.git/` mount. When no `BypassSandbox` parameter is exposed (unsandboxed CLI/host sessions), it instructs the agent to run separate unchained git commands directly instead of assuming `.git/` is read-only.
- **Destructive Command Guard (`dcg`):** Optional zero-config booster for `hooks/pre-tool.mjs`. If `dcg` is installed on `PATH` (outside the current repo—CWD-planted binaries are refused), `pre-tool.mjs` delegates shell commands to `dcg hook` after Layer 1 checks and maps hits to `ask`, adding 50+ community security packs with <15 ms overhead. Disable via `NOGRAVITY_DCG=0` or `NOGRAVITY_EXTERNAL_GUARDS=0`.
- **Gitleaks (`gitleaks`):** Optional zero-config booster for secret scanning. If `gitleaks` is installed on `PATH` (outside the current repo), `pre-tool.mjs` pipes memory/rule file writes through `gitleaks stdin --no-banner --redact` after Layer 1 checks (`deny` on hit, never run on regular source edits; disable via `NOGRAVITY_GITLEAKS=0` or `NOGRAVITY_EXTERNAL_GUARDS=0`), and `/init-agent-setup` can wire a read-only `gitleaks` scan into `check.sh` / `check.ps1`.

---

## Testing, CI & Safety Guarantees

### Automated Verification
Run the full local suite directly with Node.js 18+ (zero `npm install` required):

```bash
node scripts/validate.mjs   # LF/ASCII, manifests, hooks.json, installer parity, rule caps, 4-way sync
node --test                 # 45 tests across hooks, red-team guardrails, installers, and validator
```

Every push to `main`, pull request, and `v*` tag runs [`.github/workflows/ci.yml`](.github/workflows/ci.yml) under read-only `contents: read` permissions across **Linux (Node 18, 20, 22)** and **Windows (PowerShell 5.1 & 7 AST syntax checks, live `install.ps1` smoke tests, and Node 22)** before [`.github/workflows/release.yml`](.github/workflows/release.yml) packages verified `SHA256SUMS` archives.

### Safety Guarantees & Threat Model
- Never overwrites existing `GEMINI.md`, `HANDOVER.md`, `check.sh`, `check.ps1`, or `.agents/` files without explicit confirmation.
- Enforces secret hygiene both in rules and deterministically via `hooks/pre-tool.mjs` (across file writes, symlinks, and shell redirects) on `HANDOVER.md`, `GEMINI.md`, `CLAUDE.md`, `AGENTS.md`, and agent rule/skill folders.
- Blocks writes to `~/.gemini/config/config.json` (`deny`) and prompts before modifying `~/.gemini/config/plugins/nogravity/`, `~/.ssh/`, `~/.aws/`, `~/.gnupg/`, `~/.docker/config.json`, `~/.git-credentials`, or `.git/hooks/` (`ask`).
- Prompts before running destructive shell/git/infra/DB commands, RCE pipes (`curl | bash`, `iwr | iex`), and credential-exfiltration patterns via `hooks/pre-tool.mjs` (backed by a 4-layer red-team & benign false-positive suite in `tests/guardrails-redteam.test.mjs`).
- Never silently stages or commits newly created or updated `.agents/skills/` files before human review (enforced in both `skills-policy.md` and `hooks/pre-tool.mjs`).
- Never runs destructive or auto-fixing commands (`--fix`, deploys, migrations, or external mutations) inside `check.sh` / `check.ps1` or verification checks, and catches shell-based code edits (`sed -i`, scripts) via content-only SHA-256 git worktree fingerprinting in `hooks/post-tool.mjs`.
- **Honest sandbox boundary (defense in depth):** Deterministic `PreToolUse` hooks are a fast, 0-token **seatbelt** against accidental agent mistakes and common prompt-injection vectors—they are not a kernel firewall against arbitrary scripts or compiled binaries. Pair `nogravity` with OS-level sandboxing (Antigravity's built-in sandbox, `@anthropic-ai/sandbox-runtime` / `srt`, or containers) whenever hard filesystem/network isolation is required.

---

## License

[MIT](LICENSE)
