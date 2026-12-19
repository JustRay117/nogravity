# nogravity

**Weightless agent harness for Google Antigravity** — native plugin (`plugin.json`), deterministic lifecycle hooks (`hooks.json`), rolling handovers, and read-only verification in **~6.7 KB core** (~9.0 KB with both optional rules), across **Linux, macOS, WSL, and native Windows**.

Run `/init-agent-setup` in any new or uninitialized repository to scaffold project memory, session handovers, private local topology notes, repeatable skills, and a non-destructive `check.sh` / `check.ps1`—without bloating your context window, overwriting existing files, or polluting shared repos.

---

## Why `nogravity`?

Heavy agent frameworks often chew through context windows with huge rule catalogs or multiply quota burn by spawning subagents on every task. **`nogravity`** takes the opposite approach—minimal always-on weight paired with lightweight, fail-open deterministic hooks:

- **Native Antigravity plugin + cross-platform:** Ships with `plugin.json`, `hooks.json`, `install.sh` (POSIX), and `install.ps1` (Windows PowerShell 5.1 / 7+), plus `.gitattributes` to prevent CRLF drift on Windows clones.
- **Weightless always-on footprint:** The 3 core rules total **~6.7 KB (~1.7k–1.9k tokens)**; adding both optional rules brings it to **~9.0 KB (~2.3k–2.5k tokens)**—roughly 9–13% of Antigravity's 20,000-token `always_on` budget, sitting cleanly in prompt cache after turn 1.
- **Deterministic guardrails (`hooks.json`):** Zero-dependency Node.js `.mjs` hooks back up the rules in code—blocking raw secrets from entering `HANDOVER.md`/`GEMINI.md`/`.agents/`, prompting before staging/committing `.agents/skills/`, and nudging once on `Stop` if code was edited without running verification.
- **Zero opt-in leaks:** Global rules stay silent in untouched or third-party repositories (even upstream repos that ship `.agents/`). They never auto-create `HANDOVER.md` or `.agents/skills/` unless a repo is initialized for this workflow (or you explicitly ask).
- **Verified before claiming "done":** `verification.md` requires fresh, observed command output *after* the final edit—catching stale passes, treating all-`SKIP` runs as unverified, forbidding raw passing log dumps, skipping pure prose edits, and stating explicitly whenever something could not be verified.
- **Shared-repo etiquette:** Detects multi-contributor/multi-branch repos upfront in a single pass, offering a personal local-only `info/exclude` mode (worktree-safe via `git rev-parse --git-path`, plus a thin `GEMINI.md` addendum when `AGENTS.md` already exists).
- **Stack-agnostic:** Built for backend, frontend, full-stack, data, and DevOps/infra repos (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `*.sh`, `*.ps1`, `*.tf`, `Makefile`, `justfile`).

---

## Token Footprint

| Layer | Size | Est. Tokens | When It Loads |
| --- | ---: | ---: | --- |
| Core `always_on` rules (3 files) | ~6.7 KB | ~1.7k–1.9k | Every session (prompt-cached after turn 1) |
| Optional loose rules (`graphify.md` + `git-commands.md`) | ~2.3 KB | ~0.6k–0.7k | Only if installed (~9.0 KB total w/ core) |
| Deterministic hooks (`hooks.json` + `hooks/*.mjs`) | 0 tokens | 0 | Runs out-of-band on matching tool/stop events (fails open if `node` absent) |
| `init-agent-setup/SKILL.md` | ~11.6 KB | ~2.9k–3.1k | Only when running `/init-agent-setup` |
| `.agents/rules/local.md` (`model_decision`) | ≤15 KB cap | On demand | Only when local paths/topology are needed (rotates to `.agents/local-history.md`) |
| `GEMINI.md` + `HANDOVER.md` (<150 lines) | Varies | ~0.8k–2.0k | Only in initialized repositories |
| `ANTIGRAVITY-INIT-SETUP.md` | ~35 KB | 0 | Standalone reference / backup doc only |

---

## Requirements

- **Linux, macOS, WSL, or Windows (PowerShell 5.1 / 7+)** — works natively across all four environments.
- **Google Antigravity** with access to `~/.gemini/config/` (Windows: `%USERPROFILE%\.gemini\config\`).
- **Optional — Node.js 18+** for deterministic lifecycle hooks (`hooks.json`). If `node` is not installed, Antigravity hooks fail open gracefully and all prompt rules continue working normally.

---

## Repository Structure

```text
.
├── .github/workflows/
│   └── release.yml                  # Validates rules/skills/plugin/hooks, checks 3-way sync, publishes Releases
├── .gitattributes                   # Enforces LF line endings on Windows/macOS/Linux clones
├── plugin.json                      # Native Antigravity plugin manifest (validated via agy plugin validate)
├── hooks.json                       # Deterministic PreToolUse / PostToolUse / Stop lifecycle hooks
├── assets/
│   └── logo.svg                     # Plugin icon (square transparent SVG)
├── hooks/
│   ├── lib.mjs                      # Shared cross-platform path/secret/verification helpers (zero deps)
│   ├── pre-tool.mjs                 # Blocks raw secrets in memory/rules; asks before staging .agents/skills/
│   ├── post-tool.mjs                # Tracks dirty code edits vs. passing read-only verification commands
│   └── stop-verify.mjs              # Nudges once on Stop if code edits remain unverified
├── rules/                           # Plugin-bundled universal core rules (CI-synced with config/rules/)
│   ├── handover.md
│   ├── skills-policy.md
│   └── verification.md
├── skills/
│   └── init-agent-setup/
│       └── SKILL.md                 # Plugin-bundled /init-agent-setup skill (CI-synced with config/skills/)
├── config/                          # Classic 1.x loose-file layout (backwards compatible)
│   ├── rules/
│   │   ├── handover.md              # Core: session handover read/update + git staleness (~2.8 KB)
│   │   ├── skills-policy.md         # Core: anti-bloat policy for project skills (~1.9 KB)
│   │   ├── verification.md          # Core: fresh verification before claiming done (~2.0 KB)
│   │   ├── graphify.md              # Optional: global code-graph navigation fallback (~1.0 KB)
│   │   └── git-commands.md          # Optional: BypassSandbox rule for RO .git/ sandboxes (~1.3 KB)
│   └── skills/
│       └── init-agent-setup/
│           └── SKILL.md
├── tests/
│   └── hooks.test.mjs               # Node built-in test suite for all deterministic hooks
├── install.sh                       # Non-destructive Unix/WSL installer (--plugin, --symlink, --uninstall)
├── install.ps1                      # Non-destructive Windows PowerShell 5.1/7+ installer (-Plugin, -Uninstall)
├── ANTIGRAVITY-INIT-SETUP.md        # Single-file reference & copy-paste backup (drift-checked in CI)
├── LICENSE                          # MIT License
└── README.md
```

---

## Quick Install

Pin installs to a release tag (e.g., `v1.1.0`) so future changes on `main` don't surprise you. See [Releases](https://github.com/JustRay117/nogravity/releases) for `.tar.gz`/`.zip` archives (directly valid as Antigravity plugins) and `SHA256SUMS`.

### Option 1: Native Antigravity Plugin (Recommended — Linux, macOS, WSL, Windows)

Installs the universal core rules, `/init-agent-setup` skill, and deterministic `hooks.json` as a single toggleable plugin under `plugins/nogravity/` (manageable from Antigravity's **Customizations / Plugins** UI or `agy plugin`).

**Via Antigravity CLI (`agy`):**

```bash
git clone --branch v1.1.0 --depth 1 https://github.com/JustRay117/nogravity.git
agy plugin install ./nogravity
```

**Or via the non-destructive installer scripts:**

Linux / macOS / WSL:

```bash
git clone --branch v1.1.0 --depth 1 https://github.com/JustRay117/nogravity.git
cd nogravity
./install.sh --plugin --dry-run
./install.sh --plugin

# Optional: also add machine-specific loose git-commands.md (RO .git/ sandboxes)
./install.sh --plugin --with-git-commands
```

Windows (PowerShell):

```powershell
git clone --branch v1.1.0 --depth 1 https://github.com/JustRay117/nogravity.git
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

# Or via installer (skips modified files unless --force / -Force):
./install.sh --plugin --uninstall
.\install.ps1 -Plugin -Uninstall
```

### Option 2: Classic Loose-File Install (1.x compatible, rules + skill without hooks)

Linux / macOS / WSL:

```bash
git clone --branch v1.1.0 --depth 1 https://github.com/JustRay117/nogravity.git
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

Windows (PowerShell):

```powershell
git clone --branch v1.1.0 --depth 1 https://github.com/JustRay117/nogravity.git
Set-Location nogravity
.\install.ps1 -DryRun
.\install.ps1

# Optional rules / uninstall:
.\install.ps1 -WithGraphify
.\install.ps1 -Uninstall
```

Both installers skip differing files by default (pass `--force` / `-Force` only after reviewing) and record the installed version in `.nogravity-version`.

### Option 3: Let Antigravity install it for you

Give `ANTIGRAVITY-INIT-SETUP.md` to Antigravity and paste:

> Read `ANTIGRAVITY-INIT-SETUP.md` and create the 4 core files (3 rules + `SKILL.md`) from Section 6 at their exact paths under `~/.gemini/config/` (`%USERPROFILE%\.gemini\config\` on Windows). Do not overwrite existing files without asking. Ask me first whether to also include the 2 optional rules (`graphify.md`, only needed globally if you run Graphify without `/init-agent-setup`, and `git-commands.md`, only needed when the terminal sandbox mounts `.git/` read-only or blocks network access).

---

## Deterministic Lifecycle Hooks (`hooks.json`)

When installed as a plugin, `nogravity` registers three narrow, zero-dependency Node.js hooks (`node hooks/*.mjs`, running identically under Unix `sh -c` and Windows `cmd /c`):

| Event | Matcher | What it enforces |
| --- | --- | --- |
| `PreToolUse` | File write/edit tools & `run_command` | **Secret guard:** hard-denies writes containing high-confidence credential patterns (PEM private keys, AWS `AKIA`, GitHub `ghp_`/`github_pat_`, Google `AIza`, `sk-proj-`/`sk-ant-`/`sk-live_`, Slack tokens, JWTs) to `HANDOVER.md`, `GEMINI.md`, `AGENTS.md`, or `.agents/`.<br>**Skills review gate:** prompts (`ask`) whenever `git add` / `git commit` stages or commits non-`.gitkeep` files under `.agents/skills/`. |
| `PostToolUse` | File write/edit tools & `run_command` | Tracks edited code/config files per conversation in `artifactDirectoryPath/scratch/` (ignoring pure prose/markdown edits like `HANDOVER.md`), and clears the dirty list only when a read-only verification command succeeds (ignoring failed runs and `--fix`/`--write` flags). |
| `Stop` | Turn completion | If `terminationReason == "NO_TOOL_CALL"`, `continuationActive == false`, and edited code/config files remain unverified, nudges the agent **once** to run `./check.sh` / `./check.ps1` (or state explicitly what could not be verified). Never loops. |

Hooks are intentionally narrow (never `"matcher": "*"` or `PreInvocation`) to avoid per-step latency, and fail open if `node` is unavailable.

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
| `GEMINI.md` | Project summary, hard safety rules, layout table, lessons learned, and pointers to `.agents/rules/`. Becomes a thin Antigravity-only addendum if `AGENTS.md` already exists. | Committed (or git `info/exclude` on local-only shared repos) |
| `HANDOVER.md` | Rolling `<150`-line, 7-section session snapshot updated in place after checks pass or wrap-up. | Committed on solo repos; optional ignore on shared repos |
| `.agents/rules/local.md` | `model_decision` rule for non-secret local paths, hostnames, ports, and machine quirks. Rotates past ~15 KB to `.agents/local-history.md`. | Ignored |
| `.agents/skills/` | Project-specific repeatable runbooks (3+ step workflows), auto-maintained with review-before-commit safety. | `.gitkeep` on committed setups |
| `check.sh` / `check.ps1` | Strictly read-only verification script (`--strict` / `-Strict` flag). Delegates to `Makefile`, `justfile`, or `package.json` after confirming read-only definitions. | Committed (or skipped/local on shared repos) |
| `graphify-out/` *(optional)* | Offered on medium/large repos for symbol/call-graph navigation (`def`, `callers`, `callees`, `chain`) with per-repo `.agents/rules/graphify.md` (when not installed globally) and worktree-safe hook detection (Husky, Lefthook, `pre-commit`). | Ignored |

At the end of setup, the skill verifies rule byte caps (`< 24,000` bytes) across Unix and PowerShell, YAML frontmatter, check-script execution, and ignore patterns via `git check-ignore -vn` (checking for both `::` misses and `!` negations).

---

## When to Use (and When to Skip)

- **Best for:** Any repository you work on across multiple sessions—backend services, frontend apps, full-stack projects, libraries, or DevOps/infrastructure repos.
- **Skip `/init-agent-setup` on:** Throwaway 1-file scripts or quick experiments. The global layer stays out of your way automatically while still protecting verification and secret hygiene.
- **Need multi-hour autonomous orchestration?** `nogravity` intentionally avoids forced subagent pipelines to preserve quota and speed; pair it with Antigravity's built-in `/plan` and `/grill-me` commands when designing larger features.

---

## Optional Integrations

- **Graphify:** `/init-agent-setup` scaffolds `.agents/rules/graphify.md` per-repo when Graphify is enabled (paying zero global tokens in non-Graphify repos). Install `config/rules/graphify.md` globally only if you run Graphify outside `/init-agent-setup` (it is a safe no-op unless `graphify-out/graph.json` exists). Install the local `graphify` CLI separately for offline code-graph navigation.
- **Sandbox Git Rule:** `config/rules/git-commands.md` is intentionally kept out of the universal plugin—install it only on machines where the terminal sandbox mounts `.git/` read-only or blocks network access (`./install.sh --plugin --with-git-commands`).

---

## Safety Guarantees

- Never overwrites existing `GEMINI.md`, `HANDOVER.md`, `check.sh`, `check.ps1`, or `.agents/` files without explicit confirmation.
- Never writes secrets, passwords, tokens, `.env` values, or private IPs into committed files—and enforces secret hygiene both in rules and deterministically via `hooks/pre-tool.mjs` on `HANDOVER.md`, `GEMINI.md`, `AGENTS.md`, and `.agents/`.
- Never silently stages or commits newly created or updated `.agents/skills/` files before human review (enforced in both `skills-policy.md` and `hooks/pre-tool.mjs`).
- Never runs destructive or auto-fixing commands (`--fix`, deploys, migrations, or external mutations) inside `check.sh` / `check.ps1` or verification checks.

---

## License

[MIT](LICENSE)
