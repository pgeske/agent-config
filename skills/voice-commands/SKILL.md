---
name: voice-commands
description: Use when Philip asks to add, change, or debug spoken voice commands (Handy's Ctrl+Shift+Space shortcut), asks what they can control, or a voice command did the wrong thing.
---

# Voice Commands

On Windows, Ctrl+Shift+Space in Handy records a spoken command instead of a chat message. The `handy-to-omp` bridge (a user systemd service on WSL) sees that the dictation came from that shortcut and runs `voice-command "<text>"`. Right Command (Right Alt) now belongs to Relay Home for dictation; Shift with that key leaves a draft, not a voice command.

`voice-command` controls everything in Home Assistant with no per-command setup:

1. It reads every available Home Assistant entity (lights, scenes, vacuums, TV, switches, automations, and more) at request time, grouped by device. New devices work automatically.
2. A local decision model, Together AI's Tev1 (`tev1:4b-q4_K_M` through Ollama's Jev-style `/v1/systemone` API), answers Choice questions: which device, then which of its actions. Devices with more than 23 actions (such as Automations) get an extra question for the entity first.
3. Numbers ("set the office to 10%", "TV volume to twenty") come from the request text, not the model. A light color is one more Choice over the `COLORS` and `WHITE_TONES` palette in `voice-command`, so add a color there if he asks for one it lacks.
4. Nothing runs unless the model gives its choice a probability of at least 0.5, and "none" is always an option.

It calls Home Assistant at `http://debian:8123` with the long-lived token in `~/.config/voice-command/ha-token` on WSL (named `voice-command` in Home Assistant; revoke it there). The token never goes in this repo.

## Check or debug

- `voice-command --list` prints every device and action the model can choose from.
- `voice-command --dry-run "<phrase>"` prints each question's top three options with probabilities, then what it would call, without running it.
- `journalctl --user -u handy-to-omp -n 30` shows real dictations and the same output.
- A wrong pick usually means unclear option wording. Fix the descriptions in `voice-command` (for example `DOMAIN_PHRASES` or the action text) rather than special-casing a phrase, then rerun a handful of dry-run phrases, including near misses and things that should match nothing.

## Shell shortcuts

For things outside Home Assistant, add an entry to `dotfiles/voice-commands/commands.json` in `~/agent-config`: an id with a `description` (what it does, in words he might say) and `run` (a shell command; `~/.local/bin` is on the PATH). They are offered together as one more device. Commit and push as usual for agent-config.
