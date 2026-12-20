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
