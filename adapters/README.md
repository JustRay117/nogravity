# Cross-Client Adapters

`nogravity` is native-first for **Google Antigravity**, but its core conventions (`AGENTS.md`, `HANDOVER.md`, `.agents/skills/`, `./check.sh` / `./check.ps1`) and zero-dependency Node hooks (`hooks/*.mjs`) are portable.

The hook scripts auto-detect the host client protocol at runtime:

- **Antigravity:** reads `toolCall`, `conversationId`, `terminationReason`, `continuationActive` and emits `{"decision": "allow" | "deny" | "ask" | "continue", "reason": ...}`.
- **Claude Code & OpenAI Codex CLI:** reads `hook_event_name`, `tool_name`, `tool_input`, `tool_response`, `session_id`, `stop_hook_active` and emits:
  - `PreToolUse`: `{"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny" | "ask", "permissionDecisionReason": "..."}}` (or `{}` when no guardrail trips, so normal client permission prompts are never bypassed).
  - `PostToolUse`: `{}` (tracks edited code files, clears them only on passing read-only verification commands, and tracks non-probe shell failure → recovery cycles).
  - `Stop`: `{"decision": "block", "reason": "..."}` once when code edits remain unverified—or once for an adversarial-review nudge when a brand-new non-test code module (≥150 lines) was created with no test edits in the session—or once for repo-scoped auto-learning reflection (preferring deterministic check graduation over prose bloat, with a `/graduate-gotchas` hint once ≥8 prose gotchas or ≥12 KB `local.md` accumulate) after verified failure recovery in initialized repos (`.agents/rules/local.md`, `GEMINI.md`, `.agents/rules/project.md`, or `CLAUDE.md`/`AGENTS.md` paired with `HANDOVER.md` or a `Lessons already paid for`/`Solved Gotchas` section)—or `{}` when clean / when `stop_hook_active` is `true`.

`adapters/` is never copied into Antigravity's plugin install, so Antigravity users pay zero extra bytes.

> **Copy command portability:** The POSIX snippets below use `cp -i` (prompt before overwriting) instead of `cp -n` to avoid GNU coreutils 9.2–9.4 `-n` exit-code/warning differences. On Windows PowerShell, `cp` aliases `Copy-Item` (which has no `-n`/`-i` flag) — check `Test-Path` before running `Copy-Item` (or create target directories with `New-Item -ItemType Directory -Force`).

---

## Claude Code

1. **Core rules** (Claude Code loads `~/.claude/rules/*.md` unconditionally when no `paths` frontmatter is set and ignores unknown frontmatter keys):
   ```bash
   mkdir -p ~/.claude/rules ~/.claude/skills/init-agent-setup ~/.claude/skills/graduate-gotchas ~/.claude/skills/no-comments ~/.claude/skills/review-now ~/.claude/skills/dockerize ~/.claude/skills/release-versioning/references ~/.claude/skills/github-workflow/references
   cp -i rules/handover.md rules/skills-policy.md rules/verification.md ~/.claude/rules/
   cp -i skills/init-agent-setup/SKILL.md ~/.claude/skills/init-agent-setup/
   cp -i skills/graduate-gotchas/SKILL.md ~/.claude/skills/graduate-gotchas/
   cp -i skills/no-comments/SKILL.md ~/.claude/skills/no-comments/
   cp -i skills/review-now/SKILL.md ~/.claude/skills/review-now/
   cp -i skills/dockerize/SKILL.md ~/.claude/skills/dockerize/
   cp -i skills/release-versioning/SKILL.md ~/.claude/skills/release-versioning/
   cp -i skills/release-versioning/references/VERSIONING.md ~/.claude/skills/release-versioning/references/
   cp -i skills/github-workflow/SKILL.md ~/.claude/skills/github-workflow/
   cp -i skills/github-workflow/references/WORKFLOW.md ~/.claude/skills/github-workflow/references/
   ```
   *(Alternatively, append `adapters/AGENTS.core.md` to `~/.claude/CLAUDE.md`.)*

2. **Deterministic hooks (requires Node.js 18+):**
   Merge the `"hooks"` block from `adapters/claude-code/settings.hooks.json` into `~/.claude/settings.json`, replacing `<NOGRAVITY_DIR>` with the absolute path to your `nogravity` checkout (forward slashes work on Windows too, e.g., `C:/Users/<you>/nogravity`).

---

## OpenAI Codex CLI

1. **Core rules & skills:**
   ```bash
   mkdir -p ~/.codex ~/.agents/skills/init-agent-setup ~/.agents/skills/graduate-gotchas ~/.agents/skills/no-comments ~/.agents/skills/review-now ~/.agents/skills/dockerize ~/.agents/skills/release-versioning/references ~/.agents/skills/github-workflow/references
   cp -i adapters/AGENTS.core.md ~/.codex/AGENTS.md
   cp -i skills/init-agent-setup/SKILL.md ~/.agents/skills/init-agent-setup/
   cp -i skills/graduate-gotchas/SKILL.md ~/.agents/skills/graduate-gotchas/
   cp -i skills/no-comments/SKILL.md ~/.agents/skills/no-comments/
   cp -i skills/review-now/SKILL.md ~/.agents/skills/review-now/
   cp -i skills/dockerize/SKILL.md ~/.agents/skills/dockerize/
   cp -i skills/release-versioning/SKILL.md ~/.agents/skills/release-versioning/
   cp -i skills/release-versioning/references/VERSIONING.md ~/.agents/skills/release-versioning/references/
   cp -i skills/github-workflow/SKILL.md ~/.agents/skills/github-workflow/
   cp -i skills/github-workflow/references/WORKFLOW.md ~/.agents/skills/github-workflow/references/
   ```
   *(If `~/.codex/AGENTS.md` already exists, append `adapters/AGENTS.core.md` instead of overwriting.)*

2. **Deterministic hooks (requires Node.js 18+):**
   Copy `adapters/codex/hooks.json` to `~/.codex/hooks.json` (or merge into an existing `hooks.json`), replacing `<NOGRAVITY_DIR>` with your checkout path, then approve the hook trust prompt in Codex.

---

## OpenCode

OpenCode natively reads `~/.config/opencode/AGENTS.md` and `~/.agents/skills/`:

```bash
mkdir -p ~/.config/opencode ~/.agents/skills/init-agent-setup ~/.agents/skills/graduate-gotchas ~/.agents/skills/no-comments ~/.agents/skills/review-now ~/.agents/skills/dockerize ~/.agents/skills/release-versioning/references ~/.agents/skills/github-workflow/references
cp -i adapters/AGENTS.core.md ~/.config/opencode/AGENTS.md
cp -i skills/init-agent-setup/SKILL.md ~/.agents/skills/init-agent-setup/
cp -i skills/graduate-gotchas/SKILL.md ~/.agents/skills/graduate-gotchas/
cp -i skills/no-comments/SKILL.md ~/.agents/skills/no-comments/
cp -i skills/review-now/SKILL.md ~/.agents/skills/review-now/
cp -i skills/dockerize/SKILL.md ~/.agents/skills/dockerize/
cp -i skills/release-versioning/SKILL.md ~/.agents/skills/release-versioning/
cp -i skills/release-versioning/references/VERSIONING.md ~/.agents/skills/release-versioning/references/
cp -i skills/github-workflow/SKILL.md ~/.agents/skills/github-workflow/
cp -i skills/github-workflow/references/WORKFLOW.md ~/.agents/skills/github-workflow/references/
```

*(If `~/.config/opencode/AGENTS.md` already exists, append `adapters/AGENTS.core.md` instead of overwriting. Runtime `hooks/*.mjs` adapters are currently scoped to Antigravity, Claude Code, and OpenAI Codex CLI; OpenCode uses the portable rules and skills layer.)*

---

## Cursor

Cursor supports root `AGENTS.md` and `.agents/skills/` directly. For global or per-repo rule reuse:

- Copy `adapters/AGENTS.core.md` into your project `AGENTS.md` (or User Rules), and copy `skills/init-agent-setup/SKILL.md`, `skills/graduate-gotchas/SKILL.md`, `skills/no-comments/SKILL.md`, `skills/review-now/SKILL.md`, `skills/dockerize/SKILL.md`, `skills/release-versioning/` (`SKILL.md` + `references/VERSIONING.md`), and `skills/github-workflow/` (`SKILL.md` + `references/WORKFLOW.md`) into `.agents/skills/` when bootstrapping or auditing repos.
- *(Runtime `hooks/*.mjs` adapters are currently scoped to Antigravity, Claude Code, and OpenAI Codex CLI; Cursor uses the portable rules and skills layer.)*

---

## Keeping `adapters/AGENTS.core.md` in Sync

Never edit `adapters/AGENTS.core.md` directly — edit `rules/{handover,skills-policy,verification}.md` (and `config/rules/`) instead. CI in `.github/workflows/release.yml` verifies exact sync across all copies.
