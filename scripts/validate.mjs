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
export const RELEASE_TAG_RE = /^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(-[0-9A-Za-z.-]+)?$/;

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

export const CORE_RULES = ["handover.md", "skills-policy.md", "verification.md"];
export const CORE_SKILLS = ["graduate-gotchas", "init-agent-setup", "no-comments", "review-now"];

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
    return fs.statSync(absPath).isFile();
  } catch {
    return false;
  }
}

function listFilesRel(rootDir, subDir, { ext = null, recursive = false } = {}) {
  const start = path.join(rootDir, subDir);
  if (!fs.existsSync(start)) return [];
  const results = [];
  function walk(absDir) {
    for (const entry of fs.readdirSync(absDir, { withFileTypes: true })) {
      const full = path.join(absDir, entry.name);
      if (entry.isDirectory()) {
        if (recursive) walk(full);
      } else if (entry.isFile()) {
        if (!ext || entry.name.endsWith(ext)) {
          results.push(toPosix(path.relative(rootDir, full)));
        }
      }
    }
  }
  walk(start);
  return results.sort();
}

function listSkillFilesRel(rootDir, subDir) {
  const base = path.join(rootDir, subDir);
  if (!fs.existsSync(base)) return [];
  const results = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skillPath = path.join(base, entry.name, "SKILL.md");
    if (isFileAbs(skillPath)) {
      results.push(toPosix(path.relative(rootDir, skillPath)));
    }
  }
  return results.sort();
}

function parseQuotedArray(text, regex, normalizeSlashes) {
  const m = text.match(regex);
  if (!m) return null;
  const items = [];
  for (const rawLine of m[1].split("\n")) {
    const line = rawLine.replace(/#.*$/, "");
    let q;
    const re = /"([^"]+)"/g;
    while ((q = re.exec(line)) !== null) {
      items.push(normalizeSlashes ? q[1].replace(/\\/g, "/") : q[1]);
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
  const cmd = isPlainObject(h) && typeof h.command === "string" ? h.command : "";
  const m = cmd.match(/^node\s+(\S+)/);
  if (!m) {
    errors.push(`${context}: expected 'node <script>' command, got '${cmd}'`);
    return;
  }
  if (!isFileAbs(path.join(rootDir, m[1]))) {
    errors.push(`${context}: missing script ${m[1]}`);
  }
}

export function validateRepo({ rootDir, tag = "" } = {}) {
  const root = path.resolve(
    rootDir || path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  );
  const errors = [];
  const readBuf = (rel) => fs.readFileSync(path.join(root, rel));
  const readText = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
  const hasFile = (rel) => isFileAbs(path.join(root, rel));

  // 1. LF line endings on all expected/tracked text files
  const workflowFiles = [
    ...listFilesRel(root, ".github/workflows", { ext: ".yml" }),
    ...listFilesRel(root, ".github/workflows", { ext: ".yaml" }),
  ].sort();
  const scriptFiles = listFilesRel(root, "scripts", { ext: ".mjs" });
  const hookFiles = listFilesRel(root, "hooks", { ext: ".mjs" });
  const testFiles = listFilesRel(root, "tests", { ext: ".mjs" });
  const pluginRuleFiles = listFilesRel(root, "rules", { ext: ".md" });
  const pluginSkillFiles = listSkillFilesRel(root, "skills");
  const configRuleFiles = listFilesRel(root, "config/rules", { ext: ".md" });
  const configSkillFiles = listSkillFilesRel(root, "config/skills");

  if (workflowFiles.length === 0) {
    errors.push("No workflow files found under .github/workflows/*.yml");
  }
  if (scriptFiles.length === 0) {
    errors.push("No script files found under scripts/*.mjs");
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
      ...configRuleFiles,
      ...configSkillFiles,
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
      if (plugin.logo !== undefined) {
        if (typeof plugin.logo !== "string" || !hasFile(plugin.logo)) {
          errors.push(`plugin.json: logo path not found: ${plugin.logo}`);
        }
      }
      if (tag) {
        if (!RELEASE_TAG_RE.test(tag)) {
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

  // 4. Validate hooks.json and referenced scripts (fail on missing events or malformed commands)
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
        for (const evt of ["PreToolUse", "PostToolUse"]) {
          const groups = spec[evt];
          if (!Array.isArray(groups) || groups.length === 0) {
            errors.push(`hooks.json (${hookName}): missing non-empty '${evt}' hook definition`);
            continue;
          }
          for (const group of groups) {
            if (!isPlainObject(group) || !Array.isArray(group.hooks) || group.hooks.length === 0) {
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
          if (!Array.isArray(entries) || (required && entries.length === 0)) {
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
      if (!new RegExp(`^${key}:\\s*\\S+`, "m").test(fm)) {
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
      if (!new RegExp(`^${key}:\\s*\\S+`, "m").test(fm)) {
        errors.push(`${rel}: frontmatter missing '${key}'`);
      }
    }
    const nameMatch = fm.match(/^name:\s*(\S+)/m);
    const dirName = path.posix.basename(path.posix.dirname(rel));
    if (nameMatch && nameMatch[1] !== dirName) {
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
    if (hasFile(`rules/${name}`) && hasFile(`config/rules/${name}`)) {
      if (Buffer.compare(readBuf(`rules/${name}`), readBuf(`config/rules/${name}`)) !== 0) {
        errors.push(`rules/${name} drifted from config/rules/${name}`);
      }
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
    if (hasFile(pA) && hasFile(pB)) {
      if (Buffer.compare(readBuf(pA), readBuf(pB)) !== 0) {
        errors.push(`${pA} drifted from ${pB}`);
      }
    }
  }

  // 8. Verify installer file manifests (PLUGIN_FILES/$PluginFiles and ALL_LOOSE_FILES/$AllLooseFiles)
  const expectedPluginManifest = [
    "plugin.json",
    "hooks.json",
    ...listFilesRel(root, "assets", { recursive: true }),
    ...pluginRuleFiles,
    ...pluginSkillFiles,
    ...hookFiles,
  ].sort();

  const expectedLooseManifest = [...configRuleFiles, ...configSkillFiles]
    .map((p) => p.replace(/^config\//, ""))
    .sort();

  if (hasFile("install.sh")) {
    const shText = readText("install.sh");
    const shPlugin = parseQuotedArray(shText, /^\s*PLUGIN_FILES=\(([\s\S]*?)\)/m, false);
    const shLoose = parseQuotedArray(shText, /^\s*ALL_LOOSE_FILES=\(([\s\S]*?)\)/m, false);
    compareManifestList(errors, "install.sh PLUGIN_FILES", shPlugin, expectedPluginManifest);
    compareManifestList(errors, "install.sh ALL_LOOSE_FILES", shLoose, expectedLooseManifest);
  }
  if (hasFile("install.ps1")) {
    const ps1Text = readText("install.ps1");
    const ps1Plugin = parseQuotedArray(ps1Text, /^\s*\$PluginFiles\s*=\s*@\(([\s\S]*?)\)/m, true);
    const ps1Loose = parseQuotedArray(ps1Text, /^\s*\$AllLooseFiles\s*=\s*@\(([\s\S]*?)\)/m, true);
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
            for (const h of group.hooks) {
              const cmd = isPlainObject(h) && typeof h.command === "string" ? h.command : "";
              const m = cmd.match(/^node\s+<NOGRAVITY_DIR>\/(\S+)/);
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
  let rootDir = "";
  let tag = process.env.IS_TAG_PUSH === "true" ? process.env.TAG || "" : "";
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--root") {
      if (i + 1 >= argv.length) throw new Error("--root requires a directory path");
      rootDir = argv[++i];
    } else if (arg === "--tag") {
      if (i + 1 >= argv.length) throw new Error("--tag requires a value");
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
