import { execFileSync, spawn } from "node:child_process";
import crypto from "node:crypto";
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

export const NEW_MODULE_REVIEW_LINES = 150;

const REVIEWABLE_CODE_EXTS = new Set([
  ".py",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".mts",
  ".cts",
  ".jsx",
  ".tsx",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".psm1",
  ".go",
  ".rs",
  ".c",
  ".cc",
  ".cpp",
  ".h",
  ".hpp",
  ".java",
  ".kt",
  ".kts",
  ".cs",
  ".rb",
  ".php",
  ".swift",
  ".ex",
  ".exs",
  ".lua",
  ".pl",
  ".tf",
  ".hcl",
]);

const SECRET_PATTERNS = [
  {
    label: "private key header",
    regex: /-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----/,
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
    regex: /\bsk-(?:(?:proj-|svcacct-|ant-api\d+-)[A-Za-z0-9\-_]{20,}|[A-Za-z0-9]{32,})\b/,
  },
  {
    label: "Stripe secret key",
    regex: /\b(?:[sr]k_(?:live|test)_|whsec_)[A-Za-z0-9]{20,}\b/,
  },
  {
    label: "GitLab personal access token",
    regex: /\bglpat-[A-Za-z0-9_-]{20,}\b/,
  },
  {
    label: "Hugging Face token",
    regex: /\bhf_[A-Za-z0-9]{30,}\b/,
  },
  {
    label: "SendGrid API key",
    regex: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{20,}\b/,
  },
  {
    label: "package registry token",
    regex: /\b(?:npm_[A-Za-z0-9]{30,}|pypi-[A-Za-z0-9_-]{40,})\b/,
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
  /^(?:<[^>]+>|\$\{[^}]+\}|\$[A-Za-z_][A-Za-z0-9_]*|%[A-Za-z_][A-Za-z0-9_]*%|\{\{[^}]+\}\}|\*+|\.+|x+|pass(?:word)?|pwd|secret|token|changeme|placeholder|redacted|example|none|null|true|false|empty|unset|dummy|fake|test|sample|todo|tbd|your[_-]?(?:pass(?:word)?|secret|token|api[_-]?key)(?:[_-]?here)?)$/i;

const SENSITIVE_KEY_ASSIGN_RE =
  /\b([A-Za-z0-9_.-]*(?:SECRET|TOKEN|PASSWORD|PASSWD|API_KEY|APIKEY|ACCESS_KEY|PRIVATE_KEY|AUTH_KEY|SIGNING_KEY)[A-Za-z0-9_.-]*)["']?\s*[:=]\s*["']?([^\s"'`,;]{8,})["']?/gi;

const NON_SECRET_KEY_SUFFIX_RE =
  /(?:_|-|\.)(?:PATH|FILE|DIR|DIRECTORY|URL|URI|HOST|PORT|ENV|VAR|NAME|HEADER|FLAG|ENABLED|DISABLED|REQUIRED|MODE|TYPE|COUNT|TIMEOUT|TTL|LEN|LENGTH|MIN|MAX|REGEX|PATTERN|LABEL|MSG|MESSAGE|HINT|PROMPT|GUARD|CHECK|POLICY|RULE|SCOPE|PREFIX|SUFFIX|FORMAT)$/i;

const AUTH_BEARER_RE = /\bAuthorization\s*:\s*(?:Bearer|Basic|Token)\s+([^\s"'`,;]{12,})/gi;

const MUTATING_VERIFY_FLAGS = new Set(["--fix", "--write", "-w"]);
const NOOP_VERIFY_FLAGS = new Set(["--collect-only", "--list-tests", "--help", "-h", "--version", "-V"]);

const DANGEROUS_RM_TARGETS = new Set([
  "/",
  "/*",
  ".",
  "./",
  "./*",
  "..",
  "../",
  "../*",
  "../..",
  "../../*",
  "*",
  "~",
  "~/",
  "~/*",
  "~/.ssh",
  "~/.aws",
  "~/.gnupg",
  "~/.kube",
  "~/.gemini",
  "~/.config",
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

export const GIT_VALUE_FLAGS = new Set(["-C", "-c", "--git-dir", "--work-tree", "--namespace"]);
export const WRAPPER_CMDS = new Set([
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
  "watch",
]);
const WRAPPER_VALUE_FLAGS = {
  sudo: new Set(["-u", "-g", "-h", "-p", "-C", "-T", "-r", "-t", "-U"]),
  doas: new Set(["-u", "-C"]),
  env: new Set(["-u", "-C", "-S", "--unset", "--chdir", "--split-string"]),
  timeout: new Set(["-k", "-s", "--kill-after", "--signal"]),
  nice: new Set(["-n", "--adjustment"]),
  ionice: new Set(["-c", "-n", "-p", "-P", "-u"]),
  stdbuf: new Set(["-i", "-o", "-e"]),
  watch: new Set(["-n", "--interval"]),
};
export const SUBSHELL_CMDS = new Set(["sh", "bash", "zsh", "dash", "ksh", "powershell", "pwsh", "cmd", "su"]);
const DB_CLI_CMDS = new Set(["psql", "mysql", "mariadb", "sqlite3", "sqlcmd", "mongosh", "redis-cli"]);
const RM_WIN_CMDS = new Set(["remove-item", "ri", "del", "erase", "rd", "rmdir"]);
const FETCH_CMDS = new Set(["curl", "wget", "fetch", "iwr", "invoke-webrequest", "irm", "invoke-restmethod"]);
const INTERPRETER_CMDS = new Set([
  "sh",
  "bash",
  "zsh",
  "dash",
  "ksh",
  "pwsh",
  "powershell",
  "iex",
  "invoke-expression",
  "python",
  "python3",
  "node",
  "perl",
  "ruby",
  "php",
]);
const EGRESS_CMDS = new Set([
  "curl",
  "wget",
  "nc",
  "ncat",
  "netcat",
  "socat",
  "scp",
  "sftp",
  "ftp",
  "tftp",
  "telnet",
  "iwr",
  "invoke-webrequest",
  "irm",
  "invoke-restmethod",
]);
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

const SENSITIVE_FILE_REF_RE =
  /(?:^|[\s"'=:@(])(?:~\/|\$HOME\/|\$\{HOME\}\/|%USERPROFILE%[\\/]|\/(?:home|Users)\/[^/\s]+\/|\/root\/)?(?:\.ssh(?:\/|\\|$)|\.aws(?:\/|\\|$)|\.gnupg(?:\/|\\|$)|\.kube\/config\b|\.docker\/config\.json\b|\.git-credentials\b|\.netrc\b|\.npmrc\b|\.pypirc\b|\.gemini\/config\/config\.json\b)|(?:^|[\s"'=:@(/\\])\.env(?:\.(?:local|prod|production|staging|dev|development|secret))?(?=$|[\s"'&|;)])|(?:^|[\s"'=:@])\/etc\/shadow\b/i;

export async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed;
    }
    return { __parseError: true };
  } catch {
    return { __parseError: true };
  }
}

export function writeJson(obj) {
  process.stdout.write(`${JSON.stringify(obj)}\n`);
}

export function normalizePath(p) {
  return String(p || "").replace(/\\/g, "/");
}

function expandHomeForMatching(filePath) {
  const norm = normalizePath(filePath).trim();
  if (!norm) return "";
  const home = normalizePath(os.homedir()).replace(/\/+$/, "");
  if (norm === "~") return home;
  if (norm.startsWith("~/")) return `${home}${norm.slice(1)}`;
  return norm
    .replace(/^(?:\$HOME|\$\{HOME\}|\$env:USERPROFILE|%USERPROFILE%)(?=\/|$)/i, home)
    .replace(/\/{2,}/g, "/");
}

export function resolveRealPathIfExists(filePath, cwd) {
  if (!filePath) return "";
  try {
    const abs = cwd ? path.resolve(cwd, filePath) : path.resolve(filePath);
    if (fs.existsSync(abs)) {
      return fs.realpathSync(abs);
    }
    const parent = path.dirname(abs);
    if (parent && parent !== abs && fs.existsSync(parent)) {
      return path.join(fs.realpathSync(parent), path.basename(abs));
    }
  } catch {
    // Ignore unresolvable paths.
  }
  return "";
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

  const resp = payload.tool_response || payload.toolResponse || payload.toolResult;
  let hadError =
    Boolean(payload.error && String(payload.error).trim().length > 0) ||
    payload.is_error === true ||
    payload.isError === true;
  if (!hadError && resp && typeof resp === "object") {
    if (
      resp.is_error === true ||
      resp.isError === true ||
      resp.interrupted === true ||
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
  for (const match of patchText.matchAll(/^\*\*\*\s+(?:Add|Update|Delete|Move\s+to)\s*(?:File)?:\s*(.+)$/gm)) {
    const p = match[1].trim();
    if (p && !paths.includes(p)) paths.push(p);
  }
  return paths;
}

export function extractApplyPatchAddedPaths(args = {}) {
  const patchText = typeof args.patch === "string" ? args.patch : typeof args.input === "string" ? args.input : "";
  if (!patchText) return [];
  const paths = [];
  for (const match of patchText.matchAll(/^\*\*\*\s+Add\s+File:\s*(.+)$/gm)) {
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

function shannonEntropy(str) {
  if (!str) return 0;
  const freq = new Map();
  for (const ch of str) {
    freq.set(ch, (freq.get(ch) || 0) + 1);
  }
  let ent = 0;
  const len = str.length;
  for (const count of freq.values()) {
    const p = count / len;
    ent -= p * Math.log2(p);
  }
  return ent;
}

function isLikelyPlaceholderOrRef(val) {
  if (!val) return true;
  if (PLACEHOLDER_PASS_RE.test(val)) return true;
  // Env references, code expressions, file paths, or plain URLs without creds
  if (
    /^(?:process\.env\.|os\.environ|ENV\[|getenv\(|https?:\/\/|\/|\.\.?\/|~\/|[a-zA-Z]:\\)/i.test(val) ||
    /^<[^>]+>$/.test(val) ||
    /^\$\{[^}]+\}$/.test(val)
  ) {
    return true;
  }
  // Purely numeric constants (e.g. timeouts, ports) or plain lowercase kebab-case docs
  if (/^\d+$/.test(val)) return true;
  if (/^[a-z]+(?:[-_][a-z]+){1,4}$/.test(val) && val.length < 24) return true;
  return false;
}

function isHighConfidenceSecretValue(val) {
  if (isLikelyPlaceholderOrRef(val)) return false;
  let classes = 0;
  if (/[a-z]/.test(val)) classes++;
  if (/[A-Z]/.test(val)) classes++;
  if (/[0-9]/.test(val)) classes++;
  if (/[^A-Za-z0-9]/.test(val)) classes++;

  if (val.length >= 16 && shannonEntropy(val) >= 3.3 && classes >= 2) return true;
  if (val.length >= 12 && shannonEntropy(val) >= 3.5 && classes >= 2) return true;
  if (val.length >= 8 && classes >= 3 && shannonEntropy(val) >= 2.8) return true;
  return false;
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
  for (const match of str.matchAll(AUTH_BEARER_RE)) {
    const tok = match[1] || "";
    if (isHighConfidenceSecretValue(tok)) {
      return "Authorization bearer/token credential";
    }
  }
  for (const match of str.matchAll(SENSITIVE_KEY_ASSIGN_RE)) {
    const key = match[1] || "";
    const val = match[2] || "";
    if (NON_SECRET_KEY_SUFFIX_RE.test(key)) continue;
    if (isHighConfidenceSecretValue(val)) {
      return `high-entropy credential assignment (${key})`;
    }
  }
  return null;
}

export function isMemoryOrRuleFile(filePath) {
  const norm = normalizePath(filePath).replace(/\/+$/, "").toLowerCase();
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

export function detectProtectedPathWrite(filePath, cwd) {
  if (!filePath) return null;
  const candidates = [expandHomeForMatching(filePath)];
  const real = resolveRealPathIfExists(filePath, cwd);
  if (real) candidates.push(expandHomeForMatching(real));

  const homeLower = normalizePath(os.homedir()).replace(/\/+$/, "").toLowerCase();

  for (const cand of candidates) {
    const lower = cand.replace(/\/+$/, "").toLowerCase();
    if (!lower) continue;
    if (
      lower.endsWith("/.gemini/config/config.json") ||
      lower === `${homeLower}/.gemini/config/config.json`
    ) {
      return {
        decision: "deny",
        reason:
          "nogravity protected-path guard: modifying ~/.gemini/config/config.json is blocked. Manage Antigravity auth/client config directly, not through agent writes.",
      };
    }
    if (
      lower.includes("/.gemini/config/plugins/nogravity/") ||
      lower === `${homeLower}/.gemini/config/plugins/nogravity`
    ) {
      return {
        decision: "ask",
        reason:
          "nogravity protected-path guard: write targets the installed nogravity plugin under ~/.gemini/config/plugins/nogravity/. Confirm before modifying installed guardrails.",
      };
    }
    if (
      /(?:^|\/)\.ssh(?:\/|$)/.test(lower) ||
      /(?:^|\/)\.aws(?:\/|$)/.test(lower) ||
      /(?:^|\/)\.gnupg(?:\/|$)/.test(lower) ||
      /(?:^|\/)\.docker\/config\.json$/.test(lower) ||
      /(?:^|\/)\.git-credentials$/.test(lower)
    ) {
      return {
        decision: "ask",
        reason: `nogravity protected-path guard: write targets sensitive credential directory (${cand}). Confirm before proceeding.`,
      };
    }
    if (/(?:^|\/)\.git\/hooks(?:\/|$)/.test(lower)) {
      return {
        decision: "ask",
        reason: `nogravity protected-path guard: write targets git hooks (${cand}). Confirm before modifying executable repository hooks.`,
      };
    }
  }
  return null;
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
  const resolvedPath = cwd ? path.resolve(cwd, filePath) : filePath;
  if (artifactDir && isInsideDir(resolvedPath, artifactDir)) return false;
  if (cwd && !isInsideDir(resolvedPath, cwd)) return false;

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

export function isTestFile(filePath) {
  if (!filePath) return false;
  const norm = normalizePath(filePath).replace(/\/+$/, "");
  const lower = norm.toLowerCase();
  if (/(?:^|\/)(?:tests?|__tests__|specs?|e2e)(?:\/|$)/.test(lower)) return true;
  const base = norm.split("/").pop() || "";
  const baseLower = base.toLowerCase();
  if (/^(?:test|spec)[_.-]/.test(baseLower)) return true;
  if (/^(?:test|spec)\.[^.]+$/.test(baseLower)) return true;
  if (/[_.-](?:test|tests|spec|specs)\.[^.]+$/.test(baseLower)) return true;
  if (/[a-z0-9](?:Test|Tests|Spec|Specs)\.[^.]+$/.test(base)) return true;
  return false;
}

export function isReviewableCodeFile(filePath, cwd) {
  if (!filePath || isTestFile(filePath)) return false;
  const norm = normalizePath(filePath).replace(/\/+$/, "");
  const baseLower = (norm.split("/").pop() || "").toLowerCase();
  if (!baseLower) return false;
  if (
    baseLower.endsWith(".d.ts") ||
    baseLower.endsWith(".min.js") ||
    baseLower.endsWith(".min.mjs") ||
    baseLower.endsWith(".min.cjs")
  ) {
    return false;
  }
  const ext = path.posix.extname(baseLower);
  if (REVIEWABLE_CODE_EXTS.has(ext)) return true;
  if (!ext) {
    try {
      const abs = cwd ? path.resolve(cwd, filePath) : path.resolve(filePath);
      const fd = fs.openSync(abs, "r");
      try {
        const buf = Buffer.alloc(2);
        const bytesRead = fs.readSync(fd, buf, 0, 2, 0);
        return bytesRead === 2 && buf[0] === 0x23 && buf[1] === 0x21;
      } finally {
        fs.closeSync(fd);
      }
    } catch {
      return false;
    }
  }
  return false;
}

export function countFileLines(filePath, cwd) {
  if (!filePath) return 0;
  try {
    const abs = cwd ? path.resolve(cwd, filePath) : path.resolve(filePath);
    const st = fs.statSync(abs);
    if (!st.isFile() || st.size === 0 || st.size > 524288) return 0;
    const text = fs.readFileSync(abs, "utf8");
    if (!text) return 0;
    const parts = text.split(/\r?\n/);
    return text.endsWith("\n") ? parts.length - 1 : parts.length;
  } catch {
    return 0;
  }
}

export function isUntrackedGitFile(cwd, relPath, timeoutMs = 600) {
  if (!cwd || !relPath || timeoutMs <= 0) return false;
  try {
    const out = execFileSync("git", ["status", "--porcelain", "--", relPath], {
      cwd,
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const firstLine = out.split(/\r?\n/).find((line) => line.length >= 4) || "";
    const code = firstLine.slice(0, 2);
    return code === "??" || code[0] === "A";
  } catch {
    return false;
  }
}

function isVerifierSegment(rawSeg) {
  const seg = stripLeadingWrappers(rawSeg);
  if (seg.length === 0) return false;

  // Reject mutating or dry-run/help flags anywhere in the verifier segment.
  if (seg.some((t) => MUTATING_VERIFY_FLAGS.has(t.toLowerCase()) || NOOP_VERIFY_FLAGS.has(t.toLowerCase()))) {
    return false;
  }

  // Unwrap lightweight package/env runners (npx, pnpx, bunx, uv run, poetry run)
  let work = seg;
  const firstBase = cmdBasename(work[0]);
  if (firstBase === "npx" || firstBase === "pnpx" || firstBase === "bunx") {
    let i = 1;
    while (i < work.length && work[i].startsWith("-")) i++;
    work = work.slice(i);
  } else if ((firstBase === "uv" || firstBase === "poetry") && (work[1] || "").toLowerCase() === "run") {
    work = work.slice(2);
  }
  if (work.length === 0) return false;

  const rawHead = normalizePath(work[0]).toLowerCase();
  const rawHeadBase = rawHead.split("/").pop() || "";
  const base = cmdBasename(work[0]);
  const args = work.slice(1).map((a) => a.toLowerCase());

  if (rawHeadBase === "check.sh" || rawHeadBase === "check.ps1") return true;
  if ((base === "bash" || base === "sh" || base === "zsh") && args.includes("-n")) return true;
  if (
    (base === "bash" || base === "sh" || base === "zsh" || base === "pwsh" || base === "powershell") &&
    args.some((a) => /(?:^|\/)check\.(?:sh|ps1)$/.test(normalizePath(a)))
  ) {
    return true;
  }
  if (
    base === "pytest" ||
    base === "py.test" ||
    base === "pyflakes" ||
    base === "flake8" ||
    base === "mypy" ||
    base === "pyright" ||
    base === "vitest" ||
    base === "jest" ||
    base === "mocha" ||
    base === "tsc" ||
    base === "eslint" ||
    base === "oxlint" ||
    base === "shellcheck" ||
    base === "invoke-pester"
  ) {
    return true;
  }
  if ((base === "ruff" || base === "biome") && args[0] === "check") return true;
  if ((base === "python" || base === "python3") && args[0] === "-m") {
    return ["pytest", "unittest", "py_compile", "mypy", "flake8"].includes(args[1] || "");
  }
  if (base === "node") {
    return args.includes("--test") || args.includes("--check") || args.includes("-c");
  }
  if (base === "npm" || base === "pnpm" || base === "yarn" || base === "bun") {
    const sub = args[0] === "run" ? args[1] || "" : args[0] || "";
    return ["test", "lint", "check", "typecheck", "type-check", "build", "verify"].includes(sub);
  }
  if (base === "go") return ["test", "vet", "build"].includes(args[0] || "");
  if (base === "cargo") return ["test", "check", "clippy", "build"].includes(args[0] || "");
  if (base === "terraform" || base === "tofu") {
    if (args[0] === "validate") return true;
    if (args[0] === "fmt" && args.includes("-check")) return true;
    return false;
  }
  if (base === "make" || base === "just") {
    return args.some((a) => ["test", "check", "lint", "verify", "build"].includes(a));
  }
  if (base === "dotnet" || base === "mvn" || base === "gradle" || base === "gradlew") {
    return ["test", "build", "check", "verify"].includes(args[0] || "");
  }
  if (base === "agy" && args[0] === "plugin" && args[1] === "validate") return true;
  if (base === "gitleaks" && ["dir", "detect", "protect"].includes(args[0] || "")) return true;

  return false;
}

const PIPE_FILTER_CMDS = new Set([
  "head",
  "tail",
  "grep",
  "egrep",
  "fgrep",
  "rg",
  "ag",
  "ack",
  "wc",
  "cat",
  "sort",
  "uniq",
  "cut",
  "tr",
  "less",
  "more",
  "jq",
  "column",
  "nl",
  "fmt",
  "fold",
  "findstr",
  "select-string",
  "tee",
]);
const SAFE_POST_VERIFY_CMDS = new Set(["echo", "printf", "true", ":", "cd", "pwd", "date"]);
const MUTATING_FIND_FLAGS = new Set([
  "-delete",
  "-exec",
  "-execdir",
  "-ok",
  "-okdir",
  "-fprint",
  "-fprint0",
  "-fprintf",
  "-fls",
]);

function hasNonNullRedirect(segRedirects) {
  return (segRedirects || []).some((t) => !/^\/dev\/null$|^nul$/i.test(String(t || "").trim()));
}

function isIgnorableProbeSegment(segObj) {
  if (hasNonNullRedirect(segObj.redirects)) return false;
  const seg = stripLeadingWrappers(segObj.tokens);
  if (seg.length === 0) return true;
  const base = cmdBasename(seg[0]);
  if (base === "find" && seg.some((t) => MUTATING_FIND_FLAGS.has(t))) {
    return false;
  }
  if (PROBE_CMDS.has(base)) return true;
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
    if (PROBE_GIT_SUBCMDS.has(sub)) return true;
    if (sub === "config" && rest.some((t) => t === "--get" || t === "--list" || t === "-l")) return true;
    if (sub === "branch" && rest.some((t) => t === "--list" || t === "--show-current")) return true;
  }
  return false;
}

function isSafePostVerifySegment(segObj, isPiped) {
  if (hasNonNullRedirect(segObj.redirects)) return false;
  const seg = stripLeadingWrappers(segObj.tokens);
  if (seg.length === 0) return true;
  if (!isPiped && isVerifierSegment(segObj.tokens)) return true;
  const base = cmdBasename(seg[0]);
  if (isPiped) {
    if (PIPE_FILTER_CMDS.has(base)) return true;
    if (
      base === "sed" &&
      !seg.slice(1).some((a) => a === "-i" || a.startsWith("-i") || a === "--in-place" || a.startsWith("--in-place="))
    ) {
      return true;
    }
    return false;
  }
  if (SAFE_POST_VERIFY_CMDS.has(base)) return true;
  return isIgnorableProbeSegment(segObj);
}

export function isVerificationCommand(command) {
  const cmd = String(command || "").trim();
  if (!cmd) return false;
  const { segments, embeddedCommands } = parseShellCommands(cmd);
  if (segments.length === 0) return false;
  for (const sub of embeddedCommands) {
    if (!isIgnorableProbeCommand(sub)) return false;
  }

  let sawVerifier = false;
  let pipefailActive = false;
  for (let i = 0; i < segments.length; i++) {
    const seg = segments[i];
    if (sawVerifier && (seg.prevOp === "||" || seg.prevOp === "&" || seg.prevOp === ";")) {
      return false;
    }

    const head = stripLeadingWrappers(seg.tokens);
    if (
      head.length >= 2 &&
      head[0] === "set" &&
      seg.prevOp !== "(" &&
      (seg.nextOp === "&&" || seg.nextOp === ";")
    ) {
      for (let j = 1; j < head.length; j++) {
        const tok = head[j];
        if ((tok === "-o" || /^-[a-zA-Z]*o$/.test(tok)) && head[j + 1] === "pipefail") {
          pipefailActive = true;
          j++;
        } else if ((tok === "+o" || /^\+[a-zA-Z]*o$/.test(tok)) && head[j + 1] === "pipefail") {
          pipefailActive = false;
          j++;
        }
      }
      continue;
    }

    if (!sawVerifier) {
      if (!isVerifierSegment(seg.tokens)) continue;
      if (hasNonNullRedirect(seg.redirects)) return false;
      if (seg.nextOp === "||" || seg.nextOp === "&") return false;
      if (seg.nextOp === "|" && !pipefailActive) return false;
      if (seg.nextOp === ";" && i < segments.length - 1) return false;
      sawVerifier = true;
      continue;
    }

    // Every segment after a verifier must preserve exit status and stay strictly read-only
    // (rejects `|| true`, `; true`, `&`, non-pipefail `|`, and mutating chains like `npm test && sed -i ...`).
    if (seg.prevOp === "|" && !pipefailActive) return false;
    if (seg.nextOp === "||" || seg.nextOp === "&") return false;
    if (seg.nextOp === "|" && !pipefailActive) return false;
    if (seg.nextOp === ";" && i < segments.length - 1) return false;

    const isPiped = seg.prevOp === "|";
    if (!isSafePostVerifySegment(seg, isPiped)) return false;
  }
  return sawVerifier;
}

export function isIgnorableProbeCommand(command) {
  const { segments, redirects } = parseShellCommands(command);
  if (redirects.length > 0) return false;
  if (segments.length === 0) return true;
  for (const segObj of segments) {
    if (!isIgnorableProbeSegment(segObj)) return false;
  }
  return true;
}

export function extractCommandExecutables(command) {
  const { segments } = parseShellCommands(command);
  const exes = [];
  for (const segObj of segments) {
    const stripped = stripLeadingWrappers(segObj.tokens);
    if (stripped.length === 0) continue;
    const base = cmdBasename(stripped[0]);
    if (base && !base.includes("=") && !exes.includes(base)) {
      exes.push(base);
    }
  }
  return exes;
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

function hasGotchaHeading(filePath) {
  try {
    if (!fs.existsSync(filePath)) return false;
    const text = fs.readFileSync(filePath, "utf8");
    return /^#{1,6}\s+.*(?:solved gotchas|lessons already paid for)/im.test(text);
  } catch {
    return false;
  }
}

export function detectLearningTargets(cwd) {
  if (!cwd) {
    return {
      hasLocalMd: false,
      hasGeminiMd: false,
      hasProjectMd: false,
      hasClaudeMd: false,
      hasAgentsMd: false,
    };
  }
  const hasLocalMd = fs.existsSync(path.join(cwd, ".agents", "rules", "local.md"));
  const hasGeminiMd = fs.existsSync(path.join(cwd, "GEMINI.md"));
  const hasProjectMd = fs.existsSync(path.join(cwd, ".agents", "rules", "project.md"));
  const hasHandoverMd = fs.existsSync(path.join(cwd, "HANDOVER.md"));
  const claudePath = path.join(cwd, "CLAUDE.md");
  const agentsPath = path.join(cwd, "AGENTS.md");
  // Recognize CLAUDE.md / AGENTS.md only when opted in (HANDOVER.md or explicit gotcha/lessons heading)
  // so bare upstream OSS repos shipping AGENTS.md / CLAUDE.md stay completely silent.
  const hasClaudeMd = fs.existsSync(claudePath) && (hasHandoverMd || hasGotchaHeading(claudePath));
  const hasAgentsMd = fs.existsSync(agentsPath) && (hasHandoverMd || hasGotchaHeading(agentsPath));
  return { hasLocalMd, hasGeminiMd, hasProjectMd, hasClaudeMd, hasAgentsMd };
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
  const targets = detectLearningTargets(cwd);
  const candidates = [
    { filePath: path.join(cwd, ".agents", "rules", "local.md"), isLocal: true, enabled: targets.hasLocalMd },
    { filePath: path.join(cwd, "GEMINI.md"), isLocal: false, enabled: targets.hasGeminiMd },
    { filePath: path.join(cwd, ".agents", "rules", "project.md"), isLocal: false, enabled: targets.hasProjectMd },
    { filePath: path.join(cwd, "CLAUDE.md"), isLocal: false, enabled: targets.hasClaudeMd },
    { filePath: path.join(cwd, "AGENTS.md"), isLocal: false, enabled: targets.hasAgentsMd },
  ];
  const isInitialized = candidates.some((c) => c.enabled);
  if (isInitialized) {
    const rulesDir = path.join(cwd, ".agents", "rules");
    try {
      if (fs.existsSync(rulesDir)) {
        for (const entry of fs.readdirSync(rulesDir, { withFileTypes: true })) {
          if (!entry.isFile() || !entry.name.endsWith(".md")) continue;
          if (entry.name === "local.md" || entry.name === "project.md") continue;
          candidates.push({ filePath: path.join(rulesDir, entry.name), isLocal: false, enabled: true });
        }
      }
    } catch {
      // Fail open on unreadable rules directory.
    }
  }
  let totalCount = 0;
  let localBytes = 0;
  for (const { filePath, isLocal, enabled } of candidates) {
    if (!enabled) continue;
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

function extractEmbeddedCommands(command) {
  const input = String(command || "");
  const embedded = [];
  let inSingle = false;
  let inDouble = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1] || "";

    if (inSingle) {
      if (ch === "'") inSingle = false;
      continue;
    }

    if (ch === "\\" && next) {
      i++;
      continue;
    }

    if (ch === '"') {
      inDouble = !inDouble;
      continue;
    }
    if (!inDouble && ch === "'") {
      inSingle = true;
      continue;
    }

    // $( ... ) command substitution (active unquoted and inside double quotes)
    // and <( ... ) / >( ... ) process substitution (active unquoted)
    if ((ch === "$" && next === "(") || (!inDouble && (ch === "<" || ch === ">") && next === "(")) {
      let depth = 1;
      let j = i + 2;
      let subSingle = false;
      let subDouble = false;
      while (j < input.length && depth > 0) {
        const c = input[j];
        if (subSingle) {
          if (c === "'") subSingle = false;
        } else if (c === "\\" && j + 1 < input.length) {
          j++;
        } else if (subDouble) {
          if (c === '"') subDouble = false;
        } else if (c === "'") {
          subSingle = true;
        } else if (c === '"') {
          subDouble = true;
        } else if (c === "(") {
          depth++;
        } else if (c === ")") {
          depth--;
        }
        j++;
      }
      if (depth === 0) {
        const inner = input.slice(i + 2, j - 1).trim();
        if (inner) embedded.push(inner);
        i = j - 1;
      }
      continue;
    }

    // Backtick command substitution (active unquoted and inside double quotes)
    if (ch === "`") {
      let j = i + 1;
      while (j < input.length) {
        if (input[j] === "\\" && j + 1 < input.length) {
          j += 2;
          continue;
        }
        if (input[j] === "`") break;
        j++;
      }
      if (j < input.length && input[j] === "`") {
        const inner = input.slice(i + 1, j).trim();
        if (inner) embedded.push(inner);
        i = j;
      }
    }
  }
  return embedded;
}

export function parseShellCommands(command) {
  const input = String(command || "");
  const segments = [];
  const redirects = [];
  let segRedirects = [];
  let tokens = [];
  let current = "";
  let inSingle = false;
  let inDouble = false;
  let prevOp = "";
  let expectingRedirectTarget = false;

  const pushToken = () => {
    if (current.length > 0) {
      if (expectingRedirectTarget) {
        redirects.push(current);
        segRedirects.push(current);
        expectingRedirectTarget = false;
      } else {
        tokens.push(current);
      }
      current = "";
    }
  };

  const pushSegment = (nextOp = "") => {
    pushToken();
    expectingRedirectTarget = false;
    // Strip standalone shell grouping braces { ... }
    while (tokens.length > 0 && (tokens[0] === "{" || tokens[0] === "}")) {
      tokens.shift();
    }
    while (tokens.length > 0 && (tokens[tokens.length - 1] === "}" || tokens[tokens.length - 1] === "{")) {
      tokens.pop();
    }
    if (tokens.length > 0) {
      // Collect tee output targets too
      const stripped = stripLeadingWrappers(tokens);
      if (stripped.length > 1 && cmdBasename(stripped[0]) === "tee") {
        for (const arg of stripped.slice(1)) {
          if (!arg.startsWith("-")) {
            redirects.push(arg);
            segRedirects.push(arg);
          }
        }
      }
      segments.push({ tokens, prevOp, nextOp, redirects: segRedirects });
      tokens = [];
      segRedirects = [];
      prevOp = nextOp;
    } else if (nextOp) {
      segRedirects = [];
      prevOp = nextOp;
    }
  };

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    const next = input[i + 1] || "";
    const next2 = input[i + 2] || "";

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
    if (ch === "\\" && /[\s;|&"'()<>]/.test(next)) {
      current += next;
      i++;
      continue;
    }

    // Grouping parentheses when unquoted (e.g. `(git reset --hard)` or PowerShell `iex (iwr ...)`)
    // Preserve bash array assignments like `arr=(a b)` and command/process substitutions `$(...)`, `<(...)`, `>(...)`
    if (ch === "(" && current === "") {
      pushSegment("(");
      continue;
    }
    if (ch === ")" && !current.includes("(")) {
      pushSegment(")");
      continue;
    }

    // Output redirections: >, >>, 1>, 2>, &>, &>>, and fd dups like 2>&1
    if (ch === "&" && next === ">") {
      pushToken();
      if (next2 === ">") i += 2;
      else i += 1;
      expectingRedirectTarget = true;
      continue;
    }
    if (ch === ">") {
      if (next === "(") {
        current += ch;
        continue;
      }
      // Check fd duplication like `2>&1` or `>&-`
      if (next === "&" && (/^[0-9-]$/.test(next2) || next2 === "")) {
        if (/^\d+$/.test(current)) current = "";
        else pushToken();
        i += next2 ? 2 : 1;
        continue;
      }
      // Pure fd prefix (1> or 2>) should not become a command token
      if (/^\d+$/.test(current)) {
        current = "";
      } else {
        pushToken();
      }
      if (next === ">") i++;
      expectingRedirectTarget = true;
      continue;
    }
    if (ch === "<" && next === "&") {
      if (/^\d+$/.test(current)) current = "";
      else pushToken();
      i += /^[0-9-]$/.test(next2) ? 2 : 1;
      continue;
    }

    if (ch === "\n" || ch === "\r" || ch === ";") {
      pushSegment(";");
      continue;
    }
    if (ch === "&" && next === "&") {
      pushSegment("&&");
      i++;
      continue;
    }
    if (ch === "|" && next === "|") {
      pushSegment("||");
      i++;
      continue;
    }
    if (ch === "|" && next === "&") {
      pushSegment("|");
      i++;
      continue;
    }
    if (ch === "|") {
      pushSegment("|");
      continue;
    }
    if (ch === "&") {
      pushSegment("&");
      continue;
    }
    if (/\s/.test(ch)) {
      pushToken();
      continue;
    }
    current += ch;
  }
  pushSegment("");

  return {
    segments,
    redirects,
    embeddedCommands: extractEmbeddedCommands(input),
  };
}

export function splitShellSegments(command) {
  return parseShellCommands(command).segments.map((s) => s.tokens);
}

export function extractRedirectTargets(command) {
  const parsed = parseShellCommands(command);
  const targets = [...parsed.redirects];
  for (const sub of parsed.embeddedCommands) {
    targets.push(...parseShellCommands(sub).redirects);
  }
  return targets;
}

export function cmdBasename(token) {
  const raw = String(token || "");
  // Unescape POSIX command-name obfuscation like `g\it` or `r\m` without mangling Windows paths (C:\..., .\...)
  let cleaned = raw;
  if (
    cleaned.includes("\\") &&
    !/^[a-zA-Z]:\\/.test(cleaned) &&
    !/^\\\\/.test(cleaned) &&
    !/^\.\.?\\/.test(cleaned) &&
    !/\.(?:exe|cmd|bat|ps1)$/i.test(cleaned)
  ) {
    const parts = cleaned.split("\\");
    if (parts.length <= 3 && parts.every((p) => !p.includes("/"))) {
      cleaned = parts.join("");
    }
  }
  const norm = normalizePath(cleaned).toLowerCase();
  const base = norm.split("/").pop() || "";
  return base.replace(/\.(?:exe|cmd|bat|ps1)$/, "");
}

export function stripLeadingWrappers(tokens) {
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
    const valFlags = WRAPPER_VALUE_FLAGS[base];
    while (idx < tokens.length && tokens[idx].startsWith("-")) {
      const flag = tokens[idx];
      idx++;
      if (flag === "--") break;
      if (valFlags && valFlags.has(flag) && idx < tokens.length) {
        idx++;
      }
    }
    // `timeout <duration> <cmd>` has a mandatory positional duration argument
    if (base === "timeout" && idx < tokens.length && /^\d+(?:\.\d+)?[smhd]?$/i.test(tokens[idx])) {
      idx++;
    }
  }
  return tokens.slice(idx);
}

function isDangerousRmTarget(rawTarget) {
  const norm = normalizePath(rawTarget).trim().toLowerCase();
  if (!norm) return false;
  const collapsed = norm.replace(/\/{2,}/g, "/");
  const trimmed = collapsed.length > 1 ? collapsed.replace(/\/+$/, "") : collapsed;
  const candidates = new Set([collapsed, trimmed]);

  // Resolve path traversals like `/tmp/..` -> `/` or `a/../..` -> `..`
  if (collapsed.includes("/..")) {
    const resolved = path.posix.normalize(collapsed);
    candidates.add(resolved);
    candidates.add(resolved.length > 1 ? resolved.replace(/\/+$/, "") : resolved);
  }

  for (const cand of candidates) {
    if (DANGEROUS_RM_TARGETS.has(cand)) return true;
    if (/^\/[^/]+\/\*$/.test(cand)) {
      const parent = cand.slice(0, -2);
      if (DANGEROUS_RM_TARGETS.has(parent)) return true;
    }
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
        t === "--mirror" ||
        (/^-[a-zA-Z]+$/.test(t) && !t.startsWith("--") && t.includes("f"))
    );
    if (hasHardForce) {
      return rest.includes("--mirror")
        ? "git push --mirror force-overwrites and deletes remote refs"
        : "git push --force / -f rewrites remote history";
    }
    const hasLease = rest.some(
      (t) =>
        t === "--force-with-lease" ||
        t.startsWith("--force-with-lease=") ||
        t === "--force-if-includes"
    );
    const hasDelete = rest.some((t) => t === "--delete" || t === "-d");
    const targetsProtected = rest.some(
      (t) =>
        /^(?:refs\/heads\/)?(?:main|master)$/i.test(t) ||
        /:(?:refs\/heads\/)?(?:main|master)$/i.test(t)
    );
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
    const isDryRun = rest.some(
      (t) => t === "-n" || t === "--dry-run" || (/^-[a-zA-Z]+$/.test(t) && t.includes("n"))
    );
    const isForce = rest.some(
      (t) => t === "--force" || t === "-f" || (/^-[a-zA-Z]+$/.test(t) && t.includes("f"))
    );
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
    const createsBranch = rest.some((t) => t === "-b" || t === "-B" || t === "--orphan");
    if (!createsBranch && rest.some((t) => t === "." || t === "./")) {
      return "git checkout . discards all unstaged changes";
    }
    return null;
  }

  if (sub === "switch") {
    if (rest.some((t) => t === "-f" || t === "--force" || t === "--discard-changes")) {
      return "git switch --force / --discard-changes discards local modifications";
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

  if (sub === "filter-branch" || sub === "filter-repo") {
    return `git ${sub} rewrites repository history`;
  }

  if (sub === "reflog" && (rest[0] || "").toLowerCase() === "expire" && rest.includes("--expire=now")) {
    return "git reflog expire --expire=now permanently removes recovery history";
  }

  if (sub === "gc" && rest.some((t) => t.startsWith("--prune=now"))) {
    return "git gc --prune=now permanently purges unreachable objects";
  }

  return null;
}

function checkRmCommand(args, label = "rm") {
  if (args.includes("--no-preserve-root")) {
    return `${label} --no-preserve-root can wipe the filesystem`;
  }
  const isRecursive = args.some(
    (t) => t === "--recursive" || (/^-[a-zA-Z]+$/.test(t) && (t.includes("r") || t.includes("R")))
  );
  if (!isRecursive) return null;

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
    return `recursive ${label} targets broad or system path '${bad}'`;
  }
  return null;
}

function checkInlineScriptDestructive(base, args) {
  const inlineParts = [];
  for (let i = 0; i < args.length - 1; i++) {
    const f = args[i].toLowerCase();
    if (f === "-c" || f === "-e" || f === "--eval") {
      inlineParts.push(args[i + 1]);
    }
  }
  if (inlineParts.length === 0) return null;
  const code = inlineParts.join("\n");

  const rmtreeMatch = code.match(/shutil\.rmtree\s*\(\s*["']([^"']+)["']/i);
  if (rmtreeMatch && isDangerousRmTarget(rmtreeMatch[1])) {
    return `${base} inline shutil.rmtree targets broad/system path '${rmtreeMatch[1]}'`;
  }
  if (/shutil\.rmtree\s*\([^)]*(?:expanduser|HOME|USERPROFILE|os\.getcwd)/i.test(code)) {
    return `${base} inline shutil.rmtree targets home or working directory`;
  }
  const nodeRmMatch = code.match(/fs\.(?:rmSync|rm|rmdirSync)\s*\(\s*["']([^"']+)["'][^)]*recursive\s*:\s*true/i);
  if (nodeRmMatch && isDangerousRmTarget(nodeRmMatch[1])) {
    return `${base} inline recursive fs.rm targets broad/system path '${nodeRmMatch[1]}'`;
  }
  const rubyRmMatch = code.match(/FileUtils\.rm_rf\s*\(?\s*["']([^"']+)["']/i);
  if (rubyRmMatch && isDangerousRmTarget(rubyRmMatch[1])) {
    return `${base} inline FileUtils.rm_rf targets broad/system path '${rubyRmMatch[1]}'`;
  }
  return null;
}

function checkCapabilityPatterns(segments, embeddedCommands, rawCommand) {
  // 1. Remote-code-execution pipe: fetcher | interpreter (e.g. curl ... | bash, iwr ... | iex)
  for (let i = 0; i < segments.length; i++) {
    const cur = stripLeadingWrappers(segments[i].tokens);
    if (cur.length === 0) continue;
    const curBase = cmdBasename(cur[0]);

    if ((INTERPRETER_CMDS.has(curBase) || curBase === "eval") && embeddedCommands.length > 0) {
      for (const sub of embeddedCommands) {
        const subSegs = parseShellCommands(sub).segments;
        for (const s of subSegs) {
          const stripped = stripLeadingWrappers(s.tokens);
          if (stripped.length > 0 && FETCH_CMDS.has(cmdBasename(stripped[0]))) {
            return `executing remote content fetched by ${cmdBasename(stripped[0])} via ${curBase}`;
          }
        }
      }
    }

    if (FETCH_CMDS.has(curBase) && segments[i].nextOp === "|") {
      // Walk downstream in the same pipeline
      for (let j = i + 1; j < segments.length; j++) {
        const nextSeg = stripLeadingWrappers(segments[j].tokens);
        if (nextSeg.length > 0) {
          const nextBase = cmdBasename(nextSeg[0]);
          const nextArgs = nextSeg.slice(1).map((a) => a.toLowerCase());
          const isJsonPretty =
            (nextBase === "python" || nextBase === "python3") &&
            nextArgs[0] === "-m" &&
            nextArgs[1] === "json.tool";
          if (INTERPRETER_CMDS.has(nextBase) && !isJsonPretty) {
            return `piping remote content from ${curBase} directly into ${nextBase} executes untrusted code`;
          }
        }
        if (segments[j].nextOp !== "|") break;
      }
    }

    // PowerShell `iex (iwr ...)` or `Invoke-Expression (Invoke-WebRequest ...)`
    if ((curBase === "iex" || curBase === "invoke-expression") && i + 1 < segments.length) {
      const nextSeg = stripLeadingWrappers(segments[i + 1].tokens);
      if (nextSeg.length > 0 && FETCH_CMDS.has(cmdBasename(nextSeg[0]))) {
        return `executing remote content fetched by ${cmdBasename(nextSeg[0])} via ${curBase}`;
      }
    }

    // 2. xargs pipeline into recursive rm (e.g. `echo / | xargs rm -rf`)
    if (curBase === "xargs") {
      let k = 1;
      while (k < cur.length && cur[k].startsWith("-")) {
        const f = cur[k];
        k++;
        if (["-I", "-L", "-n", "-P", "-d", "-E", "-s"].includes(f) && k < cur.length) k++;
      }
      const xCmd = cur.slice(k);
      if (xCmd.length > 0 && cmdBasename(xCmd[0]) === "rm") {
        const xArgs = xCmd.slice(1);
        const isRec = xArgs.some(
          (t) => t === "--recursive" || (/^-[a-zA-Z]+$/.test(t) && (t.includes("r") || t.includes("R")))
        );
        if (isRec) {
          const directHit = checkRmCommand(xArgs, "xargs rm");
          if (directHit) return directHit;
          if (i > 0 && segments[i - 1].nextOp === "|") {
            const srcTokens = stripLeadingWrappers(segments[i - 1].tokens).slice(1);
            if (srcTokens.some((t) => isDangerousRmTarget(t))) {
              return "piping broad/system path into xargs recursive rm";
            }
          }
        }
      }
    }
  }

  // 3. Potential credential/secret exfiltration: sensitive file + network egress command
  if (SENSITIVE_FILE_REF_RE.test(rawCommand)) {
    const hasEgress = segments.some((s) => {
      const stripped = stripLeadingWrappers(s.tokens);
      if (stripped.length === 0) return false;
      const b = cmdBasename(stripped[0]);
      if (EGRESS_CMDS.has(b)) return true;
      if (b === "rsync" && stripped.slice(1).some((a) => !a.startsWith("-") && /^[^/\s:]+:/.test(a))) {
        return true;
      }
      return false;
    });
    if (hasEgress) {
      return "command combines sensitive credential/env files with network egress";
    }
  }

  return null;
}

export function detectDestructiveCommand(command, depth = 0) {
  const { segments, embeddedCommands } = parseShellCommands(command);

  const capHit = checkCapabilityPatterns(segments, embeddedCommands, String(command || ""));
  if (capHit) return capHit;

  if (depth < 4) {
    for (const sub of embeddedCommands) {
      const inner = detectDestructiveCommand(sub, depth + 1);
      if (inner) return inner;
    }
  }

  for (const segObj of segments) {
    const seg = stripLeadingWrappers(segObj.tokens);
    if (seg.length === 0) continue;

    const base = cmdBasename(seg[0]);
    const args = seg.slice(1);

    if (depth < 4 && SUBSHELL_CMDS.has(base)) {
      for (let i = 0; i < args.length - 1; i++) {
        const flag = args[i].toLowerCase();
        if (
          flag === "-c" ||
          flag === "/c" ||
          flag === "-command" ||
          flag === "-cmd" ||
          /^-[a-z]+c$/.test(flag)
        ) {
          const innerCmd =
            base === "cmd" || base === "powershell" || base === "pwsh"
              ? args.slice(i + 1).join(" ")
              : args[i + 1];
          const inner = detectDestructiveCommand(innerCmd, depth + 1);
          if (inner) return inner;
          break;
        }
      }
    }

    if (depth < 4 && base === "eval" && args.length > 0) {
      const inner = detectDestructiveCommand(args.join(" "), depth + 1);
      if (inner) return inner;
    }

    if (base === "git") {
      const hit = checkGitDestructive(args);
      if (hit) return hit;
      continue;
    }

    if (base === "rm") {
      const hit = checkRmCommand(args, "rm");
      if (hit) return hit;
      continue;
    }

    if (RM_WIN_CMDS.has(base)) {
      const lowerArgs = args.map((a) => a.toLowerCase());
      const isRecursive = lowerArgs.some(
        (a) =>
          a === "-r" ||
          /^-rec(?:u(?:r(?:s(?:e)?)?)?)?$/.test(a) ||
          /^\/(?:[a-z]+\/)*s(?:\/[a-z]+)*$/.test(a)
      );
      if (isRecursive) {
        const targets = [];
        for (const a of args) {
          if (/^-(?:literal)?path=/i.test(a)) {
            targets.push(a.replace(/^-(?:literal)?path=/i, ""));
          } else if (!a.startsWith("-") && !a.startsWith("/")) {
            targets.push(a);
          }
        }
        const bad = targets.find((t) => isDangerousRmTarget(t));
        if (bad) {
          return `recursive ${seg[0]} targets broad or system path '${bad}'`;
        }
      }
      continue;
    }

    if (base === "find") {
      const searchPaths = [];
      for (const a of args) {
        if (a.startsWith("-") || a === "(" || a === "!") break;
        searchPaths.push(a);
      }
      const effectivePaths = searchPaths.length > 0 ? searchPaths : ["."];
      const hasDangerousPath = effectivePaths.some((p) => isDangerousRmTarget(p));
      if (args.includes("-delete")) {
        const hasFilter = args.some((a) =>
          ["-name", "-iname", "-path", "-ipath", "-regex", "-empty", "-mtime", "-mmin"].includes(a)
        );
        const isRootOrSystem = effectivePaths.some((p) => {
          const n = normalizePath(p).toLowerCase();
          return n !== "." && n !== "./" && isDangerousRmTarget(n);
        });
        if (isRootOrSystem || (hasDangerousPath && !hasFilter)) {
          return `find -delete targets broad/system path (${effectivePaths.join(", ")})`;
        }
      }
      const execIdx = args.findIndex((a) => a === "-exec" || a === "-execdir" || a === "-ok" || a === "-okdir");
      if (execIdx >= 0 && depth < 4) {
        const execTokens = [];
        for (let j = execIdx + 1; j < args.length; j++) {
          if (args[j] === ";" || args[j] === "+") break;
          execTokens.push(args[j] === "{}" ? effectivePaths[0] : args[j]);
        }
        if (execTokens.length > 0) {
          const hit = detectDestructiveCommand(execTokens.join(" "), depth + 1);
          if (hit) return hit;
        }
      }
      continue;
    }

    if (base === "chmod" || base === "chown") {
      const isRec = args.some(
        (t) => t === "--recursive" || (/^-[a-zA-Z]+$/.test(t) && t.includes("R"))
      );
      if (isRec) {
        const positional = args.filter((t) => !t.startsWith("-"));
        const modeOrOwner = (positional[0] || "").toLowerCase();
        const targets = positional.slice(1);
        const badTarget = targets.find((t) => isDangerousRmTarget(t));
        if (badTarget) {
          if (base === "chown" && badTarget !== "." && badTarget !== "./") {
            return `recursive chown targets system/broad path '${badTarget}'`;
          }
          if (
            base === "chmod" &&
            (/^(?:0?777|0?000|a\+rwx|a-rwx)$/.test(modeOrOwner) || (badTarget !== "." && badTarget !== "./"))
          ) {
            return `recursive chmod (${modeOrOwner}) targets broad/system path '${badTarget}'`;
          }
        }
      }
      continue;
    }

    if (base === "rsync") {
      const hasDelete = args.some((a) => a === "--delete" || a.startsWith("--delete-"));
      if (hasDelete) {
        const positional = args.filter((a) => !a.startsWith("-"));
        const dest = positional[positional.length - 1] || "";
        if (isDangerousRmTarget(dest)) {
          return `rsync --delete targets broad/system path '${dest}'`;
        }
      }
      continue;
    }

    if (base === "python" || base === "python3" || base === "node" || base === "ruby" || base === "perl") {
      const hit = checkInlineScriptDestructive(base, args);
      if (hit) return hit;
      continue;
    }

    if (base === "terraform" || base === "tofu" || base === "pulumi") {
      const lower = args.map((a) => a.toLowerCase());
      if (lower.includes("destroy")) {
        return `${base} destroy tears down managed infrastructure`;
      }
      if (lower.includes("apply") && (lower.includes("-auto-approve") || lower.includes("--auto-approve"))) {
        return `${base} apply -auto-approve mutates infrastructure without confirmation`;
      }
      continue;
    }

    if (base === "kubectl" || base === "helm") {
      const lower = args.map((a) => a.toLowerCase());
      const isDel = lower[0] === "delete" || lower[0] === "uninstall";
      if (
        isDel &&
        lower.some((a) =>
          ["--all", "--all-namespaces", "-a", "namespace", "ns", "pvc", "pv", "persistentvolume"].includes(a)
        )
      ) {
        return `${base} ${lower[0]} targets broad cluster resources`;
      }
      continue;
    }

    if (base === "docker" || base === "podman") {
      const lower = args.map((a) => a.toLowerCase());
      if (lower[0] === "system" && lower[1] === "prune" && lower.some((a) => a === "--volumes" || a === "-a" || a === "--all" || /^-[a-z]*a[a-z]*$/.test(a))) {
        return `${base} system prune removes images/volumes permanently`;
      }
      if (lower[0] === "volume" && (lower[1] === "prune" || lower[1] === "rm")) {
        return `${base} volume ${lower[1]} permanently deletes container data volumes`;
      }
      continue;
    }

    if (base === "aws") {
      const lower = args.map((a) => a.toLowerCase());
      if (
        (lower[0] === "s3" && lower[1] === "rm" && lower.includes("--recursive")) ||
        (lower[0] === "s3" && lower[1] === "rb" && lower.includes("--force")) ||
        (lower[0] === "ec2" && lower[1] === "terminate-instances") ||
        (lower[0] === "rds" && lower[1] === "delete-db-instance")
      ) {
        return `destructive AWS CLI operation (${lower.slice(0, 2).join(" ")})`;
      }
      continue;
    }

    if (base === "gcloud" && (args[0] || "").toLowerCase() === "projects" && (args[1] || "").toLowerCase() === "delete") {
      return "gcloud projects delete permanently deletes a cloud project";
    }

    if (base === "gh" && (args[0] || "").toLowerCase() === "repo" && (args[1] || "").toLowerCase() === "delete") {
      return "gh repo delete permanently deletes a GitHub repository";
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
      // SQL DELETE FROM <table> without a WHERE clause
      for (const stmt of joined.split(";")) {
        if (/\bDELETE\s+FROM\s+[A-Za-z0-9_."`[\]-]+/i.test(stmt) && !/\bWHERE\b/i.test(stmt)) {
          return `unscoped SQL DELETE without WHERE via ${base}`;
        }
      }
      if (base === "mongosh" && /\b(?:dropDatabase\s*\(|\.drop\s*\(|\.deleteMany\s*\(\s*\{\s*\}\s*\))/i.test(joined)) {
        return `destructive MongoDB operation via ${base}`;
      }
      if (base === "redis-cli" && /\b(?:FLUSHALL|FLUSHDB)\b/i.test(joined)) {
        return `destructive Redis command (FLUSHALL/FLUSHDB) via ${base}`;
      }
    }
  }
  return null;
}

export function detectShellSecretLeak(command, cwd) {
  const targets = extractRedirectTargets(command);
  if (targets.length === 0) return null;

  for (const target of targets) {
    const real = resolveRealPathIfExists(target, cwd);
    if (!isMemoryOrRuleFile(target) && (!real || !isMemoryOrRuleFile(real))) {
      continue;
    }
    const base = normalizePath(target).split("/").pop() || target;
    const secretLabel = detectSecret(command);
    if (secretLabel) {
      return `nogravity secret guard: detected ${secretLabel} in shell write to ${base}. Keep raw credentials in .env or a secrets manager, never in HANDOVER.md, GEMINI.md, CLAUDE.md, AGENTS.md, or .agents/.`;
    }
    if (SENSITIVE_FILE_REF_RE.test(command)) {
      return `nogravity secret guard: shell command copies sensitive credential/env file contents into ${base}. Never write raw credentials into HANDOVER.md, GEMINI.md, CLAUDE.md, AGENTS.md, or .agents/.`;
    }
  }
  return null;
}

export function computeCodeWorktreeSnapshot(cwd, artifactDir, timeoutMs = 1500) {
  if (!cwd || timeoutMs <= 0) return null;
  try {
    const out = execFileSync("git", ["status", "--porcelain", "-uall"], {
      cwd,
      encoding: "utf8",
      timeout: timeoutMs,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const files = {};
    const lines = out.split(/\r?\n/).filter((line) => line.length >= 4);
    for (const line of lines.slice(0, 80)) {
      const status = line.slice(0, 2);
      let rawFile = line.slice(3).trim();
      const arrow = rawFile.indexOf(" -> ");
      if (arrow >= 0) rawFile = rawFile.slice(arrow + 4).trim();
      rawFile = rawFile.replace(/^"|"$/g, "");
      const rel = normalizePath(rawFile);
      if (!isVerifiableCodeFile(rel, cwd, artifactDir)) continue;

      const abs = path.join(cwd, rel);
      try {
        const st = fs.statSync(abs);
        if (st.isFile() && st.size <= 262144) {
          const digest = crypto.createHash("sha256").update(fs.readFileSync(abs)).digest("hex").slice(0, 16);
          files[rel] = `sha256:${digest}`;
        } else {
          files[rel] = `stat:${st.size}:${Math.floor(st.mtimeMs)}`;
        }
      } catch {
        files[rel] = "missing";
      }
    }
    return files;
  } catch {
    return null;
  }
}

export function worktreeSnapshotsEqual(a, b) {
  if (a === b) return true;
  if (!a || !b) return false;
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const key of keysA) {
    if (a[key] !== b[key]) return false;
  }
  return true;
}

export function diffWorktreeSnapshots(beforeFiles, afterFiles) {
  if (!beforeFiles || !afterFiles) return [];
  const changed = [];
  for (const [file, sig] of Object.entries(afterFiles)) {
    if (beforeFiles[file] !== sig) {
      changed.push(file);
    }
  }
  return changed;
}

export function resolveSafePathBinary(binName, cwd) {
  const pathEnv = process.env.PATH || "";
  if (!pathEnv) return null;
  const dirs = pathEnv.split(path.delimiter);
  const exts =
    process.platform === "win32"
      ? (process.env.PATHEXT || ".EXE;.CMD;.BAT").split(";").filter(Boolean)
      : [""];
  const resolvedCwd = cwd ? path.resolve(cwd) : "";

  for (const rawDir of dirs) {
    const dir = rawDir.trim();
    // Never resolve from empty PATH entries, `.`, or relative dirs
    if (!dir || dir === "." || !path.isAbsolute(dir)) continue;
    const resolvedDir = path.resolve(dir);
    // Never execute binaries planted inside the current (potentially untrusted) workspace
    if (resolvedCwd && isInsideDir(resolvedDir, resolvedCwd)) continue;

    for (const ext of exts) {
      const candidate = path.join(resolvedDir, ext ? `${binName}${ext}` : binName);
      try {
        const st = fs.statSync(candidate);
        if (!st.isFile()) continue;
        if (process.platform !== "win32") {
          fs.accessSync(candidate, fs.constants.X_OK);
        }
        return candidate;
      } catch {
        // Continue searching PATH.
      }
    }
  }
  return null;
}

function externalGuardsEnabled(specificVar) {
  if (process.env.NOGRAVITY_EXTERNAL_GUARDS === "0" || process.env.NOGRAVITY_EXTERNAL_GUARDS === "false") {
    return false;
  }
  if (specificVar && (process.env[specificVar] === "0" || process.env[specificVar] === "false")) {
    return false;
  }
  return true;
}

function killProcessTree(child) {
  if (!child || !child.pid) return;
  if (process.platform === "win32") {
    const taskkill = path.join(process.env.SystemRoot || "C:\\Windows", "System32", "taskkill.exe");
    try {
      execFileSync(fs.existsSync(taskkill) ? taskkill : "taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
        timeout: 1500,
      });
      return;
    } catch {
      // Fall through to direct kill.
    }
  } else {
    try {
      process.kill(-child.pid, "SIGKILL");
      return;
    } catch {
      // Fall through to direct kill.
    }
  }
  try {
    child.kill("SIGKILL");
  } catch {
    // Already exited.
  }
}

function spawnExternalGuard(binPath, args, { input = "", timeoutMs = 1500, captureOutput = true } = {}) {
  return new Promise((resolve) => {
    let cmd = binPath;
    let spawnArgs = args;
    const spawnOpts = {
      stdio: captureOutput ? ["pipe", "pipe", "pipe"] : ["pipe", "ignore", "ignore"],
      windowsHide: true,
      detached: process.platform !== "win32",
    };

    // Node.js 18.20.2+/20.12.2+/22+ rejects direct spawn of .cmd/.bat on Windows (CVE-2024-27980).
    // Args are always static constant tokens (user payload is passed exclusively over stdin), and we
    // reject cmd metacharacters in binPath before invoking cmd.exe /d /s /c.
    if (process.platform === "win32" && /\.(?:cmd|bat)$/i.test(binPath)) {
      if (/[&|<>^%!\r\n"]/.test(binPath)) {
        resolve({ status: null, stdout: "", stderr: "", timedOut: false, error: true });
        return;
      }
      cmd = process.env.ComSpec || "cmd.exe";
      spawnArgs = ["/d", "/s", "/c", `""${binPath}" ${args.join(" ")}"`];
      spawnOpts.windowsVerbatimArguments = true;
    }

    let child;
    try {
      child = spawn(cmd, spawnArgs, spawnOpts);
    } catch {
      resolve({ status: null, stdout: "", stderr: "", timedOut: false, error: true });
      return;
    }

    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;
    let timedOut = false;

    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(result);
    };

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
      if (captureOutput) {
        child.stdout?.destroy();
        child.stderr?.destroy();
      }
      child.stdin?.destroy();
      child.unref();
      finish({ status: null, stdout: "", stderr: "", timedOut: true, error: true });
    }, timeoutMs);

    if (captureOutput) {
      child.stdout?.on("data", (chunk) => stdoutChunks.push(chunk));
      child.stderr?.on("data", (chunk) => stderrChunks.push(chunk));
    }
    child.stdin?.on("error", () => {});
    if (input) {
      child.stdin?.end(input, "utf8");
    } else {
      child.stdin?.end();
    }

    child.on("error", () => finish({ status: null, stdout: "", stderr: "", timedOut, error: true }));
    child.on("close", (code) => {
      finish({
        status: code,
        stdout: captureOutput ? Buffer.concat(stdoutChunks).toString("utf8") : "",
        stderr: captureOutput ? Buffer.concat(stderrChunks).toString("utf8") : "",
        timedOut,
        error: false,
      });
    });
  });
}

export async function checkExternalDcg(command, cwd, timeoutMs = 1500) {
  if (timeoutMs <= 0 || !externalGuardsEnabled("NOGRAVITY_DCG")) return null;
  const dcgBin = resolveSafePathBinary("dcg", cwd);
  if (!dcgBin) return null;

  const hookInput = JSON.stringify({
    tool_name: "Bash",
    tool_input: { command: String(command || "") },
  });

  const res = await spawnExternalGuard(dcgBin, ["hook"], {
    input: hookInput,
    timeoutMs,
    captureOutput: true,
  });
  if (res.error || res.timedOut) return null;

  if (res.status === 0) {
    const stdout = res.stdout.trim();
    if (!stdout) return null;
    try {
      const parsed = JSON.parse(stdout);
      const dec =
        parsed?.hookSpecificOutput?.permissionDecision ||
        parsed?.decision ||
        "";
      if (["deny", "block", "ask"].includes(String(dec).toLowerCase())) {
        const rawReason =
          parsed?.hookSpecificOutput?.permissionDecisionReason ||
          parsed?.reason ||
          parsed?.message ||
          "flagged by dcg";
        const safeReason = detectSecret(rawReason) ? "flagged by dcg" : String(rawReason).slice(0, 220);
        return safeReason;
      }
    } catch {
      // Non-JSON allow output -> ignore.
    }
    return null;
  }

  // Exit code 2 is the standard PreToolUse block signal for dcg / Claude-compatible hooks.
  if (res.status === 2) {
    const rawOut = `${res.stdout || ""} ${res.stderr || ""}`.trim();
    let reason = rawOut;
    try {
      const parsed = JSON.parse(String(res.stdout || "").trim());
      reason =
        parsed?.hookSpecificOutput?.permissionDecisionReason ||
        parsed?.reason ||
        parsed?.message ||
        rawOut;
    } catch {
      // Use plain stderr/stdout reason.
    }
    const clean = String(reason || "flagged as destructive by dcg").replace(/\s+/g, " ").trim();
    return detectSecret(clean) ? "flagged as destructive by dcg" : clean.slice(0, 220);
  }

  // Missing/broken binary or unexpected exit code -> fail open to Layer 1.
  return null;
}

export async function checkExternalGitleaks(texts, cwd, timeoutMs = 1500) {
  if (timeoutMs <= 0 || !externalGuardsEnabled("NOGRAVITY_GITLEAKS")) return null;
  const gitleaksBin = resolveSafePathBinary("gitleaks", cwd);
  if (!gitleaksBin) return null;

  const combined = (texts || []).filter(Boolean).join("\n");
  if (!combined) return null;

  const res = await spawnExternalGuard(
    gitleaksBin,
    ["stdin", "--no-banner", "--redact", "--exit-code", "1"],
    {
      input: combined,
      timeoutMs,
      captureOutput: false,
    },
  );
  if (!res.error && !res.timedOut && res.status === 1) {
    return "potential credential detected by gitleaks";
  }
  // Fail open on invocation error (126/127), timeout, or unavailable runtime.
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
    verifyRevision: 0,
    verifyNudgedKey: "",
    failedCommands: [],
    failedExecutables: [],
    failureCount: 0,
    failedAfterEdit: false,
    recoveredAfterFailure: false,
    learnedThisCycle: false,
    reflectionNudged: false,
    pendingNewFiles: [],
    preExistingFiles: [],
    createdCodeFiles: [],
    largeNewModules: {},
    touchedTestFile: false,
    reviewNudgedFiles: [],
    worktreeFiles: null,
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
        verifyRevision: typeof parsed.verifyRevision === "number" ? parsed.verifyRevision : 0,
        verifyNudgedKey: typeof parsed.verifyNudgedKey === "string" ? parsed.verifyNudgedKey : "",
        failedCommands: Array.isArray(parsed.failedCommands) ? parsed.failedCommands : [],
        failedExecutables: Array.isArray(parsed.failedExecutables) ? parsed.failedExecutables : [],
        pendingNewFiles: Array.isArray(parsed.pendingNewFiles) ? parsed.pendingNewFiles : [],
        preExistingFiles: Array.isArray(parsed.preExistingFiles) ? parsed.preExistingFiles : [],
        createdCodeFiles: Array.isArray(parsed.createdCodeFiles) ? parsed.createdCodeFiles : [],
        largeNewModules:
          parsed.largeNewModules && typeof parsed.largeNewModules === "object" && !Array.isArray(parsed.largeNewModules)
            ? parsed.largeNewModules
            : {},
        touchedTestFile: parsed.touchedTestFile === true,
        reviewNudgedFiles: Array.isArray(parsed.reviewNudgedFiles) ? parsed.reviewNudgedFiles : [],
        worktreeFiles:
          parsed.worktreeFiles && typeof parsed.worktreeFiles === "object" && !Array.isArray(parsed.worktreeFiles)
            ? parsed.worktreeFiles
            : null,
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
