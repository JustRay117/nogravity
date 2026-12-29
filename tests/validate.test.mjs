import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateRepo } from "../scripts/validate.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const VALIDATE_SCRIPT = path.join(REPO_ROOT, "scripts", "validate.mjs");

function stageRepoCopy() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "nogravity-validate-"));
  for (const sub of [".github", "adapters", "assets", "config", "hooks", "rules", "scripts", "skills", "tests"]) {
    fs.cpSync(path.join(REPO_ROOT, sub), path.join(dir, sub), { recursive: true });
  }
  for (const file of [
    ".gitattributes",
    "ANTIGRAVITY-INIT-SETUP.md",
    "LICENSE",
    "README.md",
    "hooks.json",
    "install.ps1",
    "install.sh",
    "plugin.json",
  ]) {
    fs.cpSync(path.join(REPO_ROOT, file), path.join(dir, file));
  }
  return dir;
}

function runValidateCli(args, extraEnv = {}) {
  const env = { ...process.env };
  delete env.IS_TAG_PUSH;
  delete env.TAG;
  delete env.GITHUB_ACTIONS;
  Object.assign(env, extraEnv);
  return spawnSync(process.execPath, [VALIDATE_SCRIPT, ...args], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 10000,
    env,
  });
}

test("scripts/validate.mjs: live repository passes validation and matching --tag", () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8"));
  const res = validateRepo({ rootDir: REPO_ROOT, tag: `v${plugin.version}` });
  assert.equal(res.ok, true, res.errors.join("\n"));

  const out = execFileSync(process.execPath, [VALIDATE_SCRIPT], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 5000,
  });
  assert.match(out, /Checked \d+ config rules/);
});

test("scripts/validate.mjs: CLI args, env fallback, help, and error formatting (happy & sad)", () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8"));
  const help = runValidateCli(["--help"]);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /Usage: node scripts\/validate\.mjs/);

  const dir = stageRepoCopy();
  try {
    const okRootTag = runValidateCli(["--root", dir, "--tag", `v${plugin.version}`]);
    assert.equal(okRootTag.status, 0, okRootTag.stderr);

    const okEnvTag = runValidateCli(["--root", dir], { IS_TAG_PUSH: "true", TAG: `v${plugin.version}` });
    assert.equal(okEnvTag.status, 0, okEnvTag.stderr);

    for (const badArgs of [
      ["--unknown"],
      ["--root"],
      ["--root", ""],
      ["--root", "   "],
      ["--root", "--tag"],
      ["--tag"],
      ["--tag", ""],
      ["--tag", "   "],
      ["--tag", "--root", dir],
    ]) {
      const bad = runValidateCli(badArgs);
      assert.equal(bad.status, 2, `Expected exit 2 for ${JSON.stringify(badArgs)}, got ${bad.status}`);
      assert.match(bad.stderr, /^ERROR: /);
    }

    const emptyEnvTag = runValidateCli(["--root", dir], { IS_TAG_PUSH: "true", TAG: "" });
    assert.equal(emptyEnvTag.status, 2);
    assert.match(emptyEnvTag.stderr, /IS_TAG_PUSH=true requires a non-empty TAG/);

    const failLocal = runValidateCli(["--root", dir, "--tag", "v9.9.9"]);
    assert.equal(failLocal.status, 1);
    assert.match(failLocal.stderr, /^ERROR: /m);

    const failGha = runValidateCli(["--root", dir, "--tag", "v9.9.9"], { GITHUB_ACTIONS: "true" });
    assert.equal(failGha.status, 1);
    assert.match(failGha.stderr, /^::error::/m);

    // Direct API rejects empty rootDir and explicit empty tag
    const emptyRootApi = validateRepo({ rootDir: "" });
    assert.equal(emptyRootApi.ok, false);
    const emptyTagApi = validateRepo({ rootDir: dir, tag: "" });
    assert.equal(emptyTagApi.ok, false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: rejects SemVer +build/malformed prerelease tags, bad plugin.version, and version mismatches", () => {
  const dir = stageRepoCopy();
  try {
    for (const badTag of ["v1.3.1+1", "v1.3.1+build-1", "v1.0.0-..", "v1.0.0-.rc1", "v1.0.0-rc1.", "v1.0.0-01"]) {
      const res = validateRepo({ rootDir: dir, tag: badTag });
      assert.equal(res.ok, false, `Expected invalid tag failure for ${badTag}`);
      assert.ok(res.errors.some((e) => /Invalid SemVer tag/.test(e)));
    }

    const mismatch = validateRepo({ rootDir: dir, tag: "v9.9.9" });
    assert.equal(mismatch.ok, false);
    assert.ok(mismatch.errors.some((e) => /does not match tag 'v9\.9\.9'/.test(e)));

    // Valid prerelease version + matching tag passes
    const pjPath = path.join(dir, "plugin.json");
    const pj = JSON.parse(fs.readFileSync(pjPath, "utf8"));
    pj.version = "1.6.0-rc.1";
    fs.writeFileSync(pjPath, `${JSON.stringify(pj, null, 2)}\n`, "utf8");
    const preOk = validateRepo({ rootDir: dir, tag: "v1.6.0-rc.1" });
    assert.equal(preOk.ok, true, preOk.errors.join("\n"));

    // Invalid plugin.version fails even WITHOUT --tag
    pj.version = "1.6.0+build";
    fs.writeFileSync(pjPath, `${JSON.stringify(pj, null, 2)}\n`, "utf8");
    const badVer = validateRepo({ rootDir: dir });
    assert.equal(badVer.ok, false);
    assert.ok(badVer.errors.some((e) => /invalid or missing SemVer 'version'/.test(e)));

    // Missing name, non-object JSON, path-traversal logo, invalid JSON
    pj.version = "1.6.0";
    pj.name = "   ";
    pj.logo = "../../../../etc/passwd";
    fs.writeFileSync(pjPath, `${JSON.stringify(pj, null, 2)}\n`, "utf8");
    const badMeta = validateRepo({ rootDir: dir });
    assert.equal(badMeta.ok, false);
    assert.ok(badMeta.errors.some((e) => e.includes("missing 'name'")));
    assert.ok(badMeta.errors.some((e) => e.includes("logo path not found")));

    fs.writeFileSync(pjPath, "[]\n", "utf8");
    assert.equal(validateRepo({ rootDir: dir }).ok, false);

    fs.writeFileSync(pjPath, "{not-json\n", "utf8");
    const badJson = validateRepo({ rootDir: dir });
    assert.equal(badJson.ok, false);
    assert.ok(badJson.errors.some((e) => e.includes("plugin.json: invalid JSON")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: catches malformed, path-traversal, unknown-event, and matcherless hooks.json & adapters", () => {
  const basePre = [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/pre-tool.mjs" }] }];
  const basePost = [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/post-tool.mjs" }] }];
  const baseStop = [{ type: "command", command: "node hooks/stop-verify.mjs" }];

  const badPayloads = [
    ["empty_command", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "" }] }], PostToolUse: basePost, Stop: baseStop } }],
    ["typo_nod", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "nod hooks/pre-tool.mjs" }] }], PostToolUse: basePost, Stop: baseStop } }],
    ["missing_node_prefix", { nogravity: { PreToolUse: basePre, PostToolUse: basePost, Stop: [{ type: "command", command: "hooks/stop-verify.mjs" }] } }],
    ["empty_events", { nogravity: {} }],
    ["empty_hooks_array", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [] }], PostToolUse: basePost, Stop: baseStop } }],
    ["missing_matcher", { nogravity: { PreToolUse: [{ hooks: [{ type: "command", command: "node hooks/pre-tool.mjs" }] }], PostToolUse: basePost, Stop: baseStop } }],
    ["missing_type", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ command: "node hooks/pre-tool.mjs" }] }], PostToolUse: basePost, Stop: baseStop } }],
    ["chained_command", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/pre-tool.mjs && id" }] }], PostToolUse: basePost, Stop: baseStop } }],
    ["path_traversal", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node ../../../../etc/passwd" }] }], PostToolUse: basePost, Stop: baseStop } }],
    ["unknown_event", { nogravity: { PreToolUse: basePre, PostToolUse: basePost, Stop: baseStop, SessionStrat: baseStop } }],
    ["empty_optional_event", { nogravity: { PreToolUse: basePre, PostToolUse: basePost, Stop: baseStop, SessionStart: [] } }],
  ];

  for (const [label, payload] of badPayloads) {
    const dir = stageRepoCopy();
    try {
      fs.writeFileSync(path.join(dir, "hooks.json"), `${JSON.stringify(payload, null, 2)}\n`, "utf8");
      const res = validateRepo({ rootDir: dir });
      assert.equal(res.ok, false, `Expected failure for malformed hooks.json case: ${label}`);
      assert.ok(res.errors.some((e) => e.startsWith("hooks.json")), `${label}: ${res.errors.join("; ")}`);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  }

  // Adapter negative checks: path traversal, missing matcher, missing type, invalid JSON
  const dir = stageRepoCopy();
  try {
    const adapterFile = path.join(dir, "adapters", "claude-code", "settings.hooks.json");
    const orig = fs.readFileSync(adapterFile, "utf8");
    const parsed = JSON.parse(orig);
    parsed.hooks.PreToolUse[0].hooks[0].command = "node <NOGRAVITY_DIR>/../../../../etc/passwd";
    fs.writeFileSync(adapterFile, `${JSON.stringify(parsed, null, 2)}\n`, "utf8");
    let res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("adapters/claude-code/settings.hooks.json") && e.includes("missing script")));

    const noMatcher = JSON.parse(orig);
    delete noMatcher.hooks.PostToolUse[0].matcher;
    fs.writeFileSync(adapterFile, `${JSON.stringify(noMatcher, null, 2)}\n`, "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("non-empty 'matcher'")));

    fs.writeFileSync(adapterFile, "{bad-json\n", "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("invalid JSON")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: catches frontmatter newline bleed, rule byte cap boundary, and skill name mismatch", () => {
  const dir = stageRepoCopy();
  try {
    const ruleFile = path.join(dir, "config", "rules", "graphify.md");
    const origRule = fs.readFileSync(ruleFile, "utf8");

    // Newline bleed: empty trigger value followed by description must FAIL
    fs.writeFileSync(ruleFile, "---\ntrigger:\ndescription: valid\n---\n\n# Body\n", "utf8");
    let res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("config/rules/graphify.md: frontmatter missing 'trigger'")));

    // Exact byte cap: 23999 passes (syncing Section 6 isn't needed for cap check — inspect error list directly)
    const header = "---\ntrigger: always_on\ndescription: cap test\n---\n\n";
    const pad23999 = header + "a".repeat(23999 - Buffer.byteLength(header));
    fs.writeFileSync(ruleFile, pad23999, "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.errors.some((e) => e.includes("exceeds 24000-byte cap")), false);

    // 24000 bytes fails cap
    fs.writeFileSync(ruleFile, `${pad23999}a`, "utf8");
    res = validateRepo({ rootDir: dir });
    assert.ok(res.errors.some((e) => e.includes("config/rules/graphify.md: 24000 bytes exceeds 24000-byte cap")));
    fs.writeFileSync(ruleFile, origRule, "utf8");

    // Skill frontmatter: newline bleed & trailing junk tokens
    const skillFile = path.join(dir, "config", "skills", "review-now", "SKILL.md");
    const origSkill = fs.readFileSync(skillFile, "utf8");
    fs.writeFileSync(skillFile, "---\nname:\nreview-now\ndescription: x\n---\n\nBody\n", "utf8");
    res = validateRepo({ rootDir: dir });
    assert.ok(res.errors.some((e) => e.includes("config/skills/review-now/SKILL.md: frontmatter missing 'name'")));

    fs.writeFileSync(skillFile, "---\nname: review-now extra-junk\ndescription: x\n---\n\nBody\n", "utf8");
    res = validateRepo({ rootDir: dir });
    assert.ok(res.errors.some((e) => e.includes("unexpected extra tokens")));

    fs.writeFileSync(skillFile, "---\nname: wrong-name\ndescription: x\n---\n\nBody\n", "utf8");
    res = validateRepo({ rootDir: dir });
    assert.ok(res.errors.some((e) => e.includes("!= directory 'review-now'")));
    fs.writeFileSync(skillFile, origSkill, "utf8");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: catches 4-way sync drift, missing config/ core files, AGENTS.core.md drift, and monolith Section 6 drift", () => {
  const dir = stageRepoCopy();
  try {
    // 1. Byte drift between rules/ and config/rules/
    const rPath = path.join(dir, "rules", "handover.md");
    const origR = fs.readFileSync(rPath, "utf8");
    fs.writeFileSync(rPath, `${origR}\n<!-- drift -->\n`, "utf8");
    let res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("rules/handover.md drifted from config/rules/handover.md")));
    assert.ok(res.errors.some((e) => e.includes("adapters/AGENTS.core.md drifted")));
    fs.writeFileSync(rPath, origR, "utf8");

    // 2. Deleting a core rule from config/ MUST error in Section 7 even if ALL_LOOSE_FILES/monolith were edited
    const cfgHandover = path.join(dir, "config", "rules", "handover.md");
    const origCfgHandover = fs.readFileSync(cfgHandover, "utf8");
    fs.unlinkSync(cfgHandover);
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("Missing required core rule in config/: config/rules/handover.md")));
    fs.writeFileSync(cfgHandover, origCfgHandover, "utf8");

    // 3. Skill support file drift between skills/ and config/skills/
    const refPath = path.join(dir, "skills", "release-versioning", "references", "VERSIONING.md");
    const origRef = fs.readFileSync(refPath, "utf8");
    fs.writeFileSync(refPath, `${origRef}\n<!-- ref drift -->\n`, "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(
      res.errors.some((e) =>
        e.includes(
          "skills/release-versioning/references/VERSIONING.md drifted from config/skills/release-versioning/references/VERSIONING.md",
        ),
      ),
    );
    fs.writeFileSync(refPath, origRef, "utf8");

    // 4. Monolith Section 6 drift & duplicate block
    const docPath = path.join(dir, "ANTIGRAVITY-INIT-SETUP.md");
    const origDoc = fs.readFileSync(docPath, "utf8");
    const dupBlock = `${origDoc}\n### 6.99 \`~/.gemini/config/rules/graphify.md\`\n\n\`\`\`\`markdown\ndup\n\`\`\`\`\n`;
    fs.writeFileSync(docPath, dupBlock, "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("duplicate Section 6 block for 'rules/graphify.md'")));
    fs.writeFileSync(docPath, origDoc, "utf8");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: catches installer manifest parser edge cases, symlinks, and empty tests/hooks dirs", () => {
  const dir = stageRepoCopy();
  try {
    // Adding an unreferenced hook module fails both install.sh and install.ps1 checks
    fs.writeFileSync(path.join(dir, "hooks", "extra.mjs"), "export const extra = 1;\n", "utf8");
    let res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("install.sh PLUGIN_FILES") && e.includes("hooks/extra.mjs")));
    assert.ok(res.errors.some((e) => e.includes("install.ps1 $PluginFiles") && e.includes("hooks/extra.mjs")));
    fs.unlinkSync(path.join(dir, "hooks", "extra.mjs"));

    // Comment containing ')' inside PLUGIN_FILES must NOT truncate array parsing
    const shPath = path.join(dir, "install.sh");
    const shOrig = fs.readFileSync(shPath, "utf8");
    fs.writeFileSync(shPath, shOrig.replace('"plugin.json"\n', '"plugin.json" # (manifest)\n'), "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, true, res.errors.join("\n"));

    // Duplicate PLUGIN_FILES declaration fails
    fs.writeFileSync(shPath, `${shOrig}\nPLUGIN_FILES=("plugin.json")\n`, "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("install.sh PLUGIN_FILES: duplicate declaration")));
    fs.writeFileSync(shPath, shOrig, "utf8");

    // Dropping an entry from install.ps1 $AllLooseFiles fails
    const ps1Path = path.join(dir, "install.ps1");
    const ps1Orig = fs.readFileSync(ps1Path, "utf8");
    fs.writeFileSync(ps1Path, ps1Orig.replace('  "rules\\graphify.md",\n', ""), "utf8");
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("install.ps1 $AllLooseFiles") && e.includes("rules/graphify.md")));
    fs.writeFileSync(ps1Path, ps1Orig, "utf8");

    // Skill directory missing SKILL.md fails
    fs.mkdirSync(path.join(dir, "skills", "broken-skill"));
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("skills/broken-skill: missing SKILL.md")));
    fs.rmSync(path.join(dir, "skills", "broken-skill"), { recursive: true, force: true });

    // Symlink inside repo fails (Windows no-symlink invariant)
    if (process.platform !== "win32") {
      const linkPath = path.join(dir, "scripts", "link.mjs");
      fs.symlinkSync(path.join(dir, "scripts", "validate.mjs"), linkPath);
      res = validateRepo({ rootDir: dir });
      assert.equal(res.ok, false);
      assert.ok(res.errors.some((e) => e.includes("scripts/link.mjs: symlinks are disallowed")));
      fs.unlinkSync(linkPath);
    }

    // Empty tests/ directory fails
    for (const f of fs.readdirSync(path.join(dir, "tests"))) {
      fs.unlinkSync(path.join(dir, "tests", f));
    }
    res = validateRepo({ rootDir: dir });
    assert.equal(res.ok, false);
    assert.ok(res.errors.some((e) => e.includes("No test files found under tests/*.mjs")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: catches CRLF in workflow YAML / LICENSE, non-ASCII install.ps1, and bad plugin.json keys", () => {
  const dir = stageRepoCopy();
  try {
    for (const rel of [".github/workflows/release.yml", ".github/workflows/ci.yml", "LICENSE"]) {
      const abs = path.join(dir, rel);
      const orig = fs.readFileSync(abs);
      fs.writeFileSync(abs, Buffer.from(orig.toString("utf8").replace(/\n/g, "\r\n"), "utf8"));
      const res = validateRepo({ rootDir: dir });
      assert.equal(res.ok, false, `Expected CRLF failure for ${rel}`);
      assert.ok(res.errors.some((e) => e.includes(`${rel}: contains CRLF`)));
      fs.writeFileSync(abs, orig);
    }

    const ps1Path = path.join(dir, "install.ps1");
    const ps1Orig = fs.readFileSync(ps1Path);
    fs.writeFileSync(ps1Path, `${ps1Orig.toString("utf8")}# \u2014 em-dash\n`, "utf8");
    const resAscii = validateRepo({ rootDir: dir });
    assert.equal(resAscii.ok, false);
    assert.ok(resAscii.errors.some((e) => e.includes("install.ps1: contains non-ASCII")));
    fs.writeFileSync(ps1Path, ps1Orig);

    const pjPath = path.join(dir, "plugin.json");
    const pj = JSON.parse(fs.readFileSync(pjPath, "utf8"));
    pj.license = "MIT";
    fs.writeFileSync(pjPath, `${JSON.stringify(pj, null, 2)}\n`, "utf8");
    const resPj = validateRepo({ rootDir: dir });
    assert.equal(resPj.ok, false);
    assert.ok(resPj.errors.some((e) => e.includes("unknown top-level keys") && e.includes("license")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
