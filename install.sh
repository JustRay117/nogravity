#!/usr/bin/env bash
set -euo pipefail
unset CDPATH

# Non-destructive installer for nogravity (Linux / macOS / WSL).
# Core rules are installed by default; optional rules require explicit flags.

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
TARGET_DIR=""
PLUGIN_MODE=0
WITH_GRAPHIFY=0
WITH_GIT_COMMANDS=0
USE_SYMLINK=0
UNINSTALL=0
DRY_RUN=0
FORCE=0

usage() {
  cat <<'EOF'
Usage: ./install.sh [OPTIONS]

Installs nogravity into ~/.gemini/config/ without overwriting existing files
by default. Supports both native plugin mode (--plugin) and classic loose-file
install (default, 1.x compatible).

Options:
  --plugin             Install/uninstall as a native Antigravity plugin
                       (~/.gemini/config/plugins/nogravity) with hooks.json
  --with-graphify      Also install loose rules/graphify.md (global fallback)
  --with-git-commands  Also install loose rules/git-commands.md (RO .git/ sandboxes)
  --all                Install both optional loose rules
  --symlink            Symlink files (or plugin dir) to this checkout (git pull upgrades)
  --uninstall          Remove nogravity files/symlinks installed from this checkout
  --dry-run            Show what would be done without modifying anything
  --force              Overwrite existing files on install, or remove modified files on uninstall
  --target DIR         Install/uninstall in DIR instead of ~/.gemini/config
  -h, --help           Show this help message
EOF
}

while [ $# -gt 0 ]; do
  case "$1" in
    --plugin) PLUGIN_MODE=1 ;;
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
      if [ $# -lt 2 ] || [ -z "${2//[[:space:]]/}" ] || [[ "$2" == -* ]]; then
        echo "Error: --target requires a directory path (cannot be empty or start with '-')" >&2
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

if [ -z "$TARGET_DIR" ]; then
  if [ -z "${HOME:-}" ]; then
    echo "Error: HOME is unset; pass --target DIR explicitly." >&2
    exit 1
  fi
  TARGET_DIR="${HOME}/.gemini/config"
fi

PLUGIN_FILES=(
  "plugin.json"
  "hooks.json"
  "assets/logo.svg"
  "rules/handover.md"
  "rules/skills-policy.md"
  "rules/verification.md"
  "skills/init-agent-setup/SKILL.md"
  "skills/graduate-gotchas/SKILL.md"
  "skills/no-comments/SKILL.md"
  "skills/review-now/SKILL.md"
  "skills/dockerize/SKILL.md"
  "skills/release-versioning/SKILL.md"
  "skills/release-versioning/references/VERSIONING.md"
  "skills/github-workflow/SKILL.md"
  "skills/github-workflow/references/WORKFLOW.md"
  "hooks/lib.mjs"
  "hooks/pre-tool.mjs"
  "hooks/post-tool.mjs"
  "hooks/stop-verify.mjs"
)

ALL_LOOSE_FILES=(
  "rules/handover.md"
  "rules/skills-policy.md"
  "rules/verification.md"
  "rules/graphify.md"
  "rules/git-commands.md"
  "skills/init-agent-setup/SKILL.md"
  "skills/graduate-gotchas/SKILL.md"
  "skills/no-comments/SKILL.md"
  "skills/review-now/SKILL.md"
  "skills/dockerize/SKILL.md"
  "skills/release-versioning/SKILL.md"
  "skills/release-versioning/references/VERSIONING.md"
  "skills/github-workflow/SKILL.md"
  "skills/github-workflow/references/WORKFLOW.md"
)

CORE_LOOSE_FILES=(
  "rules/handover.md"
  "rules/skills-policy.md"
  "rules/verification.md"
  "skills/init-agent-setup/SKILL.md"
  "skills/graduate-gotchas/SKILL.md"
  "skills/no-comments/SKILL.md"
  "skills/review-now/SKILL.md"
  "skills/dockerize/SKILL.md"
  "skills/release-versioning/SKILL.md"
  "skills/release-versioning/references/VERSIONING.md"
  "skills/github-workflow/SKILL.md"
  "skills/github-workflow/references/WORKFLOW.md"
)

# Resolve a symlink's target to a canonical physical path when its target exists,
# falling back to the raw readlink value (safe for dangling symlinks).
resolve_link_target() {
  local link_path="$1"
  local raw
  raw="$(readlink -- "$link_path")"
  if [ -d "$link_path" ]; then
    (cd -- "$link_path" 2>/dev/null && pwd -P) || printf '%s\n' "$raw"
  elif [ -e "$link_path" ]; then
    local dir base
    dir="$(dirname -- "$raw")"
    base="$(basename -- "$raw")"
    if [[ "$raw" != /* ]]; then
      dir="$(dirname -- "$link_path")/${dir}"
    fi
    local phys_dir
    phys_dir="$(cd -- "$dir" 2>/dev/null && pwd -P)" || { printf '%s\n' "$raw"; return; }
    printf '%s/%s\n' "$phys_dir" "$base"
  else
    printf '%s\n' "$raw"
  fi
}

link_matches_path() {
  local link_path="$1"
  local expected="$2"
  local raw resolved
  raw="$(readlink -- "$link_path")"
  if [ "$raw" = "$expected" ]; then
    return 0
  fi
  resolved="$(resolve_link_target "$link_path")"
  [ "$resolved" = "$expected" ]
}

remove_path_safe() {
  local p="$1"
  if [ -d "$p" ] && [ ! -L "$p" ]; then
    rm -rf -- "$p"
  else
    rm -f -- "$p"
  fi
}

is_known_plugin_rel() {
  local rel="$1"
  local item
  for item in "${PLUGIN_FILES[@]}"; do
    if [ "$item" = "$rel" ]; then
      return 0
    fi
  done
  return 1
}

plugin_dir_has_extra_entries() {
  local base="$1"
  if [ ! -d "$base" ] || [ -L "$base" ]; then
    return 1
  fi
  local entry rel
  while IFS= read -r -d '' entry; do
    rel="${entry#"${base}/"}"
    if [ -d "$entry" ] && [ ! -L "$entry" ]; then
      case "$rel" in
        assets|rules|skills|hooks|skills/init-agent-setup|skills/graduate-gotchas|skills/no-comments|skills/review-now|skills/dockerize|skills/release-versioning|skills/release-versioning/references|skills/github-workflow|skills/github-workflow/references)
          continue
          ;;
        *)
          return 0
          ;;
      esac
    else
      if ! is_known_plugin_rel "$rel"; then
        return 0
      fi
    fi
  done < <(find "$base" -mindepth 1 -print0 2>/dev/null)
  return 1
}

has_remaining_nogravity_files() {
  local p
  if [ -e "${TARGET_DIR}/plugins/nogravity" ] || [ -L "${TARGET_DIR}/plugins/nogravity" ]; then
    return 0
  fi
  for p in "${ALL_LOOSE_FILES[@]}"; do
    if [ -e "${TARGET_DIR}/${p}" ] || [ -L "${TARGET_DIR}/${p}" ]; then
      return 0
    fi
  done
  return 1
}

if [ "$PLUGIN_MODE" -eq 1 ] && [ "$UNINSTALL" -eq 1 ]; then
  PLUGIN_DST="${TARGET_DIR}/plugins/nogravity"
  removed=0
  skipped=0
  absent=0

  if [ ! -e "$PLUGIN_DST" ] && [ ! -L "$PLUGIN_DST" ]; then
    absent=1
  elif [ -L "$PLUGIN_DST" ]; then
    if link_matches_path "$PLUGIN_DST" "$SCRIPT_DIR" || [ "$FORCE" -eq 1 ]; then
      if [ "$DRY_RUN" -eq 1 ]; then
        echo "DRY-RUN  REMOVE $PLUGIN_DST"
      else
        rm -f -- "$PLUGIN_DST"
        echo "REMOVE   $PLUGIN_DST"
      fi
      removed=1
    else
      echo "SKIP     plugins/nogravity (symlink points elsewhere; use --force to remove)"
      skipped=1
    fi
  elif [ ! -d "$PLUGIN_DST" ]; then
    if [ "$FORCE" -eq 1 ]; then
      if [ "$DRY_RUN" -eq 1 ]; then
        echo "DRY-RUN  REMOVE $PLUGIN_DST"
      else
        rm -f -- "$PLUGIN_DST"
        echo "REMOVE   $PLUGIN_DST"
      fi
      removed=1
    else
      echo "SKIP     plugins/nogravity (exists as non-directory; use --force to remove)"
      skipped=1
    fi
  else
    for rel in "${PLUGIN_FILES[@]}"; do
      src="${SCRIPT_DIR}/${rel}"
      dst="${PLUGIN_DST}/${rel}"
      if [ ! -e "$dst" ] && [ ! -L "$dst" ]; then
        absent=$((absent + 1))
        continue
      fi
      safe_to_remove=0
      if [ -L "$dst" ] && link_matches_path "$dst" "$src"; then
        safe_to_remove=1
      elif [ -f "$dst" ] && [ ! -L "$dst" ] && [ -f "$src" ] && cmp -s "$src" "$dst"; then
        safe_to_remove=1
      fi
      if [ "$safe_to_remove" -eq 0 ] && [ "$FORCE" -eq 0 ]; then
        echo "SKIP     plugins/nogravity/$rel (modified; use --force to remove)"
        skipped=$((skipped + 1))
        continue
      fi
      if [ "$DRY_RUN" -eq 1 ]; then
        echo "DRY-RUN  REMOVE $dst"
      else
        remove_path_safe "$dst"
        echo "REMOVE   $dst"
      fi
      removed=$((removed + 1))
    done
    if [ "$DRY_RUN" -eq 0 ]; then
      for sub in "skills/init-agent-setup" "skills/graduate-gotchas" "skills/no-comments" "skills/review-now" "skills/dockerize" "skills/release-versioning/references" "skills/release-versioning" "skills/github-workflow/references" "skills/github-workflow" "skills" "rules" "hooks" "assets" ""; do
        dir="${PLUGIN_DST}${sub:+/$sub}"
        rmdir -- "$dir" 2>/dev/null || true
      done
    fi
  fi

  # Also remove requested optional loose rules (e.g., --plugin --with-git-commands --uninstall)
  OPT_LOOSE=()
  if [ "$WITH_GRAPHIFY" -eq 1 ]; then
    OPT_LOOSE+=("rules/graphify.md")
  fi
  if [ "$WITH_GIT_COMMANDS" -eq 1 ]; then
    OPT_LOOSE+=("rules/git-commands.md")
  fi
  for rel in ${OPT_LOOSE[@]+"${OPT_LOOSE[@]}"}; do
    src="${SCRIPT_DIR}/config/${rel}"
    dst="${TARGET_DIR}/${rel}"
    if [ ! -e "$dst" ] && [ ! -L "$dst" ]; then
      absent=$((absent + 1))
      continue
    fi
    safe_to_remove=0
    if [ -L "$dst" ] && link_matches_path "$dst" "$src"; then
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
      remove_path_safe "$dst"
      echo "REMOVE   $dst"
    fi
    removed=$((removed + 1))
  done

  if [ "$skipped" -eq 0 ] && [ -f "${TARGET_DIR}/.nogravity-version" ]; then
    if [ "$DRY_RUN" -eq 1 ]; then
      other_loose=0
      for p in "${ALL_LOOSE_FILES[@]}"; do
        if [ "$p" = "rules/graphify.md" ] && [ "$WITH_GRAPHIFY" -eq 1 ]; then continue; fi
        if [ "$p" = "rules/git-commands.md" ] && [ "$WITH_GIT_COMMANDS" -eq 1 ]; then continue; fi
        if [ -e "${TARGET_DIR}/${p}" ] || [ -L "${TARGET_DIR}/${p}" ]; then
          other_loose=1
          break
        fi
      done
      if [ "$other_loose" -eq 0 ] && ! plugin_dir_has_extra_entries "$PLUGIN_DST"; then
        echo "DRY-RUN  REMOVE ${TARGET_DIR}/.nogravity-version"
      fi
    elif ! has_remaining_nogravity_files; then
      rm -f -- "${TARGET_DIR}/.nogravity-version"
      echo "REMOVE   ${TARGET_DIR}/.nogravity-version"
    fi
  fi

  echo
  mode="plugin uninstall"
  [ "$DRY_RUN" -eq 1 ] && mode="plugin uninstall, dry-run"
  echo "Done ($mode): ${removed} removed, ${skipped} skipped, ${absent} not present."
  if [ "$skipped" -gt 0 ]; then
    echo "Review skipped files before re-running with --force."
  fi
  rem_opt=()
  for opt in "rules/graphify.md" "rules/git-commands.md"; do
    if [ -e "${TARGET_DIR}/${opt}" ] || [ -L "${TARGET_DIR}/${opt}" ]; then
      rem_opt+=("$opt")
    fi
  done
  if [ "${rem_opt+set}" = "set" ] && [ "${#rem_opt[@]}" -gt 0 ] && [ "$DRY_RUN" -eq 0 ]; then
    echo "Note: optional loose rule(s) remain under ${TARGET_DIR} (${rem_opt[*]}). Pass --with-graphify / --with-git-commands / --all to remove them too."
  fi
  exit 0
fi

if [ "$UNINSTALL" -eq 1 ]; then
  removed=0
  skipped=0
  absent=0
  plugin_present=0
  if [ -e "${TARGET_DIR}/plugins/nogravity" ] || [ -L "${TARGET_DIR}/plugins/nogravity" ]; then
    plugin_present=1
  fi

  UNINSTALL_LOOSE=()
  if [ "$plugin_present" -eq 1 ]; then
    UNINSTALL_LOOSE=("${CORE_LOOSE_FILES[@]}")
    if [ "$WITH_GRAPHIFY" -eq 1 ]; then
      UNINSTALL_LOOSE+=("rules/graphify.md")
    fi
    if [ "$WITH_GIT_COMMANDS" -eq 1 ]; then
      UNINSTALL_LOOSE+=("rules/git-commands.md")
    fi
  else
    UNINSTALL_LOOSE=("${ALL_LOOSE_FILES[@]}")
  fi

  for rel in ${UNINSTALL_LOOSE[@]+"${UNINSTALL_LOOSE[@]}"}; do
    src="${SCRIPT_DIR}/config/${rel}"
    dst="${TARGET_DIR}/${rel}"

    if [ ! -e "$dst" ] && [ ! -L "$dst" ]; then
      absent=$((absent + 1))
      continue
    fi

    safe_to_remove=0
    if [ -L "$dst" ] && link_matches_path "$dst" "$src"; then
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
      remove_path_safe "$dst"
      echo "REMOVE   $dst"
    fi
    removed=$((removed + 1))
  done

  if [ "$DRY_RUN" -eq 0 ]; then
    rmdir -- "${TARGET_DIR}/skills/init-agent-setup" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/graduate-gotchas" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/no-comments" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/review-now" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/dockerize" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/release-versioning/references" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/release-versioning" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/github-workflow/references" 2>/dev/null || true
    rmdir -- "${TARGET_DIR}/skills/github-workflow" 2>/dev/null || true
  fi
  if [ "$skipped" -eq 0 ] && [ -f "${TARGET_DIR}/.nogravity-version" ]; then
    if [ "$DRY_RUN" -eq 1 ]; then
      if [ "$plugin_present" -eq 0 ]; then
        echo "DRY-RUN  REMOVE ${TARGET_DIR}/.nogravity-version"
      fi
    elif ! has_remaining_nogravity_files; then
      rm -f -- "${TARGET_DIR}/.nogravity-version"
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
  if [ "$plugin_present" -eq 1 ]; then
    kept_opt=()
    if [ "$WITH_GRAPHIFY" -eq 0 ] && { [ -e "${TARGET_DIR}/rules/graphify.md" ] || [ -L "${TARGET_DIR}/rules/graphify.md" ]; }; then
      kept_opt+=("rules/graphify.md")
    fi
    if [ "$WITH_GIT_COMMANDS" -eq 0 ] && { [ -e "${TARGET_DIR}/rules/git-commands.md" ] || [ -L "${TARGET_DIR}/rules/git-commands.md" ]; }; then
      kept_opt+=("rules/git-commands.md")
    fi
    if [ "${kept_opt+set}" = "set" ] && [ "${#kept_opt[@]}" -gt 0 ]; then
      echo "Note: preserved optional loose rule(s) alongside active plugin (${kept_opt[*]}). Pass --with-graphify / --with-git-commands / --all to remove them too."
    fi
  fi
  exit 0
fi

FILES=()
if [ "$PLUGIN_MODE" -eq 0 ]; then
  FILES=("${CORE_LOOSE_FILES[@]}")
fi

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

if [ "$PLUGIN_MODE" -eq 1 ]; then
  PLUGIN_DST="${TARGET_DIR}/plugins/nogravity"
  if [ "$USE_SYMLINK" -eq 1 ]; then
    if [ -L "$PLUGIN_DST" ] && link_matches_path "$PLUGIN_DST" "$SCRIPT_DIR"; then
      echo "OK       plugins/nogravity (already linked)"
      unchanged=$((unchanged + 1))
    elif [ -e "$PLUGIN_DST" ] || [ -L "$PLUGIN_DST" ]; then
      if [ "$FORCE" -eq 0 ]; then
        echo "SKIP     plugins/nogravity (exists and differs; re-run with --force to replace)"
        skipped=$((skipped + 1))
      else
        if [ "$DRY_RUN" -eq 1 ]; then
          echo "DRY-RUN  REPLACE plugins/nogravity -> $PLUGIN_DST"
        else
          rm -rf -- "$PLUGIN_DST"
          mkdir -p -- "$(dirname -- "$PLUGIN_DST")"
          ln -s -- "$SCRIPT_DIR" "$PLUGIN_DST"
          echo "REPLACE  plugins/nogravity -> $PLUGIN_DST"
        fi
        overwritten=$((overwritten + 1))
      fi
    else
      if [ "$DRY_RUN" -eq 1 ]; then
        echo "DRY-RUN  LINK plugins/nogravity -> $PLUGIN_DST"
      else
        mkdir -p -- "$(dirname -- "$PLUGIN_DST")"
        ln -s -- "$SCRIPT_DIR" "$PLUGIN_DST"
        echo "LINK     plugins/nogravity -> $PLUGIN_DST"
      fi
      installed=$((installed + 1))
    fi
  else
    skip_plugin_copy=0
    replacing_plugin_entry=0
    if [ -L "$PLUGIN_DST" ] || { [ -e "$PLUGIN_DST" ] && [ ! -d "$PLUGIN_DST" ]; }; then
      if [ "$FORCE" -eq 0 ]; then
        echo "SKIP     plugins/nogravity (exists as symlink/non-directory; re-run with --force to replace with copied files)"
        skipped=$((skipped + 1))
        skip_plugin_copy=1
      else
        replacing_plugin_entry=1
        if [ "$DRY_RUN" -eq 1 ]; then
          echo "DRY-RUN  UNLINK $PLUGIN_DST"
        else
          rm -f -- "$PLUGIN_DST"
          echo "UNLINK   $PLUGIN_DST"
        fi
      fi
    fi

    if [ "$skip_plugin_copy" -eq 0 ]; then
      for rel in "${PLUGIN_FILES[@]}"; do
        src="${SCRIPT_DIR}/${rel}"
        dst="${PLUGIN_DST}/${rel}"
        if [ ! -f "$src" ]; then
          echo "Error: missing plugin file: $src" >&2
          exit 1
        fi
        if [ "$replacing_plugin_entry" -eq 1 ] && [ "$DRY_RUN" -eq 1 ]; then
          action="COPY"
          installed=$((installed + 1))
          echo "DRY-RUN  $action plugins/nogravity/$rel -> $dst"
          continue
        fi
        if [ -e "$dst" ] || [ -L "$dst" ]; then
          if [ -f "$dst" ] && [ ! -L "$dst" ] && cmp -s "$src" "$dst"; then
            echo "OK       plugins/nogravity/$rel (already up to date)"
            unchanged=$((unchanged + 1))
            continue
          fi
          if [ "$FORCE" -eq 0 ]; then
            echo "SKIP     plugins/nogravity/$rel (exists and differs; re-run with --force to replace)"
            skipped=$((skipped + 1))
            continue
          fi
          action="REPLACE"
          overwritten=$((overwritten + 1))
        else
          action="COPY"
          installed=$((installed + 1))
        fi
        if [ "$DRY_RUN" -eq 1 ]; then
          echo "DRY-RUN  $action plugins/nogravity/$rel -> $dst"
          continue
        fi
        mkdir -p -- "$(dirname -- "$dst")"
        remove_path_safe "$dst"
        cp -- "$src" "$dst"
        echo "$action  plugins/nogravity/$rel -> $dst"
      done
    fi
  fi
fi

for rel in ${FILES[@]+"${FILES[@]}"}; do
  src="${SCRIPT_DIR}/config/${rel}"
  dst="${TARGET_DIR}/${rel}"

  if [ ! -f "$src" ]; then
    echo "Error: missing source file: $src" >&2
    exit 1
  fi

  # Check whether destination already exists (file or symlink, including dangling).
  if [ -e "$dst" ] || [ -L "$dst" ]; then
    if [ "$USE_SYMLINK" -eq 1 ] && [ -L "$dst" ] && link_matches_path "$dst" "$src"; then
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

  mkdir -p -- "$(dirname -- "$dst")"
  remove_path_safe "$dst"
  if [ "$USE_SYMLINK" -eq 1 ]; then
    ln -sfn -- "$src" "$dst"
  else
    cp -- "$src" "$dst"
  fi
  echo "$action  $rel -> $dst"
done

VERSION="unknown"
if command -v git >/dev/null 2>&1 && git -C "$SCRIPT_DIR" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  VERSION="$(git -C "$SCRIPT_DIR" describe --tags --always --dirty 2>/dev/null || echo "unknown")"
else
  base="$(basename -- "$SCRIPT_DIR")"
  if [[ "$base" == nogravity-* ]]; then
    VERSION="${base#nogravity-}"
  fi
fi

if [ "$DRY_RUN" -eq 0 ] && { [ $((installed + overwritten)) -gt 0 ] || { [ "$skipped" -eq 0 ] && [ "$unchanged" -gt 0 ]; }; }; then
  mkdir -p -- "$TARGET_DIR"
  printf '%s\n' "$VERSION" > "${TARGET_DIR}/.nogravity-version"
fi

echo
mode="copy"
[ "$USE_SYMLINK" -eq 1 ] && mode="symlink"
[ "$PLUGIN_MODE" -eq 1 ] && mode="plugin, ${mode}"
[ "$DRY_RUN" -eq 1 ] && mode="${mode}, dry-run"
echo "Done ($mode, version: $VERSION): ${installed} new, ${overwritten} replaced, ${unchanged} unchanged, ${skipped} skipped."
if [ "$skipped" -gt 0 ]; then
  echo "Review skipped files before re-running with --force."
fi
if [ "$PLUGIN_MODE" -eq 1 ]; then
  dup=0
  for loose in "${CORE_LOOSE_FILES[@]}"; do
    if [ -e "${TARGET_DIR}/${loose}" ] || [ -L "${TARGET_DIR}/${loose}" ]; then
      dup=1
      break
    fi
  done
  if [ "$dup" -eq 1 ]; then
    echo "Note: loose core files also exist under ${TARGET_DIR}. Run './install.sh --uninstall' to remove duplicate loose core files (optional loose rules are preserved)."
  fi
fi
