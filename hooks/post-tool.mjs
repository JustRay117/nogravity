import path from "node:path";
import {
  NEW_MODULE_REVIEW_LINES,
  SHELL_TOOLS,
  WRITE_TOOLS,
  computeCodeWorktreeSnapshot,
  countFileLines,
  diffWorktreeSnapshots,
  extractApplyPatchAddedPaths,
  extractCommand,
  extractCommandExecutables,
  extractEventContext,
  extractRedirectTargets,
  extractWritePaths,
  getStateFile,
  isAllSkipVerifyOutput,
  isIgnorableProbeCommand,
  isLearningTargetFile,
  isReviewableCodeFile,
  isTestFile,
  isUntrackedGitFile,
  isVerifiableCodeFile,
  isVerificationCommand,
  normalizePath,
  readState,
  readStdinJson,
  resolveRealPathIfExists,
  summarizeCommand,
  worktreeSnapshotsEqual,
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
    const addedPatchRels = extractApplyPatchAddedPaths(args).map((p) =>
      cwd ? normalizePath(path.relative(path.resolve(cwd), path.resolve(cwd, p))) : normalizePath(p)
    );
    if (verifiable.length > 0) {
      for (const targetPath of verifiable) {
        const rel = cwd
          ? normalizePath(path.relative(path.resolve(cwd), path.resolve(cwd, targetPath)))
          : normalizePath(targetPath);
        if (!state.dirtyFiles.includes(rel)) {
          state.dirtyFiles.push(rel);
        }
        if (isTestFile(rel)) {
          state.touchedTestFile = true;
          state.largeNewModules = {};
        } else {
          const pendIdx = state.pendingNewFiles.indexOf(rel);
          const wasPendingNew = pendIdx >= 0;
          if (wasPendingNew) state.pendingNewFiles.splice(pendIdx, 1);
          const wasPreExisting = state.preExistingFiles.includes(rel);
          const isCreateTool =
            toolName === "write_file" || toolName === "write_to_file" || toolName === "write";
          const isStandaloneCreate =
            !wasPreExisting &&
            ((isCreateTool && args.Overwrite !== true && args.Append !== true) ||
              addedPatchRels.includes(rel));
          if ((wasPendingNew || isStandaloneCreate) && !state.createdCodeFiles.includes(rel)) {
            state.createdCodeFiles.push(rel);
          }
          if (!state.touchedTestFile && state.createdCodeFiles.includes(rel) && isReviewableCodeFile(targetPath, cwd)) {
            const lines = countFileLines(targetPath, cwd);
            if (lines >= NEW_MODULE_REVIEW_LINES) {
              state.largeNewModules[rel] = lines;
            } else {
              delete state.largeNewModules[rel];
            }
          }
        }
      }
      state.verifyRevision = (state.verifyRevision || 0) + 1;
      state.verifyNudgedKey = "";
    }
    if (wroteLearning) {
      state.learnedThisCycle = true;
      state.recoveredAfterFailure = false;
      state.failureCount = 0;
      state.failedAfterEdit = false;
      state.failedCommands = [];
      state.failedExecutables = [];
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

  let cachedState = null;
  let dirtyState = false;
  const peekState = () => {
    if (!cachedState) cachedState = readState(stateFile);
    return cachedState;
  };
  const mutateState = () => {
    dirtyState = true;
    return peekState();
  };

  // Detect code edits made via shell commands (e.g. sed -i, python -c, cat > file, git apply)
  // by diffing against the worktree fingerprint captured before the command or on last pass.
  // Also run when a chained verify command fails (`sed -i ... && ./check.sh`) so edits are never dropped.
  if (cwd && !isProbe && (!isVerify || hadError)) {
    const afterSnap = computeCodeWorktreeSnapshot(cwd, payload.artifactDirectoryPath);
    if (afterSnap !== null) {
      const current = peekState();
      if (current.worktreeFiles !== null) {
        const changed = diffWorktreeSnapshots(current.worktreeFiles, afterSnap);
        if (changed.length > 0) {
          const prevWorktree = current.worktreeFiles;
          const s = mutateState();
          for (const rel of changed) {
            if (!s.dirtyFiles.includes(rel)) {
              s.dirtyFiles.push(rel);
            }
            if (isTestFile(rel)) {
              s.touchedTestFile = true;
              s.largeNewModules = {};
            } else if (!s.touchedTestFile && isReviewableCodeFile(rel, cwd)) {
              const isNew =
                s.createdCodeFiles.includes(rel) ||
                (prevWorktree[rel] === undefined &&
                  !s.preExistingFiles.includes(rel) &&
                  isUntrackedGitFile(cwd, rel));
              if (isNew && !s.createdCodeFiles.includes(rel)) {
                s.createdCodeFiles.push(rel);
              }
              if (s.createdCodeFiles.includes(rel)) {
                const lines = countFileLines(rel, cwd);
                if (lines >= NEW_MODULE_REVIEW_LINES) {
                  s.largeNewModules[rel] = lines;
                } else if (s.largeNewModules[rel]) {
                  delete s.largeNewModules[rel];
                }
              }
            }
          }
          s.verifyRevision = (s.verifyRevision || 0) + 1;
          s.verifyNudgedKey = "";
          s.worktreeFiles = afterSnap;
        } else if (!worktreeSnapshotsEqual(current.worktreeFiles, afterSnap)) {
          // Refresh baseline on reverts/deletions even when no new dirty file appeared.
          const s = mutateState();
          s.worktreeFiles = afterSnap;
        }
      } else {
        const s = mutateState();
        s.worktreeFiles = afterSnap;
      }
    }
  }

  if (hadError) {
    if (!isProbe) {
      const s = mutateState();
      s.failureCount = (s.failureCount || 0) + 1;
      if (s.dirtyFiles.length > 0) {
        s.failedAfterEdit = true;
        s.verifyRevision = (s.verifyRevision || 0) + 1;
        s.verifyNudgedKey = "";
      }
      const summary = summarizeCommand(command);
      if (summary && !s.failedCommands.includes(summary) && s.failedCommands.length < 5) {
        s.failedCommands.push(summary);
      }
      for (const exe of extractCommandExecutables(command)) {
        if (!s.failedExecutables.includes(exe) && s.failedExecutables.length < 10) {
          s.failedExecutables.push(exe);
        }
      }
      s.recoveredAfterFailure = false;
      s.learnedThisCycle = false;
      s.reflectionNudged = false;
    }
  } else if (isVerify) {
    const allSkip = isAllSkipVerifyOutput(payload);
    if (!allSkip) {
      const s = mutateState();
      if (cwd) {
        const snap = computeCodeWorktreeSnapshot(cwd, payload.artifactDirectoryPath);
        if (snap !== null) {
          if (s.worktreeFiles !== null) {
            const changed = diffWorktreeSnapshots(s.worktreeFiles, snap);
            for (const rel of changed) {
              if (isTestFile(rel)) {
                s.touchedTestFile = true;
                s.largeNewModules = {};
              } else if (!s.touchedTestFile && isReviewableCodeFile(rel, cwd)) {
                const isNew =
                  s.createdCodeFiles.includes(rel) ||
                  (s.worktreeFiles[rel] === undefined &&
                    !s.preExistingFiles.includes(rel) &&
                    isUntrackedGitFile(cwd, rel));
                if (isNew && !s.createdCodeFiles.includes(rel)) {
                  s.createdCodeFiles.push(rel);
                }
                if (s.createdCodeFiles.includes(rel)) {
                  const lines = countFileLines(rel, cwd);
                  if (lines >= NEW_MODULE_REVIEW_LINES) {
                    s.largeNewModules[rel] = lines;
                  } else if (s.largeNewModules[rel]) {
                    delete s.largeNewModules[rel];
                  }
                }
              }
            }
          }
          s.worktreeFiles = snap;
        }
      }
      s.dirtyFiles = [];
      s.verifyNudgedKey = "";
      if (!s.learnedThisCycle && (s.failureCount >= 2 || (s.failureCount >= 1 && s.failedAfterEdit))) {
        s.recoveredAfterFailure = true;
      } else if (s.failureCount > 0 && !s.recoveredAfterFailure) {
        // Clear single pre-edit bug repro counters once verified so they do not leak into later turns.
        s.failureCount = 0;
        s.failedAfterEdit = false;
        s.failedCommands = [];
        s.failedExecutables = [];
      }
    }
  } else if (!isProbe) {
    const wroteLearningViaShell = extractRedirectTargets(command).some((t) => {
      if (isLearningTargetFile(t, cwd)) return true;
      const real = resolveRealPathIfExists(t, cwd);
      return real ? isLearningTargetFile(real, cwd) : false;
    });
    if (wroteLearningViaShell) {
      const s = mutateState();
      s.learnedThisCycle = true;
      s.recoveredAfterFailure = false;
      s.failureCount = 0;
      s.failedAfterEdit = false;
      s.failedCommands = [];
      s.failedExecutables = [];
      s.reflectionNudged = false;
    } else {
      const current = peekState();
      if (current.dirtyFiles.length > 0) {
        const s = mutateState();
        s.verifyRevision = (s.verifyRevision || 0) + 1;
        s.verifyNudgedKey = "";
      }
      if (!current.learnedThisCycle && current.failureCount >= 2) {
        const exes = extractCommandExecutables(command);
        const failedExes = Array.isArray(current.failedExecutables) ? current.failedExecutables : [];
        if (exes.some((e) => failedExes.includes(e))) {
          const s = mutateState();
          s.recoveredAfterFailure = true;
        }
      }
    }
  }

  if (dirtyState && cachedState) {
    cachedState.updatedAt = Date.now();
    writeState(stateFile, cachedState);
  }
}

writeJson({});
