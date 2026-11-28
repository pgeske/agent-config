---
name: voice-commands
description: Use when Philip asks to add, change, remove, or debug a spoken voice command (Handy's Shift+Right Alt shortcut), or asks what voice commands exist.
---

# Voice Commands

Holding Shift and tapping Right Alt in Handy records a spoken command instead of a chat message. The `handy-to-omp` bridge (a user systemd service on WSL) sees that the dictation came from that shortcut and runs `voice-command "<text>"`. A small local Ollama model picks the closest entry in `~/agent-config/dotfiles/voice-commands/commands.json` and runs it.

## Add or change a command

Edit `dotfiles/voice-commands/commands.json` in `~/agent-config`. Each entry is an id with:

- `description`: what it does, in the words he might say. The model matches on this, so name the thing and the action clearly (for example "Office lamp: turn off").
- `run`: a shell command. `~/.local/bin` is on the PATH, so `hue-room` and other launchers work.

Then check the match without running it: `voice-command --dry-run "<a phrase he might say>"`. Try a near-miss phrase too, such as the opposite action. Commit and push the change as usual for agent-config.

## Debug

- `journalctl --user -u handy-to-omp -n 30` shows each dictation, whether it ran as a voice command, and what `voice-command` printed.
- No match prints `No command matches ...`. A failed model call means Ollama on Windows isn't running.
- The model is `qwen2.5:3b`, kept loaded for 24 hours after each use; the first command after that takes a few seconds longer.
