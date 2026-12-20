import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  SHELL_TOOLS,
  WRITE_TOOLS,
  checkExternalDcg,
  checkExternalGitleaks,
  computeCodeWorktreeSnapshot,
  detectDestructiveCommand,
  detectProtectedPathWrite,
  detectSecret,
  detectShellSecretLeak,
  extractCommand,
  extractEventContext,
  extractRedirectTargets,
  extractWritePaths,
  extractWriteTexts,
  getStateFile,
  isIgnorableProbeCommand,
  isMemoryOrRuleFile,
  isVerificationCommand,
  normalizePath,
  parseShellCommands,
  readState,
  readStdinJson,
  resolveRealPathIfExists,
  writeJson,
  writeState,
} from "./lib.mjs";

const GIT_VALUE_FLAGS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
const WRAPPER_CMDS = new Set([
  "sudo",
  "doas",
  "env",
  "command",
  "builtin",
  "nohup",
  "time",
  "timeout",
  "nice",
  "ionice",
  "stdbuf",
  "setsid",
  "exec",
  "strace",
  "ltrace",
  "busybox",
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

function parseSkillsStatus(cwd) {
  if (!cwd) return [];
  const skillsDir = path.join(cwd, ".agents", "skills");
  if (!fs.existsSync(skillsDir)) return [];
  try {
    const out = execFileSync("git", ["status", "--porcelain", "--", ".agents/skills"], {
      cwd,
      encoding: "utf8",
      timeout: 2000,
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

function unwrapSegment(tokens) {
  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) {
      idx++;
      continue;
    }
    const base = normalizePath(tok).toLowerCase().split("/").pop().replace(/\.(?:exe|cmd|bat|ps1)$/, "");
    if (!WRAPPER_CMDS.has(base)) break;
    idx++;
    while (idx < tokens.length && tokens[idx].startsWith("-")) {
      const flag = tokens[idx++];
      if (flag === "--") break;
      if ((base === "sudo" || base === "env" || base === "doas" || base === "nice") && ["-u", "-g", "-C", "-n", "-S"].includes(flag) && idx < tokens.length) {
        idx++;
      }
    }
    if (base === "timeout" && idx < tokens.length && /^\d+(?:\.\d+)?[smhd]?$/i.test(tokens[idx])) {
      idx++;
    }
  }
  return tokens.slice(idx);
}

function checkGitSkillsSegment(rawTokens, cwd) {
  const seg = unwrapSegment(rawTokens);
  if (seg.length < 2) return null;

  let head = seg[0];
  if (head.includes("\\") && !/^[a-zA-Z]:\\/.test(head) && !/\.(?:exe|cmd|bat|ps1)$/i.test(head)) {
    head = head.replace(/\\/g, "");
  }
  const base = normalizePath(head).toLowerCase().split("/").pop().replace(/\.exe$/, "");
  if (base !== "git") return null;

  const args = seg.slice(1);
  let i = 0;
  while (i < args.length) {
    const tok = args[i];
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
  let afterDoubleDash = false;
  for (let j = 0; j < rest.length; j++) {
    const tok = rest[j];
    if (!afterDoubleDash && tok === "--") {
      afterDoubleDash = true;
      continue;
    }
    if (!afterDoubleDash && tok.startsWith("-")) {
      // Skip value for commit message/file flags so commit messages don't trigger path matches
      if (isGitCommit && ["-m", "--message", "-F", "--file", "-C", "-c", "--author", "--date"].includes(tok)) {
        j++;
      }
      continue;
    }
    nonFlags.push(normalizePath(tok));
  }

  // Explicit targeting of .agents/skills (excluding .gitkeep-only staging)
  const targetsSkills = nonFlags.some((p) => {
    const lower = p.toLowerCase().replace(/^\.\//, "");
    if (lower === ".agents/skills/.gitkeep") return false;
    return lower === ".agents/skills" || lower.startsWith(".agents/skills/") || lower.includes("/.agents/skills/");
  });
  if (targetsSkills) {
    return "nogravity skills-policy guard: this git command targets .agents/skills/. Review newly created or updated project skills before staging or committing.";
  }

  if (isGitAdd && nonFlags.some((p) => /^\.?\/?\.agents\/?$/i.test(p))) {
    const entries = parseSkillsStatus(cwd);
    if (entries.length > 0) {
      return "nogravity skills-policy guard: staging .agents/ includes unreviewed changes under .agents/skills/. Review project skills before staging or committing.";
    }
  }

  const isBroadAdd =
    isGitAdd &&
    (rest.some(
      (t) =>
        t === "-A" ||
        t === "--all" ||
        t === "-u" ||
        t === "--update" ||
        (/^-[a-zA-Z]+$/.test(t) && (t.includes("A") || t.includes("u")))
    ) ||
      nonFlags.some((p) => [".", "./", "*", "./*", ":", ":/", "./."].includes(p)));

  const isCommitAll =
    isGitCommit &&
    rest.some((t) => t === "--all" || (/^-[a-zA-Z]+$/.test(t) && !t.startsWith("--") && t.includes("a")));

  if (isBroadAdd || isCommitAll || isGitCommit) {
    const entries = parseSkillsStatus(cwd);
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
    const hit = checkGitSkillsSegment(segObj.tokens, cwd);
    if (hit) return hit;

    // Also inspect subshell -c / eval payloads
    if (depth < 3) {
      const seg = unwrapSegment(segObj.tokens);
      if (seg.length >= 2) {
        const b = normalizePath(seg[0]).toLowerCase().split("/").pop().replace(/\.exe$/, "");
        if (["sh", "bash", "zsh", "dash", "ksh", "powershell", "pwsh", "cmd"].includes(b)) {
          for (let i = 1; i < seg.length - 1; i++) {
            const f = seg[i].toLowerCase();
            if (f === "-c" || f === "/c" || f === "-command" || /^-[a-z]+c$/.test(f)) {
              const innerCmd =
                b === "cmd" || b === "powershell" || b === "pwsh"
                  ? seg.slice(i + 1).join(" ")
                  : seg[i + 1];
              const inner = checkGitSkillsGuard(innerCmd, cwd, depth + 1);
              if (inner) return inner;
              break;
            }
          }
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

    const gitleaksHit = checkExternalGitleaks(texts, cwd);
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
    const gitleaksHit = checkExternalGitleaks([command], cwd);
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

  // 2. Shell redirections targeting protected config/credential paths
  for (const target of redirectTargets) {
    const prot = detectProtectedPathWrite(target, cwd);
    if (prot) {
      emitPreTool(protocol, prot.decision, prot.reason);
      process.exit(0);
    }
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
  const dcgHit = checkExternalDcg(command, cwd);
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

  // Record pre-command git worktree baseline so PostToolUse detects shell-based code edits (e.g. sed -i).
  if (
    cwd &&
    (payload.conversationId || payload.session_id) &&
    !isIgnorableProbeCommand(command) &&
    !isVerificationCommand(command)
  ) {
    const snap = computeCodeWorktreeSnapshot(cwd, payload.artifactDirectoryPath);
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
