import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  computeCodeWorktreeSnapshot,
  countFileLines,
  extractCommandExecutables,
  extractEventContext,
  getStateFile,
  isIgnorableProbeCommand,
  isReviewableCodeFile,
  isTestFile,
  isVerificationCommand,
  readState,
} from "../hooks/lib.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function buildEnv(envOverrides = {}) {
  const merged = { ...process.env, NOGRAVITY_EXTERNAL_GUARDS: "0" };
  for (const [k, v] of Object.entries(envOverrides)) {
    if (process.platform === "win32") {
      const lower = k.toLowerCase();
      for (const existingKey of Object.keys(merged)) {
        if (existingKey.toLowerCase() === lower) {
          delete merged[existingKey];
        }
      }
    }
    merged[k] = v;
  }
  return merged;
}

function runHook(scriptRelPath, payload, envOverrides = {}) {
  const stdout = execFileSync(process.execPath, [path.join(ROOT, scriptRelPath)], {
    cwd: ROOT,
    input: JSON.stringify(payload),
    encoding: "utf8",
    timeout: 5000,
    env: buildEnv(envOverrides),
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

  // Credential-bearing DB/cache connection URLs (including @ inside password and empty-user Redis auth)
  for (const url of [
    "postgres://admin:S3cr3tPass99@db.prod.internal:5432/app",
    "postgresql://app:p@ssw0rd99@localhost:5432/mydb",
    "mongodb+srv://svc:k9f8a7s6d5f4@cluster0.example.mongodb.net/prod",
    "redis://:r3d1sAuth99@cache.internal:6379/0",
    "mysql://root:hunter2@127.0.0.1:3306/app",
  ]) {
    const res = runHook("hooks/pre-tool.mjs", {
      toolCall: {
        name: "write_file",
        args: {
          Path: "/repo/.agents/rules/local.md",
          Content: `DATABASE_URL=${url}\n`,
        },
      },
    });
    assert.equal(res.decision, "deny", `Expected deny for: ${url}`);
    assert.match(res.reason, /credential-bearing connection URL/);
  }
});

test("pre-tool allows safe memory writes and non-memory source writes", () => {
  const r1 = runHook("hooks/pre-tool.mjs", {
    toolCall: {
      name: "write_file",
      args: {
        Path: "/repo/.agents/rules/local.md",
        Content: [
          "Host: app-staging-01 (use .env for secrets)",
          "Example: postgres://<user>:<pass>@localhost:5432/app",
          "Env: postgresql://${DB_USER}:${DB_PASS}@localhost:5432/app",
          "Shell: postgres://$DB_USER:$DB_PASS@localhost:5432/app",
          "Win: postgres://app:%DB_PASS%@localhost:5432/app",
          "Doc: redis://:password@localhost:6379/0 and mysql://user:***@host/db",
          "NoAuth: postgres://localhost:5432/mydb",
        ].join("\n"),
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
  const repoDir = makeTempDir("nogravity-skills-guard-");
  const artifactDir = makeTempDir("nogravity-skills-art-");
  try {
    execFileSync("git", ["init", "-q"], { cwd: repoDir });

    const r1 = runHook("hooks/pre-tool.mjs", {
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "git add .agents/skills/deploy/SKILL.md" },
      },
    });
    assert.equal(r1.decision, "ask");

    // Windows path separator
    const r2 = runHook("hooks/pre-tool.mjs", {
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "git add .agents\\skills\\deploy\\SKILL.md" },
      },
    });
    assert.equal(r2.decision, "ask");

    // .gitkeep alone is allowed
    const r3 = runHook("hooks/pre-tool.mjs", {
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "git add .agents/skills/.gitkeep" },
      },
    });
    assert.equal(r3.decision, "allow");

    // .gitkeep + actual skill still triggers ask
    const r4 = runHook("hooks/pre-tool.mjs", {
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "git add .agents/skills/.gitkeep .agents/skills/deploy/SKILL.md" },
      },
    });
    assert.equal(r4.decision, "ask");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("pre-tool asks on destructive git, filesystem, disk, and DB commands without false positives", () => {
  const repoDir = makeTempDir("nogravity-destructive-");
  const artifactDir = makeTempDir("nogravity-destructive-art-");
  try {
    execFileSync("git", ["init", "-q"], { cwd: repoDir });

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
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        toolCall: { name: "run_command", args: { CommandLine: cmd } },
      });
      assert.equal(res.decision, "ask", `Expected 'ask' for: ${cmd}`);
      assert.match(res.reason, /destructive-command guard/);
      assert.doesNotMatch(res.reason, /\(dcg\)/i);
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
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        toolCall: { name: "run_command", args: { CommandLine: cmd } },
      });
      assert.equal(res.decision, "allow", `Expected 'allow' for: ${cmd}`);
    }
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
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
  const statePath = getStateFile({ session_id: sessionId });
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

test("auto-learning: verification takes priority, then nudges once after verified recovery in initialized repo without looping", () => {
  const repoDir = makeTempDir("nogravity-learn-1-");
  const artifactDir = makeTempDir("nogravity-learn-art-1-");
  const convId = "conv-learn-1";
  try {
    fs.mkdirSync(path.join(repoDir, ".agents", "rules"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, ".agents", "rules", "local.md"), "---\ntrigger: model_decision\ndescription: local\n---\n");
    fs.writeFileSync(path.join(repoDir, "check.sh"), "#!/usr/bin/env bash\nexit 0\n");

    // 1. Edit code -> verification fails -> Stop prioritizes verification guard
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "src", "app.ts") } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      error: "exit status 1",
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopVerifyFirst = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopVerifyFirst.decision, "continue");
    assert.match(stopVerifyFirst.reason, /nogravity verification guard/);

    // 2. Fix code -> verification passes -> Stop fires 1-shot auto-learning reflection
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "src", "app.ts") } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopLearn = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopLearn.decision, "continue");
    assert.match(stopLearn.reason, /nogravity auto-learning reflection/);
    assert.match(stopLearn.reason, /\.agents\/rules\/local\.md/);
    assert.match(stopLearn.reason, /\.\/check\.sh/);

    // 3. If agent skips writing (trivial typo), next Stop allows cleanly and subsequent passing checks do not re-trigger
    const stopAfterSkip = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopAfterSkip.decision, "allow");

    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopStillClean = runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopStillClean.decision, "allow");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("auto-learning: handles GEMINI.md-only repos, skips single pre-edit bug repros, and stays silent in uninitialized repos", () => {
  const geminiRepo = makeTempDir("nogravity-learn-gemini-");
  const uninitRepo = makeTempDir("nogravity-learn-uninit-");
  const artifactDir = makeTempDir("nogravity-learn-art-2-");
  try {
    fs.writeFileSync(path.join(geminiRepo, "GEMINI.md"), "# Project\n");

    // 1. Single pre-edit test failure (reproducing user's bug) + 1-shot clean fix does NOT nudge
    const convRepro = "conv-repro-1";
    runHook("hooks/post-tool.mjs", {
      conversationId: convRepro,
      cwd: geminiRepo,
      artifactDirectoryPath: artifactDir,
      error: "1 failed",
      toolCall: { name: "run_command", args: { CommandLine: "pytest" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convRepro,
      cwd: geminiRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(geminiRepo, "app.py") } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convRepro,
      cwd: geminiRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "pytest" } },
    });
    const stopRepro = runHook("hooks/stop-verify.mjs", {
      conversationId: convRepro,
      cwd: geminiRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopRepro.decision, "allow");

    // 2. Repeated non-code shell failures (>=2) + recovery nudges naming GEMINI.md
    const convOps = "conv-ops-1";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convOps,
        cwd: geminiRepo,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "docker compose up -d" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convOps,
      cwd: geminiRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "docker compose up -d" } },
    });
    const stopOps = runHook("hooks/stop-verify.mjs", {
      conversationId: convOps,
      cwd: geminiRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopOps.decision, "continue");
    assert.match(stopOps.reason, /nogravity auto-learning reflection/);
    assert.match(stopOps.reason, /GEMINI\.md/);

    // 3. Uninitialized repo stays completely silent (zero opt-in leaks)
    const convUninit = "conv-uninit-1";
    for (let i = 0; i < 3; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convUninit,
        cwd: uninitRepo,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convUninit,
      cwd: uninitRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
    });
    const stopUninit = runHook("hooks/stop-verify.mjs", {
      conversationId: convUninit,
      cwd: uninitRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopUninit.decision, "allow");
  } finally {
    fs.rmSync(geminiRepo, { recursive: true, force: true });
    fs.rmSync(uninitRepo, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("auto-learning: ignores probe commands, skips nudge after proactive learning, and redacts secrets in summaries", () => {
  const repoDir = makeTempDir("nogravity-learn-3-");
  const artifactDir = makeTempDir("nogravity-learn-art-3-");
  try {
    fs.mkdirSync(path.join(repoDir, ".agents", "rules"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, ".agents", "rules", "local.md"), "---\ntrigger: model_decision\ndescription: local\n---\n");

    // 1. Failing read-only probe commands never trigger reflection
    const convProbe = "conv-probe-1";
    for (const cmd of ["grep foo README.md", "rg nonexistent src/", "git rev-parse --verify nope", "test -f missing"]) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convProbe,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: cmd } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convProbe,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopProbe = runHook("hooks/stop-verify.mjs", {
      conversationId: convProbe,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopProbe.decision, "allow");

    // 2. Proactive write to .agents/rules/local.md clears the cycle -> no redundant nudge
    const convProactive = "conv-proactive-1";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convProactive,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "npm run build" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convProactive,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "npm run build" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convProactive,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, ".agents", "rules", "local.md") } },
    });
    const stopProactive = runHook("hooks/stop-verify.mjs", {
      conversationId: convProactive,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopProactive.decision, "allow");

    // 3. Secrets inside failed command strings (env vars and DB connection URLs) are redacted in reflection nudge
    const convSecret = "conv-secret-1";
    const fakeAwsKey = "AKIA" + "IOSFODNN7EXAMPLE";
    const fakeDbPass = "Sup3rS3cr3tDbPass";
    runHook("hooks/post-tool.mjs", {
      conversationId: convSecret,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      error: "exit status 1",
      toolCall: { name: "run_command", args: { CommandLine: `AWS_ACCESS_KEY_ID=${fakeAwsKey} deploy.sh` } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convSecret,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      error: "exit status 1",
      toolCall: {
        name: "run_command",
        args: { CommandLine: `psql postgres://admin:${fakeDbPass}@db.internal:5432/app -c "SELECT 1"` },
      },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convSecret,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "deploy.sh --dry-run" } },
    });
    const stopSecret = runHook("hooks/stop-verify.mjs", {
      conversationId: convSecret,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopSecret.decision, "continue");
    assert.doesNotMatch(stopSecret.reason, new RegExp(fakeAwsKey));
    assert.doesNotMatch(stopSecret.reason, new RegExp(fakeDbPass));
    assert.match(stopSecret.reason, /deploy\.sh \[redacted\]/);
    assert.match(stopSecret.reason, /psql \[redacted\]/);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("auto-learning: supports .agents/rules/project.md targets and proactive writes in plugin repos", () => {
  const pluginRepo = makeTempDir("nogravity-learn-plugin-");
  const artifactDir = makeTempDir("nogravity-learn-art-4-");
  try {
    fs.mkdirSync(path.join(pluginRepo, ".agents", "rules"), { recursive: true });
    fs.writeFileSync(
      path.join(pluginRepo, ".agents", "rules", "project.md"),
      "---\ntrigger: always_on\ndescription: project\n---\n# Project\n"
    );

    // 1. project.md-only repo nudges naming .agents/rules/project.md
    const convProject = "conv-project-1";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convProject,
        cwd: pluginRepo,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "agy plugin validate . --strict" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convProject,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "agy plugin validate . --strict" } },
    });
    const stopProject = runHook("hooks/stop-verify.mjs", {
      conversationId: convProject,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopProject.decision, "continue");
    assert.match(stopProject.reason, /nogravity auto-learning reflection/);
    assert.match(stopProject.reason, /\.agents\/rules\/project\.md/);

    // 2. Proactive edit to .agents/rules/project.md suppresses redundant nudge
    const convProactive = "conv-project-2";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convProactive,
        cwd: pluginRepo,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convProactive,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convProactive,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(pluginRepo, ".agents", "rules", "project.md") } },
    });
    const stopProactive = runHook("hooks/stop-verify.mjs", {
      conversationId: convProactive,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopProactive.decision, "allow");

    // 3. Both local.md and project.md present -> nudge names both
    fs.writeFileSync(
      path.join(pluginRepo, ".agents", "rules", "local.md"),
      "---\ntrigger: model_decision\ndescription: local\n---\n"
    );
    const convBoth = "conv-project-3";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convBoth,
        cwd: pluginRepo,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convBoth,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopBoth = runHook("hooks/stop-verify.mjs", {
      conversationId: convBoth,
      cwd: pluginRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopBoth.decision, "continue");
    assert.match(stopBoth.reason, /\.agents\/rules\/local\.md/);
    assert.match(stopBoth.reason, /\.agents\/rules\/project\.md/);
  } finally {
    fs.rmSync(pluginRepo, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("auto-learning: dual-protocol Claude Code and Codex Stop returns block on reflection and respects stop_hook_active", () => {
  const repoDir = makeTempDir("nogravity-learn-claude-");
  const sessionId = `claude-learn-${Date.now()}`;
  const statePath = getStateFile({ session_id: sessionId });
  try {
    fs.mkdirSync(path.join(repoDir, ".agents", "rules"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, ".agents", "rules", "local.md"), "---\ntrigger: model_decision\ndescription: local\n---\n");

    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Edit",
      tool_input: { file_path: path.join(repoDir, "app.py"), new_string: "x = 1\n" },
      tool_response: { is_error: false },
    });
    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "pytest" },
      tool_response: { exit_code: 1 },
    });
    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Edit",
      tool_input: { file_path: path.join(repoDir, "app.py"), new_string: "x = 2\n" },
      tool_response: { is_error: false },
    });
    runHook("hooks/post-tool.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "pytest" },
      tool_response: { exit_code: 0 },
    });

    // stop_hook_active=true returns {} without consuming the cycle
    const stopLoopGuard = runHook("hooks/stop-verify.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: true,
    });
    assert.deepEqual(stopLoopGuard, {});

    // Normal Stop emits {"decision": "block", "reason": "..."}
    const stopReflect = runHook("hooks/stop-verify.mjs", {
      session_id: sessionId,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.equal(stopReflect.decision, "block");
    assert.match(stopReflect.reason, /nogravity auto-learning reflection/);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(statePath, { force: true });
  }
});

test("auto-learning graduation: names check script when present and hints /graduate-gotchas on backlog or large local.md", () => {
  const repoDir = makeTempDir("nogravity-grad-");
  const artifactDir = makeTempDir("nogravity-grad-art-");

  function triggerRecovery(convId, cmd = "npm test") {
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convId,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: cmd } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: cmd } },
    });
    return runHook("hooks/stop-verify.mjs", {
      conversationId: convId,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
  }

  try {
    fs.mkdirSync(path.join(repoDir, ".agents", "rules"), { recursive: true });

    // 1. No check script + below threshold (fenced bullets & placeholders ignored) -> no check.sh, no audit hint
    fs.writeFileSync(
      path.join(repoDir, ".agents", "rules", "local.md"),
      [
        "---",
        "trigger: model_decision",
        "description: local",
        "---",
        "# Local Notes",
        "## Solved Gotchas & Local Quirks",
        "- None yet",
        "- [2026-01-01] first quirk -> cause -> fix",
        "```markdown",
        "- [2026-01-02] fenced example 1 -> must not count",
        "- [2026-01-03] fenced example 2 -> must not count",
        "- [2026-01-04] fenced example 3 -> must not count",
        "- [2026-01-05] fenced example 4 -> must not count",
        "- [2026-01-06] fenced example 5 -> must not count",
        "- [2026-01-07] fenced example 6 -> must not count",
        "- [2026-01-08] fenced example 7 -> must not count",
        "```",
        "",
      ].join("\n")
    );
    const stopLow = triggerRecovery("conv-grad-1");
    assert.equal(stopLow.decision, "continue");
    assert.match(stopLow.reason, /prefer graduating them into a unit test or lint rule/);
    assert.doesNotMatch(stopLow.reason, /\/graduate-gotchas/);

    // 2. check.ps1 only + 8 combined gotchas across local.md & GEMINI.md -> names ./check.ps1 + /graduate-gotchas
    fs.writeFileSync(path.join(repoDir, "check.ps1"), "exit 0\n");
    fs.writeFileSync(
      path.join(repoDir, ".agents", "rules", "local.md"),
      [
        "---",
        "trigger: model_decision",
        "description: local",
        "---",
        "## Solved Gotchas & Local Quirks",
        "- [2026-01-01] g1 -> r1 -> f1",
        "- [2026-01-02] g2 -> r2 -> f2",
        "- [2026-01-03] g3 -> r3 -> f3",
        "- [2026-01-04] g4 -> r4 -> f4",
        "",
      ].join("\n")
    );
    fs.writeFileSync(
      path.join(repoDir, "GEMINI.md"),
      [
        "# Project",
        "## Lessons Already Paid For",
        "- Lesson 5",
        "- Lesson 6",
        "- Lesson 7",
        "- Lesson 8",
        "## Other Section",
        "- Not a gotcha bullet",
        "",
      ].join("\n")
    );
    const stopBacklog = triggerRecovery("conv-grad-2");
    assert.equal(stopBacklog.decision, "continue");
    assert.match(stopBacklog.reason, /`\.\/check\.ps1`/);
    assert.match(stopBacklog.reason, /8 prose gotcha\(s\) accumulated/);
    assert.match(stopBacklog.reason, /\/graduate-gotchas/);
    assert.match(stopBacklog.reason, /remind the user in your reply/);

    // 3. Large local.md (>= 12 KB) even with < 8 gotchas -> names platform-preferred check script and local.md KB hint
    fs.unlinkSync(path.join(repoDir, "GEMINI.md"));
    fs.writeFileSync(path.join(repoDir, "check.sh"), "#!/usr/bin/env bash\nexit 0\n");
    const bigNote = "x".repeat(12500);
    fs.writeFileSync(
      path.join(repoDir, ".agents", "rules", "local.md"),
      `---\ntrigger: model_decision\ndescription: local\n---\n## Environment\n${bigNote}\n`
    );
    const stopLarge = triggerRecovery("conv-grad-3");
    assert.equal(stopLarge.decision, "continue");
    assert.match(stopLarge.reason, process.platform === "win32" ? /`\.\/check\.ps1`/ : /`\.\/check\.sh`/);
    assert.match(stopLarge.reason, /`\.agents\/rules\/local\.md` is ~12 KB/);
    assert.match(stopLarge.reason, /\/graduate-gotchas/);
    assert.match(stopLarge.reason, /remind the user in your reply/);

    // 4. Split rule files under .agents/rules/*.md (e.g., gotchas-reference.md) count toward the backlog without double-counting local.md
    fs.writeFileSync(
      path.join(repoDir, ".agents", "rules", "local.md"),
      "---\ntrigger: model_decision\ndescription: local\n---\n## Solved Gotchas\n- [2026-12-01] Local quirk 1\n- [2026-12-02] Local quirk 2\n"
    );
    fs.writeFileSync(
      path.join(repoDir, ".agents", "rules", "gotchas-reference.md"),
      [
        "---",
        "trigger: model_decision",
        "description: Split project gotchas",
        "---",
        "## Lessons already paid for",
        "- Split lesson 1",
        "- Split lesson 2",
        "- Split lesson 3",
        "- Split lesson 4",
        "- Split lesson 5",
        "- Split lesson 6",
        "",
      ].join("\n")
    );
    const stopSplit = triggerRecovery("conv-grad-4");
    assert.equal(stopSplit.decision, "continue");
    assert.match(stopSplit.reason, /8 prose gotcha\(s\) accumulated/);
    assert.match(stopSplit.reason, /\/graduate-gotchas/);
    assert.match(stopSplit.reason, /remind the user in your reply/);
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
  }
});

test("hook lifecycle regressions: Delete File patches, interrupted runs, Turn-2 Q&A, recovery matching, shell learning, and opt-in cross-client targets", () => {
  const repoDir = makeTempDir("nogravity-reg-");
  const artifactDir = makeTempDir("nogravity-reg-art-");
  const claudeRepo = makeTempDir("nogravity-reg-claude-");
  const bareAgentsRepo = makeTempDir("nogravity-reg-bare-");
  const uninitRepo = makeTempDir("nogravity-reg-uninit-");
  const claudeSid = `claude-reg-${Date.now()}`;
  const bareSid = `bare-reg-${Date.now()}`;
  const claudeStatePath = getStateFile({ session_id: claudeSid });
  const bareStatePath = getStateFile({ session_id: bareSid });

  try {
    fs.mkdirSync(path.join(repoDir, ".agents", "rules"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, ".agents", "rules", "local.md"), "# Local\n");

    // 1. apply_patch *** Delete File: marks deleted code file dirty, and failed/interrupted/error-flagged runs never clear it
    runHook("hooks/post-tool.mjs", {
      session_id: claudeSid,
      cwd: claudeRepo,
      hook_event_name: "PostToolUse",
      tool_name: "apply_patch",
      tool_input: { patch: "*** Begin Patch\n*** Delete File: src/app.ts\n*** End Patch" },
      tool_response: { is_error: false },
    });
    for (const errorPayload of [
      { tool_response: { stdout: "", stderr: "", interrupted: true } },
      { tool_response: { is_error: true } },
    ]) {
      runHook("hooks/post-tool.mjs", {
        session_id: claudeSid,
        cwd: claudeRepo,
        hook_event_name: "PostToolUse",
        tool_name: "Bash",
        tool_input: { command: "npm test" },
        ...errorPayload,
      });
    }
    const stopAfterInterrupted = runHook("hooks/stop-verify.mjs", {
      session_id: claudeSid,
      cwd: claudeRepo,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.equal(stopAfterInterrupted.decision, "block");
    assert.match(stopAfterInterrupted.reason, /src\/app\.ts/);

    // Antigravity/camelCase response error shapes also never clear dirty state
    const convErrShapes = "conv-err-shapes";
    runHook("hooks/post-tool.mjs", {
      conversationId: convErrShapes,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "src", "err.js") } },
    });
    for (const errShape of [{ toolResponse: { exitCode: 1 } }, { toolResult: { isError: true } }]) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convErrShapes,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
        ...errShape,
      });
    }
    const stopAfterCamelErr = runHook("hooks/stop-verify.mjs", {
      conversationId: convErrShapes,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopAfterCamelErr.decision, "continue");
    assert.match(stopAfterCamelErr.reason, /src\/err\.js/);

    // 2. Unverified dirtyFiles nag does NOT persist onto Turn 2 pure Q&A (even with probes), but re-nudges on new edits
    const convTurn = "conv-turn-qa";
    runHook("hooks/post-tool.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "src", "main.js") } },
    });
    const t1Nudge = runHook("hooks/stop-verify.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(t1Nudge.decision, "continue");

    const t1Ack = runHook("hooks/stop-verify.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: true,
    });
    assert.equal(t1Ack.decision, "allow");

    // Turn 2 pure Q&A (with read-only probe) must not re-block
    runHook("hooks/post-tool.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "git status" } },
    });
    const t2Qa = runHook("hooks/stop-verify.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(t2Qa.decision, "allow");

    // Turn 3 new edit re-triggers verification guard
    runHook("hooks/post-tool.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "src", "main.js") } },
    });
    const t3NewEdit = runHook("hooks/stop-verify.mjs", {
      conversationId: convTurn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(t3NewEdit.decision, "continue");

    // 3. Unrelated passing command (mkdir) after 2 failures must NOT mark recoveredAfterFailure
    const convRec = "conv-rec-strict";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convRec,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "npm run build" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convRec,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "mkdir -p tmp" } },
    });
    const stopAfterMkdir = runHook("hooks/stop-verify.mjs", {
      conversationId: convRec,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopAfterMkdir.decision, "allow");

    // 4. Shell redirect write to .agents/rules/local.md suppresses redundant auto-learning nudge
    const convShellLearn = "conv-shell-learn";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convShellLearn,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convShellLearn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convShellLearn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: {
        name: "run_command",
        args: { CommandLine: "printf '- [2026-12-20] a -> b -> c\\n' >> .agents/rules/local.md" },
      },
    });
    const stopAfterShellLearn = runHook("hooks/stop-verify.mjs", {
      conversationId: convShellLearn,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopAfterShellLearn.decision, "allow");

    // 5. Cross-client opt-in learning targets: CLAUDE.md with Lessons heading nudges, bare upstream AGENTS.md stays silent
    fs.writeFileSync(path.join(claudeRepo, "CLAUDE.md"), "# Project\n## Lessons already paid for\n");
    runHook("hooks/post-tool.mjs", {
      session_id: claudeSid,
      cwd: claudeRepo,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "npm test" },
      tool_response: { exit_code: 1 },
    });
    runHook("hooks/post-tool.mjs", {
      session_id: claudeSid,
      cwd: claudeRepo,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "npm test" },
      tool_response: { exit_code: 0 },
    });
    const stopClaudeLearn = runHook("hooks/stop-verify.mjs", {
      session_id: claudeSid,
      cwd: claudeRepo,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.equal(stopClaudeLearn.decision, "block");
    assert.match(stopClaudeLearn.reason, /CLAUDE\.md/);

    fs.mkdirSync(path.join(bareAgentsRepo, ".agents", "skills"), { recursive: true });
    fs.writeFileSync(path.join(bareAgentsRepo, "AGENTS.md"), "# Upstream Repo\nUse npm test.\n");
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        session_id: bareSid,
        cwd: bareAgentsRepo,
        hook_event_name: "PostToolUse",
        tool_name: "Bash",
        tool_input: { command: "npm test" },
        tool_response: { exit_code: 1 },
      });
    }
    runHook("hooks/post-tool.mjs", {
      session_id: bareSid,
      cwd: bareAgentsRepo,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "npm test" },
      tool_response: { exit_code: 0 },
    });
    const stopBareAgents = runHook("hooks/stop-verify.mjs", {
      session_id: bareSid,
      cwd: bareAgentsRepo,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.deepEqual(stopBareAgents, {});

    // 6. Uninitialized repo clears recovery state on Stop so initializing later never fires stale nudges
    const convUninit = "conv-uninit-reset";
    for (let i = 0; i < 2; i++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convUninit,
        cwd: uninitRepo,
        artifactDirectoryPath: artifactDir,
        error: "exit status 1",
        toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convUninit,
      cwd: uninitRepo,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "npm test" } },
    });
    const stopUninit1 = runHook("hooks/stop-verify.mjs", {
      conversationId: convUninit,
      cwd: uninitRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopUninit1.decision, "allow");

    fs.mkdirSync(path.join(uninitRepo, ".agents", "rules"), { recursive: true });
    fs.writeFileSync(path.join(uninitRepo, ".agents", "rules", "local.md"), "# Local\n");
    const stopUninit2 = runHook("hooks/stop-verify.mjs", {
      conversationId: convUninit,
      cwd: uninitRepo,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopUninit2.decision, "allow");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
    fs.rmSync(claudeRepo, { recursive: true, force: true });
    fs.rmSync(bareAgentsRepo, { recursive: true, force: true });
    fs.rmSync(uninitRepo, { recursive: true, force: true });
    fs.rmSync(claudeStatePath, { force: true });
    fs.rmSync(bareStatePath, { force: true });
  }
});

test("post-tool worktree snapshot: git add and git commit after passing verification do not re-dirty unchanged files", () => {
  const gitRepo = makeTempDir("nogravity-git-add-clean-");
  const gitArt = makeTempDir("nogravity-git-add-art-");
  try {
    const gitOpts = { cwd: gitRepo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
    execFileSync("git", ["init", "-q"], gitOpts);
    execFileSync("git", ["config", "user.email", "test@example.com"], gitOpts);
    execFileSync("git", ["config", "user.name", "Test User"], gitOpts);
    const srcFile = path.join(gitRepo, "app.js");
    fs.writeFileSync(srcFile, "export const v = 1;\n", "utf8");
    execFileSync("git", ["add", "app.js"], gitOpts);
    execFileSync("git", ["commit", "-q", "-m", "init"], gitOpts);

    // 1. Edit code -> post-tool marks dirty
    fs.writeFileSync(srcFile, "export const v = 2;\n", "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "edit_file", args: { Path: srcFile, Target: "1", Replacement: "2" } },
    });

    // 2. Passing verification clears dirtyFiles & snapshots content digest
    runHook("hooks/post-tool.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "node --test" } },
    });

    // 3. git add flips git status (" M" -> "M ") without changing file content
    runHook("hooks/pre-tool.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "git add app.js" } },
    });
    execFileSync("git", ["add", "app.js"], gitOpts);
    runHook("hooks/post-tool.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "git add app.js" } },
    });

    // 4. git commit clears git status without re-dirtying
    runHook("hooks/pre-tool.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: 'git commit -m "bump"' } },
    });
    execFileSync("git", ["commit", "-q", "-m", "bump"], gitOpts);
    runHook("hooks/post-tool.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: 'git commit -m "bump"' } },
    });

    const stopAfterCommit = runHook("hooks/stop-verify.mjs", {
      conversationId: "reg-git-add",
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopAfterCommit.decision, "allow", "git add + git commit after verification must not re-dirty");
  } finally {
    fs.rmSync(gitRepo, { recursive: true, force: true });
    fs.rmSync(gitArt, { recursive: true, force: true });
  }
});

test("adversarial-review nudge: fires once for >=150-line new non-test modules, skips existing/small/data/tested cases, works on Claude/Codex", () => {
  const repoDir = makeTempDir("nogravity-review-nudge-");
  const artifactDir = makeTempDir("nogravity-review-art-");
  const claudeSid = `claude-review-${Date.now()}`;
  const claudeStatePath = getStateFile({ session_id: claudeSid });
  const makeLines = (n) => Array.from({ length: n }, (_, i) => `x_${i} = ${i}`).join("\n") + "\n";

  try {
    fs.mkdirSync(path.join(repoDir, "lib"), { recursive: true });
    fs.mkdirSync(path.join(repoDir, "tests"), { recursive: true });
    fs.mkdirSync(path.join(repoDir, "data"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, "check.sh"), "#!/usr/bin/env bash\nexit 0\n");

    // A. Brand-new 160-line Python module -> verification passes -> Stop nudges once naming /review-now, never loops
    const convA = "conv-review-a";
    const dnsPath = path.join(repoDir, "lib", "swarm_dns.py");
    runHook("hooks/pre-tool.mjs", {
      conversationId: convA,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: dnsPath, Content: makeLines(160) } },
    });
    fs.writeFileSync(dnsPath, makeLines(160), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convA,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: dnsPath, Content: makeLines(160) } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convA,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopA1 = runHook("hooks/stop-verify.mjs", {
      conversationId: convA,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopA1.decision, "continue");
    assert.match(stopA1.reason, /nogravity adversarial-review nudge/);
    assert.match(stopA1.reason, /lib\/swarm_dns\.py/);
    assert.match(stopA1.reason, /\/review-now/);

    const stopA2 = runHook("hooks/stop-verify.mjs", {
      conversationId: convA,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopA2.decision, "allow");

    // B. Editing a PRE-EXISTING 200-line file must NOT trigger the new-module nudge
    const convB = "conv-review-b";
    const existingPath = path.join(repoDir, "lib", "existing.py");
    fs.writeFileSync(existingPath, makeLines(200), "utf8");
    runHook("hooks/pre-tool.mjs", {
      conversationId: convB,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: existingPath, Target: "x_0 = 0", Replacement: "x_0 = 1" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convB,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: existingPath, Target: "x_0 = 0", Replacement: "x_0 = 1" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convB,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopB = runHook("hooks/stop-verify.mjs", {
      conversationId: convB,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopB.decision, "allow");

    // C. New 149-line module (below threshold) + new 200-line JSON data file must NOT nudge
    const convC = "conv-review-c";
    const smallPath = path.join(repoDir, "lib", "small.py");
    const jsonPath = path.join(repoDir, "data", "records.json");
    const jsonContent = `[\n${Array.from({ length: 198 }, (_, i) => `  ${i}`).join(",\n")}\n]\n`;
    for (const [p, content] of [
      [smallPath, makeLines(149)],
      [jsonPath, jsonContent],
    ]) {
      runHook("hooks/pre-tool.mjs", {
        conversationId: convC,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        toolCall: { name: "write_file", args: { Path: p, Content: content } },
      });
      fs.writeFileSync(p, content, "utf8");
      runHook("hooks/post-tool.mjs", {
        conversationId: convC,
        cwd: repoDir,
        artifactDirectoryPath: artifactDir,
        toolCall: { name: "write_file", args: { Path: p, Content: content } },
      });
    }
    runHook("hooks/post-tool.mjs", {
      conversationId: convC,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopC = runHook("hooks/stop-verify.mjs", {
      conversationId: convC,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopC.decision, "allow");

    // D. New 170-line module WITH accompanying test file edit in same session suppresses nudge
    const convD = "conv-review-d";
    const testedModPath = path.join(repoDir, "lib", "tested_mod.py");
    const testPath = path.join(repoDir, "tests", "test_dns.py");
    runHook("hooks/pre-tool.mjs", {
      conversationId: convD,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: testedModPath, Content: makeLines(170) } },
    });
    fs.writeFileSync(testedModPath, makeLines(170), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convD,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: testedModPath, Content: makeLines(170) } },
    });
    fs.writeFileSync(testPath, "import unittest\n", "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convD,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: testPath, Content: "import unittest\n" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convD,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopD = runHook("hooks/stop-verify.mjs", {
      conversationId: convD,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopD.decision, "allow");

    // E. New 80-line module grown to 160 lines via edit_file -> nudges once; shrinking/deleting before Stop suppresses
    const convE = "conv-review-e";
    const grownPath = path.join(repoDir, "lib", "grown.py");
    runHook("hooks/pre-tool.mjs", {
      conversationId: convE,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: grownPath, Content: makeLines(80) } },
    });
    fs.writeFileSync(grownPath, makeLines(80), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convE,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: grownPath, Content: makeLines(80) } },
    });
    runHook("hooks/pre-tool.mjs", {
      conversationId: convE,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: grownPath } },
    });
    fs.writeFileSync(grownPath, makeLines(160), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convE,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "edit_file", args: { Path: grownPath } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convE,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopE = runHook("hooks/stop-verify.mjs", {
      conversationId: convE,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopE.decision, "continue");
    assert.match(stopE.reason, /lib\/grown\.py/);

    const convF = "conv-review-f";
    const deletedPath = path.join(repoDir, "lib", "ephemeral.py");
    runHook("hooks/pre-tool.mjs", {
      conversationId: convF,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: deletedPath, Content: makeLines(160) } },
    });
    fs.writeFileSync(deletedPath, makeLines(160), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convF,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "write_file", args: { Path: deletedPath, Content: makeLines(160) } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convF,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    fs.unlinkSync(deletedPath);
    const stopF = runHook("hooks/stop-verify.mjs", {
      conversationId: convF,
      cwd: repoDir,
      artifactDirectoryPath: artifactDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopF.decision, "allow");

    // G. Claude Code / Codex protocol returns {"decision":"block"} once then {}
    const claudeMod = path.join(repoDir, "lib", "claude_mod.ts");
    runHook("hooks/pre-tool.mjs", {
      session_id: claudeSid,
      cwd: repoDir,
      hook_event_name: "PreToolUse",
      tool_name: "Write",
      tool_input: { file_path: claudeMod, content: makeLines(155) },
    });
    fs.writeFileSync(claudeMod, makeLines(155), "utf8");
    runHook("hooks/post-tool.mjs", {
      session_id: claudeSid,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Write",
      tool_input: { file_path: claudeMod, content: makeLines(155) },
      tool_response: { is_error: false },
    });
    runHook("hooks/post-tool.mjs", {
      session_id: claudeSid,
      cwd: repoDir,
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: "./check.sh" },
      tool_response: { exit_code: 0 },
    });
    const stopClaude1 = runHook("hooks/stop-verify.mjs", {
      session_id: claudeSid,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.equal(stopClaude1.decision, "block");
    assert.match(stopClaude1.reason, /lib\/claude_mod\.ts/);
    assert.match(stopClaude1.reason, /\/review-now/);

    const stopClaude2 = runHook("hooks/stop-verify.mjs", {
      session_id: claudeSid,
      cwd: repoDir,
      hook_event_name: "Stop",
      stop_hook_active: false,
    });
    assert.deepEqual(stopClaude2, {});
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artifactDir, { recursive: true, force: true });
    fs.rmSync(claudeStatePath, { force: true });
  }
});

test("adversarial-review nudge: detects shell-created untracked large modules and classifies test/code paths accurately", () => {
  for (const p of [
    "tests/test_dns.py",
    "test/helper.js",
    "src/__tests__/app.tsx",
    "lib/test_swarm_dns.py",
    "lib/swarm_dns_test.py",
    "src/app.test.ts",
    "src/app.spec.js",
    "pkg/dns_test.go",
    "scripts/Dns.Tests.ps1",
    "src/DnsServiceTest.java",
  ]) {
    assert.equal(isTestFile(p), true, `Expected test file: ${p}`);
  }
  for (const p of [
    "lib/swarm_dns.py",
    "src/latest.py",
    "src/contest.js",
    "src/attestation.go",
    "src/inspector.ts",
  ]) {
    assert.equal(isTestFile(p), false, `Expected non-test file: ${p}`);
  }

  const gitRepo = makeTempDir("nogravity-shell-newmod-");
  const gitArt = makeTempDir("nogravity-shell-newmod-art-");
  const makeLines = (n) => Array.from({ length: n }, (_, i) => `val_${i} = ${i}`).join("\n") + "\n";

  try {
    const gitOpts = { cwd: gitRepo, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
    execFileSync("git", ["init", "-q"], gitOpts);
    execFileSync("git", ["config", "user.email", "test@example.com"], gitOpts);
    execFileSync("git", ["config", "user.name", "Test User"], gitOpts);
    fs.mkdirSync(path.join(gitRepo, "bin"), { recursive: true });
    fs.writeFileSync(path.join(gitRepo, "bin", "deploy"), "#!/usr/bin/env bash\necho ok\n", "utf8");
    fs.writeFileSync(path.join(gitRepo, "tracked.py"), makeLines(180), "utf8");
    fs.writeFileSync(path.join(gitRepo, "check.sh"), "#!/usr/bin/env bash\nexit 0\n", "utf8");
    execFileSync("git", ["add", "."], gitOpts);
    execFileSync("git", ["commit", "-q", "-m", "init"], gitOpts);

    assert.equal(isReviewableCodeFile("bin/deploy", gitRepo), true);
    assert.equal(isReviewableCodeFile("types.d.ts", gitRepo), false);
    assert.equal(isReviewableCodeFile("vendor.min.js", gitRepo), false);
    assert.equal(isReviewableCodeFile("data.json", gitRepo), false);
    assert.equal(isReviewableCodeFile("tests/test_dns.py", gitRepo), false);

    // 1. Modifying a tracked 180-line file via shell must NOT trigger new-module nudge
    const convTracked = "conv-shell-tracked";
    runHook("hooks/pre-tool.mjs", {
      conversationId: convTracked,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    fs.appendFileSync(path.join(gitRepo, "tracked.py"), "val_extra = 1\n", "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convTracked,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convTracked,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopTracked = runHook("hooks/stop-verify.mjs", {
      conversationId: convTracked,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopTracked.decision, "allow");

    // 2. Creating a brand-new 160-line untracked module via shell -> triggers once after verification
    const convNew = "conv-shell-new";
    runHook("hooks/pre-tool.mjs", {
      conversationId: convNew,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    fs.writeFileSync(path.join(gitRepo, "new_tool.py"), makeLines(160), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convNew,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convNew,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopNew = runHook("hooks/stop-verify.mjs", {
      conversationId: convNew,
      cwd: gitRepo,
      artifactDirectoryPath: gitArt,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopNew.decision, "continue");
    assert.match(stopNew.reason, /new_tool\.py/);
    assert.match(stopNew.reason, /\/review-now/);
  } finally {
    fs.rmSync(gitRepo, { recursive: true, force: true });
    fs.rmSync(gitArt, { recursive: true, force: true });
  }
});

test("verification & probe fail-closed regressions: short-circuit ||, case flags, positional -c/-n, error shapes, all-SKIP, and glue exes", () => {
  // 1. Short-circuit ||, background &, and un-pipefailed | before verifier MUST NOT pass
  for (const bad of [
    "true || ./check.sh",
    "git status || npm test",
    "echo hi & ./check.sh",
    "echo hi | ./check.sh",
    "pytest -V",
    "mypy -V",
    "flake8 -V",
    "shellcheck -V",
    "node scripts/seed.mjs -c prod.json",
    "node -e 'process.exit(0)' -- -c",
    "bash scripts/deploy.sh -n staging",
    "bash -c 'echo hi' -n",
  ]) {
    assert.equal(isVerificationCommand(bad), false, `Must NOT treat '${bad}' as a verification command`);
  }

  // Happy paths that MUST still pass
  for (const good of [
    "pytest -W error",
    "python3 -m unittest discover -s tests",
    "node --check scripts/validate.mjs",
    "node -c scripts/validate.mjs",
    "bash -n install.sh",
    "pwsh ./check.ps1",
    "terraform fmt -check",
    "set -eo pipefail; npm test | head -20",
  ]) {
    assert.equal(isVerificationCommand(good), true, `Expected '${good}' to be a verification command`);
  }

  // 2. Probe command embedded substitution & read-only git flags
  assert.equal(isIgnorableProbeCommand("git config --get user.name"), true);
  assert.equal(isIgnorableProbeCommand("git branch --show-current"), true);
  assert.equal(isIgnorableProbeCommand("ls $(sed -i 's/a/b/' src/app.js)"), false);

  // 3. Glue builtins excluded from extractCommandExecutables
  assert.deepEqual(extractCommandExecutables("cd /app && docker compose up"), ["docker"]);
  assert.deepEqual(extractCommandExecutables("cd /app && echo done && true"), []);

  // 4. Signal-killed / timed-out / structured-object / top-level / string-exit error detection
  for (const payload of [
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, tool_response: { exit_code: null, signal: "SIGKILL" } },
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, tool_response: { timedOut: true } },
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, tool_response: { timed_out: true } },
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, tool_response: { killed: true } },
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, tool_response: { error: { message: "ENOENT" } } },
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, exit_code: 1 },
    { tool_name: "Bash", tool_input: { command: "./check.sh" }, tool_response: "Exit code: 1\nFAIL" },
  ]) {
    assert.equal(extractEventContext(payload).hadError, true, `Expected hadError=true for ${JSON.stringify(payload)}`);
  }

  // 5. All-SKIP ./check.sh output must NOT clear dirtyFiles
  const repoDir = makeTempDir("nogravity-allskip-");
  const artDir = makeTempDir("nogravity-allskip-art-");
  try {
    fs.writeFileSync(path.join(repoDir, "app.js"), "export const a = 1;\n", "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: "conv-allskip",
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "write_file", args: { Path: path.join(repoDir, "app.js"), Content: "export const a = 1;\n" } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: "conv-allskip",
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
      toolResponse: { exitCode: 0, stdout: "SKIP  lint (missing)\nSummary: 0 passed, 0 failed, 1 skipped\n" },
    });
    const stopSkip = runHook("hooks/stop-verify.mjs", {
      conversationId: "conv-allskip",
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopSkip.decision, "continue", "All-SKIP check.sh must leave dirtyFiles intact");
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artDir, { recursive: true, force: true });
  }
});

test("post-tool & stop-verify lifecycle gaps: monorepo subdir, chained fail verify, shell growth, Priority 1 isolation, stale counter reset, and Codex malformed stop", () => {
  const repoDir = makeTempDir("nogravity-life-");
  const artDir = makeTempDir("nogravity-life-art-");
  const makeLines = (n) => Array.from({ length: n }, (_, i) => `const v${i} = ${i};`).join("\n") + "\n";

  try {
    execFileSync("git", ["init", "-q"], { cwd: repoDir });
    execFileSync("git", ["config", "user.email", "t@example.com"], { cwd: repoDir });
    execFileSync("git", ["config", "user.name", "T"], { cwd: repoDir });
    fs.mkdirSync(path.join(repoDir, "packages", "api"), { recursive: true });
    fs.writeFileSync(path.join(repoDir, "GEMINI.md"), "# Project\n", "utf8");
    fs.writeFileSync(path.join(repoDir, "packages", "api", "index.js"), "export const v = 1;\n", "utf8");
    execFileSync("git", ["add", "."], { cwd: repoDir });
    execFileSync("git", ["commit", "-q", "-m", "init"], { cwd: repoDir });

    // 1. Monorepo subdirectory worktree snapshot detects shell edit inside packages/api
    const subCwd = path.join(repoDir, "packages", "api");
    const snapBefore = computeCodeWorktreeSnapshot(subCwd, artDir);
    fs.writeFileSync(path.join(subCwd, "index.js"), "export const v = 2;\n", "utf8");
    const snapAfter = computeCodeWorktreeSnapshot(subCwd, artDir);
    assert.notEqual(snapBefore["index.js"], snapAfter["index.js"]);
    assert.notEqual(snapAfter["index.js"], "missing");

    // Also verify symlinked/aliased cwd (reproduces macOS /var->/private/var and Windows 8.3 RUNNER~1 paths)
    if (process.platform !== "win32") {
      const linkRepo = path.join(os.tmpdir(), `nogravity-linkrepo-${process.pid}-${Date.now()}`);
      fs.symlinkSync(repoDir, linkRepo);
      try {
        const snapLink = computeCodeWorktreeSnapshot(path.join(linkRepo, "packages", "api"), artDir);
        assert.equal(snapLink["index.js"], snapAfter["index.js"]);
      } finally {
        fs.rmSync(linkRepo, { force: true });
      }
    }
    fs.writeFileSync(path.join(subCwd, "index.js"), "export const v = 1;\n", "utf8");

    // 2. Chained edit + failing verify (`sed -i ... && ./check.sh`) still marks file dirty
    const convChain = "conv-chain-fail";
    runHook("hooks/pre-tool.mjs", {
      conversationId: convChain,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "sed -i 's/1/2/' packages/api/index.js && ./check.sh" } },
    });
    fs.writeFileSync(path.join(repoDir, "packages", "api", "index.js"), "export const v = 2;\n", "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convChain,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "sed -i 's/1/2/' packages/api/index.js && ./check.sh" } },
      toolResponse: { exitCode: 1 },
    });
    const stChain = readState(getStateFile({ conversationId: convChain, cwd: repoDir, artifactDirectoryPath: artDir }));
    assert.ok(stChain.dirtyFiles.includes("packages/api/index.js"));
    fs.writeFileSync(path.join(repoDir, "packages", "api", "index.js"), "export const v = 1;\n", "utf8");

    // 3. Shell-created 80-line module grown to 170 lines in a second shell command triggers review nudge
    const convGrow = "conv-shell-grow";
    runHook("hooks/pre-tool.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    fs.writeFileSync(path.join(repoDir, "grow.js"), makeLines(80), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    fs.writeFileSync(path.join(repoDir, "grow.js"), makeLines(170), "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "python3 -c 'pass'" } },
    });
    // Also test Priority 1 isolation: BEFORE verify, Turn 1 nudges Priority 1; Turn 2 (still unverified) allows without falling into Priority 2!
    const stopP1 = runHook("hooks/stop-verify.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopP1.decision, "continue");
    assert.match(stopP1.reason, /verification guard/);

    const stopP1Turn2 = runHook("hooks/stop-verify.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopP1Turn2.decision, "allow", "Already-nudged Priority 1 must not fall through to Priority 2 while unverified");

    // Now verify -> Priority 2 fires once for grow.js
    runHook("hooks/post-tool.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopP2 = runHook("hooks/stop-verify.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopP2.decision, "continue");
    assert.match(stopP2.reason, /grow\.js/);

    // Re-editing already-nudged grow.js + re-verifying prunes stale entry and does NOT re-nudge
    fs.appendFileSync(path.join(repoDir, "grow.js"), "const more = 1;\n", "utf8");
    runHook("hooks/post-tool.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "grow.js") } },
    });
    runHook("hooks/post-tool.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      toolCall: { name: "run_command", args: { CommandLine: "./check.sh" } },
    });
    const stopP2Again = runHook("hooks/stop-verify.mjs", {
      conversationId: convGrow,
      cwd: repoDir,
      artifactDirectoryPath: artDir,
      terminationReason: "NO_TOOL_CALL",
      continuationActive: false,
    });
    assert.equal(stopP2Again.decision, "allow");

    // 4. Two separate single pre-edit bug repros do NOT leak failureCount across verified turns
    const convRepro = "conv-repro-reset";
    for (let turn = 0; turn < 2; turn++) {
      runHook("hooks/post-tool.mjs", {
        conversationId: convRepro,
        cwd: repoDir,
        artifactDirectoryPath: artDir,
        toolCall: { name: "run_command", args: { CommandLine: "pytest" } },
        toolResponse: { exitCode: 1 },
      });
      runHook("hooks/post-tool.mjs", {
        conversationId: convRepro,
        cwd: repoDir,
        artifactDirectoryPath: artDir,
        toolCall: { name: "edit_file", args: { Path: path.join(repoDir, "packages", "api", "index.js") } },
      });
      runHook("hooks/post-tool.mjs", {
        conversationId: convRepro,
        cwd: repoDir,
        artifactDirectoryPath: artDir,
        toolCall: { name: "run_command", args: { CommandLine: "pytest" } },
        toolResponse: { exitCode: 0 },
      });
      const stopTurn = runHook("hooks/stop-verify.mjs", {
        conversationId: convRepro,
        cwd: repoDir,
        artifactDirectoryPath: artDir,
        terminationReason: "NO_TOOL_CALL",
        continuationActive: false,
      });
      assert.equal(stopTurn.decision, "allow", `Single pre-edit repro on turn ${turn} must not trigger reflection`);
    }

    // 5. Boundary helpers: tests.py, specs.ts, >512 KB countFileLines, Codex env malformed Stop -> {}
    assert.equal(isTestFile("myapp/tests.py"), true);
    assert.equal(isTestFile("src/specs.ts"), true);
    assert.equal(isTestFile("src/contest.js"), false);

    const hugeFile = path.join(repoDir, "huge.js");
    fs.writeFileSync(hugeFile, "const x = 1;\n".repeat(45000), "utf8"); // >512 KB
    assert.ok(countFileLines(hugeFile, repoDir) >= 150, ">512 KB file must not return 0 lines");

    const codexBadStop = JSON.parse(
      execFileSync(process.execPath, [path.join(ROOT, "hooks/stop-verify.mjs")], {
        cwd: ROOT,
        input: "{not-valid-json",
        encoding: "utf8",
        timeout: 5000,
        env: buildEnv({ CODEX_CI: "1" }),
      }).trim()
    );
    assert.deepEqual(codexBadStop, {});
  } finally {
    fs.rmSync(repoDir, { recursive: true, force: true });
    fs.rmSync(artDir, { recursive: true, force: true });
  }
});
