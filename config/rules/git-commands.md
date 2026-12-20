---
trigger: always_on
description: Run any command that writes to .git/ or uses git networking directly with BypassSandbox: true.
---

# Git Commands Execution Rule

On this machine, the terminal sandbox mounts `.git/` read-only and blocks network access.

- Keep **read-only git commands** (`status`, `diff`, `log`, `show`, `rev-parse`, `ls-files`, `check-ignore`, `tag -l`, `branch --list`/`--show-current`, `remote -v`, `config --get`/`--list`) in Standard Sandbox Mode (`BypassSandbox: false`).
- Run **any other git command that writes to `.git/` or uses the network** (e.g., `add`, `commit`, `push`, `pull`, `fetch`, `checkout`/`switch`, `merge`, `rebase`, `reset`, `stash`, `worktree`, or mutating `branch`/`tag`/`remote`/`config` flags) directly with `BypassSandbox: true` instead of attempting it in the sandbox first — still confirm destructive variants (e.g., `--hard`, `--force`, `clean -f`) with the user before running.
- Also use `BypassSandbox: true` for explicit git-metadata operations (edits to `info/exclude` or trusted hook installers like `graphify hook install`).
- Keep `git add`, `git commit`, and `git push` as separate, prefix-matchable commands run directly from the workspace root — do not chain them with `&&` or `;`, do not prefix with `cd <dir> &&` or `cd <dir>;`, and avoid `git -C <dir>` unless targeting a repo outside the workspace root.
