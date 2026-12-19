import fs from "node:fs";
import path from "node:path";
import {
  getStateFile,
  readState,
  readStdinJson,
  writeJson,
} from "./lib.mjs";

const payload = await readStdinJson();

// Only nudge on normal turn completion, and never loop after already nudging once.
if (payload.terminationReason !== "NO_TOOL_CALL" || payload.continuationActive === true) {
  writeJson({ decision: "allow" });
  process.exit(0);
}

const stateFile = getStateFile(payload);
const state = readState(stateFile);

if (!state.dirtyFiles || state.dirtyFiles.length === 0) {
  writeJson({ decision: "allow" });
  process.exit(0);
}

const cwd = payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : "");
let preferredCheck = "the relevant read-only verification command";
if (cwd) {
  const hasPs1 = fs.existsSync(path.join(cwd, "check.ps1"));
  const hasSh = fs.existsSync(path.join(cwd, "check.sh"));
  if (process.platform === "win32" && hasPs1) {
    preferredCheck = "./check.ps1";
  } else if (hasSh) {
    preferredCheck = "./check.sh";
  } else if (hasPs1) {
    preferredCheck = "./check.ps1";
  }
}

const sample = state.dirtyFiles.slice(0, 4).join(", ");
const extra = state.dirtyFiles.length > 4 ? ` (+${state.dirtyFiles.length - 4} more)` : "";

writeJson({
  decision: "continue",
  reason: `nogravity verification guard: ${state.dirtyFiles.length} code/config file(s) (${sample}${extra}) were edited after the last passing verification run. Run ${preferredCheck} and inspect its output before completing — or explicitly state what could not be verified and why.`,
});
