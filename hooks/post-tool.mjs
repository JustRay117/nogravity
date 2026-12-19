import path from "node:path";
import {
  SHELL_TOOLS,
  WRITE_TOOLS,
  extractCommand,
  extractEventContext,
  extractWritePaths,
  getStateFile,
  isVerifiableCodeFile,
  isVerificationCommand,
  normalizePath,
  readState,
  readStdinJson,
  writeJson,
  writeState,
} from "./lib.mjs";

const payload = await readStdinJson();
const { toolName, args, cwd, hadError } = extractEventContext(payload);
const stateFile = getStateFile(payload);

if (!hadError && WRITE_TOOLS.has(toolName)) {
  const targetPaths = extractWritePaths(args);
  const verifiable = targetPaths.filter((p) => isVerifiableCodeFile(p, cwd, payload.artifactDirectoryPath));
  if (verifiable.length > 0) {
    const state = readState(stateFile);
    for (const targetPath of verifiable) {
      const rel = cwd
        ? normalizePath(path.relative(path.resolve(cwd), path.resolve(cwd, targetPath)))
        : normalizePath(targetPath);
      if (!state.dirtyFiles.includes(rel)) {
        state.dirtyFiles.push(rel);
      }
    }
    state.updatedAt = Date.now();
    writeState(stateFile, state);
  }
}

if (!hadError && SHELL_TOOLS.has(toolName)) {
  const command = extractCommand(args);
  if (isVerificationCommand(command)) {
    writeState(stateFile, { dirtyFiles: [], updatedAt: Date.now() });
  }
}

writeJson({});
