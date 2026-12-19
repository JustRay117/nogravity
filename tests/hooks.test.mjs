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
