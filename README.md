# nogravity

**A lightweight, verifiable agent harness for Google Antigravity** (with thin adapters for **Claude Code, OpenAI Codex CLI, OpenCode, and Cursor**).

`nogravity` gives coding agents session continuity, evidence-first verification, repo-scoped self-improvement, and deterministic safety guardrails—in **~9.8 KB of always-on rules** and **0-token Node.js lifecycle hooks**, across **Linux, macOS, WSL, and Windows**.

---

## Problems It Solves

| Problem | How `nogravity` Solves It |
| --- | --- |
| **Agents lose context across sessions** | Maintains a rolling `HANDOVER.md` (<150 lines, updated in place with git staleness checks) so every new chat resumes cleanly. |
| **Agents claim fixes without proving them** | Enforces inspect-before-assert rules and tracks edited code/config files via hooks, nudging once on `Stop` if changes aren't verified. |
| **Agents repeat the same repo mistakes** | Auto-logs non-obvious recoveries as 1-line **Solved Gotchas**, then `/graduate-gotchas` turns repeatable traps into real tests, lint rules, or `check.sh` checks. |
| **Silent logic bugs, comment slop, & flaky builds/releases** | Ships focused on-demand skills (`/review-now`, `/no-comments`, `/dockerize`, `/release-versioning`, `/github-workflow`) that cost 0 tokens until invoked. |
| **Secret leaks & destructive commands** | Zero-dependency `PreToolUse` hooks block credentials in memory/rule writes, guard sensitive paths, and prompt before destructive commands or committing unreviewed skills. |
| **Token bloat & polluted team repos** | Keeps core rules under ~9.8 KB (~12–14% of Antigravity's `always_on` budget), stays silent in third-party repos, and defaults to local-only git `info/exclude`. |

---

## Features

### 1. Core Rules (~9.8 KB always-on)

Loaded every session and prompt-cache friendly:

- **`handover.md`** — Rolling session handover (`HANDOVER.md`) + automatic 1-line **Solved Gotcha** logging in initialized repos.
- **`verification.md`** — Inspect before claiming, verify after final edits with read-only checks (`./check.sh` / `./check.ps1`), check negative/boundary paths, and explicitly report anything unverified.
- **`skills-policy.md`** — Keeps repo-specific `.agents/skills/` runbooks lean, secret-free, and human-reviewed before committing.
- **Optional loose rules (~2.8 KB total):** `graphify.md` (code-graph navigation when `graphify-out/graph.json` exists) and `git-commands.md` (for sandboxed IDE terminals with read-only `.git/`).

### 2. On-Demand Skills (0 tokens until called)

| Skill | What It Does |
| --- | --- |
| `/init-agent-setup` | Scaffolds `GEMINI.md` (or `.agents/rules/project.md`), `HANDOVER.md`, `.agents/rules/local.md`, `.agents/skills/`, a read-only 3-tier `check.sh`/`check.ps1`, and optional Graphify—local-only via `info/exclude` by default. |
| `/review-now` | Runs a fresh read-only adversarial audit across 7 failure classes (fail-open errors, vacuous passes, parser quirks, state clobbering, collisions, falsy/boundary bugs, inherited unsafe patterns) and proves fixes with offline unit tests. Supports diff mode and whole-codebase Map -> Slice mode. |
| `/no-comments` | Audits diffs or selected files in a read-only pass to strip AI comment slop, dead commented-out code, and lazy suppressions while preserving legitimate directives/invariants. |
| `/graduate-gotchas` | Audits accumulated prose gotchas and graduates mechanically checkable ones into deterministic tests, lint rules, or `check.sh`/`check.ps1` checks, then prunes redundant prose. |
| `/dockerize` | Designs, audits, refactors, and verifies production-grade Dockerfiles, `.dockerignore` files, Compose files, and container CI builds across `.NET`, `Java`, `Go`, `Rust`, `Node/TS`, `Python`, and `PHP`. |
| `/release-versioning` | Standardizes immutable container release tags (`v<YYYY.MM.DD>.<run>-<sha>@sha256:...`), registry least-privilege auth, OCI/`APP_VERSION` + `/health` + `/ready` + `/version.json` contracts, rollback rules, and Swarm / K8s+Argo CD / static CDN deploy adapters. |
| `/github-workflow` | Designs and hardens 3-stage parallel GitHub Actions CI/CD workflows (TruffleHog, Trivy IaC/image, Opengrep SAST, transitive dep audit, SBOM + `provenance: mode=max`), `.github/dependabot.yml`, `.trivyignore`, and `scripts/ci-local.sh`. |

### 3. Deterministic Lifecycle Hooks (`hooks.json`, 0 prompt tokens)

Zero-dependency Node.js 18+ hooks that run out of band (fail open cleanly if `node` is not installed):

| Hook | What It Enforces |
| --- | --- |
| `PreToolUse` | **Secret guard (`deny`)** on agent memory/rule files (`HANDOVER.md`, `GEMINI.md`, `.agents/`, etc.); **protected-path guard** (`deny` on `~/.gemini/config/config.json`, `ask` on SSH/AWS/Docker/git credentials & hooks); **destructive-command guard (`ask`)** for dangerous git/shell/infra/DB operations and RCE pipes; **skills gate (`ask`)** before staging or committing `.agents/skills/`. Auto-boosts with `dcg` and `gitleaks` if installed on `PATH`. |
| `PostToolUse` | Tracks edited code/config files (including `apply_patch` and shell-based edits via worktree fingerprinting), clears dirty state only when a real read-only verification command succeeds, and detects failure -> recovery cycles. |
| `Stop` | Nudges **once** if code edits remain unverified, if a brand-new ≥150-line non-test module has no tests (suggesting `/review-now`), or if a non-trivial failure recovery hasn't been logged/graduated in an initialized repo. Never loops; stays silent in uninitialized repos. |

> **Defense in depth:** `PreToolUse` hooks are a fast 0-token seatbelt against accidental mistakes and common prompt injections—not an OS sandbox. Pair with Antigravity's sandbox or containers when hard filesystem/network isolation is required.

---

## Requirements

- **OS:** Linux, macOS, WSL, or native Windows (PowerShell 5.1 / 7+).
- **Client:** Google Antigravity (`~/.gemini/config/`), or Claude Code, OpenAI Codex CLI, OpenCode, or Cursor via [`adapters/`](adapters/README.md).
- **Optional:** Node.js 18+ for deterministic hooks (prompt rules and skills work without it).

---

## Quick Install

Pin installs to a release tag (e.g., `v1.8.1`) or download `.tar.gz`/`.zip` archives with `SHA256SUMS` from [Releases](https://github.com/JustRay117/nogravity/releases).

### Native Antigravity Plugin (Recommended)

Installs the 3 core rules, all 7 skills, and `hooks.json` as a single toggleable plugin under `plugins/nogravity/`.

**Via Antigravity CLI:**

```bash
git clone --branch v1.8.1 --depth 1 https://github.com/JustRay117/nogravity.git
agy plugin install ./nogravity
```

**Or via the non-destructive installers:**

```bash
# Linux / macOS / WSL
git clone --branch v1.8.1 --depth 1 https://github.com/JustRay117/nogravity.git
cd nogravity
./install.sh --plugin --dry-run
./install.sh --plugin
```

```powershell
# Windows (PowerShell 5.1 or 7+)
git clone --branch v1.8.1 --depth 1 https://github.com/JustRay117/nogravity.git
Set-Location nogravity
.\install.ps1 -Plugin -DryRun
.\install.ps1 -Plugin
```

Useful installer flags:
- `--with-git-commands` / `-WithGitCommands` or `--with-graphify` / `-WithGraphify` (or `--all` / `-All`) — also install optional loose rules.
- `--symlink` / `-Symlink` — link directly to a `main` clone for `git pull` upgrades.
- `--uninstall` / `-Uninstall` — remove cleanly (skips locally modified files unless `--force` / `-Force`).

### Other Install Options

- **Classic loose-file install (rules + skills without hooks):** run `./install.sh` or `.\install.ps1` without `--plugin`.
- **Single-file copy-paste reference:** [`ANTIGRAVITY-INIT-SETUP.md`](ANTIGRAVITY-INIT-SETUP.md) contains all rules and skills in Section 6 (drift-checked in CI).
- **Claude Code, Codex CLI, OpenCode, Cursor:** see [`adapters/README.md`](adapters/README.md) for drop-in rule, skill, and hook configs.

---

## Quick Start

Open any repository in Antigravity and run:

```text
/init-agent-setup
```

It inspects your repo and non-destructively scaffolds (excluded locally via git `info/exclude` by default, so `git status` stays clean unless you ask to commit):

- `GEMINI.md` *(or `.agents/rules/project.md` in plugin repos)* — concise project context, hard rules, and lessons learned.
- `HANDOVER.md` — rolling session snapshot.
- `.agents/rules/local.md` — private local paths/topology and auto-logged gotchas (always git-excluded, rotates past ~15 KB).
- `.agents/skills/` — repo-specific repeatable runbooks.
- `check.sh` / `check.ps1` — read-only syntax, symbol/type, and offline test verification script.

From there, use `/review-now` before shipping tricky changes, `/no-comments` before committing, `/graduate-gotchas` when prose gotchas pile up, `/dockerize` for containers, `/release-versioning` for version/deploy contracts, and `/github-workflow` for GitHub Actions CI/CD pipelines.

---

## Local Verification

Run the full validator and test suite with Node.js 18+ (zero `npm install` needed):

```bash
node scripts/validate.mjs
node --test
```

Every push and release tag is tested in [`.github/workflows/ci.yml`](.github/workflows/ci.yml) across Linux (Node 18/20/22) and Windows (PowerShell 5.1/7 + Node 22).

---

## License

[MIT](LICENSE)
