import path from "node:path";
import {
  SHELL_TOOLS,
  WRITE_TOOLS,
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

  if (hadError) {
    if (!isProbe) {
      const state = readState(stateFile);
      state.failureCount = (state.failureCount || 0) + 1;
      if (state.dirtyFiles.length > 0) {
        state.failedAfterEdit = true;
      }
      const summary = summarizeCommand(command);
      if (summary && !state.failedCommands.includes(summary) && state.failedCommands.length < 5) {
        state.failedCommands.push(summary);
      }
      state.recoveredAfterFailure = false;
      state.learnedThisCycle = false;
      state.reflectionNudged = false;
      state.updatedAt = Date.now();
      writeState(stateFile, state);
    }
  } else {
    let state = null;
    if (isVerify) {
      state = readState(stateFile);
      state.dirtyFiles = [];
      if (!state.learnedThisCycle && (state.failureCount >= 2 || (state.failureCount >= 1 && state.failedAfterEdit))) {
        state.recoveredAfterFailure = true;
      }
    } else if (!isProbe) {
      const current = readState(stateFile);
      if (!current.learnedThisCycle && current.failureCount >= 2) {
        state = current;
        state.recoveredAfterFailure = true;
      }
    }
    if (state) {
      state.updatedAt = Date.now();
      writeState(stateFile, state);
    }
  }
}

writeJson({});
