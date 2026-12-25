import {
  GOTCHA_GRADUATION_THRESHOLD,
  NEW_MODULE_REVIEW_LINES,
  analyzeGotchaBacklog,
  countFileLines,
  detectCheckScript,
  detectClientProtocol,
  detectLearningTargets,
  getStateFile,
  isReviewableCodeFile,
  readState,
  readStdinJson,
  writeJson,
  writeState,
} from "./lib.mjs";

const payload = await readStdinJson();
const protocol = detectClientProtocol(payload);

function allowStop() {
  writeJson(protocol === "claude" ? {} : { decision: "allow" });
  process.exit(0);
}

if (payload.__parseError) {
  allowStop();
}

function continueStop(reason) {
  if (protocol === "claude") {
    writeJson({ decision: "block", reason });
  } else {
    writeJson({ decision: "continue", reason });
  }
  process.exit(0);
}

// Only nudge on normal turn completion, and never loop after already nudging once.
if (protocol === "claude") {
  if (payload.stop_hook_active === true) {
    allowStop();
  }
} else if (payload.terminationReason !== "NO_TOOL_CALL" || payload.continuationActive === true) {
  allowStop();
}

const stateFile = getStateFile(payload);
const state = readState(stateFile);
const cwd = payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : "");

// Priority 1: verification guard whenever code/config edits remain unverified.
if (state.dirtyFiles && state.dirtyFiles.length > 0) {
  const verifyKey = `${state.verifyRevision || 0}:${[...state.dirtyFiles].sort().join("\0")}`;
  if (state.verifyNudgedKey !== verifyKey) {
    // Remember this dirty revision so once the agent acknowledges why checks could not run,
    // later unrelated Q&A turns are not blocked again unless new edits or checks occur.
    state.verifyNudgedKey = verifyKey;
    state.updatedAt = Date.now();
    writeState(stateFile, state);

    const preferredCheck = detectCheckScript(cwd) || "the relevant read-only verification command";
    const sample = state.dirtyFiles.slice(0, 4).join(", ");
    const extra = state.dirtyFiles.length > 4 ? ` (+${state.dirtyFiles.length - 4} more)` : "";
    const reason = `nogravity verification guard: ${state.dirtyFiles.length} code/config file(s) (${sample}${extra}) were edited after the last passing verification run. Run ${preferredCheck} and inspect its output before completing — or explicitly state what could not be verified and why.`;
    continueStop(reason);
  }
  // Already nudged for this unverified dirty revision; do not fall through to Priority 2/3 until verified.
  allowStop();
}

// Priority 2: one-shot adversarial-review nudge when a substantial new non-test code module
// (>= 150 lines) was created with no accompanying test file edits in this session.
if (!state.touchedTestFile && state.largeNewModules && Object.keys(state.largeNewModules).length > 0) {
  const nudgedSet = new Set(state.reviewNudgedFiles || []);
  const pendingReview = [];
  let prunedStale = false;
  for (const [rel, recordedLines] of Object.entries(state.largeNewModules)) {
    if (nudgedSet.has(rel)) {
      delete state.largeNewModules[rel];
      prunedStale = true;
      continue;
    }
    if (cwd && !isReviewableCodeFile(rel, cwd)) {
      delete state.largeNewModules[rel];
      prunedStale = true;
      continue;
    }
    const currentLines = cwd ? countFileLines(rel, cwd) : Number(recordedLines) || 0;
    if (currentLines >= NEW_MODULE_REVIEW_LINES) {
      pendingReview.push({ rel, lines: currentLines });
    } else {
      delete state.largeNewModules[rel];
      prunedStale = true;
    }
  }
  if (pendingReview.length > 0) {
    for (const item of pendingReview) {
      if (!state.reviewNudgedFiles.includes(item.rel)) {
        state.reviewNudgedFiles.push(item.rel);
      }
      delete state.largeNewModules[item.rel];
    }
    state.updatedAt = Date.now();
    writeState(stateFile, state);

    const sample = pendingReview
      .slice(0, 3)
      .map((item) => `\`${item.rel}\` (${item.lines} lines)`)
      .join(", ");
    const extra = pendingReview.length > 3 ? ` (+${pendingReview.length - 3} more)` : "";
    const reason =
      `nogravity adversarial-review nudge: created substantial new non-test module(s) ${sample}${extra} with no accompanying test file edits in this session. ` +
      `Before handing off, run \`/review-now\` (or check negative paths: empty/0-item inputs, external command errors/timeouts failing closed, falsy values/partial updates, duplicates & CLI arg ordering) and add offline mocked unit tests if appropriate — or explicitly note which failure modes remain untested.`;
    continueStop(reason);
  } else if (prunedStale) {
    state.updatedAt = Date.now();
    writeState(stateFile, state);
  }
}

// Priority 3: repo-scoped automatic learning reflection after verified recovery in initialized repos.
if (state.recoveredAfterFailure && !state.learnedThisCycle && !state.reflectionNudged) {
  const { hasLocalMd, hasGeminiMd, hasProjectMd, hasClaudeMd, hasAgentsMd } = detectLearningTargets(cwd);
  if (!hasLocalMd && !hasGeminiMd && !hasProjectMd && !hasClaudeMd && !hasAgentsMd) {
    // Reset cycle so failures in an uninitialized repo never fire stale nudges if initialized later.
    state.recoveredAfterFailure = false;
    state.failureCount = 0;
    state.failedAfterEdit = false;
    state.failedCommands = [];
    state.failedExecutables = [];
    state.updatedAt = Date.now();
    writeState(stateFile, state);
    allowStop();
  }

  const failureCount = state.failureCount || 1;
  const cmdSummary = (state.failedCommands || []).slice(0, 3).join("; ");
  const cmdNote = cmdSummary ? ` (${cmdSummary})` : "";
  const projectFile = hasGeminiMd
    ? "`GEMINI.md`"
    : hasProjectMd
      ? "`.agents/rules/project.md`"
      : hasClaudeMd
        ? "`CLAUDE.md`"
        : hasAgentsMd
          ? "`AGENTS.md`"
          : "";
  const targetNote =
    hasLocalMd && projectFile
      ? `\`.agents/rules/local.md\` (machine/local) or ${projectFile} (**Lessons already paid for**, project-wide)`
      : hasLocalMd
        ? "`.agents/rules/local.md`"
        : `${projectFile} (**Lessons already paid for**)`;
  const checkScript = detectCheckScript(cwd);
  const gradTarget = checkScript ? `a unit test, lint rule, or \`${checkScript}\`` : "a unit test or lint rule";
  const backlog = analyzeGotchaBacklog(cwd);
  let auditHint = "";
  if (backlog.shouldSuggestAudit) {
    const triggerDetail =
      backlog.totalCount >= GOTCHA_GRADUATION_THRESHOLD
        ? `${backlog.totalCount} prose gotcha(s) accumulated`
        : `\`.agents/rules/local.md\` is ~${Math.round(backlog.localBytes / 1024)} KB`;
    auditHint = ` (${triggerDetail} — consider running \`/graduate-gotchas\` to convert checkable entries into deterministic checks and trim prose, and briefly remind the user in your reply that \`/graduate-gotchas\` is recommended.)`;
  }

  // Reset cycle before nudging so skipping a trivial failure never re-triggers later.
  state.reflectionNudged = true;
  state.recoveredAfterFailure = false;
  state.failureCount = 0;
  state.failedAfterEdit = false;
  state.failedCommands = [];
  state.failedExecutables = [];
  state.updatedAt = Date.now();
  writeState(stateFile, state);

  const reason =
    `nogravity auto-learning reflection: this session recovered after ${failureCount} failed command(s)${cmdNote}. ` +
    `If a non-obvious root cause, repo quirk, or dead end was uncovered: for repeatable, mechanically checkable codebase traps, prefer graduating them into ${gradTarget} (and pruning redundant prose); ` +
    `otherwise log a concise 1-line Solved Gotcha (\`[YYYY-MM-DD] symptom -> root cause -> fix / dead end\`, no secrets) in ${targetNote}` +
    ` (or update an existing \`.agents/skills/\` runbook if it changed a repeatable workflow).${auditHint} ` +
    `If the failure was just a trivial typo or transient glitch, skip writing and finish your reply.`;
  continueStop(reason);
}

allowStop();
