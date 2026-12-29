<#
.SYNOPSIS
Non-destructive installer for nogravity on Windows (PowerShell 5.1 and 7+).

.DESCRIPTION
Installs nogravity into %USERPROFILE%\.gemini\config without overwriting
existing files by default. Supports both native Antigravity plugin mode
(-Plugin) and classic loose-file install (default, 1.x compatible).
#>
[CmdletBinding(PositionalBinding=$false)]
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

if ([string]::IsNullOrWhiteSpace($Target) -or $Target.StartsWith("-")) {
  throw "Error: -Target requires a directory path (cannot be empty or start with '-')"
}

# Resolve relative -Target against PowerShell's session location (Get-Location),
# not [Environment]::CurrentDirectory, so cmdlets and .NET file APIs agree.
$Target = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($Target).TrimEnd("\", "/")

if ($All) {
  $WithGraphify = $true
  $WithGitCommands = $true
}

function Get-ItemIfExists {
  param([string]$Path)
  # Uses Get-Item -Force instead of Test-Path so dangling symlinks are detected on PS 5.1.
  return Get-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue
}

function Test-EntryExists {
  param([string]$Path)
  return ($null -ne (Get-ItemIfExists $Path))
}

function Strip-WinDevicePrefix {
  param([string]$Path)
  if ($Path.StartsWith("\??\")) { return $Path.Substring(4) }
  if ($Path.StartsWith("\\?\")) { return $Path.Substring(4) }
  return $Path
}

function Get-LinkTargetNormalized {
  param([string]$Path)
  $item = Get-ItemIfExists $Path
  if ($null -eq $item) { return "" }
  $t = $item.Target
  if ($t -is [array]) {
    if ($t.Count -eq 0) { return "" }
    $t = $t[0]
  }
  if ([string]::IsNullOrEmpty($t)) { return "" }
  $t = Strip-WinDevicePrefix $t
  if (-not [System.IO.Path]::IsPathRooted($t)) {
    $parentDir = Split-Path -Parent $Path
    if ([string]::IsNullOrEmpty($parentDir)) { $parentDir = (Get-Location).ProviderPath }
    $t = Join-Path $parentDir $t
  }
  return [System.IO.Path]::GetFullPath($t).TrimEnd("\", "/")
}

function Resolve-PhysicalDir {
  param([string]$DirPath)
  $cur = [System.IO.Path]::GetFullPath($DirPath).TrimEnd("\", "/")
  for ($depth = 0; $depth -lt 8; $depth++) {
    $item = Get-ItemIfExists $cur
    if (($null -ne $item) -and (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)) {
      $next = Get-LinkTargetNormalized $cur
      if ([string]::IsNullOrEmpty($next) -or ($next -ieq $cur)) { break }
      $cur = $next
      continue
    }
    break
  }
  return $cur
}

$ScriptDir = Resolve-PhysicalDir (Split-Path -Parent $MyInvocation.MyCommand.Path)

function Ensure-DirectorySafe {
  param([string]$DirPath)
  if (-not [string]::IsNullOrWhiteSpace($DirPath)) {
    [void][System.IO.Directory]::CreateDirectory($DirPath)
  }
}

function Get-FileSha256Hex {
  param([string]$Path)
  # Uses .NET SHA256 directly instead of Get-FileHash so it works in Windows PowerShell 5.1
  # even when PSModulePath is inherited from a PowerShell 7 parent process.
  $sha = [System.Security.Cryptography.SHA256]::Create()
  $stream = [System.IO.File]::OpenRead($Path)
  try {
    $bytes = $sha.ComputeHash($stream)
    return ([System.BitConverter]::ToString($bytes) -replace "-", "")
  } finally {
    $stream.Dispose()
    $sha.Dispose()
  }
}

function Test-FilesEqual {
  param([string]$PathA, [string]$PathB)
  if (-not (Test-Path -LiteralPath $PathA -PathType Leaf)) { return $false }
  if (-not (Test-Path -LiteralPath $PathB -PathType Leaf)) { return $false }
  return ((Get-FileSha256Hex $PathA) -eq (Get-FileSha256Hex $PathB))
}

function Test-IsReparsePoint {
  param([string]$Path)
  $item = Get-ItemIfExists $Path
  if ($null -eq $item) { return $false }
  return (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
}

function Test-IsDirectoryEntry {
  param($Item)
  if ($null -eq $Item) { return $false }
  return (($Item.Attributes -band [System.IO.FileAttributes]::Directory) -ne 0)
}

function Remove-DirectorySymlinkSafe {
  param([string]$DirPath)
  # On Windows PowerShell 5.1, Delete() removes only the symlink/junction itself
  # without recursing into the target directory.
  [System.IO.Directory]::Delete($DirPath)
}

function Remove-DirectoryRecursiveSafe {
  param([string]$DirPath)
  # Unlink any nested reparse points before recursing so PS 5.1 never deletes target contents.
  $children = @(Get-ChildItem -LiteralPath $DirPath -Force -ErrorAction SilentlyContinue)
  foreach ($child in $children) {
    $cPath = $child.FullName
    $cReparse = (($child.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
    $cDir = (($child.Attributes -band [System.IO.FileAttributes]::Directory) -ne 0)
    if ($cReparse -and $cDir) {
      Remove-DirectorySymlinkSafe $cPath
    } elseif ($cReparse) {
      [System.IO.File]::Delete($cPath)
    } elseif ($cDir) {
      Remove-DirectoryRecursiveSafe $cPath
    } else {
      Remove-Item -LiteralPath $cPath -Force
    }
  }
  [System.IO.Directory]::Delete($DirPath, $false)
}

function Remove-EntrySafe {
  param([string]$Path)
  $item = Get-ItemIfExists $Path
  if ($null -eq $item) { return }
  $isReparse = (($item.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -ne 0)
  $isDir = (($item.Attributes -band [System.IO.FileAttributes]::Directory) -ne 0)
  if ($isReparse -and $isDir) {
    Remove-DirectorySymlinkSafe $Path
  } elseif ($isReparse) {
    [System.IO.File]::Delete($Path)
  } elseif ($isDir) {
    Remove-DirectoryRecursiveSafe $Path
  } else {
    Remove-Item -LiteralPath $Path -Force
  }
}

function Remove-EmptyDirIfPresent {
  param([string]$DirPath)
  $item = Get-ItemIfExists $DirPath
  if (($null -ne $item) -and (Test-IsDirectoryEntry $item) -and (-not (Test-IsReparsePoint $DirPath))) {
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
  "skills\no-comments\SKILL.md",
  "skills\review-now\SKILL.md",
  "skills\dockerize\SKILL.md",
  "skills\release-versioning\SKILL.md",
  "skills\release-versioning\references\VERSIONING.md",
  "skills\github-workflow\SKILL.md",
  "skills\github-workflow\references\WORKFLOW.md",
  "hooks\lib.mjs",
  "hooks\pre-tool.mjs",
  "hooks\post-tool.mjs",
  "hooks\stop-verify.mjs"
)

$AllLooseFiles = @(
  "rules\handover.md",
  "rules\skills-policy.md",
  "rules\verification.md",
  "rules\graphify.md",
  "rules\git-commands.md",
  "skills\init-agent-setup\SKILL.md",
  "skills\graduate-gotchas\SKILL.md",
  "skills\no-comments\SKILL.md",
  "skills\review-now\SKILL.md",
  "skills\dockerize\SKILL.md",
  "skills\release-versioning\SKILL.md",
  "skills\release-versioning\references\VERSIONING.md",
  "skills\github-workflow\SKILL.md",
  "skills\github-workflow\references\WORKFLOW.md"
)

$CoreLooseFiles = @(
  "rules\handover.md",
  "rules\skills-policy.md",
  "rules\verification.md",
  "skills\init-agent-setup\SKILL.md",
  "skills\graduate-gotchas\SKILL.md",
  "skills\no-comments\SKILL.md",
  "skills\review-now\SKILL.md",
  "skills\dockerize\SKILL.md",
  "skills\release-versioning\SKILL.md",
  "skills\release-versioning\references\VERSIONING.md",
  "skills\github-workflow\SKILL.md",
  "skills\github-workflow\references\WORKFLOW.md"
)

function Test-PluginDirHasExtraEntries {
  param([string]$BaseDir)
  $item = Get-ItemIfExists $BaseDir
  if (($null -eq $item) -or (-not (Test-IsDirectoryEntry $item)) -or (Test-IsReparsePoint $BaseDir)) {
    return $false
  }
  $knownDirs = @("assets", "rules", "skills", "hooks", "skills\init-agent-setup", "skills\graduate-gotchas", "skills\no-comments", "skills\review-now", "skills\dockerize", "skills\release-versioning", "skills\release-versioning\references", "skills\github-workflow", "skills\github-workflow\references")
  $prefix = $BaseDir.TrimEnd("\", "/") + "\"
  $entries = @(Get-ChildItem -LiteralPath $BaseDir -Recurse -Force -ErrorAction SilentlyContinue)
  foreach ($e in $entries) {
    $rel = $e.FullName
    if ($rel.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase)) {
      $rel = $rel.Substring($prefix.Length)
    }
    $isDir = (($e.Attributes -band [System.IO.FileAttributes]::Directory) -ne 0) -and (($e.Attributes -band [System.IO.FileAttributes]::ReparsePoint) -eq 0)
    if ($isDir) {
      if ($knownDirs -notcontains $rel) { return $true }
    } else {
      if ($PluginFiles -notcontains $rel) { return $true }
    }
  }
  return $false
}

function Test-HasRemainingNogravityFiles {
  if (Test-EntryExists (Join-Path $Target "plugins\nogravity")) { return $true }
  foreach ($rel in $AllLooseFiles) {
    if (Test-EntryExists (Join-Path $Target $rel)) { return $true }
  }
  return $false
}

if ($Plugin -and $Uninstall) {
  $PluginDst = Join-Path $Target "plugins\nogravity"
  $removed = 0
  $skipped = 0
  $absent = 0

  $pluginItem = Get-ItemIfExists $PluginDst
  if ($null -eq $pluginItem) {
    $absent = 1
  } elseif (Test-IsReparsePoint $PluginDst) {
    $normSrc = [System.IO.Path]::GetFullPath($ScriptDir).TrimEnd("\", "/")
    $normDstTarget = Get-LinkTargetNormalized $PluginDst
    if (($normDstTarget -ieq $normSrc) -or $Force) {
      if ($DryRun) {
        Write-Host "DRY-RUN  REMOVE $PluginDst"
      } else {
        Remove-EntrySafe $PluginDst
        Write-Host "REMOVE   $PluginDst"
      }
      $removed = 1
    } else {
      Write-Host "SKIP     plugins\nogravity (symlink points elsewhere; use -Force to remove)"
      $skipped = 1
    }
  } elseif (-not (Test-IsDirectoryEntry $pluginItem)) {
    if ($Force) {
      if ($DryRun) {
        Write-Host "DRY-RUN  REMOVE $PluginDst"
      } else {
        Remove-EntrySafe $PluginDst
        Write-Host "REMOVE   $PluginDst"
      }
      $removed = 1
    } else {
      Write-Host "SKIP     plugins\nogravity (exists as non-directory; use -Force to remove)"
      $skipped = 1
    }
  } else {
    foreach ($rel in $PluginFiles) {
      $src = Join-Path $ScriptDir $rel
      $dst = Join-Path $PluginDst $rel
      if (-not (Test-EntryExists $dst)) {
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
        Remove-EntrySafe $dst
        Write-Host "REMOVE   $dst"
      }
      $removed++
    }
    if (-not $DryRun) {
      foreach ($sub in @("skills\init-agent-setup", "skills\graduate-gotchas", "skills\no-comments", "skills\review-now", "skills\dockerize", "skills\release-versioning\references", "skills\release-versioning", "skills\github-workflow\references", "skills\github-workflow", "skills", "rules", "hooks", "assets", "")) {
        $d = if ($sub -eq "") { $PluginDst } else { Join-Path $PluginDst $sub }
        Remove-EmptyDirIfPresent $d
      }
    }
  }

  # Also remove requested optional loose rules (e.g., -Plugin -WithGitCommands -Uninstall)
  $optLoose = @()
  if ($WithGraphify) { $optLoose += "rules\graphify.md" }
  if ($WithGitCommands) { $optLoose += "rules\git-commands.md" }
  foreach ($rel in $optLoose) {
    $src = Join-Path (Join-Path $ScriptDir "config") $rel
    $dst = Join-Path $Target $rel
    if (-not (Test-EntryExists $dst)) {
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
      Remove-EntrySafe $dst
      Write-Host "REMOVE   $dst"
    }
    $removed++
  }

  $verFile = Join-Path $Target ".nogravity-version"
  if (($skipped -eq 0) -and (Test-Path -LiteralPath $verFile -PathType Leaf)) {
    if ($DryRun) {
      $otherLoose = $false
      foreach ($rel in $AllLooseFiles) {
        if (($rel -eq "rules\graphify.md") -and $WithGraphify) { continue }
        if (($rel -eq "rules\git-commands.md") -and $WithGitCommands) { continue }
        if (Test-EntryExists (Join-Path $Target $rel)) { $otherLoose = $true; break }
      }
      if ((-not $otherLoose) -and (-not (Test-PluginDirHasExtraEntries $PluginDst))) {
        Write-Host "DRY-RUN  REMOVE $verFile"
      }
    } elseif (-not (Test-HasRemainingNogravityFiles)) {
      Remove-Item -LiteralPath $verFile -Force
      Write-Host "REMOVE   $verFile"
    }
  }

  Write-Host ""
  $mode = if ($DryRun) { "plugin uninstall, dry-run" } else { "plugin uninstall" }
  Write-Host "Done ($mode): $removed removed, $skipped skipped, $absent not present."
  if ($skipped -gt 0) {
    Write-Host "Review skipped files before re-running with -Force."
  }
  if (-not $DryRun) {
    $remOpt = @()
    foreach ($opt in @("rules\graphify.md", "rules\git-commands.md")) {
      if (Test-EntryExists (Join-Path $Target $opt)) { $remOpt += $opt }
    }
    if ($remOpt.Count -gt 0) {
      Write-Host ("Note: optional loose rule(s) remain under $Target (" + ($remOpt -join ", ") + "). Pass -WithGraphify / -WithGitCommands / -All to remove them too.")
    }
  }
  exit 0
}

if ($Uninstall) {
  $removed = 0
  $skipped = 0
  $absent = 0
  $pluginPresent = Test-EntryExists (Join-Path $Target "plugins\nogravity")

  $uninstallLoose = @()
  if ($pluginPresent) {
    $uninstallLoose += $CoreLooseFiles
    if ($WithGraphify) { $uninstallLoose += "rules\graphify.md" }
    if ($WithGitCommands) { $uninstallLoose += "rules\git-commands.md" }
  } else {
    $uninstallLoose += $AllLooseFiles
  }

  foreach ($rel in $uninstallLoose) {
    $src = Join-Path (Join-Path $ScriptDir "config") $rel
    $dst = Join-Path $Target $rel

    if (-not (Test-EntryExists $dst)) {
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
      Remove-EntrySafe $dst
      Write-Host "REMOVE   $dst"
    }
    $removed++
  }

  if (-not $DryRun) {
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\init-agent-setup")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\graduate-gotchas")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\no-comments")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\review-now")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\dockerize")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\release-versioning\references")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\release-versioning")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\github-workflow\references")
    Remove-EmptyDirIfPresent (Join-Path $Target "skills\github-workflow")
  }
  $verFile = Join-Path $Target ".nogravity-version"
  if (($skipped -eq 0) -and (Test-Path -LiteralPath $verFile -PathType Leaf)) {
    if ($DryRun) {
      if (-not $pluginPresent) {
        Write-Host "DRY-RUN  REMOVE $verFile"
      }
    } elseif (-not (Test-HasRemainingNogravityFiles)) {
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
  if ($pluginPresent) {
    $keptOpt = @()
    if ((-not $WithGraphify) -and (Test-EntryExists (Join-Path $Target "rules\graphify.md"))) { $keptOpt += "rules\graphify.md" }
    if ((-not $WithGitCommands) -and (Test-EntryExists (Join-Path $Target "rules\git-commands.md"))) { $keptOpt += "rules\git-commands.md" }
    if ($keptOpt.Count -gt 0) {
      Write-Host ("Note: preserved optional loose rule(s) alongside active plugin (" + ($keptOpt -join ", ") + "). Pass -WithGraphify / -WithGitCommands / -All to remove them too.")
    }
  }
  exit 0
}

$Files = @()
if (-not $Plugin) {
  $Files += $CoreLooseFiles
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

  $exists = Test-EntryExists $DstPath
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
  Ensure-DirectorySafe $parent
  if ($exists) {
    Remove-EntrySafe $DstPath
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
    if ((Test-EntryExists $PluginDst) -and (Test-IsReparsePoint $PluginDst) -and ((Get-LinkTargetNormalized $PluginDst) -ieq $normSrc)) {
      Write-Host "OK       plugins\nogravity (already linked)"
      $unchanged++
    } elseif (Test-EntryExists $PluginDst) {
      if (-not $Force) {
        Write-Host "SKIP     plugins\nogravity (exists and differs; re-run with -Force to replace)"
        $skipped++
      } else {
        if ($DryRun) {
          Write-Host "DRY-RUN  REPLACE plugins\nogravity -> $PluginDst"
        } else {
          Remove-EntrySafe $PluginDst
          $parent = Split-Path -Parent $PluginDst
          Ensure-DirectorySafe $parent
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
        Ensure-DirectorySafe $parent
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
    $skipPluginCopy = $false
    $replacingPluginEntry = $false
    $pluginItem = Get-ItemIfExists $PluginDst
    if (($null -ne $pluginItem) -and ((Test-IsReparsePoint $PluginDst) -or (-not (Test-IsDirectoryEntry $pluginItem)))) {
      if (-not $Force) {
        Write-Host "SKIP     plugins\nogravity (exists as symlink/non-directory; re-run with -Force to replace with copied files)"
        $skipped++
        $skipPluginCopy = $true
      } else {
        $replacingPluginEntry = $true
        if ($DryRun) {
          Write-Host "DRY-RUN  UNLINK $PluginDst"
        } else {
          Remove-EntrySafe $PluginDst
          Write-Host "UNLINK   $PluginDst"
        }
      }
    }

    if (-not $skipPluginCopy) {
      foreach ($rel in $PluginFiles) {
        $src = Join-Path $ScriptDir $rel
        $dst = Join-Path $PluginDst $rel
        if ($replacingPluginEntry -and $DryRun) {
          if (-not (Test-Path -LiteralPath $src -PathType Leaf)) {
            throw "Missing source file: $src"
          }
          Write-Host "DRY-RUN  COPY plugins\nogravity\$rel -> $dst"
          $installed++
          continue
        }
        Install-SingleFile -SrcPath $src -DstPath $dst -Label "plugins\nogravity\$rel"
      }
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

if ((-not $DryRun) -and ((($installed + $overwritten) -gt 0) -or (($skipped -eq 0) -and ($unchanged -gt 0)))) {
  Ensure-DirectorySafe $Target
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
  foreach ($loose in $CoreLooseFiles) {
    if (Test-EntryExists (Join-Path $Target $loose)) {
      $hasDup = $true
      break
    }
  }
  if ($hasDup) {
    Write-Host "Note: loose core files also exist under $Target. Run '.\install.ps1 -Uninstall' to remove duplicate loose core files (optional loose rules are preserved)."
  }
}
