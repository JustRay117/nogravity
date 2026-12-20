<#
.SYNOPSIS
Non-destructive installer for nogravity on Windows (PowerShell 5.1 and 7+).

.DESCRIPTION
Installs nogravity into %USERPROFILE%\.gemini\config without overwriting
existing files by default. Supports both native Antigravity plugin mode
(-Plugin) and classic loose-file install (default, 1.x compatible).
#>
[CmdletBinding()]
param(
  [switch]$Plugin,
  [switch]$WithGraphify,
  [switch]$WithGitCommands,
  [switch]$All,
  [switch]$Symlink,
  [switch]$Uninstall,
  [switch]$DryRun,
  [switch]$Force,
  [string]$Target = (Join-Path $env:USERPROFILE ".gemini\config"),
  [switch]$Help
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Show-Usage {
  @"
Usage: .\install.ps1 [OPTIONS]

Installs nogravity into %USERPROFILE%\.gemini\config without overwriting
existing files by default.

Options:
  -Plugin           Install/uninstall as a native Antigravity plugin
                    (%USERPROFILE%\.gemini\config\plugins\nogravity) with hooks.json
  -WithGraphify     Also install loose rules\graphify.md (global fallback)
  -WithGitCommands  Also install loose rules\git-commands.md (RO .git/ sandboxes)
  -All              Install both optional loose rules
  -Symlink          Symlink files/plugin to this checkout (requires Developer Mode or Admin)
  -Uninstall        Remove nogravity files/symlinks installed from this checkout
  -DryRun           Show what would be done without modifying anything
  -Force            Overwrite existing files on install, or remove modified files on uninstall
  -Target DIR       Install/uninstall in DIR instead of %USERPROFILE%\.gemini\config
  -Help             Show this help message
"@
}

if ($Help) {
  Show-Usage
  exit 0
}

if ($All) {
  $WithGraphify = $true
  $WithGitCommands = $true
}

$ScriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path

function Test-FilesEqual {
  param([string]$PathA, [string]$PathB)
  if (-not (Test-Path -LiteralPath $PathA -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath $PathB -PathType Leaf)) { return $false }
  $hashA = (Get-FileHash -LiteralPath $PathA -Algorithm SHA256).Hash
  $hashB = (Get-FileHash -LiteralPath $PathB -Algorithm SHA256).Hash
  return ($hashA -eq $hashB)
}

function Test-IsReparsePoint {
  param([string]$Path)
  if (-not (Test-Path -LiteralPath $Path)) { return $false }
  $item = Get-Item -LiteralPath $Path -Force
  return (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
}

function Get-LinkTargetNormalized {
  param([string]$Path)
  $item = Get-Item -LiteralPath $Path -Force
  $t = $item.Target
  if ($t -is [array]) { $t = $t[0] }
  if ([string]::IsNullOrEmpty($t)) { return "" }
  return [System.IO.Path]::GetFullPath($t).TrimEnd("\", "/")
}

function Remove-DirectorySymlinkSafe {
  param([string]$DirPath)
  # On Windows PowerShell 5.1, Delete() removes only the symlink/junction itself
  # without recursing into the target directory.
  [System.IO.Directory]::Delete($DirPath)
}

function Remove-EmptyDirIfPresent {
  param([string]$DirPath)
  if (Test-Path -LiteralPath $DirPath -PathType Container) {
    $children = @(Get-ChildItem -LiteralPath $DirPath -Force)
    if ($children.Count -eq 0) {
      Remove-Item -LiteralPath $DirPath -Force
    }
  }
}

$PluginFiles = @(
  "plugin.json",
  "hooks.json",
  "assets\logo.svg",
  "rules\handover.md",
  "rules\skills-policy.md",
  "rules\verification.md",
  "skills\init-agent-setup\SKILL.md",
  "skills\graduate-gotchas\SKILL.md",
  "hooks\lib.mjs",
  "hooks\pre-tool.mjs",
  "hooks\post-tool.mjs",
  "hooks\stop-verify.mjs"
)

if ($Plugin -and $Uninstall) {
  $PluginDst = Join-Path $Target "plugins\nogravity"
  $removed = 0
  $skipped = 0
  $absent = 0

  if (-not (Test-Path -LiteralPath $PluginDst)) {
    $absent = 1
  } elseif (Test-IsReparsePoint $PluginDst) {
    $normSrc = [System.IO.Path]::GetFullPath($ScriptDir).TrimEnd("\", "/")
    $normDstTarget = Get-LinkTargetNormalized $PluginDst
    if (($normDstTarget -ieq $normSrc) -or $Force) {
      if ($DryRun) {
        Write-Host "DRY-RUN  REMOVE $PluginDst"
      } else {
        Remove-DirectorySymlinkSafe $PluginDst
        Write-Host "REMOVE   $PluginDst"
      }
      $removed = 1
    } else {
      Write-Host "SKIP     plugins\nogravity (symlink points elsewhere; use -Force to remove)"
      $skipped = 1
    }
  } else {
    foreach ($rel in $PluginFiles) {
      $src = Join-Path $ScriptDir $rel
      $dst = Join-Path $PluginDst $rel
      if (-not (Test-Path -LiteralPath $dst)) {
        $absent++
        continue
      }
      $safeToRemove = $false
      if (Test-IsReparsePoint $dst) {
        $normSrc = [System.IO.Path]::GetFullPath($src).TrimEnd("\", "/")
        if ((Get-LinkTargetNormalized $dst) -ieq $normSrc) { $safeToRemove = $true }
      } elseif (Test-FilesEqual $src $dst) {
        $safeToRemove = $true
      }
      if ((-not $safeToRemove) -and (-not $Force)) {
        Write-Host "SKIP     plugins\nogravity\$rel (modified; use -Force to remove)"
        $skipped++
        continue
      }
      if ($DryRun) {
        Write-Host "DRY-RUN  REMOVE $dst"
      } else {
        Remove-Item -LiteralPath $dst -Force
        Write-Host "REMOVE   $dst"
      }
      $removed++
    }
    if (-not $DryRun) {
      foreach ($sub in @("skills\init-agent-setup", "skills\graduate-gotchas", "skills", "rules", "hooks", "assets", "")) {
        $d = if ($sub -eq "") { $PluginDst } else { Join-Path $PluginDst $sub }
        Remove-EmptyDirIfPresent $d
      }
    }
  }

  Write-Host ""
  $mode = if ($DryRun) { "plugin uninstall, dry-run" } else { "plugin uninstall" }
  Write-Host "Done ($mode): $removed removed, $skipped skipped, $absent not present."
  if ($skipped -gt 0) {
    Write-Host "Review skipped files before re-running with -Force."
  }
  exit 0
}

if ($Uninstall) {
  $AllFiles = @(
    "rules\handover.md",
    "rules\skills-policy.md",
    "rules\verification.md",
    "rules\graphify.md",
    "rules\git-commands.md",
    "skills\init-agent-setup\SKILL.md",
    "skills\graduate-gotchas\SKILL.md"
  )
  $removed = 0
  $skipped = 0
  $absent = 0

  foreach ($rel in $AllFiles) {
    $src = Join-Path (Join-Path $ScriptDir "config") $rel
    $dst = Join-Path $Target $rel

    if (-not (Test-Path -LiteralPath $dst)) {
      $absent++
      continue
    }

    $safeToRemove = $false
    if (Test-IsReparsePoint $dst) {
      $normSrc = [System.IO.Path]::GetFullPath($src).TrimEnd("\", "/")
      if ((Get-LinkTargetNormalized $dst) -ieq $normSrc) { $safeToRemove = $true }
    } elseif (Test-FilesEqual $src $dst) {
      $safeToRemove = $true
    }

    if ((-not $safeToRemove) -and (-not $Force)) {
      Write-Host "SKIP     $rel (modified or not installed from this checkout; use -Force to remove)"
      $skipped++
      continue
    }

    if ($DryRun) {
      Write-Host "DRY-RUN  REMOVE $dst"
    } else {
      Remove-Item -LiteralPath $dst -Force
      Write-Host "REMOVE   $dst"
    }
    $removed++
  }

  if (-not $DryRun) {
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\init-agent-setup")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\graduate-gotchas")
    $verFile = Join-Path $Target ".nogravity-version"
    if (($skipped -eq 0) -and (Test-Path -LiteralPath $verFile -PathType Leaf)) {
      Remove-Item -LiteralPath $verFile -Force
      Write-Host "REMOVE   $verFile"
    }
  }

  Write-Host ""
  $mode = if ($DryRun) { "uninstall, dry-run" } else { "uninstall" }
  Write-Host "Done ($mode): $removed removed, $skipped skipped, $absent not present."
  if ($skipped -gt 0) {
    Write-Host "Review skipped files before re-running with -Force."
  }
  exit 0
}

$Files = @()
if (-not $Plugin) {
  $Files += @(
    "rules\handover.md",
    "rules\skills-policy.md",
    "rules\verification.md",
    "skills\init-agent-setup\SKILL.md",
    "skills\graduate-gotchas\SKILL.md"
  )
}
if ($WithGraphify) { $Files += "rules\graphify.md" }
if ($WithGitCommands) { $Files += "rules\git-commands.md" }

$installed = 0
$unchanged = 0
$skipped = 0
$overwritten = 0

function Install-SingleFile {
  param([string]$SrcPath, [string]$DstPath, [string]$Label)
  if (-not (Test-Path -LiteralPath $SrcPath -PathType Leaf)) {
    throw "Missing source file: $SrcPath"
  }

  $exists = Test-Path -LiteralPath $DstPath
  $action = ""

  if ($exists) {
    $normSrc = [System.IO.Path]::GetFullPath($SrcPath).TrimEnd("\", "/")
    if ($Symlink -and (Test-IsReparsePoint $DstPath) -and ((Get-LinkTargetNormalized $DstPath) -ieq $normSrc)) {
      Write-Host "OK       $Label (already linked)"
      $script:unchanged++
      return
    }
    if ((-not $Symlink) -and (-not (Test-IsReparsePoint $DstPath)) -and (Test-FilesEqual $SrcPath $DstPath)) {
      Write-Host "OK       $Label (already up to date)"
      $script:unchanged++
      return
    }
    if (-not $Force) {
      Write-Host "SKIP     $Label (exists and differs; re-run with -Force to replace)"
      $script:skipped++
      return
    }
    $action = "REPLACE"
    $script:overwritten++
  } else {
    $action = if ($Symlink) { "LINK" } else { "COPY" }
    $script:installed++
  }

  if ($DryRun) {
    Write-Host "DRY-RUN  $action $Label -> $DstPath"
    return
  }

  $parent = Split-Path -Parent $DstPath
  if (-not (Test-Path -LiteralPath $parent)) {
    New-Item -ItemType Directory -Path $parent -Force | Out-Null
  }
  if ($exists) {
    Remove-Item -LiteralPath $DstPath -Force
  }
  if ($Symlink) {
    try {
      New-Item -ItemType SymbolicLink -Path $DstPath -Target $SrcPath -Force | Out-Null
    } catch {
      throw "Failed to create symlink ($DstPath). Enable Windows Developer Mode, run as Administrator, or omit -Symlink to copy files. Original error: $($_.Exception.Message)"
    }
  } else {
    Copy-Item -LiteralPath $SrcPath -Destination $DstPath -Force
  }
  Write-Host "$action  $Label -> $DstPath"
}

if ($Plugin) {
  $PluginDst = Join-Path $Target "plugins\nogravity"
  if ($Symlink) {
    $normSrc = [System.IO.Path]::GetFullPath($ScriptDir).TrimEnd("\", "/")
    if ((Test-Path -LiteralPath $PluginDst) -and (Test-IsReparsePoint $PluginDst) -and ((Get-LinkTargetNormalized $PluginDst) -ieq $normSrc)) {
      Write-Host "OK       plugins\nogravity (already linked)"
      $unchanged++
    } elseif (Test-Path -LiteralPath $PluginDst) {
      if (-not $Force) {
        Write-Host "SKIP     plugins\nogravity (exists and differs; re-run with -Force to replace)"
        $skipped++
      } else {
        if ($DryRun) {
          Write-Host "DRY-RUN  REPLACE plugins\nogravity -> $PluginDst"
        } else {
          if (Test-IsReparsePoint $PluginDst) {
            Remove-DirectorySymlinkSafe $PluginDst
          } else {
            Remove-Item -LiteralPath $PluginDst -Recurse -Force
          }
          $parent = Split-Path -Parent $PluginDst
          if (-not (Test-Path -LiteralPath $parent)) {
            New-Item -ItemType Directory -Path $parent -Force | Out-Null
          }
          try {
            New-Item -ItemType SymbolicLink -Path $PluginDst -Target $ScriptDir -Force | Out-Null
          } catch {
            throw "Failed to create plugin symlink ($PluginDst). Enable Windows Developer Mode, run as Administrator, or omit -Symlink to copy files. Original error: $($_.Exception.Message)"
          }
          Write-Host "REPLACE  plugins\nogravity -> $PluginDst"
        }
        $overwritten++
      }
    } else {
      if ($DryRun) {
        Write-Host "DRY-RUN  LINK plugins\nogravity -> $PluginDst"
      } else {
        $parent = Split-Path -Parent $PluginDst
        if (-not (Test-Path -LiteralPath $parent)) {
          New-Item -ItemType Directory -Path $parent -Force | Out-Null
        }
        try {
          New-Item -ItemType SymbolicLink -Path $PluginDst -Target $ScriptDir -Force | Out-Null
        } catch {
          throw "Failed to create plugin symlink ($PluginDst). Enable Windows Developer Mode, run as Administrator, or omit -Symlink to copy files. Original error: $($_.Exception.Message)"
        }
        Write-Host "LINK     plugins\nogravity -> $PluginDst"
      }
      $installed++
    }
  } else {
    foreach ($rel in $PluginFiles) {
      $src = Join-Path $ScriptDir $rel
      $dst = Join-Path $PluginDst $rel
      Install-SingleFile -SrcPath $src -DstPath $dst -Label "plugins\nogravity\$rel"
    }
  }
}

foreach ($rel in $Files) {
  $src = Join-Path (Join-Path $ScriptDir "config") $rel
  $dst = Join-Path $Target $rel
  Install-SingleFile -SrcPath $src -DstPath $dst -Label $rel
}

$Version = "unknown"
$gitCmd = Get-Command git -ErrorAction SilentlyContinue
if ($gitCmd) {
  try {
    $isRepo = (& git -C $ScriptDir rev-parse --is-inside-work-tree 2>$null)
    if ($LASTEXITCODE -eq 0 -and $isRepo -eq "true") {
      $desc = (& git -C $ScriptDir describe --tags --always --dirty 2>$null)
      if ($LASTEXITCODE -eq 0 -and -not [string]::IsNullOrWhiteSpace($desc)) {
        $Version = $desc.Trim()
      }
    }
  } catch {
    # Fallback below
  }
}
if ($Version -eq "unknown") {
  $baseName = Split-Path -Leaf $ScriptDir
  if ($baseName -like "nogravity-*") {
    $Version = $baseName.Substring("nogravity-".Length)
  }
}

if (-not $DryRun) {
  if (-not (Test-Path -LiteralPath $Target)) {
    New-Item -ItemType Directory -Path $Target -Force | Out-Null
  }
  $verFile = Join-Path $Target ".nogravity-version"
  [System.IO.File]::WriteAllText($verFile, "$Version`n", (New-Object System.Text.UTF8Encoding($false)))
}

Write-Host ""
$modeParts = @()
if ($Plugin) { $modeParts += "plugin" }
if ($Symlink) { $modeParts += "symlink" } else { $modeParts += "copy" }
if ($DryRun) { $modeParts += "dry-run" }
$mode = $modeParts -join ", "
Write-Host "Done ($mode, version: $Version): $installed new, $overwritten replaced, $unchanged unchanged, $skipped skipped."
if ($skipped -gt 0) {
  Write-Host "Review skipped files before re-running with -Force."
}
if ($Plugin) {
  $hasDup = $false
  foreach ($loose in @("rules\handover.md", "rules\skills-policy.md", "rules\verification.md", "skills\init-agent-setup\SKILL.md", "skills\graduate-gotchas\SKILL.md")) {
    if (Test-Path -LiteralPath (Join-Path $Target $loose)) {
      $hasDup = $true
      break
    }
  }
  if ($hasDup) {
    Write-Host "Note: loose core files also exist under $Target. Run '.\install.ps1 -Uninstall' to avoid loading core rules twice."
  }
}
