import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { validateRepo } from "../scripts/validate.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

test("scripts/validate.mjs: live repository passes validation and matching --tag", () => {
  const plugin = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "plugin.json"), "utf8"));
  const res = validateRepo({ rootDir: REPO_ROOT, tag: `v${plugin.version}` });
  assert.equal(res.ok, true, res.errors.join("\n"));

  // CLI subprocess smoke check
  const out = execFileSync(process.execPath, [path.join(REPO_ROOT, "scripts", "validate.mjs")], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    timeout: 5000,
  });
  assert.match(out, /Checked \d+ config rules/);
});

test("scripts/validate.mjs: rejects SemVer +build tags and plugin.json version mismatches", () => {
  const plusBuild = validateRepo({ rootDir: REPO_ROOT, tag: "v1.3.1+1" });
  assert.equal(plusBuild.ok, false);
  assert.ok(plusBuild.errors.some((e) => /\+build|Invalid SemVer tag/.test(e)));

  const plusHyphen = validateRepo({ rootDir: REPO_ROOT, tag: "v1.3.1+build-1" });
  assert.equal(plusHyphen.ok, false);
  assert.ok(plusHyphen.errors.some((e) => /Invalid SemVer tag/.test(e)));

  const mismatch = validateRepo({ rootDir: REPO_ROOT, tag: "v9.9.9" });
  assert.equal(mismatch.ok, false);
  assert.ok(mismatch.errors.some((e) => /does not match tag 'v9\.9\.9'/.test(e)));
});

test("scripts/validate.mjs: catches malformed or empty hooks.json definitions", () => {
  const badPayloads = [
    ["empty_command", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "" }] }], PostToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/post-tool.mjs" }] }], Stop: [{ type: "command", command: "node hooks/stop-verify.mjs" }] } }],
    ["typo_nod", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "nod hooks/pre-tool.mjs" }] }], PostToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/post-tool.mjs" }] }], Stop: [{ type: "command", command: "node hooks/stop-verify.mjs" }] } }],
    ["missing_node_prefix", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/pre-tool.mjs" }] }], PostToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/post-tool.mjs" }] }], Stop: [{ type: "command", command: "hooks/stop-verify.mjs" }] } }],
    ["empty_events", { nogravity: {} }],
    ["empty_hooks_array", { nogravity: { PreToolUse: [{ matcher: "run_command", hooks: [] }], PostToolUse: [{ matcher: "run_command", hooks: [{ type: "command", command: "node hooks/post-tool.mjs" }] }], Stop: [{ type: "command", command: "node hooks/stop-verify.mjs" }] } }],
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
});

test("scripts/validate.mjs: catches PLUGIN_FILES/$PluginFiles and ALL_LOOSE_FILES/$AllLooseFiles drift", () => {
  const dir = stageRepoCopy();
  try {
    // Adding an unreferenced hook module must fail both install.sh and install.ps1 checks
    fs.writeFileSync(path.join(dir, "hooks", "extra.mjs"), "export const extra = 1;\n", "utf8");
    const res1 = validateRepo({ rootDir: dir });
    assert.equal(res1.ok, false);
    assert.ok(res1.errors.some((e) => e.includes("install.sh PLUGIN_FILES") && e.includes("hooks/extra.mjs")));
    assert.ok(res1.errors.some((e) => e.includes("install.ps1 $PluginFiles") && e.includes("hooks/extra.mjs")));
    fs.unlinkSync(path.join(dir, "hooks", "extra.mjs"));

    // Dropping an entry from install.ps1 $AllLooseFiles must fail
    const ps1Path = path.join(dir, "install.ps1");
    const ps1Orig = fs.readFileSync(ps1Path, "utf8");
    fs.writeFileSync(ps1Path, ps1Orig.replace('  "rules\\graphify.md",\n', ""), "utf8");
    const res2 = validateRepo({ rootDir: dir });
    assert.equal(res2.ok, false);
    assert.ok(res2.errors.some((e) => e.includes("install.ps1 $AllLooseFiles") && e.includes("rules/graphify.md")));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("scripts/validate.mjs: catches CRLF in workflow YAML / LICENSE, non-ASCII install.ps1, and bad plugin.json keys", () => {
  const dir = stageRepoCopy();
  try {
    // 1. CRLF in .github/workflows/release.yml and LICENSE
    for (const rel of [".github/workflows/release.yml", ".github/workflows/ci.yml", "LICENSE"]) {
      const abs = path.join(dir, rel);
      const orig = fs.readFileSync(abs);
      fs.writeFileSync(abs, Buffer.from(orig.toString("utf8").replace(/\n/g, "\r\n"), "utf8"));
      const res = validateRepo({ rootDir: dir });
      assert.equal(res.ok, false, `Expected CRLF failure for ${rel}`);
      assert.ok(res.errors.some((e) => e.includes(`${rel}: contains CRLF`)));
      fs.writeFileSync(abs, orig);
    }

    // 2. Non-ASCII in install.ps1
    const ps1Path = path.join(dir, "install.ps1");
    const ps1Orig = fs.readFileSync(ps1Path);
    fs.writeFileSync(ps1Path, `${ps1Orig.toString("utf8")}# \u2014 em-dash\n`, "utf8");
    const resAscii = validateRepo({ rootDir: dir });
    assert.equal(resAscii.ok, false);
    assert.ok(resAscii.errors.some((e) => e.includes("install.ps1: contains non-ASCII")));
    fs.writeFileSync(ps1Path, ps1Orig);

    // 3. Disallowed top-level key in plugin.json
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
