#!/usr/bin/env bash
set -euo pipefail

# Non-destructive installer for nogravity (Linux / macOS / WSL).
# Core rules are installed by default; optional rules require explicit flags.

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
TARGET_DIR="${HOME}/.gemini/config"
WITH_GRAPHIFY=0
WITH_GIT_COMMANDS=0
USE_SYMLINK=0
UNINSTALL=0
DRY_RUN=0
FORCE=0

usage() {
  cat <<'EOF'
Usage: ./install.sh [OPTIONS]

Installs nogravity core rules and the /init-agent-setup skill into ~/.gemini/config/
without overwriting existing files by default.

Options:
  --with-graphify      Also install rules/graphify.md (safe no-op without graphify-out/)
  --with-git-commands  Also install rules/git-commands.md (for RO .git/ sandboxes)
  --all                Install both optional rules
  --symlink            Symlink files to this checkout (updates via git pull)
  --uninstall          Remove nogravity files/symlinks installed from this checkout
  --dry-run            Show what would be done without modifying anything
  --force              Overwrite existing files on install, or remove modified files on uninstall
  --target DIR         Install/uninstall in DIR instead of ~/.gemini/config
  -h, --help           Show this help message
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --with-graphify) WITH_GRAPHIFY=1 ;;
    --with-git-commands) WITH_GIT_COMMANDS=1 ;;
    --all)
      WITH_GRAPHIFY=1
      WITH_GIT_COMMANDS=1
      ;;
    --symlink) USE_SYMLINK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    --dry-run) DRY_RUN=1 ;;
    --force) FORCE=1 ;;
    --target)
      if [ $# -lt 2 ] || [ -z "$2" ]; then
        echo "Error: --target requires a directory path" >&2
        exit 1
      fi
      TARGET_DIR="$2"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Error: unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
  shift
done

if [ "$UNINSTALL" -eq 1 ]; then
  ALL_FILES=(
    "rules/handover.md"
    "rules/skills-policy.md"
    "rules/verification.md"
    "rules/graphify.md"
    "rules/git-commands.md"
    "skills/init-agent-setup/SKILL.md"
  )
  removed=0
  skipped=0
  absent=0

  for rel in "${ALL_FILES[@]}"; do
    src="${SCRIPT_DIR}/config/${rel}"
    dst="${TARGET_DIR}/${rel}"

    if [ ! -e "$dst" ] && [ ! -L "$dst" ]; then
      absent=$((absent + 1))
      continue
    fi

    safe_to_remove=0
    if [ -L "$dst" ] && [ "$(readlink "$dst")" = "$src" ]; then
      safe_to_remove=1
    elif [ -f "$dst" ] && [ ! -L "$dst" ] && [ -f "$src" ] && cmp -s "$src" "$dst"; then
      safe_to_remove=1
    fi

    if [ "$safe_to_remove" -eq 0 ] && [ "$FORCE" -eq 0 ]; then
      echo "SKIP     $rel (modified or not installed from this checkout; use --force to remove)"
      skipped=$((skipped + 1))
      continue
    fi

    if [ "$DRY_RUN" -eq 1 ]; then
      echo "DRY-RUN  REMOVE $dst"
    else
      rm -f "$dst"
      echo "REMOVE   $dst"
    fi
    removed=$((removed + 1))
  done

  if [ "$DRY_RUN" -eq 0 ]; then
    rmdir "${TARGET_DIR}/skills/init-agent-setup" 2>/dev/null || true
    if [ "$skipped" -eq 0 ] && [ -f "${TARGET_DIR}/.nogravity-version" ]; then
      rm -f "${TARGET_DIR}/.nogravity-version"
      echo "REMOVE   ${TARGET_DIR}/.nogravity-version"
    fi
  fi

  echo
  mode="uninstall"
  [ "$DRY_RUN" -eq 1 ] && mode="uninstall, dry-run"
  echo "Done ($mode): ${removed} removed, ${skipped} skipped, ${absent} not present."
  if [ "$skipped" -gt 0 ]; then
    echo "Review skipped files before re-running with --force."
  fi
  exit 0
fi

FILES=(
  "rules/handover.md"
  "rules/skills-policy.md"
  "rules/verification.md"
  "skills/init-agent-setup/SKILL.md"
)

if [ "$WITH_GRAPHIFY" -eq 1 ]; then
  FILES+=("rules/graphify.md")
fi
if [ "$WITH_GIT_COMMANDS" -eq 1 ]; then
  FILES+=("rules/git-commands.md")
fi

installed=0
unchanged=0
skipped=0
overwritten=0

for rel in "${FILES[@]}"; do
  src="${SCRIPT_DIR}/config/${rel}"
  dst="${TARGET_DIR}/${rel}"

  if [ ! -f "$src" ]; then
    echo "Error: missing source file: $src" >&2
    exit 1
  fi

  # Check whether destination already exists (file or symlink, including dangling).
  if [ -e "$dst" ] || [ -L "$dst" ]; then
    if [ "$USE_SYMLINK" -eq 1 ] && [ -L "$dst" ] && [ "$(readlink "$dst")" = "$src" ]; then
      echo "OK       $rel (already linked)"
      unchanged=$((unchanged + 1))
      continue
    elif [ "$USE_SYMLINK" -eq 0 ] && [ -f "$dst" ] && [ ! -L "$dst" ] && cmp -s "$src" "$dst"; then
      echo "OK       $rel (already up to date)"
      unchanged=$((unchanged + 1))
      continue
    fi

    if [ "$FORCE" -eq 0 ]; then
      echo "SKIP     $rel (exists and differs; re-run with --force to replace)"
      skipped=$((skipped + 1))
      continue
    fi

    action="REPLACE"
    overwritten=$((overwritten + 1))
  else
    if [ "$USE_SYMLINK" -eq 1 ]; then
      action="LINK"
    else
      action="COPY"
    fi
    installed=$((installed + 1))
  fi

  if [ "$DRY_RUN" -eq 1 ]; then
    echo "DRY-RUN  $action $rel -> $dst"
    continue
  fi

  mkdir -p "$(dirname "$dst")"
  if [ "$USE_SYMLINK" -eq 1 ]; then
    ln -sfn "$src" "$dst"
  else
    rm -f "$dst"
    cp "$src" "$dst"
  fi
  echo "$action  $rel -> $dst"
done

VERSION="unknown"
if command -v git >/dev/null 2>&1 && git -C "$SCRIPT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  VERSION="$(git -C "$SCRIPT_DIR" describe --tags --always --dirty 2>/dev/null || echo "unknown")"
else
  base="$(basename "$SCRIPT_DIR")"
  if [[ "$base" == nogravity-* ]]; then
    VERSION="${base#nogravity-}"
  fi
fi

if [ "$DRY_RUN" -eq 0 ]; then
  mkdir -p "$TARGET_DIR"
  printf '%s\n' "$VERSION" > "${TARGET_DIR}/.nogravity-version"
fi

echo
mode="copy"
[ "$USE_SYMLINK" -eq 1 ] && mode="symlink"
[ "$DRY_RUN" -eq 1 ] && mode="${mode}, dry-run"
echo "Done ($mode, version: $VERSION): ${installed} new, ${overwritten} replaced, ${unchanged} unchanged, ${skipped} skipped."
if [ "$skipped" -gt 0 ]; then
  echo "Review skipped files before re-running with --force."
fi
