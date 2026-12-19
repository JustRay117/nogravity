import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  WRITE_TOOLS,
  detectSecret,
  extractCommand,
  extractWritePath,
  extractWriteTexts,
  isMemoryOrRuleFile,
  normalizePath,
  readStdinJson,
  writeJson,
} from "./lib.mjs";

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

function checkGitSkillsGuard(command, cwd) {
  const cmd = String(command || "").trim();
  if (!cmd) return null;

  const isGitAdd = /\bgit\b[^\n;|&]*\badd\b/.test(cmd);
  const isGitCommit = /\bgit\b[^\n;|&]*\bcommit\b/.test(cmd);
  if (!isGitAdd && !isGitCommit) return null;

  const normCmd = normalizePath(cmd);
  const withoutGitkeep = normCmd.replace(/\.agents\/skills\/\.gitkeep\b/gi, "");

  // Explicit targeting of .agents/skills (excluding .gitkeep-only staging)
  if (/\.agents\/skills\b/i.test(withoutGitkeep)) {
    return "nogravity skills-policy guard: this git command targets .agents/skills/. Review newly created or updated project skills before staging or committing.";
  }
  if (isGitAdd && /(?:^|\s)["']?\.agents\/?["']?(?:\s|$)/i.test(normCmd)) {
    const entries = parseSkillsStatus(cwd);
    if (entries.length > 0) {
      return "nogravity skills-policy guard: staging .agents/ includes unreviewed changes under .agents/skills/. Review project skills before staging or committing.";
    }
  }

  // Broad staging (git add . / -A / --all / -u) or commits while .agents/skills/ has pending changes
  const unquoted = normCmd.replace(/"[^"]*"|'[^']*'/g, " ");
  const isBroadAdd = isGitAdd && /(?:^|\s)(?:-A|--all|-u|--update|\.(?:\s|$))/.test(unquoted);
  const isCommitAll = isGitCommit && /(?:^|\s)(?:-[a-zA-Z]*a[a-zA-Z]*|--all)(?:\s|$)/.test(unquoted);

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

const payload = await readStdinJson();
const toolCall = payload.toolCall || {};
const toolName = String(toolCall.name || "").toLowerCase();
const args = toolCall.args || {};

if (WRITE_TOOLS.has(toolName)) {
  const targetPath = extractWritePath(args);
  if (isMemoryOrRuleFile(targetPath)) {
    const texts = extractWriteTexts(args);
    for (const text of texts) {
      const secretLabel = detectSecret(text);
      if (secretLabel) {
        const base = normalizePath(targetPath).split("/").pop() || targetPath;
        writeJson({
          decision: "deny",
          reason: `nogravity secret guard: detected ${secretLabel} in write to ${base}. Keep raw credentials in .env or a secrets manager, never in HANDOVER.md, GEMINI.md, or .agents/.`,
        });
        process.exit(0);
      }
    }
  }
}

if (toolName === "run_command") {
  const cwd = payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : "");
  const askReason = checkGitSkillsGuard(extractCommand(args), cwd);
  if (askReason) {
    writeJson({
      decision: "ask",
      reason: askReason,
    });
    process.exit(0);
  }
}

writeJson({ decision: "allow" });
