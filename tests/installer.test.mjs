import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const IS_POSIX = process.platform !== "win32";

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

function stageCheckout(destDir) {
  fs.mkdirSync(destDir, { recursive: true });
  for (const dir of ["assets", "config", "hooks", "rules", "skills"]) {
    fs.cpSync(path.join(REPO_ROOT, dir), path.join(destDir, dir), { recursive: true });
  }
  for (const file of ["plugin.json", "hooks.json", "install.sh", "install.ps1"]) {
    fs.cpSync(path.join(REPO_ROOT, file), path.join(destDir, file));
  }
  if (IS_POSIX) {
    fs.chmodSync(path.join(destDir, "install.sh"), 0o755);
  }
}

function runInstaller(scriptPath, args, cwd, extraEnv = null) {
  const env = extraEnv ? { ...process.env, ...extraEnv } : { ...process.env };
  if (extraEnv && Object.prototype.hasOwnProperty.call(extraEnv, "HOME") && extraEnv.HOME === undefined) {
    delete env.HOME;
  }
  const res = spawnSync("bash", [scriptPath, ...args], {
    cwd: cwd || path.dirname(scriptPath),
    encoding: "utf8",
    timeout: 15000,
    env,
  });
  return {
    status: res.status,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

test("install.sh: --plugin symlink-to-copy transition never mutates linked checkout", { skip: !IS_POSIX }, () => {
  const root = makeTempDir("nogravity-inst-sym2copy-");
  const checkoutA = path.join(root, "checkout-a");
  const checkoutB = path.join(root, "checkout-b");
  const target = path.join(root, "target");

  try {
    stageCheckout(checkoutA);
    stageCheckout(checkoutB);

    const handoverA = path.join(checkoutA, "rules", "handover.md");
    const handoverB = path.join(checkoutB, "rules", "handover.md");
    const origA = fs.readFileSync(handoverA, "utf8");
    const mutatedB = `${origA}\n<!-- CHECKOUT_B_MARKER -->\n`;
    fs.writeFileSync(handoverB, mutatedB, "utf8");

    // 1. Install checkout A via --plugin --symlink
    const linkRes = runInstaller(path.join(checkoutA, "install.sh"), ["--plugin", "--symlink", "--target", target]);
    assert.equal(linkRes.status, 0, linkRes.stderr);
    const pluginDst = path.join(target, "plugins", "nogravity");
    assert.equal(fs.lstatSync(pluginDst).isSymbolicLink(), true);

    // 2. Running copy mode (--plugin) without --force skips cleanly and keeps symlink intact
    const copyNoForce = runInstaller(path.join(checkoutA, "install.sh"), ["--plugin", "--target", target]);
    assert.equal(copyNoForce.status, 0, copyNoForce.stderr);
    assert.match(copyNoForce.stdout, /SKIP\s+plugins\/nogravity/);
    assert.doesNotMatch(copyNoForce.stdout, /already up to date/);
    assert.equal(fs.lstatSync(pluginDst).isSymbolicLink(), true);

    // 3. Running copy mode (--plugin --force --dry-run) from B does not touch A or unlink yet
    const dryRunRes = runInstaller(path.join(checkoutB, "install.sh"), [
      "--plugin",
      "--force",
      "--dry-run",
      "--target",
      target,
    ]);
    assert.equal(dryRunRes.status, 0, dryRunRes.stderr);
    assert.match(dryRunRes.stdout, /DRY-RUN\s+UNLINK/);
    assert.match(dryRunRes.stdout, /DRY-RUN\s+COPY plugins\/nogravity\/rules\/handover\.md/);
    assert.equal(fs.lstatSync(pluginDst).isSymbolicLink(), true);
    assert.equal(fs.readFileSync(handoverA, "utf8"), origA);

    // 4. Running copy mode (--plugin --force) from B unlinks symlink, copies B's files, and never mutates A
    const copyForceB = runInstaller(path.join(checkoutB, "install.sh"), ["--plugin", "--force", "--target", target]);
    assert.equal(copyForceB.status, 0, copyForceB.stderr);
    assert.match(copyForceB.stdout, /UNLINK\s+/);
    assert.equal(fs.lstatSync(pluginDst).isSymbolicLink(), false, "plugins/nogravity must now be a real directory");
    assert.equal(fs.lstatSync(pluginDst).isDirectory(), true);
    assert.equal(fs.readFileSync(path.join(pluginDst, "rules", "handover.md"), "utf8"), mutatedB);
    assert.equal(fs.readFileSync(handoverA, "utf8"), origA, "Checkout A must not be corrupted through symlink");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("install.sh: --plugin --uninstall removes .nogravity-version and optional loose rules cleanly", { skip: !IS_POSIX }, () => {
  const root = makeTempDir("nogravity-inst-uninst-");
  const checkout = path.join(root, "checkout");
  const targetA = path.join(root, "target-plain");
  const targetB = path.join(root, "target-opt");

  try {
    stageCheckout(checkout);
    const script = path.join(checkout, "install.sh");

    assert.equal(runInstaller(script, ["--plugin", "--target", targetA]).status, 0);
    assert.equal(fs.existsSync(path.join(targetA, ".nogravity-version")), true);

    const dryA = runInstaller(script, ["--plugin", "--uninstall", "--dry-run", "--target", targetA]);
    assert.equal(dryA.status, 0);
    assert.match(dryA.stdout, /DRY-RUN\s+REMOVE .*\.nogravity-version/);

    const uninstA = runInstaller(script, ["--plugin", "--uninstall", "--target", targetA]);
    assert.equal(uninstA.status, 0, uninstA.stderr);
    assert.equal(fs.existsSync(path.join(targetA, "plugins", "nogravity")), false);
    assert.equal(fs.existsSync(path.join(targetA, ".nogravity-version")), false);

    assert.equal(runInstaller(script, ["--plugin", "--with-git-commands", "--target", targetB]).status, 0);
    assert.equal(fs.existsSync(path.join(targetB, "rules", "git-commands.md")), true);

    const partialUninst = runInstaller(script, ["--plugin", "--uninstall", "--target", targetB]);
    assert.equal(partialUninst.status, 0, partialUninst.stderr);
    assert.equal(fs.existsSync(path.join(targetB, "plugins", "nogravity")), false);
    assert.equal(fs.existsSync(path.join(targetB, "rules", "git-commands.md")), true);
    assert.equal(fs.existsSync(path.join(targetB, ".nogravity-version")), true);
    assert.match(partialUninst.stdout, /optional loose rule\(s\) remain/i);

    assert.equal(runInstaller(script, ["--plugin", "--with-git-commands", "--target", targetB]).status, 0);
    const fullUninst = runInstaller(script, ["--plugin", "--with-git-commands", "--uninstall", "--target", targetB]);
    assert.equal(fullUninst.status, 0, fullUninst.stderr);
    assert.equal(fs.existsSync(path.join(targetB, "plugins", "nogravity")), false);
    assert.equal(fs.existsSync(path.join(targetB, "rules", "git-commands.md")), false);
    assert.equal(fs.existsSync(path.join(targetB, ".nogravity-version")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("install.sh: symlinked checkout path matches canonical pwd -P on update and uninstall", { skip: !IS_POSIX }, () => {
  const root = makeTempDir("nogravity-inst-pwdp-");
  const realCheckout = path.join(root, "real-checkout");
  const linkCheckout = path.join(root, "link-checkout");
  const target = path.join(root, "target");

  try {
    stageCheckout(realCheckout);
    fs.symlinkSync(realCheckout, linkCheckout);

    const installReal = runInstaller(path.join(realCheckout, "install.sh"), [
      "--plugin",
      "--symlink",
      "--target",
      target,
    ]);
    assert.equal(installReal.status, 0, installReal.stderr);

    const recheckViaLink = runInstaller(path.join(linkCheckout, "install.sh"), [
      "--plugin",
      "--symlink",
      "--target",
      target,
    ]);
    assert.equal(recheckViaLink.status, 0, recheckViaLink.stderr);
    assert.match(recheckViaLink.stdout, /OK\s+plugins\/nogravity \(already linked\)/);

    const uninstallViaLink = runInstaller(path.join(linkCheckout, "install.sh"), [
      "--plugin",
      "--uninstall",
      "--target",
      target,
    ]);
    assert.equal(uninstallViaLink.status, 0, uninstallViaLink.stderr);
    assert.match(uninstallViaLink.stdout, /REMOVE\s+/);
    assert.equal(fs.existsSync(path.join(target, "plugins", "nogravity")), false);
    assert.equal(fs.existsSync(path.join(target, ".nogravity-version")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("install.sh: classic loose lifecycle, symlink/dangling transitions, migration uninstall, and edge cases", { skip: !IS_POSIX }, () => {
  const root = makeTempDir("nogravity-inst-loose-");
  const checkout = path.join(root, "nogravity-9.9.9");
  const target = path.join(root, "my target [1]");

  try {
    stageCheckout(checkout);
    const script = path.join(checkout, "install.sh");

    // 1. Dry-run loose + --all creates nothing
    const dry = runInstaller(script, ["--all", "--dry-run", "--target", target]);
    assert.equal(dry.status, 0, dry.stderr);
    assert.equal(fs.existsSync(target), false);

    // 2. Full loose + --all install writes tarball version 9.9.9 and all 14 files
    const inst = runInstaller(script, ["--all", "--target", target]);
    assert.equal(inst.status, 0, inst.stderr);
    assert.equal(fs.readFileSync(path.join(target, ".nogravity-version"), "utf8").trim(), "9.9.9");
    assert.equal(fs.existsSync(path.join(target, "rules", "graphify.md")), true);
    assert.equal(fs.existsSync(path.join(target, "rules", "git-commands.md")), true);
    assert.equal(fs.existsSync(path.join(target, "skills", "review-now", "SKILL.md")), true);
    assert.equal(fs.existsSync(path.join(target, "skills", "dockerize", "SKILL.md")), true);
    assert.equal(fs.existsSync(path.join(target, "skills", "release-versioning", "SKILL.md")), true);
    assert.equal(fs.existsSync(path.join(target, "skills", "release-versioning", "references", "VERSIONING.md")), true);
    assert.equal(fs.existsSync(path.join(target, "skills", "github-workflow", "SKILL.md")), true);
    assert.equal(fs.existsSync(path.join(target, "skills", "github-workflow", "references", "WORKFLOW.md")), true);

    // 3. Idempotent re-run reports 0 new, 14 unchanged
    const rerun = runInstaller(script, ["--all", "--target", target]);
    assert.equal(rerun.status, 0, rerun.stderr);
    assert.match(rerun.stdout, /0 new, 0 replaced, 14 unchanged, 0 skipped/);

    // 4. All-skipped run from newer checkout must NOT clobber .nogravity-version
    const checkoutNew = path.join(root, "nogravity-10.0.0");
    stageCheckout(checkoutNew);
    for (const rel of [
      "config/rules/handover.md",
      "config/rules/skills-policy.md",
      "config/rules/verification.md",
      "config/rules/graphify.md",
      "config/rules/git-commands.md",
      "config/skills/init-agent-setup/SKILL.md",
      "config/skills/graduate-gotchas/SKILL.md",
      "config/skills/no-comments/SKILL.md",
      "config/skills/review-now/SKILL.md",
      "config/skills/dockerize/SKILL.md",
      "config/skills/release-versioning/SKILL.md",
      "config/skills/release-versioning/references/VERSIONING.md",
      "config/skills/github-workflow/SKILL.md",
      "config/skills/github-workflow/references/WORKFLOW.md",
    ]) {
      const f = path.join(checkoutNew, rel);
      fs.appendFileSync(f, "\n<!-- v10 -->\n", "utf8");
    }
    const skipAll = runInstaller(path.join(checkoutNew, "install.sh"), ["--all", "--target", target]);
    assert.equal(skipAll.status, 0, skipAll.stderr);
    assert.match(skipAll.stdout, /0 new, 0 replaced, 0 unchanged, 14 skipped/);
    assert.equal(
      fs.readFileSync(path.join(target, ".nogravity-version"), "utf8").trim(),
      "9.9.9",
      "All-skipped run must not overwrite .nogravity-version",
    );

    // 5. Migration to --plugin + loose --uninstall preserves optional loose rules alongside active plugin
    const plugInst = runInstaller(script, ["--plugin", "--target", target]);
    assert.equal(plugInst.status, 0, plugInst.stderr);
    assert.match(plugInst.stdout, /loose core files also exist/i);

    const migUninst = runInstaller(script, ["--uninstall", "--target", target]);
    assert.equal(migUninst.status, 0, migUninst.stderr);
    assert.equal(fs.existsSync(path.join(target, "rules", "handover.md")), false);
    assert.equal(fs.existsSync(path.join(target, "rules", "graphify.md")), true, "Optional rule must survive migration uninstall");
    assert.equal(fs.existsSync(path.join(target, "rules", "git-commands.md")), true, "Optional rule must survive migration uninstall");
    assert.equal(fs.existsSync(path.join(target, ".nogravity-version")), true);
    assert.match(migUninst.stdout, /preserved optional loose rule/i);

    // 6. Extra custom file inside plugins/nogravity/ makes dry-run agree with real run (keeps .nogravity-version)
    fs.writeFileSync(path.join(target, "plugins", "nogravity", "custom-note.txt"), "keep\n", "utf8");
    const dryExtra = runInstaller(script, ["--plugin", "--all", "--uninstall", "--dry-run", "--target", target]);
    assert.equal(dryExtra.status, 0, dryExtra.stderr);
    assert.doesNotMatch(dryExtra.stdout, /DRY-RUN\s+REMOVE .*\.nogravity-version/);

    // 7. Directory collision at file destination under --symlink --force does NOT nest symlink inside directory
    const targetDirCol = path.join(root, "target-dircol");
    const collidingDir = path.join(targetDirCol, "rules", "handover.md");
    fs.mkdirSync(collidingDir, { recursive: true });
    fs.writeFileSync(path.join(collidingDir, "nested.txt"), "x\n", "utf8");
    const symForce = runInstaller(script, ["--symlink", "--force", "--target", targetDirCol]);
    assert.equal(symForce.status, 0, symForce.stderr);
    assert.equal(fs.lstatSync(collidingDir).isSymbolicLink(), true, "Colliding real directory must be replaced by symlink");
    assert.equal(fs.existsSync(path.join(collidingDir, "handover.md")), false);

    // 8. Non-directory regular file at plugins/nogravity during --plugin --uninstall
    const targetFileCol = path.join(root, "target-filecol");
    fs.mkdirSync(path.join(targetFileCol, "plugins"), { recursive: true });
    const regPlug = path.join(targetFileCol, "plugins", "nogravity");
    fs.writeFileSync(regPlug, "not a dir\n", "utf8");
    fs.writeFileSync(path.join(targetFileCol, ".nogravity-version"), "1.0.0\n", "utf8");

    const fileUninstSkip = runInstaller(script, ["--plugin", "--uninstall", "--target", targetFileCol]);
    assert.equal(fileUninstSkip.status, 0, fileUninstSkip.stderr);
    assert.match(fileUninstSkip.stdout, /SKIP\s+plugins\/nogravity \(exists as non-directory/);
    assert.equal(fs.existsSync(regPlug), true);

    const fileUninstForce = runInstaller(script, ["--plugin", "--uninstall", "--force", "--target", targetFileCol]);
    assert.equal(fileUninstForce.status, 0, fileUninstForce.stderr);
    assert.equal(fs.existsSync(regPlug), false);
    assert.equal(fs.existsSync(path.join(targetFileCol, ".nogravity-version")), false);

    // 9. CDPATH set + unset HOME with --help and --target work cleanly; unset HOME without --target fails
    const helpNoHome = runInstaller(script, ["--help"], root, { HOME: undefined, CDPATH: `.:${root}` });
    assert.equal(helpNoHome.status, 0, helpNoHome.stderr);

    const noHomeFail = runInstaller(script, ["--dry-run"], root, { HOME: undefined });
    assert.notEqual(noHomeFail.status, 0);
    assert.match(noHomeFail.stderr, /HOME is unset/);

    const cdpathTarget = path.join(root, "cdpath-target");
    const cdpathOk = runInstaller(path.relative(root, script), ["--plugin", "--target", cdpathTarget], root, {
      CDPATH: `.:${root}`,
      HOME: undefined,
    });
    assert.equal(cdpathOk.status, 0, cdpathOk.stderr);
    assert.equal(fs.existsSync(path.join(cdpathTarget, "plugins", "nogravity", "plugin.json")), true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("install.sh: --target rejects flag-like, empty, whitespace-only values and unknown flags", { skip: !IS_POSIX }, () => {
  const workDir = makeTempDir("nogravity-inst-badtarget-");
  const script = path.join(REPO_ROOT, "install.sh");

  try {
    for (const badArgs of [
      ["--plugin", "--target", "--dry-run"],
      ["--uninstall", "--target", "--dry-run"],
      ["--target", "-x"],
      ["--target", ""],
      ["--target", "   "],
      ["--target"],
      ["--unknown-flag"],
    ]) {
      const res = runInstaller(script, badArgs, workDir);
      assert.notEqual(res.status, 0, `Expected non-zero exit for ${badArgs.join(" ")}`);
    }
    assert.deepEqual(fs.readdirSync(workDir), [], "Must not create flag-named or whitespace directories");
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});

test("install.sh & install.ps1: static regression invariants (Bash 3.2 empty arrays, 7-bit ASCII, LF, PS guards)", () => {
  // Bash 3.2 set -u safety: never expand bare "${FILES[@]}" or "${OPT_LOOSE[@]}"
  const shText = fs.readFileSync(path.join(REPO_ROOT, "install.sh"), "utf8");
  assert.match(shText, /^unset CDPATH$/m, "install.sh must unset CDPATH");
  assert.doesNotMatch(shText, /for rel in "\$\{FILES\[@\]\}"/, "install.sh must guard empty FILES expansion for Bash 3.2");
  assert.doesNotMatch(shText, /for rel in "\$\{OPT_LOOSE\[@\]\}"/, "install.sh must guard empty OPT_LOOSE expansion for Bash 3.2");

  const ps1Path = path.join(REPO_ROOT, "install.ps1");
  const raw = fs.readFileSync(ps1Path);
  const text = raw.toString("utf8");

  assert.equal(raw.includes(Buffer.from("\r\n")), false, "install.ps1 must use LF endings");
  assert.equal(raw.some((b) => b > 127), false, "install.ps1 must stay pure 7-bit ASCII for PS 5.1");

  // Disables implicit positional binding so mistyped 'install.ps1 uninstall' fails
  assert.match(text, /\[CmdletBinding\(PositionalBinding=\$false\)\]/);

  // Normalizes relative -Target against PowerShell's Get-Location
  assert.match(text, /GetUnresolvedProviderPathFromPSPath\(\$Target\)/);

  // Rejects flag-like -Target values
  assert.match(text, /\$Target\.StartsWith\("-"\)/);

  // Dangling-symlink detection via Get-Item -Force instead of Test-Path inside Test-IsReparsePoint
  assert.match(text, /function Get-ItemIfExists[\s\S]*?Get-Item -LiteralPath \$Path -Force -ErrorAction SilentlyContinue/);
  const reparseFn = text.match(/function Test-IsReparsePoint \{[\s\S]*?\n\}/)?.[0] || "";
  assert.ok(reparseFn.length > 0);
  assert.doesNotMatch(reparseFn, /Test-Path/, "Test-IsReparsePoint must not short-circuit on Test-Path");

  // Relative symlink target resolution + empty-array & \??\ prefix guards
  const normFn = text.match(/function Get-LinkTargetNormalized \{[\s\S]*?\n\}/)?.[0] || "";
  assert.match(normFn, /IsPathRooted/);
  assert.match(normFn, /Split-Path -Parent \$Path/);
  assert.match(normFn, /\$t\.Count -eq 0/);
  assert.match(normFn, /Strip-WinDevicePrefix/);

  // Bracket-safe directory creation & PS 5.1 reparse-safe recursive deletion
  assert.match(text, /\[System\.IO\.Directory\]::CreateDirectory/);
  assert.match(text, /function Remove-DirectoryRecursiveSafe/);

  // Copy mode guards against symlinked plugins\nogravity before looping $PluginFiles
  assert.match(text, /Test-IsReparsePoint \$PluginDst[\s\S]*?exists as symlink\/non-directory/);

  // Plugin uninstall handles optional loose rules and .nogravity-version cleanup
  const pluginUninst = text.match(/if \(\$Plugin -and \$Uninstall\) \{[\s\S]*?\n  exit 0\n\}/)?.[0] || "";
  assert.match(pluginUninst, /\$WithGraphify/);
  assert.match(pluginUninst, /\$WithGitCommands/);
  assert.match(pluginUninst, /\.nogravity-version/);
});

function runPsInstaller(scriptPath, args, cwd) {
  const shell = spawnSync("powershell.exe", ["-NoProfile", "-Command", "exit 0"], {
    encoding: "utf8",
    timeout: 5000,
  }).status === 0
    ? "powershell.exe"
    : "pwsh";
  const res = spawnSync(
    shell,
    ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", scriptPath, ...args],
    {
      cwd: cwd || path.dirname(scriptPath),
      encoding: "utf8",
      timeout: 30000,
    },
  );
  return {
    status: res.status,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

test("install.ps1: live Windows plugin install, dry-run, optional loose rules, bracket paths, and clean uninstall", { skip: IS_POSIX }, () => {
  const root = makeTempDir("nogravity-ps1-smoke-");
  const checkout = path.join(root, "nogravity-9.9.9");
  const targetA = path.join(root, "target [1]");
  const targetB = path.join(root, "target-loose");

  try {
    stageCheckout(checkout);
    const script = path.join(checkout, "install.ps1");

    const dryRes = runPsInstaller(script, ["-Plugin", "-DryRun", "-Target", targetA]);
    assert.equal(dryRes.status, 0, dryRes.stderr);
    assert.match(dryRes.stdout, /DRY-RUN\s+COPY plugins\\nogravity\\plugin\.json/);
    assert.equal(fs.existsSync(path.join(targetA, "plugins", "nogravity")), false);

    const instRes = runPsInstaller(script, ["-Plugin", "-WithGitCommands", "-Target", targetA]);
    assert.equal(instRes.status, 0, instRes.stderr);
    assert.equal(fs.existsSync(path.join(targetA, "plugins", "nogravity", "plugin.json")), true);
    assert.equal(fs.existsSync(path.join(targetA, "plugins", "nogravity", "hooks", "pre-tool.mjs")), true);
    assert.equal(fs.existsSync(path.join(targetA, "rules", "git-commands.md")), true);
    assert.equal(fs.readFileSync(path.join(targetA, ".nogravity-version"), "utf8").trim(), "9.9.9");

    const rerunRes = runPsInstaller(script, ["-Plugin", "-WithGitCommands", "-Target", targetA]);
    assert.equal(rerunRes.status, 0, rerunRes.stderr);
    assert.match(rerunRes.stdout, /OK\s+plugins\\nogravity\\plugin\.json \(already up to date\)/);

    const partUninst = runPsInstaller(script, ["-Plugin", "-Uninstall", "-Target", targetA]);
    assert.equal(partUninst.status, 0, partUninst.stderr);
    assert.equal(fs.existsSync(path.join(targetA, "plugins", "nogravity")), false);
    assert.equal(fs.existsSync(path.join(targetA, "rules", "git-commands.md")), true);
    assert.equal(fs.existsSync(path.join(targetA, ".nogravity-version")), true);
    assert.match(partUninst.stdout, /optional loose rule\(s\) remain/i);

    assert.equal(runPsInstaller(script, ["-Plugin", "-WithGitCommands", "-Target", targetA]).status, 0);
    const fullUninst = runPsInstaller(script, ["-Plugin", "-WithGitCommands", "-Uninstall", "-Target", targetA]);
    assert.equal(fullUninst.status, 0, fullUninst.stderr);
    assert.equal(fs.existsSync(path.join(targetA, "plugins", "nogravity")), false);
    assert.equal(fs.existsSync(path.join(targetA, "rules", "git-commands.md")), false);
    assert.equal(fs.existsSync(path.join(targetA, ".nogravity-version")), false);

    const looseInst = runPsInstaller(script, ["-Target", targetB]);
    assert.equal(looseInst.status, 0, looseInst.stderr);
    assert.equal(fs.existsSync(path.join(targetB, "rules", "handover.md")), true);
    assert.equal(fs.existsSync(path.join(targetB, "skills", "init-agent-setup", "SKILL.md")), true);
    const looseUninst = runPsInstaller(script, ["-Uninstall", "-Target", targetB]);
    assert.equal(looseUninst.status, 0, looseUninst.stderr);
    assert.equal(fs.existsSync(path.join(targetB, "rules", "handover.md")), false);
    assert.equal(fs.existsSync(path.join(targetB, ".nogravity-version")), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("install.ps1: live Windows -Target rejects flag-like, empty, and stray positional values", { skip: IS_POSIX }, () => {
  const workDir = makeTempDir("nogravity-ps1-badtarget-");
  const script = path.join(REPO_ROOT, "install.ps1");

  try {
    for (const badArgs of [
      ["-Plugin", "-Target", "--dry-run"],
      ["-Target", "-x"],
      ["-Target", ""],
      ["uninstall"],
    ]) {
      const res = runPsInstaller(script, badArgs, workDir);
      assert.notEqual(res.status, 0, `Expected non-zero exit for ${badArgs.join(" ")}`);
    }
    assert.deepEqual(fs.readdirSync(workDir), [], "Must not create flag-named or positional directories");
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
});
