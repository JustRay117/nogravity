import path from "node:path";
import {
  SHELL_TOOLS,
  WRITE_TOOLS,
  computeCodeWorktreeSnapshot,
  diffWorktreeSnapshots,
  extractCommand,
  extractEventContext,
  extractWritePaths,
  getStateFile,
  isIgnorableProbeCommand,
  isLearningTargetFile,
  isVerifiableCodeFile,
  isVerificationCommand,
  normalizePath,
  readState,
  readStdinJson,
  summarizeCommand,
  writeJson,
  writeState,
} from "./lib.mjs";

const payload = await readStdinJson();
if (payload.__parseError) {
  writeJson({});
  process.exit(0);
}

const { toolName, args, cwd, hadError } = extractEventContext(payload);
const stateFile = getStateFile(payload);

if (!hadError && WRITE_TOOLS.has(toolName)) {
  const targetPaths = extractWritePaths(args);
  const verifiable = targetPaths.filter((p) => isVerifiableCodeFile(p, cwd, payload.artifactDirectoryPath));
  const wroteLearning = targetPaths.some((p) => isLearningTargetFile(p, cwd));

  if (verifiable.length > 0 || wroteLearning) {
    const state = readState(stateFile);
    for (const targetPath of verifiable) {
      const rel = cwd
        ? normalizePath(path.relative(path.resolve(cwd), path.resolve(cwd, targetPath)))
        : normalizePath(targetPath);
      if (!state.dirtyFiles.includes(rel)) {
        state.dirtyFiles.push(rel);
      }
    }
    if (wroteLearning) {
      state.learnedThisCycle = true;
      state.recoveredAfterFailure = false;
      state.failureCount = 0;
      state.failedAfterEdit = false;
      state.failedCommands = [];
      state.reflectionNudged = false;
    }
    state.updatedAt = Date.now();
    writeState(stateFile, state);
  }
}

if (SHELL_TOOLS.has(toolName)) {
  const command = extractCommand(args);
  const isProbe = isIgnorableProbeCommand(command);
  const isVerify = isVerificationCommand(command);

  let state = null;
  const ensureState = () => {
    if (!state) state = readState(stateFile);
    return state;
  };

  // Detect code edits made via shell commands (e.g. sed -i, python -c, cat > file, git apply)
  // by diffing against the worktree fingerprint captured before the command or on last pass.
  if (cwd && !isProbe && !isVerify) {
    const afterSnap = computeCodeWorktreeSnapshot(cwd, payload.artifactDirectoryPath);
    if (afterSnap !== null) {
      const current = readState(stateFile);
      if (current.worktreeFiles !== null) {
        const changed = diffWorktreeSnapshots(current.worktreeFiles, afterSnap);
        if (changed.length > 0) {
          const s = ensureState();
          for (const rel of changed) {
            if (!s.dirtyFiles.includes(rel)) {
              s.dirtyFiles.push(rel);
            }
          }
          s.worktreeFiles = afterSnap;
        }
      } else {
        const s = ensureState();
        s.worktreeFiles = afterSnap;
      }
    }
  }

  if (hadError) {
    if (!isProbe) {
      const s = ensureState();
      s.failureCount = (s.failureCount || 0) + 1;
      if (s.dirtyFiles.length > 0) {
        s.failedAfterEdit = true;
      }
      const summary = summarizeCommand(command);
      if (summary && !s.failedCommands.includes(summary) && s.failedCommands.length < 5) {
        s.failedCommands.push(summary);
      }
      s.recoveredAfterFailure = false;
      s.learnedThisCycle = false;
      s.reflectionNudged = false;
    }
  } else if (isVerify) {
    const s = ensureState();
    s.dirtyFiles = [];
    if (cwd) {
      const snap = computeCodeWorktreeSnapshot(cwd, payload.artifactDirectoryPath);
      if (snap !== null) s.worktreeFiles = snap;
    }
    if (!s.learnedThisCycle && (s.failureCount >= 2 || (s.failureCount >= 1 && s.failedAfterEdit))) {
      s.recoveredAfterFailure = true;
    }
  } else if (!isProbe) {
    const current = state || readState(stateFile);
    if (!current.learnedThisCycle && current.failureCount >= 2) {
      const s = ensureState();
      s.recoveredAfterFailure = true;
    }
  }

  if (state) {
    state.updatedAt = Date.now();
    writeState(stateFile, state);
  }
}

writeJson({});
