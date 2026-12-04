#!/usr/bin/env bash
# Configures Handy on macOS to route pastes through ~/.local/bin/handy-paste,
# pins its microphone to the built-in one, and ensures Hammerspoon is running
# with the synced init.lua.
#
# Handy follows the system default input otherwise, which macOS switches to
# AirPods whenever they connect. Recording from AirPods drops them into
# call mode (Bluetooth SCO), which makes music and game audio stutter.
set -euo pipefail

SETTINGS_FILE="$HOME/Library/Application Support/com.pais.handy/settings_store.json"
SCRIPT_PATH="$HOME/.local/bin/handy-paste"
MICROPHONE="MacBook Pro Microphone"

if [ ! -f "$SETTINGS_FILE" ]; then
  printf 'Skipping Handy setup: %s not found.\n' "$SETTINGS_FILE"
  exit 0
fi

needs_update="$(
  node -e '
    const fs = require("node:fs");
    const data = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
    const s = data.settings || {};
    const ok =
      s.paste_method === "external_script" &&
      s.external_script_path === process.argv[2] &&
      s.selected_microphone === process.argv[3];
    process.stdout.write(ok ? "no" : "yes");
  ' "$SETTINGS_FILE" "$SCRIPT_PATH" "$MICROPHONE"
)"

if [ "$needs_update" = "yes" ]; then
  handy_was_running=0
  if pgrep -x handy >/dev/null 2>&1; then
    handy_was_running=1
    printf 'Stopping Handy to update settings_store.json...\n'
    pkill -x handy || true
    for _ in $(seq 1 30); do
      pgrep -x handy >/dev/null 2>&1 || break
      sleep 0.2
    done
  fi

  node -e '
    const fs = require("node:fs");
    const file = process.argv[1];
    const scriptPath = process.argv[2];
    const microphone = process.argv[3];
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    data.settings = data.settings || {};
    data.settings.paste_method = "external_script";
    data.settings.external_script_path = scriptPath;
    data.settings.selected_microphone = microphone;
    const tmp = `${file}.tmp.${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n", "utf8");
    fs.renameSync(tmp, file);
  ' "$SETTINGS_FILE" "$SCRIPT_PATH" "$MICROPHONE"

  if [ "$handy_was_running" = "1" ] && [ -d "/Applications/Handy.app" ]; then
    printf 'Restarting Handy...\n'
    open -g -a "/Applications/Handy.app" --args --start-hidden
  fi
fi

# Start or reload Hammerspoon if installed so Shift+Right Command is active immediately.
hammerspoon_app=""
if [ -d "$HOME/Applications/Hammerspoon.app" ]; then
  hammerspoon_app="$HOME/Applications/Hammerspoon.app"
elif [ -d "/Applications/Hammerspoon.app" ]; then
  hammerspoon_app="/Applications/Hammerspoon.app"
fi

if [ -n "$hammerspoon_app" ]; then
  if pgrep -x Hammerspoon >/dev/null 2>&1; then
    if [ -x /opt/homebrew/bin/hs ]; then
      /opt/homebrew/bin/hs -c 'hs.reload()' >/dev/null 2>&1 || true
    fi
  else
    printf 'Starting Hammerspoon...\n'
    open -g -a "$hammerspoon_app"
  fi
fi
