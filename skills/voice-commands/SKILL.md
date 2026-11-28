---
name: voice-commands
description: Use when Philip asks to add, change, remove, or debug a spoken voice command (Handy's Shift+Right Alt shortcut), or asks what voice commands exist.
---

# Voice Commands

Holding Shift and tapping Right Alt in Handy records a spoken command instead of a chat message. The `handy-to-omp` bridge (a user systemd service on WSL) sees that the dictation came from that shortcut and runs `voice-command "<text>"`. That calls a local decision model (Together AI's Tev1, a Jev-style "System One" model) through Ollama's `/v1/systemone` API: the request is the state, and the commands in `~/agent-config/dotfiles/voice-commands/commands.json` are the options of one Choice question, plus "none". The top option runs only when its probability is at least 0.6. Ollama's Choice questions take at most 26 options.

## Add or change a command

Edit `dotfiles/voice-commands/commands.json` in `~/agent-config`. Each entry is an id with:

- `description`: what it does, in the words he might say. The model matches on this, so name the thing and the action clearly (for example "Office lamp: turn off").
- `run`: a shell command. `~/.local/bin` is on the PATH, so `hue-room` and other launchers work.

Then check the match without running it: `voice-command --dry-run "<a phrase he might say>"`. It prints the top three options with their probabilities. Try a near-miss phrase too, such as the opposite action. Commit and push the change as usual for agent-config.

## Debug

- `journalctl --user -u handy-to-omp -n 30` shows each dictation, whether it ran as a voice command, and the option probabilities `voice-command` printed.
- A request below the confidence bar prints `Not running anything`. A failed model call means Ollama on Windows isn't running.
- The model is `tev1:4b-q4_K_M` (about 4 GB of VRAM), kept loaded for 24 hours after each use; the first command after that takes a few seconds longer.
