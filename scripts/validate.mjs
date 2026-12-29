#!/usr/bin/env node
/**
 * Shared read-only repository validator for nogravity (Node.js 18+, zero deps).
 * Checks LF endings, 7-bit ASCII install.ps1, plugin/hook/adapter manifests,
 * installer PLUGIN_FILES/ALL_LOOSE_FILES parity, rule caps/frontmatter,
 * and 4-way sync across rules/, skills/, config/, adapters/AGENTS.core.md,
 * and ANTIGRAVITY-INIT-SETUP.md Section 6.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const RULE_BYTE_CAP = 24000;
const CRLF_BUF = Buffer.from("\r\n");
export const RELEASE_TAG_RE =
  /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*)(?:\.(?:0|[1-9][0-9]*|[0-9]*[A-Za-z-][0-9A-Za-z-]*))*)?$/;

export const ALLOWED_PLUGIN_KEYS = new Set([
  "name",
  "displayName",
  "version",
  "description",
  "logo",
  "suggestedPrompts",
  "author",
  "homepage",
  "repository",
  "disabled",
]);

const ALLOWED_HOOK_EVENTS = new Set([
  "PreToolUse",
  "PostToolUse",
  "Stop",
  "SessionStart",
  "PreInvocation",
  "PostInvocation",
]);

export const CORE_RULES = ["handover.md", "skills-policy.md", "verification.md"];
export const CORE_SKILLS = [
  "dockerize",
  "github-workflow",
  "graduate-gotchas",
  "init-agent-setup",
  "no-comments",
  "release-versioning",
  "review-now",
];

const FIXED_LF_FILES = [
  "install.sh",
  "install.ps1",
  ".gitattributes",
  "plugin.json",
  "hooks.json",
  "assets/logo.svg",
  "README.md",
  "ANTIGRAVITY-INIT-SETUP.md",
  "LICENSE",
  "adapters/README.md",
  "adapters/AGENTS.core.md",
  "adapters/claude-code/settings.hooks.json",
  "adapters/codex/hooks.json",
];

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

function toPosix(p) {
  return p.split(path.sep).join("/");
}

function isFileAbs(absPath) {
  try {
    return fs.lstatSync(absPath).isFile();
  } catch {
    return false;
  }
}

function hasRepoFile(rootDir, rel) {
  if (typeof rel !== "string" || !rel.trim()) return false;
  if (path.isAbsolute(rel) || /^[\\/]/.test(rel) || /^[A-Za-z]:/.test(rel)) return false;
  const resolved = path.resolve(rootDir, rel);
  const relBack = path.relative(rootDir, resolved);
  if (!relBack || relBack.startsWith("..") || path.isAbsolute(relBack)) return false;
  return isFileAbs(resolved);
}

function listFilesRel(rootDir, subDir, { ext = null, recursive = false, errors = null } = {}) {
  const start = path.join(rootDir, subDir);
  if (!fs.existsSync(start)) return [];
  let startStat;
  try {
    startStat = fs.lstatSync(start);
  } catch {
    return [];
  }
  if (startStat.isSymbolicLink()) {
    if (errors) errors.push(`${subDir}: symlinks are disallowed in repository`);
    return [];
  }
  if (!startStat.isDirectory()) {
    if (errors) errors.push(`${subDir}: expected a directory`);
    return [];
  }
  const results = [];
  function walk(absDir) {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      const rel = toPosix(path.relative(rootDir, full));
      if (entry.isSymbolicLink()) {
        if (errors) errors.push(`${rel}: symlinks are disallowed in repository`);
        continue;
      }
      if (entry.isDirectory()) {
        if (recursive) walk(full);
      } else if (entry.isFile()) {
        if (!ext || entry.name.endsWith(ext)) {
          results.push(rel);
        }
      }
    }
  }
  walk(start);
  return results.sort();
}

function listSkillFilesRel(rootDir, subDir, errors = null) {
  const base = path.join(rootDir, subDir);
  if (!fs.existsSync(base)) return [];
  let baseStat;
  try {
    baseStat = fs.lstatSync(base);
  } catch {
    return [];
  }
  if (baseStat.isSymbolicLink()) {
    if (errors) errors.push(`${subDir}: symlinks are disallowed in repository`);
    return [];
  }
  if (!baseStat.isDirectory()) {
    if (errors) errors.push(`${subDir}: expected a directory`);
    return [];
  }
  const results = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    const entryAbs = path.join(base, entry.name);
    const entryRel = toPosix(path.relative(rootDir, entryAbs));
    if (entry.isSymbolicLink()) {
      if (errors) errors.push(`${entryRel}: symlinks are disallowed in repository`);
      continue;
    }
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(entryAbs, "SKILL.md");
    try {
      const st = fs.lstatSync(skillPath);
      if (st.isSymbolicLink()) {
        if (errors) errors.push(`${entryRel}/SKILL.md: symlinks are disallowed in repository`);
      } else if (st.isFile()) {
        results.push(toPosix(path.relative(rootDir, skillPath)));
      } else if (errors) {
        errors.push(`${entryRel}: missing SKILL.md`);
      }
    } catch {
      if (errors) errors.push(`${entryRel}: missing SKILL.md`);
    }
  }
  return results.sort();
}

function listSkillSupportFilesRel(rootDir, subDir, errors = null) {
  const base = path.join(rootDir, subDir);
  if (!fs.existsSync(base)) return [];
  let baseStat;
  try {
    baseStat = fs.lstatSync(base);
  } catch {
    return [];
  }
  if (baseStat.isSymbolicLink() || !baseStat.isDirectory()) return [];
  const results = [];
  function walk(absDir) {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      const rel = toPosix(path.relative(rootDir, full));
      if (entry.isSymbolicLink()) {
        if (errors) errors.push(`${rel}: symlinks are disallowed in repository`);
        continue;
      }
      if (entry.isDirectory()) {
        walk(full);
      } else if (entry.isFile()) {
        results.push(rel);
      }
    }
  }
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    const entryAbs = path.join(base, entry.name);
    if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
    for (const child of fs.readdirSync(entryAbs, { withFileTypes: true })) {
      const childAbs = path.join(entryAbs, child.name);
      const childRel = toPosix(path.relative(rootDir, childAbs));
      if (child.isSymbolicLink()) {
        if (child.name !== "SKILL.md" && errors) {
          errors.push(`${childRel}: symlinks are disallowed in repository`);
        }
        continue;
      }
      if (child.isDirectory()) {
        walk(childAbs);
      } else if (child.isFile() && child.name !== "SKILL.md") {
        results.push(childRel);
      }
    }
  }
  return results.sort();
}

function parseQuotedArray(text, startRegex, normalizeSlashes, errors, label) {
  const flags = startRegex.flags.includes("g") ? startRegex.flags : `${startRegex.flags}g`;
  const globalRe = new RegExp(startRegex.source, flags);
  const matches = [...text.matchAll(globalRe)];
  if (matches.length === 0) return null;
  if (matches.length > 1) {
    errors.push(`${label}: duplicate declaration found`);
  }

  const startIdx = matches[0].index + matches[0][0].length;
  const tail = text.slice(startIdx);
  const bodyLines = [];
  let closed = false;

  for (const rawLine of tail.split("\n")) {
    const uncommented = rawLine.replace(/#.*$/, "");
    const closeIdx = uncommented.indexOf(")");
    if (closeIdx >= 0) {
      bodyLines.push(uncommented.slice(0, closeIdx));
      closed = true;
      break;
    }
    bodyLines.push(uncommented);
  }
  if (!closed) {
    errors.push(`${label}: unterminated array declaration`);
    return null;
  }

  const items = [];
  for (const line of bodyLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    let remaining = trimmed;
    const tokenRe = /"([^"]*)"|'([^']*)'/g;
    let q;
    while ((q = tokenRe.exec(trimmed)) !== null) {
      const rawVal = q[1] !== undefined ? q[1] : q[2];
      if (!rawVal) {
        errors.push(`${label}: contains empty string entry`);
      } else {
        items.push(normalizeSlashes ? rawVal.replace(/\\/g, "/") : rawVal);
      }
    }
    remaining = trimmed.replace(tokenRe, "").replace(/,/g, "").trim();
    if (remaining) {
      errors.push(`${label}: unexpected unquoted token '${remaining}'`);
    }
  }
  return items;
}

function compareManifestList(errors, label, actual, expected) {
  if (!actual || actual.length === 0) {
    errors.push(`${label}: declaration not found or empty`);
    return;
  }
  const seen = new Set();
  const dupes = [];
  for (const item of actual) {
    if (seen.has(item)) dupes.push(item);
    seen.add(item);
  }
  if (dupes.length > 0) {
    errors.push(`${label}: duplicate entries: ${dupes.sort().join(", ")}`);
  }
  const expSet = new Set(expected);
  const missing = expected.filter((x) => !seen.has(x));
  const extra = [...seen].filter((x) => !expSet.has(x)).sort();
  if (missing.length > 0) {
    errors.push(`${label}: missing entries: ${missing.join(", ")}`);
  }
  if (extra.length > 0) {
    errors.push(`${label}: unexpected entries: ${extra.join(", ")}`);
  }
}

function validateHookEntryCommand(errors, context, h, rootDir) {
  if (!isPlainObject(h) || h.type !== "command") {
    errors.push(`${context}: hook entry must have type 'command'`);
    return;
  }
  const cmd = typeof h.command === "string" ? h.command.trim() : "";
  const m = cmd.match(/^node\s+([^\s;|&`]+)$/);
  if (!m) {
    errors.push(`${context}: expected 'node <script>' command, got '${cmd}'`);
    return;
  }
  if (!hasRepoFile(rootDir, m[1])) {
    errors.push(`${context}: missing script ${m[1]}`);
  }
}

export function validateRepo({ rootDir, tag } = {}) {
  const errors = [];
  if (rootDir !== undefined && (typeof rootDir !== "string" || !rootDir.trim())) {
    return {
      ok: false,
      errors: ["Invalid --root: directory path must be non-empty"],
      summary: "Validation failed: invalid root directory.",
    };
  }
  const root = path.resolve(
    rootDir !== undefined ? rootDir : path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  );
  const readBuf = (rel) => fs.readFileSync(path.join(root, rel));
  const readText = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
  const hasFile = (rel) => hasRepoFile(root, rel);

  // 1. LF line endings on all expected/tracked text files
  const workflowFiles = [
    ...listFilesRel(root, ".github/workflows", { ext: ".yml", errors }),
    ...listFilesRel(root, ".github/workflows", { ext: ".yaml", errors }),
  ].sort();
  const scriptFiles = listFilesRel(root, "scripts", { ext: ".mjs", errors });
  const hookFiles = listFilesRel(root, "hooks", { ext: ".mjs", errors });
  const testFiles = listFilesRel(root, "tests", { ext: ".mjs", errors });
  const pluginRuleFiles = listFilesRel(root, "rules", { ext: ".md", errors });
  const pluginSkillFiles = listSkillFilesRel(root, "skills", errors);
  const pluginSkillSupportFiles = listSkillSupportFilesRel(root, "skills", errors);
  const configRuleFiles = listFilesRel(root, "config/rules", { ext: ".md", errors });
  const configSkillFiles = listSkillFilesRel(root, "config/skills", errors);
  const configSkillSupportFiles = listSkillSupportFilesRel(root, "config/skills", errors);

  if (workflowFiles.length === 0) {
    errors.push("No workflow files found under .github/workflows/*.yml");
  }
  if (scriptFiles.length === 0) {
    errors.push("No script files found under scripts/*.mjs");
  }
  if (hookFiles.length === 0) {
    errors.push("No hook files found under hooks/*.mjs");
  }
  if (testFiles.length === 0) {
    errors.push("No test files found under tests/*.mjs");
  }

  const lfPaths = [
    ...new Set([
      ...FIXED_LF_FILES,
      ...workflowFiles,
      ...scriptFiles,
      ...hookFiles,
      ...testFiles,
      ...pluginRuleFiles,
      ...pluginSkillFiles,
      ...pluginSkillSupportFiles,
      ...configRuleFiles,
      ...configSkillFiles,
      ...configSkillSupportFiles,
      ...(hasFile("check.sh") ? ["check.sh"] : []),
    ]),
  ];

  for (const rel of lfPaths) {
    if (!hasFile(rel)) {
      errors.push(`Missing expected file: ${rel}`);
      continue;
    }
    if (readBuf(rel).includes(CRLF_BUF)) {
      errors.push(`${rel}: contains CRLF line endings`);
    }
  }

  // 2. Windows PowerShell 5.1 parses BOM-less UTF-8 as Windows-1252; keep install.ps1 pure 7-bit ASCII.
  if (hasFile("install.ps1")) {
    const ps1Raw = readBuf("install.ps1");
    for (let i = 0; i < ps1Raw.length; i++) {
      if (ps1Raw[i] > 127) {
        errors.push("install.ps1: contains non-ASCII bytes (breaks PowerShell 5.1 without BOM)");
        break;
      }
    }
  }

  // 3. Validate plugin.json
  try {
    const plugin = JSON.parse(readText("plugin.json"));
    if (!isPlainObject(plugin)) {
      errors.push("plugin.json: must be a JSON object");
    } else {
      const unknown = Object.keys(plugin).filter((k) => !ALLOWED_PLUGIN_KEYS.has(k)).sort();
      if (unknown.length > 0) {
        errors.push(`plugin.json: unknown top-level keys: ${JSON.stringify(unknown)}`);
      }
      if (typeof plugin.name !== "string" || !plugin.name.trim()) {
        errors.push("plugin.json: missing 'name'");
      }
      if (typeof plugin.version !== "string" || !RELEASE_TAG_RE.test(`v${plugin.version}`)) {
        errors.push(`plugin.json: invalid or missing SemVer 'version': '${plugin.version}'`);
      }
      if (plugin.logo !== undefined) {
        if (typeof plugin.logo !== "string" || !hasFile(plugin.logo)) {
          errors.push(`plugin.json: logo path not found: ${plugin.logo}`);
        }
      }
      if (tag !== undefined) {
        if (typeof tag !== "string" || !RELEASE_TAG_RE.test(tag)) {
          errors.push(
            `Invalid SemVer tag '${tag}' (expected vMAJOR.MINOR.PATCH[-prerelease]; '+build' metadata is disallowed because GitHub Releases rewrites '+' to '.')`,
          );
        } else {
          const expectedVer = tag.slice(1);
          if (plugin.version !== expectedVer) {
            errors.push(
              `plugin.json: version '${plugin.version}' does not match tag '${tag}' (expected '${expectedVer}')`,
            );
          }
        }
      }
    }
  } catch (exc) {
    errors.push(`plugin.json: invalid JSON (${exc.message})`);
  }

  // 4. Validate hooks.json and referenced scripts (fail on missing events, unknown events, or malformed commands)
  try {
    const hooks = JSON.parse(readText("hooks.json"));
    if (!isPlainObject(hooks) || Object.keys(hooks).length === 0) {
      errors.push("hooks.json: must be a non-empty JSON object");
    } else {
      for (const [hookName, spec] of Object.entries(hooks)) {
        if (!isPlainObject(spec)) {
          errors.push(`hooks.json (${hookName}): must be an object`);
          continue;
        }
        const unknownEvents = Object.keys(spec).filter((k) => !ALLOWED_HOOK_EVENTS.has(k)).sort();
        if (unknownEvents.length > 0) {
          errors.push(`hooks.json (${hookName}): unknown event key(s): ${JSON.stringify(unknownEvents)}`);
        }
        for (const evt of ["PreToolUse", "PostToolUse"]) {
          const groups = spec[evt];
          if (!Array.isArray(groups) || groups.length === 0) {
            errors.push(`hooks.json (${hookName}): missing non-empty '${evt}' hook definition`);
            continue;
          }
          for (const group of groups) {
            if (!isPlainObject(group) || typeof group.matcher !== "string" || !group.matcher.trim()) {
              errors.push(`hooks.json (${hookName}.${evt}): each matcher group must have a non-empty 'matcher' string`);
              continue;
            }
            if (!Array.isArray(group.hooks) || group.hooks.length === 0) {
              errors.push(`hooks.json (${hookName}.${evt}): each matcher group must have a non-empty 'hooks' array`);
              continue;
            }
            for (const h of group.hooks) {
              validateHookEntryCommand(errors, `hooks.json (${hookName}.${evt})`, h, root);
            }
          }
        }
        for (const evt of ["Stop", "SessionStart", "PreInvocation", "PostInvocation"]) {
          const required = evt === "Stop";
          if (!required && spec[evt] === undefined) continue;
          const entries = spec[evt];
          if (!Array.isArray(entries) || entries.length === 0) {
            errors.push(`hooks.json (${hookName}): missing non-empty '${evt}' hook definition`);
            continue;
          }
          for (const h of entries) {
            validateHookEntryCommand(errors, `hooks.json (${hookName}.${evt})`, h, root);
          }
        }
      }
    }
  } catch (exc) {
    errors.push(`hooks.json: invalid JSON (${exc.message})`);
  }

  // 5. Validate config/rules/*.md size cap and YAML frontmatter
  if (configRuleFiles.length === 0) {
    errors.push("No rule files found under config/rules/*.md");
  }
  let totalRuleBytes = 0;
  for (const rel of configRuleFiles) {
    const raw = readBuf(rel);
    totalRuleBytes += raw.length;
    if (raw.length >= RULE_BYTE_CAP) {
      errors.push(`${rel}: ${raw.length} bytes exceeds ${RULE_BYTE_CAP}-byte cap`);
    }
    const text = raw.toString("utf8");
    const m = text.match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) {
      errors.push(`${rel}: missing YAML frontmatter`);
      continue;
    }
    const fm = m[1];
    for (const key of ["trigger", "description"]) {
      if (!new RegExp(`^${key}:[ \\t]*(?!$|#|""[ \\t]*$|''[ \\t]*$)\\S+`, "m").test(fm)) {
        errors.push(`${rel}: frontmatter missing '${key}'`);
      }
    }
  }

  // 6. Validate config/skills/*/SKILL.md frontmatter and directory-name match
  if (configSkillFiles.length === 0) {
    errors.push("No skill files found under config/skills/*/SKILL.md");
  }
  for (const rel of configSkillFiles) {
    const text = readText(rel);
    const m = text.match(/^---\n([\s\S]*?)\n---\n/);
    if (!m) {
      errors.push(`${rel}: missing YAML frontmatter`);
      continue;
    }
    const fm = m[1];
    for (const key of ["name", "description"]) {
      if (!new RegExp(`^${key}:[ \\t]*(?!$|#|""[ \\t]*$|''[ \\t]*$)\\S+`, "m").test(fm)) {
        errors.push(`${rel}: frontmatter missing '${key}'`);
      }
    }
    const nameLineMatch = fm.match(/^name:[ \t]*(.*)$/m);
    const nameMatch = fm.match(/^name:[ \t]*(\S+)[ \t]*$/m);
    const dirName = path.posix.basename(path.posix.dirname(rel));
    if (nameLineMatch && nameLineMatch[1].trim() && !nameMatch) {
      errors.push(`${rel}: frontmatter name '${nameLineMatch[1].trim()}' contains unexpected extra tokens`);
    } else if (nameMatch && nameMatch[1] !== dirName) {
      errors.push(`${rel}: frontmatter name '${nameMatch[1]}' != directory '${dirName}'`);
    }
  }

  // 7. Verify plugin rules/ and skills/ match config/ byte-for-byte
  const actualPluginRules = pluginRuleFiles.map((p) => path.posix.basename(p)).sort();
  const expectedCoreRules = [...CORE_RULES].sort();
  if (JSON.stringify(actualPluginRules) !== JSON.stringify(expectedCoreRules)) {
    errors.push(`rules/: expected core rules ${JSON.stringify(expectedCoreRules)}, got ${JSON.stringify(actualPluginRules)}`);
  }
  for (const name of CORE_RULES) {
    const pA = `rules/${name}`;
    const pB = `config/rules/${name}`;
    if (!hasFile(pB)) {
      errors.push(`Missing required core rule in config/: ${pB}`);
    } else if (hasFile(pA) && Buffer.compare(readBuf(pA), readBuf(pB)) !== 0) {
      errors.push(`${pA} drifted from ${pB}`);
    }
  }

  const actualPluginSkills = pluginSkillFiles
    .map((p) => path.posix.basename(path.posix.dirname(p)))
    .sort();
  const expectedCoreSkills = [...CORE_SKILLS].sort();
  if (JSON.stringify(actualPluginSkills) !== JSON.stringify(expectedCoreSkills)) {
    errors.push(`skills/: expected core skills ${JSON.stringify(expectedCoreSkills)}, got ${JSON.stringify(actualPluginSkills)}`);
  }
  for (const name of CORE_SKILLS) {
    const pA = `skills/${name}/SKILL.md`;
    const pB = `config/skills/${name}/SKILL.md`;
    if (!hasFile(pB)) {
      errors.push(`Missing required core skill in config/: ${pB}`);
    } else if (hasFile(pA) && Buffer.compare(readBuf(pA), readBuf(pB)) !== 0) {
      errors.push(`${pA} drifted from ${pB}`);
    }
  }

  const pluginSupportRels = [...pluginSkillSupportFiles].sort();
  const configSupportRels = configSkillSupportFiles.map((p) => p.replace(/^config\//, "")).sort();
  if (JSON.stringify(pluginSupportRels) !== JSON.stringify(configSupportRels)) {
    errors.push(
      `skills/ support files mismatch config/skills/: ${JSON.stringify(pluginSupportRels)} vs ${JSON.stringify(configSupportRels)}`,
    );
  }
  for (const rel of pluginSupportRels) {
    const pB = `config/${rel}`;
    if (hasFile(rel) && hasFile(pB) && Buffer.compare(readBuf(rel), readBuf(pB)) !== 0) {
      errors.push(`${rel} drifted from ${pB}`);
    }
  }

  // 8. Verify installer file manifests (PLUGIN_FILES/$PluginFiles and ALL_LOOSE_FILES/$AllLooseFiles)
  const expectedPluginManifest = [
    "plugin.json",
    "hooks.json",
    ...listFilesRel(root, "assets", { recursive: true, errors }),
    ...pluginRuleFiles,
    ...pluginSkillFiles,
    ...pluginSkillSupportFiles,
    ...hookFiles,
  ].sort();

  const expectedLooseManifest = [...configRuleFiles, ...configSkillFiles, ...configSkillSupportFiles]
    .map((p) => p.replace(/^config\//, ""))
    .sort();

  if (hasFile("install.sh")) {
    const shText = readText("install.sh");
    const shPlugin = parseQuotedArray(shText, /^[ \t]*PLUGIN_FILES=\(/gm, false, errors, "install.sh PLUGIN_FILES");
    const shLoose = parseQuotedArray(shText, /^[ \t]*ALL_LOOSE_FILES=\(/gm, false, errors, "install.sh ALL_LOOSE_FILES");
    compareManifestList(errors, "install.sh PLUGIN_FILES", shPlugin, expectedPluginManifest);
    compareManifestList(errors, "install.sh ALL_LOOSE_FILES", shLoose, expectedLooseManifest);
  }
  if (hasFile("install.ps1")) {
    const ps1Text = readText("install.ps1");
    const ps1Plugin = parseQuotedArray(ps1Text, /^[ \t]*\$PluginFiles[ \t]*=[ \t]*@\(/gm, true, errors, "install.ps1 $PluginFiles");
    const ps1Loose = parseQuotedArray(ps1Text, /^[ \t]*\$AllLooseFiles[ \t]*=[ \t]*@\(/gm, true, errors, "install.ps1 $AllLooseFiles");
    compareManifestList(errors, "install.ps1 $PluginFiles", ps1Plugin, expectedPluginManifest);
    compareManifestList(errors, "install.ps1 $AllLooseFiles", ps1Loose, expectedLooseManifest);
  }

  // 9. Validate cross-client adapter hook templates
  for (const adapterPath of ["adapters/claude-code/settings.hooks.json", "adapters/codex/hooks.json"]) {
    try {
      const adata = JSON.parse(readText(adapterPath));
      const ahooks = isPlainObject(adata) ? adata.hooks : null;
      if (!isPlainObject(ahooks) || Object.keys(ahooks).length === 0) {
        errors.push(`${adapterPath}: missing non-empty 'hooks' object`);
      } else {
        for (const evt of ["PreToolUse", "PostToolUse", "Stop"]) {
          const groups = ahooks[evt];
          if (!Array.isArray(groups) || groups.length === 0) {
            errors.push(`${adapterPath}: missing '${evt}' hook definition`);
            continue;
          }
          for (const group of groups) {
            if (!isPlainObject(group) || !Array.isArray(group.hooks) || group.hooks.length === 0) {
              errors.push(`${adapterPath} (${evt}): each group must have a non-empty 'hooks' array`);
              continue;
            }
            if (evt !== "Stop" && (typeof group.matcher !== "string" || !group.matcher.trim())) {
              errors.push(`${adapterPath} (${evt}): each matcher group must have a non-empty 'matcher' string`);
              continue;
            }
            for (const h of group.hooks) {
              if (!isPlainObject(h) || h.type !== "command") {
                errors.push(`${adapterPath} (${evt}): hook entry must have type 'command'`);
                continue;
              }
              const cmd = typeof h.command === "string" ? h.command.trim() : "";
              const m = cmd.match(/^node\s+<NOGRAVITY_DIR>\/([^\s;|&`]+)$/);
              if (!m) {
                errors.push(`${adapterPath} (${evt}): expected 'node <NOGRAVITY_DIR>/...' command, got '${cmd}'`);
              } else if (!hasFile(m[1])) {
                errors.push(`${adapterPath} (${evt}): missing script ${m[1]}`);
              }
            }
          }
        }
      }
    } catch (exc) {
      errors.push(`${adapterPath}: invalid JSON (${exc.message})`);
    }
  }

  // 10. Verify adapters/AGENTS.core.md matches frontmatter-stripped core rules exactly
  if (CORE_RULES.every((n) => hasFile(`rules/${n}`)) && hasFile("adapters/AGENTS.core.md")) {
    const coreBodies = CORE_RULES.map((name) =>
      readText(`rules/${name}`)
        .replace(/^---\n[\s\S]*?\n---\n+/, "")
        .trim(),
    );
    const expectedAgentsCore =
      "<!-- Generated from rules/{handover,skills-policy,verification}.md — edit those source rules instead. -->\n\n" +
      coreBodies.join("\n\n---\n\n") +
      "\n";
    const actualAgentsCore = readText("adapters/AGENTS.core.md");
    if (actualAgentsCore !== expectedAgentsCore) {
      errors.push("adapters/AGENTS.core.md drifted from rules/{handover,skills-policy,verification}.md");
    }
  }

  // 11. Verify ANTIGRAVITY-INIT-SETUP.md Section 6 matches config/ both ways
  const embedded = new Map();
  if (hasFile("ANTIGRAVITY-INIT-SETUP.md")) {
    const docText = readText("ANTIGRAVITY-INIT-SETUP.md");
    const blockRe =
      /^### 6\.\d+ `~\/\.gemini\/config\/([^`]+)`[^\n]*\n\n````markdown\n([\s\S]*?)\n````/gm;
    let bm;
    while ((bm = blockRe.exec(docText)) !== null) {
      const rel = bm[1];
      const body = bm[2].replace(/\n+$/, "");
      if (embedded.has(rel)) {
        errors.push(`ANTIGRAVITY-INIT-SETUP.md: duplicate Section 6 block for '${rel}'`);
      }
      embedded.set(rel, body);
    }

    const expectedSet = new Set(expectedLooseManifest);
    for (const rel of expectedLooseManifest) {
      if (!embedded.has(rel)) {
        errors.push(`ANTIGRAVITY-INIT-SETUP.md: missing Section 6 block for config/${rel}`);
      }
    }
    for (const rel of [...embedded.keys()].sort()) {
      if (!expectedSet.has(rel)) {
        errors.push(`ANTIGRAVITY-INIT-SETUP.md: Section 6 block '${rel}' has no matching file under config/`);
      }
    }
    for (const rel of expectedLooseManifest) {
      if (!embedded.has(rel)) continue;
      const srcBody = readText(`config/${rel}`).replace(/\n+$/, "");
      if (embedded.get(rel) !== srcBody) {
        errors.push(`ANTIGRAVITY-INIT-SETUP.md: Section 6 block '${rel}' drifted from config/${rel}`);
      }
    }
  }

  const summary =
    `Checked ${configRuleFiles.length} config rules (${totalRuleBytes} bytes total), ` +
    `${actualPluginRules.length} plugin rules, ${configSkillFiles.length} skills, ` +
    `plugin.json + hooks.json, ${expectedPluginManifest.length} plugin/${expectedLooseManifest.length} loose installer entries, ` +
    `2 adapter hook configs + AGENTS.core.md, and ${embedded.size} monolith blocks.`;

  return { ok: errors.length === 0, errors, summary };
}

function sameRealPath(a, b) {
  try {
    return fs.realpathSync(a) === fs.realpathSync(b);
  } catch {
    return path.resolve(a) === path.resolve(b);
  }
}

function parseArgs(argv) {
  let rootDir;
  let tag;
  if (process.env.IS_TAG_PUSH === "true") {
    const envTag = (process.env.TAG || "").trim();
    if (!envTag) {
      throw new Error("IS_TAG_PUSH=true requires a non-empty TAG environment variable");
    }
    tag = envTag;
  }
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root") {
      if (i + 1 >= argv.length || !argv[i + 1].trim() || argv[i + 1].startsWith("-")) {
        throw new Error("--root requires a non-empty directory path");
      }
      rootDir = argv[++i];
    } else if (arg === "--tag") {
      if (i + 1 >= argv.length || !argv[i + 1].trim() || argv[i + 1].startsWith("-")) {
        throw new Error("--tag requires a non-empty value");
      }
      tag = argv[++i];
    } else if (arg === "-h" || arg === "--help") {
      console.log("Usage: node scripts/validate.mjs [--root DIR] [--tag vX.Y.Z]");
      process.exit(0);
    } else {
      throw new Error(`Unknown option: ${arg}`);
    }
  }
  return { rootDir, tag };
}

if (process.argv[1] && sameRealPath(process.argv[1], fileURLToPath(import.meta.url))) {
  let opts;
  try {
    opts = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(2);
  }
  const { ok, errors, summary } = validateRepo(opts);
  console.log(summary);
  if (!ok) {
    const prefix = process.env.GITHUB_ACTIONS === "true" ? "::error::" : "ERROR: ";
    for (const err of errors) {
      console.error(`${prefix}${err}`);
    }
    process.exit(1);
  }
}
