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
