import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function runHook(scriptRelPath, payload) {
  const stdout = execFileSync(process.execPath, [path.join(ROOT, scriptRelPath)], {
    cwd: ROOT,
    input: JSON.stringify(payload),
    encoding: "utf8",
    timeout: 5000,
  });
  return JSON.parse(stdout.trim());
}

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test("pre-tool denies raw secrets in HANDOVER.md and .agents/rules/local.md", () => {
  const fakeAwsKey = "AKIA" + "IOSFODNN7EXAMPLE";
  const fakeGhToken = "ghp_" + "A".repeat(36);

  const r1 = runHook("hooks/pre-tool.mjs", {
    toolCall: {
      name: "write_file",
      args: {
        Path: "/repo/HANDOVER.md",
        Content: `Key: ${fakeAwsKey}\n`,
      },
    },
  });
  assert.equal(r1.decision, "deny");
  assert.match(r1.reason, /AWS access key ID/);

  // Windows backslash path + edit_file Edits array
  const r2 = runHook("hooks/pre-tool.mjs", {
    toolCall: {
      name: "edit_file",
      args: {
        Path: "C:\\Users\\dev\\repo\\.agents\\rules\\local.md",
        Edits: [{ Target: "old", Replacement: `token=${fakeGhToken}` }],
      },
    },
  });
  assert.equal(r2.decision, "deny");
  assert.match(r2.reason, /GitHub token/);
});

test("pre-tool allows safe memory writes and non-memory source writes", () => {
  const r1 = runHook("hooks/pre-tool.mjs", {
    toolCall: {
      name: "write_file",
      args: {
        Path: "/repo/.agents/rules/local.md",
        Content: "Host: app-staging-01 (use .env for secrets)\n",
      },
    },
  });
  assert.equal(r1.decision, "allow");

  const fakeAwsKey = "AKIA" + "IOSFODNN7EXAMPLE";
  const r2 = runHook("hooks/pre-tool.mjs", {
    toolCall: {
      name: "write_file",
      args: {
        Path: "/repo/tests/fixture.js",
        Content: `const sample = "${fakeAwsKey}";\n`,
      },
    },
  });
  assert.equal(r2.decision, "allow");
});

test("pre-tool asks before staging or committing .agents/skills/ changes (but allows .gitkeep)", () => {
  const r1 = runHook("hooks/pre-tool.mjs", {
    cwd: ROOT,
    toolCall: {
      name: "run_command",
      args: { CommandLine: "git add .agents/skills/deploy/SKILL.md" },
    },
  });
  assert.equal(r1.decision, "ask");

  // Windows path separator
  const r2 = runHook("hooks/pre-tool.mjs", {
    cwd: ROOT,
    toolCall: {
      name: "run_command",
      args: { CommandLine: "git add .agents\\skills\\deploy\\SKILL.md" },
    },
  });
  assert.equal(r2.decision, "ask");

  // .gitkeep alone is allowed
  const r3 = runHook("hooks/pre-tool.mjs", {
    cwd: ROOT,
    toolCall: {
      name: "run_command",
      args: { CommandLine: "git add .agents/skills/.gitkeep" },
    },
  });
  assert.equal(r3.decision, "allow");

  // .gitkeep + actual skill still triggers ask
  const r4 = runHook("hooks/pre-tool.mjs", {
    cwd: ROOT,
    toolCall: {
      name: "run_command",
      args: { CommandLine: "git add .agents/skills/.gitkeep .agents/skills/deploy/SKILL.md" },
    },
  });
  assert.equal(r4.decision, "ask");
});

test("pre-tool asks on destructive git, filesystem, disk, and DB commands without false positives", () => {
  const shouldAsk = [
    "git push --force origin feat",
    "git push -f origin main",
    "git push --force-with-lease origin main",
    "git push --delete origin master",
    "git reset --hard HEAD~1",
    "git clean -fd",
    "git checkout -- .",
    "git checkout .",
    "git restore .",
    "git branch -D feature-x",
    "git stash clear",
    "sudo rm -rf /",
    "rm -rf ~/",
    "rm -rf $HOME",
    "rm -rf .",
    "Remove-Item -Recurse -Force C:\\",
    "rmdir /s /q C:\\Users",
    "dd if=/dev/zero of=/dev/sda bs=1M",
    'psql -c "DROP TABLE users;"',
    'bash -c "git reset --hard"',
    "git status && git clean -fdx",
  ];

  for (const cmd of shouldAsk) {
    const res = runHook("hooks/pre-tool.mjs", {
      cwd: ROOT,
      toolCall: { name: "run_command", args: { CommandLine: cmd } },
    });
    assert.equal(res.decision, "ask", `Expected 'ask' for: ${cmd}`);
    assert.match(res.reason, /destructive-command guard/);
  }

  const shouldAllow = [
    "git push --force-with-lease origin feat/branch",
    "git push origin main",
    "git clean -nfd",
    "git restore --staged .",
    "git checkout main",
    "git checkout -b feat/new",
    "git branch -d merged-branch",
    "rm -rf /tmp/nogravity-test-123",
    "rm -rf dist",
    'git commit -m "guard against rm -rf / and git reset --hard"',
    'echo "git push --force && DROP DATABASE prod"',
    "dd if=/dev/zero of=/dev/null bs=1M count=1",
  ];

  for (const cmd of shouldAllow) {
    const res = runHook("hooks/pre-tool.mjs", {
      cwd: ROOT,
      toolCall: { name: "run_command", args: { CommandLine: cmd } },
    });
    assert.equal(res.decision, "allow", `Expected 'allow' for: ${cmd}`);
  }
});

test("post-tool + stop-verify catches unverified code edits, ignores HANDOVER.md, clears on pass, and never loops", () => {
  const repoDir = makeTempDir("nogravity-repo-");
  const artifactDir = makeTempDir("nogravity-art-");
  const convId = "conv-test-1";
  try {
    fs.writeFileSync(path.join(repoDir, "check.sh"), "#!/usr/bin/env bash\nexit 0\n");

    // 1. Editing markdown only does NOT mark dirty
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "edit_file",
        args: { Path: path.join(repoDir, "HANDOVER.md") },
      },
    });
    const stopClean = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopClean.decision, "allow");

    // 2. Editing a code file marks dirty -> Stop returns continue naming ./check.sh
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "edit_file",
        args: { Path: path.join(repoDir, "src", "app.ts") },
      },
    });
    const stopDirty = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopDirty.decision, "continue");
    assert.match(stopDirty.reason, /src\/app\.ts/);
    assert.match(stopDirty.reason, /\.\/check\.sh/);

    // 3. continuationActive=true prevents infinite loops
    const stopNoLoop = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: true,
    });
    assert.equal(stopNoLoop.decision, "allow");

    // 4. Failed check command does NOT clear dirty state
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      error: "exit status 1",
      toolCall: {
        name: "run_command",
        args: { CommandLine: "./check.sh" },
      },
    });
    const stopStillDirty = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopStillDirty.decision, "continue");

    // 5. Mutating --fix command does NOT clear dirty state
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "eslint --fix src/app.ts" },
      },
    });
    const stopAfterFix = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopAfterFix.decision, "continue");

    // 6. Passing read-only verification clears dirty state, and subsequent HANDOVER.md edit stays clean
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "./check.sh" },
      },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "write_file",
        args: { Path: path.join(repoDir, "HANDOVER.md") },
      },
    });
    const stopVerified = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopVerified.decision, "allow");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("stop-verify prefers ./check.ps1 when only check.ps1 exists", () => {
  const repoDir = makeTempDir("nogravity-win-");
  const artifactDir = makeTempDir("nogravity-win-art-");
  const convId = "conv-win-1";
  try {
    fs.writeFileSync(path.join(repoDir, "check.ps1"), "exit 0\n");
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "write_file",
        args: { Path: path.join(repoDir, "index.js") },
      },
    });
    const stopDirty = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopDirty.decision, "continue");
    assert.match(stopDirty.reason, /\.\/check\.ps1/);

    // Passing .\check.ps1 clears dirty state
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: ".\\check.ps1" },
      },
    });
    const stopClean = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopClean.decision, "allow");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("dual-protocol support works for Claude Code and Codex payloads (PreToolUse, PostToolUse, Stop)", () => {
  const repoDir = makeTempDir("nogravity-claude-");
  const sessionId = `claude-sess-${Date.now()}`;
  const statePath = path.join(os.tmpdir(), "nogravity-hooks", `${sessionId}.json`);
  const fakeAwsKey = "AKIA" + "IOSFODNN7EXAMPLE";

  try {
    fs.writeFileSync(path.join(repoDir, "check.sh"), "#!/usr/bin/env bash\nexit 0\n");

    // 1. PreToolUse secret deny on CLAUDE.md uses hookSpecificOutput
    const denyRes = runHook("hooks/pre-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PreToolUse",
      tool_name: "Write",
      tool_input: {
        file_path: path.join(repoDir, "CLAUDE.md"),
        content: `AWS=${fakeAwsKey}\n`,
      },
    });
    assert.equal(denyRes.hookSpecificOutput?.hookEventName, "PreToolUse");
    assert.equal(denyRes.hookSpecificOutput?.permissionDecision, "deny");
    assert.match(denyRes.hookSpecificOutput?.permissionDecisionReason, /AWS access key ID/);

    // 2. PreToolUse Codex apply_patch secret deny on HANDOVER.md
    const patchDeny = runHook("hooks/pre-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PreToolUse",
      tool_name: "apply_patch",
      tool_input: {
        patch: `*** Begin Patch\n*** Update File: HANDOVER.md\n+${fakeAwsKey}\n*** End Patch`,
      },
    });
    assert.equal(patchDeny.hookSpecificOutput?.permissionDecision, "deny");

    // 3. PreToolUse destructive Bash command asks via hookSpecificOutput
    const askRes = runHook("hooks/pre-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "git reset --hard" },
    });
    assert.equal(askRes.hookSpecificOutput?.permissionDecision, "ask");

    // 4. PreToolUse safe Bash returns empty {} (never bypasses client permissions)
    const allowRes = runHook("hooks/pre-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PreToolUse",
      tool_name: "Bash",
      tool_input: { command: "git status" },
    });
    assert.deepEqual(allowRes, {});

    // 5. PostToolUse Edit marks dirty -> Stop returns {"decision": "block"}
    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Edit",
      tool_input: {
        file_path: path.join(repoDir, "app.py"),
        new_string: "print('ok')\n",
      },
      tool_response: { is_error: false },
    });
    const stopBlock = runHook("hooks/stop-verify.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.equal(stopBlock.decision, "block");
    assert.match(stopBlock.reason, /app\.py/);
    assert.match(stopBlock.reason, /\.\/check\.sh/);

    // 6. stop_hook_active=true returns {} (never loops)
    const stopLoopGuard = runHook("hooks/stop-verify.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: true,
    });
    assert.deepEqual(stopLoopGuard, {});

    // 7. Failed Bash verification (exit_code != 0) keeps dirty state
    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "./check.sh" },
      tool_response: { exit_code: 1 },
    });
    const stopStillDirty = runHook("hooks/stop-verify.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.equal(stopStillDirty.decision, "block");

    // 8. Passing Bash verification clears dirty state -> Stop returns {}
    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "./check.sh" },
      tool_response: { exit_code: 0 },
    });
    const stopClean = runHook("hooks/stop-verify.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.deepEqual(stopClean, {});
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(statePath, { force: true });
  }
});
