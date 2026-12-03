#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)

require_command() {
  if ! command -v "$1" >/dev/null 2>&1; then
    printf 'Missing required command: %s\n' "$1" >&2
    exit 1
  fi
}

require_command git
require_command node
require_command npm

# Git Bash's `ln -s` silently copies by default. Ask for real Windows symlinks
# (needs Developer Mode) so skills and AGENTS.md track this checkout.
case "$(uname -s)" in
  MINGW* | MSYS*) export MSYS="winsymlinks:nativestrict" ;;
esac

printf 'Installing agent-config dependencies...\n'
cd "$ROOT_DIR"
npm ci --ignore-scripts

printf 'Installing shared skills and instructions...\n'
./install.sh --force --prune

printf 'Syncing Herdr, zsh, tmux, Neovim, and Ghostty configuration...\n'
node scripts/sync.mjs

if [ "$(uname -s)" = "Darwin" ]; then
  printf 'Configuring Handy dictation routing...\n'
  dotfiles/handy/install.sh
fi

printf '\nAgent setup is ready.\n'
