import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const WRITE_TOOLS = new Set([
  // Antigravity
  "write_file",
  "edit_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
  // Claude Code / Codex / OpenCode
  "write",
  "edit",
  "multiedit",
  "notebookedit",
  "apply_patch",
]);

export const SHELL_TOOLS = new Set([
  "run_command",
  "bash",
  "shell",
  "exec_command",
  "terminal",
]);

const NON_CODE_EXTS = new Set([
  ".md",
  ".mdx",
  ".txt",
  ".rst",
  ".adoc",
]);

const NON_CODE_BASENAMES = new Set([
  "license",
  "license.txt",
  "license.md",
  "copying",
  "changelog",
  ".gitignore",
  ".gitattributes",
  ".gitkeep",
  ".editorconfig",
]);

const SECRET_PATTERNS = [
  {
    label: "private key header",
    regex: /-----BEGIN (?:RSA |EC |DSA |OPENSSH |PGP )?PRIVATE KEY-----/,
  },
  {
    label: "AWS access key ID",
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/,
  },
  {
    label: "GitHub token",
    regex: /\b(?:(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{22,})\b/,
  },
  {
    label: "Google API key",
    regex: /\bAIza[0-9A-Za-z\-_]{35}\b/,
  },
  {
    label: "API secret key",
    regex: /\bsk-(?:proj-|ant-api\d+-|live_)[A-Za-z0-9\-_]{20,}\b/,
  },
  {
    label: "Slack token",
    regex: /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/,
  },
  {
    label: "JWT bearer token",
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/,
  },
];

const CONNECTION_URL_RE =
  /\b(?:postgres(?:ql)?|mysql2?|mariadb|mongodb(?:\+srv)?|rediss?|amqps?|mssql|sqlserver|clickhouse):\/\/([^/\s:@]*):([^\s/]+)@[^\s/@]+/gi;

const PLACEHOLDER_PASS_RE =
  /^(?:<[^>]+>|\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|%[A-Za-z_][A-Za-z0-9_]*%|\{\{[^}]+\}\}|\*+|\.+|x+|pass(?:word)?|pwd|secret|token|changeme|placeholder|redacted|example|your[_-]?(?:pass(?:word)?|secret|token)(?:[_-]?here)?)$/i;

const VERIFICATION_PATTERNS = [
  /(^|[\s&|;(\\/])(?:\.[/\\])?check\.(?:sh|ps1)\b/i,
  /\b(?:pytest|py\.test|pyflakes|flake8|mypy|pyright|ruff\s+check)\b/i,
  /\bpython3?\s+-m\s+(?:pytest|unittest|py_compile|mypy|flake8)\b/i,
  /\b(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:test|lint|check|typecheck|type-check|build|verify)\b/i,
  /\b(?:vitest|jest|mocha|tsc|eslint|biome\s+check|oxlint)\b/i,
  /\bnode\s+(?:--test|--check|-c)\b/i,
  /\bgo\s+(?:test|vet|build)\b/i,
  /\bcargo\s+(?:test|check|clippy|build)\b/i,
  /\b(?:bash|sh|zsh)\s+-n\b|\bshellcheck\b/i,
  /\bterraform\s+(?:validate|fmt\s+[^\n]*-check)\b/i,
  /\b(?:make|just)\s+(?:test|check|lint|verify|build)\b/i,
  /\b(?:dotnet|mvn|gradle|gradlew)\s+(?:test|build|check|verify)\b/i,
  /\binvoke-pester\b/i,
  /\bagy\s+plugin\s+validate\b/i,
];

const MUTATING_VERIFY_FLAGS = /(?:^|\s)(?:--fix|--write|-w)(?:\s|$)/;

const DANGEROUS_RM_TARGETS = new Set([
  "/",
  "/*",
  ".",
  "./",
  "./*",
  "..",
  "../",
  "*",
  "~",
  "~/",
  "~/*",
  "$home",
  "${home}",
  "$home/",
  "${home}/",
  "$home/*",
  "${home}/*",
  "$env:userprofile",
  "$env:userprofile/",
  "%userprofile%",
  "%userprofile%/",
  "/etc",
  "/usr",
  "/var",
  "/bin",
  "/sbin",
  "/lib",
  "/lib64",
  "/boot",
  "/dev",
  "/proc",
  "/sys",
  "/root",
  "/home",
  "/users",
  "/opt",
  "/applications",
  "/system",
  "/library",
  "c:",
  "c:/",
  "c:/*",
  "c:/windows",
  "c:/users",
  "c:/program files",
  "c:/program files (x86)",
]);

const GIT_VALUE_FLAGS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
const WRAPPER_CMDS = new Set(["sudo", "env", "command", "nohup", "time"]);
const SUDO_VALUE_FLAGS = new Set(["-u", "-g", "-h", "-p", "-C", "-T"]);
const SUBSHELL_CMDS = new Set(["sh", "bash", "zsh", "dash", "ksh", "powershell", "pwsh", "cmd"]);
const DB_CLI_CMDS = new Set(["psql", "mysql", "mariadb", "sqlite3", "sqlcmd", "mongosh", "redis-cli"]);
const RM_WIN_CMDS = new Set(["remove-item", "ri", "del", "erase", "rd", "rmdir"]);
const PROBE_CMDS = new Set([
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "ag",
  "ack",
  "findstr",
  "select-string",
  "which",
  "where",
  "command",
  "type",
  "test",
  "[",
  "[[",
  "diff",
  "cmp",
  "ls",
  "dir",
  "stat",
  "cat",
  "head",
  "tail",
  "wc",
  "find",
  "get-command",
  "get-childitem",
  "test-path",
]);
const PROBE_GIT_SUBCMDS = new Set([
  "status",
  "diff",
  "log",
  "show",
  "rev-parse",
  "ls-files",
  "check-ignore",
  "show-ref",
  "cat-file",
  "symbolic-ref",
  "merge-base",
]);

export async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

export function writeJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

export function normalizePath(p) {
  return String(p || "").replace(/\\/g, "/");
}

export function detectClientProtocol(payload = {}) {
  if (
    typeof payload.hook_event_name === "string" ||
    typeof payload.tool_name === "string" ||
    payload.tool_input !== undefined ||
    payload.stop_hook_active !== undefined ||
    (typeof payload.session_id === "string" &&
      !payload.conversationId &&
      !payload.toolCall &&
      !payload.terminationReason)
  ) {
    return "claude";
  }
  return "antigravity";
}

export function extractEventContext(payload = {}) {
  const protocol = detectClientProtocol(payload);
  const toolCall = payload.toolCall || {};
  const toolName = String(toolCall.name || payload.tool_name || "").toLowerCase();
  const args = toolCall.args || payload.tool_input || {};
  const cwd = payload.cwd || (Array.isArray(payload.workspacePaths) ? payload.workspacePaths[0] : "");

  const resp = payload.tool_response;
  let hadError = Boolean(payload.error && String(payload.error).trim().length > 0) || payload.is_error === true;
  if (!hadError && resp && typeof resp === "object") {
    if (
      resp.is_error === true ||
      resp.isError === true ||
      (typeof resp.exit_code === "number" && resp.exit_code !== 0) ||
      (typeof resp.exitCode === "number" && resp.exitCode !== 0) ||
      (typeof resp.error === "string" && resp.error.trim().length > 0)
    ) {
      hadError = true;
    }
  }

  return { protocol, toolName, args, cwd, hadError };
}

export function extractWritePath(args = {}) {
  return String(args.Path || args.TargetFile || args.file_path || args.notebook_path || args.path || "");
}

export function extractWritePaths(args = {}) {
  const direct = extractWritePath(args);
  if (direct) return [direct];
  const patchText = typeof args.patch === "string" ? args.patch : typeof args.input === "string" ? args.input : "";
  if (!patchText) return [];
  const paths = [];
  for (const match of patchText.matchAll(/^\*\*\*\s+(?:Add|Update)\s+File:\s*(.+)$/gm)) {
    const p = match[1].trim();
    if (p && !paths.includes(p)) paths.push(p);
  }
  return paths;
}

export function extractWriteTexts(args = {}) {
  const texts = [];
  for (const key of [
    "Content",
    "CodeContent",
    "Replacement",
    "ReplacementContent",
    "content",
    "new_string",
    "new_source",
    "patch",
    "input",
  ]) {
    if (typeof args[key] === "string" && args[key].length > 0) {
      texts.push(args[key]);
    }
  }
  if (Array.isArray(args.Edits)) {
    for (const edit of args.Edits) {
      if (edit && typeof edit.Replacement === "string" && edit.Replacement.length > 0) {
        texts.push(edit.Replacement);
      }
    }
  }
  if (Array.isArray(args.edits)) {
    for (const edit of args.edits) {
      if (edit && typeof edit.new_string === "string" && edit.new_string.length > 0) {
        texts.push(edit.new_string);
      }
    }
  }
  if (Array.isArray(args.ReplacementChunks)) {
    for (const chunk of args.ReplacementChunks) {
      if (chunk && typeof chunk.ReplacementContent === "string" && chunk.ReplacementContent.length > 0) {
        texts.push(chunk.ReplacementContent);
      }
    }
  }
  return texts;
}

export function extractCommand(args = {}) {
  return String(args.CommandLine || args.command || args.cmd || "");
}

export function detectSecret(text) {
  const str = String(text || "");
  for (const entry of SECRET_PATTERNS) {
    if (entry.regex.test(str)) {
      return entry.label;
    }
  }
  for (const match of str.matchAll(CONNECTION_URL_RE)) {
    const pass = match[2] || "";
    if (pass && !PLACEHOLDER_PASS_RE.test(pass)) {
      return "credential-bearing connection URL";
    }
  }
  return null;
}

export function isMemoryOrRuleFile(filePath) {
  const norm = normalizePath(filePath).toLowerCase();
  if (!norm) return false;
  const base = norm.split("/").pop() || "";
  if (
    base === "handover.md" ||
    base === "gemini.md" ||
    base === "agents.md" ||
    base === "claude.md" ||
    base === "claude.local.md"
  ) {
    return true;
  }
  return (
    norm.includes("/.agents/") ||
    norm.startsWith(".agents/") ||
    norm.includes("/.gemini/config/rules/") ||
    norm.includes("/.gemini/config/skills/") ||
    norm.includes("/.claude/rules/") ||
    norm.startsWith(".claude/rules/") ||
    norm.includes("/.claude/skills/") ||
    norm.startsWith(".claude/skills/") ||
    norm.includes("/.codex/") ||
    norm.startsWith(".codex/") ||
    norm.includes("/.cursor/rules/") ||
    norm.startsWith(".cursor/rules/")
  );
}

export function isInsideDir(targetPath, baseDir) {
  if (!targetPath || !baseDir) return false;
  const resolvedBase = path.resolve(baseDir);
  const resolvedTarget = path.resolve(resolvedBase, targetPath);
  const rel = path.relative(resolvedBase, resolvedTarget);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function isVerifiableCodeFile(filePath, cwd, artifactDir) {
  if (!filePath) return false;
  if (artifactDir && isInsideDir(filePath, artifactDir)) return false;
  if (cwd && !isInsideDir(filePath, cwd)) return false;

  const norm = normalizePath(filePath);
  const lower = norm.toLowerCase();
  if (
    lower.includes("/.git/") ||
    lower.startsWith(".git/") ||
    lower.includes("/graphify-out/") ||
    lower.startsWith("graphify-out/")
  ) {
    return false;
  }

  const base = lower.split("/").pop() || "";
  if (NON_CODE_BASENAMES.has(base)) return false;

  const ext = path.posix.extname(base);
  if (NON_CODE_EXTS.has(ext)) return false;

  return true;
}

export function isVerificationCommand(command) {
  const cmd = String(command || "").trim();
  if (!cmd) return false;
  if (MUTATING_VERIFY_FLAGS.test(cmd)) return false;
  return VERIFICATION_PATTERNS.some((re) => re.test(cmd));
}

export function isIgnorableProbeCommand(command) {
  const segments = splitShellSegments(command);
  if (segments.length === 0) return true;
  for (const rawSeg of segments) {
    const seg = stripLeadingWrappers(rawSeg);
    if (seg.length === 0) continue;
    const base = cmdBasename(seg[0]);
    if (PROBE_CMDS.has(base)) continue;
    if (base === "git") {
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
      const sub = (args[i] || "").toLowerCase();
      const rest = args.slice(i + 1);
      if (PROBE_GIT_SUBCMDS.has(sub)) continue;
      if (sub === "config" && rest.some((t) => t === "--get" || t === "--list" || t === "-l")) continue;
      if (sub === "branch" && rest.some((t) => t === "--list" || t === "--show-current")) continue;
    }
    return false;
  }
  return true;
}

const SENSITIVE_ASSIGNMENT_RE =
  /\b[A-Za-z0-9_]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|ACCESS_KEY|PRIVATE_KEY)[A-Za-z0-9_]*=\S+/i;

export function summarizeCommand(command) {
  const clean = String(command || "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (detectSecret(clean) || SENSITIVE_ASSIGNMENT_RE.test(clean)) {
    const firstSeg = splitShellSegments(clean)[0] || [];
    const stripped = stripLeadingWrappers(firstSeg);
    const exe =
      stripped[0] &&
      !detectSecret(stripped[0]) &&
      !SENSITIVE_ASSIGNMENT_RE.test(stripped[0]) &&
      !stripped[0].includes("=")
        ? stripped[0]
        : "command";
    return `${exe} [redacted]`;
  }
  return clean.length > 72 ? `${clean.slice(0, 69)}...` : clean;
}

export function isLearningTargetFile(filePath, cwd) {
  if (!filePath) return false;
  if (cwd && !isInsideDir(filePath, cwd)) return false;
  const norm = normalizePath(filePath).toLowerCase();
  const rel = cwd
    ? normalizePath(path.relative(path.resolve(cwd), path.resolve(cwd, filePath))).toLowerCase()
    : norm;
  if (
    rel === ".agents/rules/local.md" ||
    norm.endsWith("/.agents/rules/local.md") ||
    rel === ".agents/rules/project.md" ||
    norm.endsWith("/.agents/rules/project.md")
  ) {
    return true;
  }
  if (rel === "gemini.md" || rel === "agents.md" || rel === "claude.md") return true;
  if (/^(?:.*\/)?\.agents\/skills\/[^/]+\/skill\.md$/.test(rel)) return true;
  return false;
}

export const GOTCHA_GRADUATION_THRESHOLD = 8;
export const LOCAL_MD_GRADUATION_BYTES = 12000;

export function detectCheckScript(cwd) {
  if (!cwd) return null;
  const hasPs1 = fs.existsSync(path.join(cwd, "check.ps1"));
  const hasSh = fs.existsSync(path.join(cwd, "check.sh"));
  if (process.platform === "win32" && hasPs1) return "./check.ps1";
  if (hasSh) return "./check.sh";
  if (hasPs1) return "./check.ps1";
  return null;
}

export function detectLearningTargets(cwd) {
  if (!cwd) {
    return { hasLocalMd: false, hasGeminiMd: false, hasProjectMd: false };
  }
  const hasLocalMd = fs.existsSync(path.join(cwd, ".agents", "rules", "local.md"));
  const hasGeminiMd = fs.existsSync(path.join(cwd, "GEMINI.md"));
  const hasProjectMd = fs.existsSync(path.join(cwd, ".agents", "rules", "project.md"));
  return { hasLocalMd, hasGeminiMd, hasProjectMd };
}

export function countGotchaEntriesInText(text) {
  const lines = String(text || "").split(/\r?\n/);
  let inSection = false;
  let fenceChar = "";
  let fenceLen = 0;
  let count = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    if (fenceChar) {
      const closeRe = new RegExp(`^${fenceChar}{${fenceLen},}\\s*$`);
      if (closeRe.test(trimmed)) {
        fenceChar = "";
        fenceLen = 0;
      }
      continue;
    }
    const openFence = trimmed.match(/^(`{3,}|~{3,})/);
    if (openFence) {
      fenceChar = openFence[1][0];
      fenceLen = openFence[1].length;
      continue;
    }
    const heading = line.match(/^#{1,6}\s+(.+)/);
    if (heading) {
      inSection = /(?:solved gotchas|lessons already paid for)/i.test(heading[1]);
      continue;
    }
    if (/^[-*]\s+\S/.test(line)) {
      if (/^[-*]\s+(?:\(?none(?:\s+yet)?\)?|tbd|todo|n\/a)\b/i.test(line)) continue;
      if (inSection || /^[-*]\s+\[\d{4}-\d{2}-\d{2}\]/.test(line)) {
        count++;
      }
    }
  }
  return count;
}

export function analyzeGotchaBacklog(cwd) {
  if (!cwd) return { totalCount: 0, localBytes: 0, shouldSuggestAudit: false };
  const candidates = [
    { filePath: path.join(cwd, ".agents", "rules", "local.md"), isLocal: true },
    { filePath: path.join(cwd, "GEMINI.md"), isLocal: false },
    { filePath: path.join(cwd, ".agents", "rules", "project.md"), isLocal: false },
  ];
  let totalCount = 0;
  let localBytes = 0;
  for (const { filePath, isLocal } of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const raw = fs.readFileSync(filePath);
      if (isLocal) localBytes = raw.length;
      totalCount += countGotchaEntriesInText(raw.toString("utf8"));
    } catch {
      // Fail open on unreadable files.
    }
  }
  const shouldSuggestAudit =
    totalCount >= GOTCHA_GRADUATION_THRESHOLD || localBytes >= LOCAL_MD_GRADUATION_BYTES;
  return { totalCount, localBytes, shouldSuggestAudit };
}

export function splitShellSegments(command) {
  const input = String(command || "");
  const segments = [];
  let tokens = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;

  const pushToken = () => {
    if (current.length > 0) {
      tokens.push(current);
      current = "";
    }
  };
  const pushSegment = () => {
    pushToken();
    if (tokens.length > 0) {
      segments.push(tokens);
      tokens = [];
    }
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1] || "";

    if (inSingle) {
      if (ch === "'") {
        inSingle = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (inDouble) {
      if (ch === "\\" && (next === '"' || next === "\\")) {
        current += next;
        i++;
      } else if (ch === '"') {
        inDouble = false;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === "\\" && /[\s;|&"']/.test(next)) {
      current += next;
      i++;
      continue;
    }
    if (ch === "\n" || ch === "\r" || ch === ";") {
      pushSegment();
      continue;
    }
    if ((ch === "&" && next === "&") || (ch === "|" && next === "|")) {
      pushSegment();
      i++;
      continue;
    }
    if (ch === "|") {
      pushSegment();
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    current += ch;
  }
  pushSegment();
  return segments;
}

function cmdBasename(token) {
  const norm = normalizePath(token).toLowerCase();
  const base = norm.split("/").pop() || "";
  return base.replace(/\.(?:exe|cmd|bat|ps1)$/, "");
}

function stripLeadingWrappers(tokens) {
  let idx = 0;
  while (idx < tokens.length) {
    const tok = tokens[idx];
    if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(tok)) {
      idx++;
      continue;
    }
    const base = cmdBasename(tok);
    if (!WRAPPER_CMDS.has(base)) break;
    idx++;
    while (idx < tokens.length && tokens[idx].startsWith("-")) {
      const flag = tokens[idx];
      idx++;
      if (base === "sudo" && SUDO_VALUE_FLAGS.has(flag) && idx < tokens.length) {
        idx++;
      }
    }
  }
  return tokens.slice(idx);
}

function isDangerousRmTarget(rawTarget) {
  const norm = normalizePath(rawTarget).trim().toLowerCase();
  if (!norm) return false;
  const collapsed = norm.replace(/\/{2,}/g, "/");
  const trimmed = collapsed.length > 1 ? collapsed.replace(/\/+$/, "") : collapsed;
  if (DANGEROUS_RM_TARGETS.has(collapsed) || DANGEROUS_RM_TARGETS.has(trimmed)) {
    return true;
  }
  if (/^\/[^/]+\/\*$/.test(collapsed)) {
    const parent = collapsed.slice(0, -2);
    if (DANGEROUS_RM_TARGETS.has(parent)) return true;
  }
  return false;
}

function checkGitDestructive(args) {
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

  if (sub === "push") {
    const hasHardForce = rest.some(
      (t) =>
        t === "--force" ||
        t === "-f" ||
        (/^-[a-zA-Z]+$/.test(t) && !t.startsWith("--") && t.includes("f"))
    );
    if (hasHardForce) {
      return "git push --force / -f rewrites remote history";
    }
    const hasLease = rest.some((t) => t === "--force-with-lease" || t.startsWith("--force-with-lease="));
    const hasDelete = rest.some((t) => t === "--delete" || t === "-d");
    const targetsProtected = rest.some((t) => /^(?:refs\/heads\/)?(?:main|master)$/i.test(t) || /:(?:refs\/heads\/)?(?:main|master)$/i.test(t));
    if (hasLease && targetsProtected) {
      return "git push --force-with-lease targeting main/master";
    }
    if (hasDelete && targetsProtected) {
      return "git push --delete targeting main/master";
    }
    if (rest.some((t) => /^\+/.test(t) || /^:(?:refs\/heads\/)?(?:main|master)$/i.test(t))) {
      return "git push refspec force-updates or deletes a remote branch";
    }
    return null;
  }

  if (sub === "reset") {
    if (rest.includes("--hard")) {
      return "git reset --hard discards uncommitted tracked changes";
    }
    return null;
  }

  if (sub === "clean") {
    const isDryRun = rest.some((t) => t === "-n" || t === "--dry-run" || (/^-[a-zA-Z]+$/.test(t) && t.includes("n")));
    const isForce = rest.some((t) => t === "--force" || t === "-f" || (/^-[a-zA-Z]+$/.test(t) && t.includes("f")));
    if (isForce && !isDryRun) {
      return "git clean -f permanently deletes untracked files";
    }
    return null;
  }

  if (sub === "checkout") {
    if (rest.some((t) => t === "-f" || t === "--force")) {
      return "git checkout --force discards local modifications";
    }
    const dashDash = rest.indexOf("--");
    if (dashDash >= 0 && rest.slice(dashDash + 1).some((t) => t === "." || t === "./")) {
      return "git checkout -- . discards all unstaged changes";
    }
    if (rest.length === 1 && (rest[0] === "." || rest[0] === "./")) {
      return "git checkout . discards all unstaged changes";
    }
    return null;
  }

  if (sub === "restore") {
    const isStagedOnly =
      rest.some((t) => t === "--staged" || t === "-S") &&
      !rest.some((t) => t === "--worktree" || t === "-W");
    if (!isStagedOnly && rest.some((t) => t === "." || t === "./")) {
      return "git restore . discards unstaged workspace edits";
    }
    return null;
  }

  if (sub === "branch") {
    if (rest.some((t) => t === "-D")) {
      return "git branch -D force-deletes a branch without checking merge status";
    }
    return null;
  }

  if (sub === "stash") {
    if (rest[0] && rest[0].toLowerCase() === "clear") {
      return "git stash clear permanently deletes all stashed work";
    }
    return null;
  }

  return null;
}

export function detectDestructiveCommand(command, depth = 0) {
  const segments = splitShellSegments(command);
  for (const rawSeg of segments) {
    const seg = stripLeadingWrappers(rawSeg);
    if (seg.length === 0) continue;

    const base = cmdBasename(seg[0]);
    const args = seg.slice(1);

    if (depth < 1 && SUBSHELL_CMDS.has(base)) {
      for (let i = 0; i < args.length - 1; i++) {
        const flag = args[i].toLowerCase();
        if (flag === "-c" || flag === "/c" || flag === "-command" || flag === "-lc") {
          const inner = detectDestructiveCommand(args[i + 1], depth + 1);
          if (inner) return inner;
        }
      }
    }

    if (base === "git") {
      const hit = checkGitDestructive(args);
      if (hit) return hit;
      continue;
    }

    if (base === "rm") {
      if (args.includes("--no-preserve-root")) {
        return "rm --no-preserve-root can wipe the filesystem";
      }
      const isRecursive = args.some(
        (t) =>
          t === "--recursive" ||
          (/^-[a-zA-Z]+$/.test(t) && (t.includes("r") || t.includes("R")))
      );
      if (isRecursive) {
        const targets = [];
        let afterDoubleDash = false;
        for (const t of args) {
          if (!afterDoubleDash && t === "--") {
            afterDoubleDash = true;
            continue;
          }
          if (!afterDoubleDash && t.startsWith("-")) continue;
          targets.push(t);
        }
        const bad = targets.find((t) => isDangerousRmTarget(t));
        if (bad) {
          return `recursive rm targets broad or system path '${bad}'`;
        }
      }
      continue;
    }

    if (RM_WIN_CMDS.has(base)) {
      const lowerArgs = args.map((a) => a.toLowerCase());
      const isRecursive = lowerArgs.some((a) => a === "-recurse" || a === "/s" || a === "-r");
      if (isRecursive) {
        const targets = args.filter((a) => !a.startsWith("-") && !a.startsWith("/"));
        const bad = targets.find((t) => isDangerousRmTarget(t));
        if (bad) {
          return `recursive ${seg[0]} targets broad or system path '${bad}'`;
        }
      }
      continue;
    }

    if (base === "mkfs" || base.startsWith("mkfs.") || base === "wipefs") {
      return `${base} formats or wipes a storage device`;
    }

    if (base === "dd") {
      const ofArg = args.find((a) => /^of=\/dev\//i.test(a) && !/^of=\/dev\/null$/i.test(a));
      if (ofArg) {
        return `dd writing directly to block device (${ofArg})`;
      }
      continue;
    }

    if (DB_CLI_CMDS.has(base)) {
      const joined = args.join(" ");
      if (/\b(?:DROP\s+(?:DATABASE|SCHEMA|TABLE)|TRUNCATE\s+TABLE)\b/i.test(joined)) {
        return `destructive SQL statement (DROP/TRUNCATE) via ${base}`;
      }
      if (base === "redis-cli" && /\b(?:FLUSHALL|FLUSHDB)\b/i.test(joined)) {
        return `destructive Redis command (FLUSHALL/FLUSHDB) via ${base}`;
      }
    }
  }
  return null;
}

export function getStateFile(payload = {}) {
  const rawId = payload.conversationId || payload.session_id || "default";
  const convId = String(rawId).replace(/[^a-zA-Z0-9._-]/g, "_");
  if (payload.artifactDirectoryPath) {
    return path.join(payload.artifactDirectoryPath, "scratch", `.nogravity-verify-${convId}.json`);
  }
  return path.join(os.tmpdir(), "nogravity-hooks", `${convId}.json`);
}

export function defaultState() {
  return {
    dirtyFiles: [],
    failedCommands: [],
    failureCount: 0,
    failedAfterEdit: false,
    recoveredAfterFailure: false,
    learnedThisCycle: false,
    reflectionNudged: false,
    updatedAt: 0,
  };
}

export function readState(stateFile) {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (parsed && Array.isArray(parsed.dirtyFiles)) {
      return {
        ...defaultState(),
        ...parsed,
        dirtyFiles: parsed.dirtyFiles,
        failedCommands: Array.isArray(parsed.failedCommands) ? parsed.failedCommands : [],
      };
    }
  } catch {
    // Missing or unreadable state starts clean.
  }
  return defaultState();
}

export function writeState(stateFile, state) {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, `${JSON.stringify(state)}\n`, "utf8");
  } catch {
    // Fail open if state path is not writable.
  }
}
