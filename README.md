# nogravity

**Weightless agent harness for Google Antigravity** — rules, rolling handovers, and read-only verification in **~6.5 KB core** (~8.7 KB with both optional rules).

Run `/init-agent-setup` in any new or uninitialized repository to scaffold project memory, session handovers, private local topology notes, repeatable skills, and a non-destructive `check.sh`—without bloating your context window, overwriting existing files, or polluting shared repos.

---

## Why `nogravity`?

Heavy agent frameworks often chew through context windows with huge rule catalogs or multiply quota burn by spawning subagents on every task. **`nogravity`** takes the opposite approach—minimal always-on weight with high-signal guardrails:

- **Weightless always-on footprint:** The 3 core rules total **~6.5 KB (~1.7k–1.8k tokens)**; adding both optional rules brings it to **~8.7 KB (~2.3k–2.5k tokens)**—roughly 9–13% of Antigravity's 20,000-token `always_on` budget, sitting cleanly in prompt cache after turn 1.
- **Zero opt-in leaks:** Global rules stay silent in untouched or third-party repositories. They never auto-create `HANDOVER.md` or `.agents/skills/` unless a repo is already initialized (or you explicitly ask).
- **Verified before claiming "done":** `verification.md` requires fresh, observed command output *after* the final edit—catching stale passes, forbidding raw passing log dumps, skipping pure prose edits, and stating explicitly whenever something could not be verified.
- **Shared-repo etiquette:** Detects multi-contributor/multi-branch repos upfront in a single pass, offering a personal local-only `.git/info/exclude` mode (plus thin `GEMINI.md` wrapping when `AGENTS.md` already exists).
- **Secret & sandbox hygiene:** Separates git-leak prevention from model-context exposure (no raw credentials even in gitignored `local.md`), keeps `check.sh` strictly read-only, and avoids sandbox trial-and-error on `.git/` writes.
- **Stack-agnostic:** Built for backend, frontend, full-stack, data, and DevOps/infra repos (`package.json`, `pyproject.toml`, `go.mod`, `Cargo.toml`, `*.sh`, `*.tf`, `Makefile`, `justfile`).

---

## Token Footprint

| Layer | Size | Est. Tokens | When It Loads |
| --- | ---: | ---: | --- |
| Core `always_on` rules (3 files) | ~6.5 KB | ~1.7k–1.8k | Every session (prompt-cached after turn 1) |
| Optional rules (`graphify.md` + `git-commands.md`) | ~2.2 KB | ~0.6k–0.7k | Only if installed (~8.7 KB total w/ core) |
| `init-agent-setup/SKILL.md` | ~9.5 KB | ~2.4k–2.6k | Only when running `/init-agent-setup` |
| `.agents/rules/local.md` (`model_decision`) | ≤15 KB cap | On demand | Only when local paths/topology are needed (rotates to `.agents/local-history.md`) |
| `GEMINI.md` + `HANDOVER.md` (<150 lines) | Varies | ~0.8k–2.0k | Only in initialized repositories |
| `ANTIGRAVITY-INIT-SETUP.md` | ~30 KB | 0 | Standalone reference / backup doc only |

---

## Requirements

- **Linux, macOS, or WSL** — `install.sh`, `check.sh`, and `~/.gemini/config/` paths assume a POSIX shell environment (native Windows PowerShell is not currently targeted).
- **Google Antigravity** with access to `~/.gemini/config/`.

---

## Repository Structure

```text
.
├── .github/workflows/
│   └── release.yml              # Validates rules/skills, checks monolith drift, publishes GitHub Releases
├── config/
│   ├── rules/
│   │   ├── handover.md          # Core: session handover read/update + git staleness (~2.9 KB)
│   │   ├── skills-policy.md     # Core: anti-bloat policy for project skills (~1.8 KB)
│   │   ├── verification.md      # Core: fresh verification before claiming done (~1.8 KB)
│   │   ├── graphify.md          # Optional: code-graph navigation fallback (~0.9 KB)
│   │   └── git-commands.md      # Optional: BypassSandbox rule for RO .git/ sandboxes (~1.3 KB)
│   └── skills/
│       └── init-agent-setup/
│           └── SKILL.md         # The /init-agent-setup scaffolding skill
├── install.sh                   # Non-destructive installer (--dry-run, --symlink, optional flags)
├── ANTIGRAVITY-INIT-SETUP.md    # Single-file reference & copy-paste backup (drift-checked in CI)
├── LICENSE                      # MIT License
└── README.md
```

---

## Quick Install

Pin installs to a release tag (e.g., `v1.0.0`) so future breaking changes on `main` don't surprise you. See [Releases](https://github.com/JustRay117/nogravity/releases) for archives and `SHA256SUMS`.

### Option 1: Non-destructive installer (`install.sh`, Recommended)

```bash
git clone --branch v1.0.0 --depth 1 https://github.com/JustRay117/nogravity.git
cd nogravity

# Preview what will be installed (core 3 rules + /init-agent-setup skill)
./install.sh --dry-run

# Copy core files without overwriting existing files
./install.sh

# Optional: include graphify.md and/or git-commands.md
./install.sh --with-graphify
./install.sh --with-git-commands
./install.sh --all
```

**Want `git pull` upgrades?** Clone `main` (without `--branch`, which leaves a detached `HEAD`) and install with `--symlink`:

```bash
git clone https://github.com/JustRay117/nogravity.git
cd nogravity
./install.sh --symlink
# Later, to update:
git pull
```

*(If you cloned a pinned tag instead, upgrade via `git fetch --tags && git checkout <tag>`.)*

`install.sh` skips differing files by default (pass `--force` only after reviewing) and records the installed version in `~/.gemini/config/.nogravity-version`.

**Uninstall:** preview or remove unmodified files/symlinks installed from this checkout (modified files are skipped unless `--force` is passed):

```bash
./install.sh --uninstall --dry-run
./install.sh --uninstall
```

### Option 2: Copy manually to `~/.gemini/config/`

```bash
git clone --branch v1.0.0 --depth 1 https://github.com/JustRay117/nogravity.git
cd nogravity

mkdir -p ~/.gemini/config/rules ~/.gemini/config/skills/init-agent-setup

cp config/rules/handover.md \
   config/rules/skills-policy.md \
   config/rules/verification.md \
   ~/.gemini/config/rules/

cp config/skills/init-agent-setup/SKILL.md \
   ~/.gemini/config/skills/init-agent-setup/
```

**Optional rules:**

```bash
# Code-graph navigation (~0.9 KB; safe no-op unless graphify-out/graph.json exists)
cp config/rules/graphify.md ~/.gemini/config/rules/

# Only if your Antigravity terminal sandbox mounts .git/ read-only or blocks network access
cp config/rules/git-commands.md ~/.gemini/config/rules/
```

### Option 3: Let Antigravity install it for you

Give `ANTIGRAVITY-INIT-SETUP.md` to Antigravity and paste:

> Read `ANTIGRAVITY-INIT-SETUP.md` and create the 4 core files (3 rules + `SKILL.md`) from Section 6 at their exact paths under `~/.gemini/config/`. Do not overwrite existing files without asking. Ask me first whether to also include the 2 optional rules (`graphify.md`, a ~0.9 KB no-op without `graphify-out/graph.json`, and `git-commands.md`, only needed when the terminal sandbox mounts `.git/` read-only or blocks network access).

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
| `GEMINI.md` | Project summary, hard safety rules, layout table, lessons learned, and pointers to `.agents/rules/`. Becomes a thin wrapper if `AGENTS.md` already exists. | Committed (or `.git/info/exclude` on local-only shared repos) |
| `HANDOVER.md` | Rolling `<150`-line, 7-section session snapshot updated in place after checks pass or wrap-up. | Committed on solo repos; optional ignore on shared repos |
| `.agents/rules/local.md` | `model_decision` rule for non-secret local paths, hostnames, ports, and machine quirks. Rotates past ~15 KB to `.agents/local-history.md`. | Ignored |
| `.agents/skills/` | Project-specific repeatable runbooks (3+ step workflows), auto-maintained with review-before-commit safety. | `.gitkeep` on committed setups |
| `check.sh` | Strictly read-only verification script (`set -uo pipefail`, `--strict` flag). Delegates to `Makefile`, `justfile`, or `package.json` when present. | Committed (or skipped/local on shared repos) |
| `graphify-out/` *(optional)* | Offered on medium/large repos for symbol/call-graph navigation (`def`, `callers`, `callees`, `chain`) with hook-manager detection (Husky, Lefthook, `pre-commit`). | Ignored |

At the end of setup, the skill verifies rule byte caps (`< 24,000` bytes), YAML frontmatter, `./check.sh` execution, and ignore patterns via `git check-ignore -vn` (checking for both `::` misses and `!` negations).

---

## When to Use (and When to Skip)

- **Best for:** Any repository you work on across multiple sessions—backend services, frontend apps, full-stack projects, libraries, or DevOps/infrastructure repos.
- **Skip `/init-agent-setup` on:** Throwaway 1-file scripts or quick experiments. The global layer stays out of your way automatically while still protecting verification and git commands.
- **Need multi-hour autonomous orchestration?** `nogravity` intentionally avoids forced subagent pipelines to preserve quota and speed; pair it with Antigravity's built-in `/plan` and `/grill-me` commands when designing larger features.

---

## Optional Integrations

- **Graphify:** `config/rules/graphify.md` is a safe no-op unless `graphify-out/graph.json` exists in the workspace root. Install the local `graphify` CLI separately if you want offline code-graph navigation on larger codebases.
- **Sandbox Git Rule:** `config/rules/git-commands.md` is environment-specific—skip it if your local terminal sandbox already allows `.git/` writes and git networking.

---

## Safety Guarantees

- Never overwrites existing `GEMINI.md`, `HANDOVER.md`, `check.sh`, or `.agents/` files without explicit confirmation.
- Never writes secrets, passwords, tokens, `.env` values, or private IPs into committed files—and keeps raw credentials out of gitignored `.agents/rules/local.md` to prevent model-context exposure.
- Never runs `git add` or commits newly auto-created or updated `.agents/skills/` files before human review.
- Never runs destructive or auto-fixing commands (`--fix`, deploys, migrations, or external mutations) inside `check.sh` or verification checks.

---

## License

[MIT](LICENSE)
