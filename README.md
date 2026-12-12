# Agent Config

Personal agent instructions, skills, Herdr, tmux, terminal, and editor setup. The repository is designed to be cloned onto a new machine and safely re-applied as the setup evolves.

## Fresh machine

Prerequisites: Git, Node.js, npm, and [OMP](https://github.com/can1357/oh-my-pi) (`brew install can1357/tap/omp`). Herdr, Ghostty, tmux, and Neovim are optional but recommended.

```bash
git clone https://github.com/pgeske/agent-config.git ~/agent-config
cd ~/agent-config
./bootstrap.sh
```

Ensure `~/.local/bin` is early in your shell `PATH`, then run `omp` and configure authentication with `omp login`.

### Linux and WSL

On Windows, use this setup inside WSL2 Ubuntu rather than natively. Without Homebrew, install OMP with `curl -fsSL https://omp.sh/install | PI_INSTALL_DIR="$HOME/.local/share/omp/bin" sh`, because the shared launcher occupies `~/.local/bin/omp`. The zsh config needs `fzf` (0.48+) and `zoxide`. Put machine-specific shell setup, such as nvm or aliases, in `~/.zshrc.local`; the shared `.zshrc` sources it.

## Updating later

```bash
cd ~/agent-config
git pull --ff-only
./bootstrap.sh
```

`bootstrap.sh` is idempotent. It installs this repository's dev dependencies, links shared skills and `AGENTS.md` into supported agents (OMP, Claude Code, Codex, OpenCode), and syncs Herdr, zsh, tmux, Neovim, and Ghostty configuration. Existing dotfiles are backed up as `.bak-<timestamp>` before replacement. Preview changes with `npm run sync:dry-run`.

## OMP

The `~/.local/bin/omp` launcher wraps Homebrew's binary, falls back to `~/.local/share/omp/bin/omp` when Homebrew is absent, and honors `OMP_BINARY` when set. An optional machine-local `~/.config/omp/ca.pem` adds private CA trust for OMP without disabling certificate verification or changing global trust. An existing `NODE_EXTRA_CA_CERTS` takes precedence.

`dotfiles/omp/PERSONALITY.md` replaces OMP's default terse-engineer persona, which tells the model to skip summaries and assume a technical reader. The reply format itself (answer first, plain words, short) lives in the Communication section of `AGENTS.md`, so every agent shares it.

OMP's `config.yml`, `models.yml`, credential database, and `mcp.json` stay machine-local and are not touched by sync.

To use the lighter [GPT-6.3 Astra prompt](dotfiles/omp/templates/gpt-6.3-astra.md) after bootstrap, merge these settings into `~/.omp/agent/config.yml` and restart OMP. The template only affects GPT-6.3 Astra. Medium verbosity applies to OpenAI Responses and Codex models.

```yaml
textVerbosity: medium
systemPromptTemplates:
  gpt-6.3-astra: ~/.omp/agent/templates/gpt-6.3-astra.md
```

The template follows [OpenAI's prompting guidance](https://developers.openai.com/api/docs/guides/latest-model/gpt-6.3-astra#prompting-best-practices). An explicit system prompt, `SYSTEM.md` or `SYSTEM_TEMPLATE.md` takes precedence. Remove the `gpt-6.3-astra` entry to go back to OMP's default prompt.

In tmux, each tab ends with an omp status mark: omp's own animated spinner (yellow) while omp works, a green `●` when a turn finishes or omp asks a question while you're elsewhere, and nothing once you've seen it. Opening the tab clears the dot; the tab you're on only ever shows the spinner. tmux never beeps for these bells. Turns that stop with an error only get the dot if omp's `error.notify` setting is on (off by default). The same marks show in the `prefix + k` window picker.

## Herdr

Install [Herdr](https://herdr.dev) separately (config verified with 0.8.2). Only `config.toml` is managed, not the whole Herdr directory. The config keeps Ctrl+A, Cmd+Shift+[ / ] tab switching, Ctrl+N new tab, symbol status indicators, in-Herdr notifications, and the built-in Dracula theme. Herdr is the default subagent launcher: fresh named agents in new unfocused tabs, with isolated worktrees for file changes.

No installer reloads Herdr, stops agents, or changes session state. Run `herdr server reload-config` yourself when ready to apply config changes without closing panes.

## Managed configuration

`npm run sync` manages:

- `dotfiles/omp/bin/omp` → `~/.local/bin/omp`
- `dotfiles/omp/PERSONALITY.md` → `~/.omp/agent/PERSONALITY.md`
- `dotfiles/omp/templates/gpt-6.3-astra.md` → `~/.omp/agent/templates/gpt-6.3-astra.md`
- `dotfiles/omp/extensions/antigravity-prompt-relocate.ts` → `~/.omp/agent/extensions/antigravity-prompt-relocate.ts` (moves omp's prompt out of the system instruction for `antigravity-cli`, which Google otherwise rejects with a false 429)
- `dotfiles/bin/deploy-filmstream` → `~/.local/bin/deploy-filmstream`
- `dotfiles/bin/hue-room` → `~/.local/bin/hue-room`
- `dotfiles/bin/voice-command` → `~/.local/bin/voice-command` (controls Home Assistant by voice; extra shell shortcuts live in `dotfiles/voice-commands/commands.json`)
- `dotfiles/zsh/zshrc` → `~/.zshrc`
- `dotfiles/tmux/tmux.conf` → `~/.tmux.conf`
- `dotfiles/tmux/tmux.conf.local` → `~/.tmux.conf.local`
- `dotfiles/nvim/` → `~/.config/nvim/` on macOS/Linux or `%LOCALAPPDATA%\nvim\` on Windows
- `dotfiles/ghostty/config` → `~/.config/ghostty/config`
- `dotfiles/herdr/config.toml` → `~/.config/herdr/config.toml` on macOS/Linux or `%APPDATA%\herdr\config.toml` on Windows
- `dotfiles/handy/bin/handy-paste` → `~/.local/bin/handy-paste` (macOS)
- `dotfiles/hammerspoon/init.lua` → `~/.hammerspoon/init.lua` (macOS)

Static files use symlinks on macOS/Linux and copies on Windows.

On macOS, `bootstrap.sh` also configures Handy to use `~/.local/bin/handy-paste` as its external paste script and runs Hammerspoon: `Right Command` dictates into the active Relay `omp` pane and presses Enter, while `Shift + Right Command` (to start or stop a recording) pastes directly at the current cursor without pressing Enter.

Keep API keys, OAuth tokens, MCP credentials, and Herdr session state outside git.

## Safe testing

Run config sync against a fake home:

```bash
npm run sync:dry-run -- --home /tmp/agent-home --config-home /tmp/agent-home/.config --mode copy
```

## Development

```bash
npm ci --ignore-scripts
npm run typecheck
npm test
```
