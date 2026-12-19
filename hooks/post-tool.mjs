import path from "node:path";
import {
  WRITE_TOOLS,
  extractCommand,
  extractWritePath,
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
const toolCall = payload.toolCall || {};
const toolName = String(toolCall.name || "").toLowerCase();
const args = toolCall.args || {};
const hadError = Boolean(payload.error && String(payload.error).trim().length > 0);
const cwd = payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : "");
const stateFile = getStateFile(payload);

if (!hadError && WRITE_TOOLS.has(toolName)) {
  const targetPath = extractWritePath(args);
  if (isVerifiableCodeFile(targetPath, cwd, payload.artifactDirectoryPath)) {
    const rel = cwd
      ? normalizePath(path.relative(path.resolve(cwd), path.resolve(cwd, targetPath)))
      : normalizePath(targetPath);
    const state = readState(stateFile);
    if (!state.dirtyFiles.includes(rel)) {
      state.dirtyFiles.push(rel);
    }
    state.updatedAt = Date.now();
    writeState(stateFile, state);
  }
}

if (!hadError && toolName === "run_command") {
  const command = extractCommand(args);
  if (isVerificationCommand(command)) {
    writeState(stateFile, { dirtyFiles: [], updatedAt: Date.now() });
  }
}

writeJson({});
