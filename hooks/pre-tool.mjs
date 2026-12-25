import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  GIT_VALUE_FLAGS,
  SHELL_TOOLS,
  SUBSHELL_CMDS,
  WRITE_TOOLS,
  checkExternalDcg,
  checkExternalGitleaks,
  cmdBasename,
  computeCodeWorktreeSnapshot,
  detectDestructiveCommand,
  detectProtectedPathWrite,
  detectSecret,
  detectShellSecretLeak,
  extractCommand,
  extractEventContext,
  extractRedirectTargets,
  extractWrapperSubcommands,
  extractWritePaths,
  extractWriteTexts,
  getStateFile,
  isIgnorableProbeCommand,
  isMemoryOrRuleFile,
  isTestFile,
  isVerifiableCodeFile,
  normalizePath,
  parseShellCommands,
  readState,
  readStdinJson,
  resolveRealPathIfExists,
  stripLeadingWrappers,
  writeJson,
  writeState,
} from "./lib.mjs";

const COMMIT_LONG_VALUE_FLAGS = new Set([
  "--message",
  "--file",
  "--author",
  "--date",
  "--template",
  "--trailer",
  "--fixup",
  "--squash",
  "--reedit-message",
  "--reuse-message",
]);

function emitPreTool(protocol, decision, reason) {
  if (protocol === "claude") {
    if (decision === "allow") {
      // Return empty JSON so we never bypass the host client's own permission prompt.
      writeJson({});
      return;
    }
    writeJson({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: decision,
        permissionDecisionReason: reason,
      },
    });
    return;
  }

  if (decision === "allow") {
    writeJson({ decision: "allow" });
  } else {
    writeJson({ decision, reason });
  }
}

// Shared wall-clock budget keeping chained subprocesses strictly below hooks.json's 5s timeout.
const HOOK_DEADLINE_MS = Date.now() + 3600;

function subprocessBudgetMs(capMs) {
  const remaining = HOOK_DEADLINE_MS - Date.now();
  if (remaining < 200) return 0;
  return Math.min(capMs, remaining);
}

function parseSkillsStatus(cwd) {
  if (!cwd) return [];
  const timeoutMs = subprocessBudgetMs(1200);
  if (timeoutMs <= 0) return [];
  const startedAt = Date.now();
  let repoRoot = cwd;
  try {
    const top = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd,
      encoding: "utf8",
      timeout: Math.min(timeoutMs, 500),
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (top) repoRoot = path.resolve(top);
  } catch {
    return [];
  }
  const skillsDir = path.join(repoRoot, ".agents", "skills");
  if (!fs.existsSync(skillsDir)) return [];
  const remaining = timeoutMs - (Date.now() - startedAt);
  if (remaining <= 50) return [];
  try {
    const out = execFileSync("git", ["status", "--porcelain", "--", ".agents/skills"], {
      cwd: repoRoot,
      encoding: "utf8",
      timeout: remaining,
      stdio: ["ignore", "pipe", "ignore"],
    });
    return out
      .split(/\r?\n/)
      .filter((line) => line.length >= 4)
      .map((line) => ({
        index: line[0],
        worktree: line[1],
        file: normalizePath(line.slice(3).trim()),
      }))
      .filter((entry) => !entry.file.endsWith("/.gitkeep") && entry.file !== ".agents/skills/.gitkeep");
  } catch {
    return [];
  }
}

function normalizeGitPathspec(p) {
  const stripped = normalizePath(p)
    .toLowerCase()
    .replace(/^(?::\([^)]*\)|:\/|\.\/)+/, "");
  if (!stripped) return "";
  return path.posix.normalize(stripped.replace(/\/{2,}/g, "/")).replace(/\/+$/, "");
}

function shortCommitFlagTakesNextArg(tok) {
  if (!/^-[a-zA-Z]+$/.test(tok) || tok.startsWith("--")) return false;
  const letters = tok.slice(1);
  for (let i = 0; i < letters.length; i++) {
    if ("mFCct".includes(letters[i])) {
      // Only consumes the NEXT argv token if the value-taking flag is the FINAL letter (no attached value).
      return i === letters.length - 1;
    }
  }
  return false;
}

function shortCommitFlagHasAll(tok) {
  if (!/^-[a-zA-Z]+$/.test(tok) || tok.startsWith("--")) return false;
  const letters = tok.slice(1);
  for (let i = 0; i < letters.length; i++) {
    if ("mFCct".includes(letters[i])) return false;
    if (letters[i] === "a") return true;
  }
  return false;
}

function checkGitSkillsSegment(rawTokens, cwd) {
  const seg = stripLeadingWrappers(rawTokens);
  if (seg.length < 2) return null;

  if (cmdBasename(seg[0]) !== "git") return null;

  const args = seg.slice(1);
  let effectiveCwd = cwd;
  let i = 0;
  while (i < args.length) {
    const tok = args[i];
    if (tok === "-C" && i + 1 < args.length) {
      effectiveCwd = effectiveCwd ? path.resolve(effectiveCwd, args[i + 1]) : path.resolve(args[i + 1]);
      i += 2;
      continue;
    }
    if (tok.startsWith("-C") && tok.length > 2) {
      const dir = tok.slice(2);
      effectiveCwd = effectiveCwd ? path.resolve(effectiveCwd, dir) : path.resolve(dir);
      i++;
      continue;
    }
    if (tok === "--work-tree" && i + 1 < args.length) {
      effectiveCwd = effectiveCwd ? path.resolve(effectiveCwd, args[i + 1]) : path.resolve(args[i + 1]);
      i += 2;
      continue;
    }
    if (tok.startsWith("--work-tree=")) {
      const dir = tok.slice("--work-tree=".length);
      if (dir) {
        effectiveCwd = effectiveCwd ? path.resolve(effectiveCwd, dir) : path.resolve(dir);
      }
      i++;
      continue;
    }
    if (GIT_VALUE_FLAGS.has(tok)) {
      i += 2;
      continue;
    }
    if (tok.startsWith("-")) {
      i++;
      continue;
    }
    break;
  }
  if (i >= args.length) return null;

  const sub = args[i].toLowerCase();
  const rest = args.slice(i + 1);
  const isGitAdd = sub === "add" || sub === "stage";
  const isGitCommit = sub === "commit";
  if (!isGitAdd && !isGitCommit) return null;

  const nonFlags = [];
  const activeFlags = [];
  let afterDoubleDash = false;
  for (let j = 0; j < rest.length; j++) {
    const tok = rest[j];
    if (!afterDoubleDash && tok === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && tok.startsWith("-")) {
      activeFlags.push(tok);
      // Skip value for commit message/file/template flags (including bundled short flags like `-sm`)
      // so commit messages never trigger path matches or flag checks.
      if (
        isGitCommit &&
        (COMMIT_LONG_VALUE_FLAGS.has(tok) || shortCommitFlagTakesNextArg(tok))
      ) {
        j++;
      }
      continue;
    }
    nonFlags.push(normalizePath(tok));
  }

  // Explicit targeting of .agents/skills (excluding .gitkeep-only staging)
  const targetsSkills = nonFlags.some((p) => {
    const lower = normalizeGitPathspec(p);
    if (lower === ".agents/skills/.gitkeep") return false;
    return /(?:^|\/)\.agents\/skills(?:\/|$)/.test(lower);
  });
  if (targetsSkills) {
    return "nogravity skills-policy guard: this git command targets .agents/skills/. Review newly created or updated project skills before staging or committing.";
  }

  if (
    isGitAdd &&
    nonFlags.some((p) => {
      const lower = normalizeGitPathspec(p);
      return /^\.agents\/?$/i.test(lower) || /^\.agents\/[^/]*[*?[]/i.test(lower);
    })
  ) {
    const entries = parseSkillsStatus(effectiveCwd);
    if (entries.length > 0) {
      return "nogravity skills-policy guard: staging .agents/ includes unreviewed changes under .agents/skills/. Review project skills before staging or committing.";
    }
  }

  const isBroadAdd =
    isGitAdd &&
    (activeFlags.some(
      (t) =>
        t === "-A" ||
        t === "--all" ||
        t === "-u" ||
        t === "--update" ||
        t === "--no-ignore-removal" ||
        (/^-[a-zA-Z]+$/.test(t) && (t.includes("A") || t.includes("u")))
    ) ||
      nonFlags.some((p) => {
        const lowerRaw = p.toLowerCase();
        if (lowerRaw === ":(top)" || lowerRaw === ":(top)." || lowerRaw === ":(top)/") return true;
        return [".", "./", "*", "./*", ".*", "./.*", "**", "./**", ":", ":/", "./."].includes(p);
      }));

  const isCommitAll =
    isGitCommit &&
    activeFlags.some((t) => t === "--all" || shortCommitFlagHasAll(t));

  if (isBroadAdd || isCommitAll || isGitCommit) {
    const entries = parseSkillsStatus(effectiveCwd);
    if (entries.length === 0) return null;

    if (isBroadAdd || isCommitAll) {
      return "nogravity skills-policy guard: .agents/skills/ has modified or untracked project skills. Review them before staging or committing.";
    }
    const hasStagedSkill = entries.some((e) => e.index !== " " && e.index !== "?");
    if (hasStagedSkill) {
      return "nogravity skills-policy guard: staged changes include files under .agents/skills/. Confirm you have reviewed them before committing.";
    }
  }

  return null;
}

function checkGitSkillsGuard(command, cwd, depth = 0) {
  const cmd = String(command || "").trim();
  if (!cmd) return null;

  const { segments, embeddedCommands } = parseShellCommands(cmd);
  for (const segObj of segments) {
    if (depth < 3) {
      for (const wSub of extractWrapperSubcommands(segObj.tokens)) {
        const inner = checkGitSkillsGuard(wSub, cwd, depth + 1);
        if (inner) return inner;
      }
    }
    const hit = checkGitSkillsSegment(segObj.tokens, cwd);
    if (hit) return hit;

    // Also inspect subshell -c / eval payloads
    if (depth < 3) {
      const seg = stripLeadingWrappers(segObj.tokens);
      if (seg.length >= 2) {
        const b = cmdBasename(seg[0]);
        if (SUBSHELL_CMDS.has(b)) {
          for (let i = 1; i < seg.length - 1; i++) {
            const f = seg[i].toLowerCase();
            if (f === "-c" || f === "/c" || f === "-command" || f === "-cmd" || /^-[a-z]+c$/.test(f)) {
              const innerCmd =
                b === "cmd" || b === "powershell" || b === "pwsh"
                  ? seg.slice(i + 1).join(" ")
                  : seg[i + 1];
              const inner = checkGitSkillsGuard(innerCmd, cwd, depth + 1);
              if (inner) return inner;
              break;
            }
          }
        } else if (b === "eval") {
          const inner = checkGitSkillsGuard(seg.slice(1).join(" "), cwd, depth + 1);
          if (inner) return inner;
        }
      }
    }
  }
  if (depth < 3) {
    for (const sub of embeddedCommands) {
      const inner = checkGitSkillsGuard(sub, cwd, depth + 1);
      if (inner) return inner;
    }
  }
  return null;
}

const payload = await readStdinJson();
const { protocol, toolName, args, cwd } = extractEventContext(payload);

// Fail-ask on malformed non-empty PreToolUse JSON rather than silently allowing.
if (payload.__parseError) {
  emitPreTool(
    protocol,
    "ask",
    "nogravity hook guard: received malformed tool payload JSON. Confirm manually before proceeding."
  );
  process.exit(0);
}

if (WRITE_TOOLS.has(toolName)) {
  const targetPaths = extractWritePaths(args);
  let protectedAsk = null;

  for (const p of targetPaths) {
    const prot = detectProtectedPathWrite(p, cwd);
    if (prot && prot.decision === "deny") {
      emitPreTool(protocol, "deny", prot.reason);
      process.exit(0);
    }
    if (prot && prot.decision === "ask" && !protectedAsk) {
      protectedAsk = prot.reason;
    }
  }

  const matchedMemoryPath = targetPaths.find((p) => {
    if (isMemoryOrRuleFile(p)) return true;
    const real = resolveRealPathIfExists(p, cwd);
    return real ? isMemoryOrRuleFile(real) : false;
  });

  if (matchedMemoryPath) {
    const base = normalizePath(matchedMemoryPath).split("/").pop() || matchedMemoryPath;
    const texts = extractWriteTexts(args);
    for (const text of texts) {
      const secretLabel = detectSecret(text);
      if (secretLabel) {
        emitPreTool(
          protocol,
          "deny",
          `nogravity secret guard: detected ${secretLabel} in write to ${base}. Keep raw credentials in .env or a secrets manager, never in HANDOVER.md, GEMINI.md, CLAUDE.md, AGENTS.md, or .agents/.`
        );
        process.exit(0);
      }
    }

    const gitleaksHit = await checkExternalGitleaks(texts, cwd, subprocessBudgetMs(1500));
    if (gitleaksHit) {
      emitPreTool(
        protocol,
        "deny",
        `nogravity secret guard (gitleaks): ${gitleaksHit} in write to ${base}. Keep raw credentials in .env or a secrets manager, never in HANDOVER.md, GEMINI.md, CLAUDE.md, AGENTS.md, or .agents/.`
      );
      process.exit(0);
    }
  }

  if (protectedAsk) {
    emitPreTool(protocol, "ask", protectedAsk);
    process.exit(0);
  }

  // Record whether verifiable non-test code targets pre-exist so PostToolUse distinguishes
  // brand-new modules from edits to existing large files.
  if (cwd && targetPaths.length > 0) {
    const verifiable = targetPaths.filter((p) => isVerifiableCodeFile(p, cwd, payload.artifactDirectoryPath));
    if (verifiable.length > 0) {
      const stateFile = getStateFile(payload);
      const state = readState(stateFile);
      let mutated = false;
      for (const p of verifiable) {
        const abs = path.resolve(cwd, p);
        const rel = normalizePath(path.relative(path.resolve(cwd), abs));
        if (isTestFile(rel)) continue;
        if (fs.existsSync(abs)) {
          if (!state.createdCodeFiles.includes(rel) && !state.preExistingFiles.includes(rel)) {
            state.preExistingFiles.push(rel);
            mutated = true;
          }
          const pendIdx = state.pendingNewFiles.indexOf(rel);
          if (pendIdx >= 0) {
            state.pendingNewFiles.splice(pendIdx, 1);
            mutated = true;
          }
        } else if (!state.preExistingFiles.includes(rel) && !state.pendingNewFiles.includes(rel)) {
          state.pendingNewFiles.push(rel);
          mutated = true;
        }
      }
      if (mutated) {
        state.updatedAt = Date.now();
        writeState(stateFile, state);
      }
    }
  }
}

if (SHELL_TOOLS.has(toolName)) {
  const command = extractCommand(args);

  // 1. Shell writes/redirections carrying secrets into memory/rule files
  const shellSecretDeny = detectShellSecretLeak(command, cwd);
  if (shellSecretDeny) {
    emitPreTool(protocol, "deny", shellSecretDeny);
    process.exit(0);
  }

  const redirectTargets = extractRedirectTargets(command);
  const memoryRedirect = redirectTargets.find((t) => {
    if (isMemoryOrRuleFile(t)) return true;
    const real = resolveRealPathIfExists(t, cwd);
    return real ? isMemoryOrRuleFile(real) : false;
  });
  if (memoryRedirect) {
    const gitleaksHit = await checkExternalGitleaks([command], cwd, subprocessBudgetMs(1200));
    if (gitleaksHit) {
      const base = normalizePath(memoryRedirect).split("/").pop() || memoryRedirect;
      emitPreTool(
        protocol,
        "deny",
        `nogravity secret guard (gitleaks): ${gitleaksHit} in shell write to ${base}. Keep raw credentials in .env or a secrets manager.`
      );
      process.exit(0);
    }
  }

  // 2. Shell redirections targeting protected config/credential paths (prioritize deny over ask)
  let shellProtectedAsk = null;
  for (const target of redirectTargets) {
    const prot = detectProtectedPathWrite(target, cwd);
    if (prot && prot.decision === "deny") {
      emitPreTool(protocol, "deny", prot.reason);
      process.exit(0);
    }
    if (prot && prot.decision === "ask" && !shellProtectedAsk) {
      shellProtectedAsk = prot.reason;
    }
  }
  if (shellProtectedAsk) {
    emitPreTool(protocol, "ask", shellProtectedAsk);
    process.exit(0);
  }

  // 3. Layer 1 built-in destructive & capability guard
  const destructive = detectDestructiveCommand(command);
  if (destructive) {
    emitPreTool(
      protocol,
      "ask",
      `nogravity destructive-command guard: ${destructive}. Confirm before running this command.`
    );
    process.exit(0);
  }

  // 4. Layer 2 optional dcg external booster (safe PATH lookup, fail-open to Layer 1)
  const dcgHit = await checkExternalDcg(command, cwd, subprocessBudgetMs(1000));
  if (dcgHit) {
    emitPreTool(
      protocol,
      "ask",
      `nogravity destructive-command guard (dcg): ${dcgHit}. Confirm before running this command.`
    );
    process.exit(0);
  }

  // 5. Hardened .agents/skills/ staging & commit guard
  const askReason = checkGitSkillsGuard(command, cwd);
  if (askReason) {
    emitPreTool(protocol, "ask", askReason);
    process.exit(0);
  }

  // Record pre-command git worktree baseline so PostToolUse detects shell-based code edits (e.g. sed -i,
  // including chained `sed -i ... && ./check.sh` when verification fails or creates new modules).
  if (cwd && !isIgnorableProbeCommand(command)) {
    const snap = computeCodeWorktreeSnapshot(cwd, payload.artifactDirectoryPath, subprocessBudgetMs(1000));
    if (snap !== null) {
      const stateFile = getStateFile(payload);
      const state = readState(stateFile);
      state.worktreeFiles = snap;
      state.updatedAt = Date.now();
      writeState(stateFile, state);
    }
  }
}

emitPreTool(protocol, "allow");
