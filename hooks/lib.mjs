import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const WRITE_TOOLS = new Set([
  "write_file",
  "edit_file",
  "write_to_file",
  "replace_file_content",
  "multi_replace_file_content",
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

export function extractWritePath(args = {}) {
  return String(args.Path || args.TargetFile || args.file_path || args.path || "");
}

export function extractWriteTexts(args = {}) {
  const texts = [];
  for (const key of ["Content", "CodeContent", "Replacement", "ReplacementContent"]) {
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
  return String(args.CommandLine || args.command || "");
}

export function detectSecret(text) {
  for (const entry of SECRET_PATTERNS) {
    if (entry.regex.test(text)) {
      return entry.label;
    }
  }
  return null;
}

export function isMemoryOrRuleFile(filePath) {
  const norm = normalizePath(filePath).toLowerCase();
  if (!norm) return false;
  const base = norm.split("/").pop() || "";
  if (base === "handover.md" || base === "gemini.md" || base === "agents.md") {
    return true;
  }
  return (
    norm.includes("/.agents/") ||
    norm.startsWith(".agents/") ||
    norm.includes("/.gemini/config/rules/") ||
    norm.includes("/.gemini/config/skills/")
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

export function getStateFile(payload = {}) {
  const convId = String(payload.conversationId || "default").replace(/[^a-zA-Z0-9._-]/g, "_");
  if (payload.artifactDirectoryPath) {
    return path.join(payload.artifactDirectoryPath, "scratch", `.nogravity-verify-${convId}.json`);
  }
  return path.join(os.tmpdir(), "nogravity-hooks", `${convId}.json`);
}

export function readState(stateFile) {
  try {
    const parsed = JSON.parse(fs.readFileSync(stateFile, "utf8"));
    if (parsed && Array.isArray(parsed.dirtyFiles)) {
      return parsed;
    }
  } catch {
    // Missing or unreadable state starts clean.
  }
  return { dirtyFiles: [], updatedAt: 0 };
}

export function writeState(stateFile, state) {
  try {
    fs.mkdirSync(path.dirname(stateFile), { recursive: true });
    fs.writeFileSync(stateFile, `${JSON.stringify(state)}\n`, "utf8");
  } catch {
    // Fail open if state path is not writable.
  }
}
