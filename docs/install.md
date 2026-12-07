# Install

## Requirements

- Node.js >= 22.19.0
- Pi coding agent, pinned and tested against 1.8.0

## Install Pi

Recommended, user-space managed install:

```bash
curl -fsSL https://pi.dev/install.sh | sh
pi --version
```

Alternative npm install (dependencies are not pinned):

```bash
npm install -g --ignore-scripts @earendil-works/pi-coding-agent@1.8.0
```

On DevBox no `sudo` is needed: Node 24 is provided by Mise and `~/.local/bin` is already on `PATH`.

## Log in to a provider

Run `pi` and use `/login`, or log in from the CLI:

```bash
pi auth login <provider> --no-browser   # device code on a remote box
pi auth login <provider> --api-key      # paste an API key
pi --list-models
```

Credentials are stored in `~/.pi/agent/auth.json`. Environment variables such as `ANTHROPIC_API_KEY`, `OPENAI_API_KEY` or `OPENROUTER_API_KEY` also work.

## Install forge-pi

The npm package is not published yet, so install from the local checkout:

```bash
cd /path/to/forge-pi
npm install
npm run build
pi install /absolute/path/to/forge-pi
pi list
```

`pi install` loads the local directory without copying it. Rebuild after pulling changes (`npm run build`) and run `/reload` inside Pi. If the checkout moves, reinstall it.

Project-local alternative, after granting project trust:

```bash
pi install --local /absolute/path/to/forge-pi
```

## Recommended companion packages

```bash
pi install npm:pi-lens          # LSP, lint and typecheck feedback
pi install npm:pi-usage         # usage, limits and cost
pi install npm:pi-web-access    # web search and URL/PDF/GitHub context
```

Optional:

- `pi install npm:pi-mcp-adapter` for OAuth/stdio/HTTP MCP servers.
- Install Engram separately if you want persistent memory; Forge does not bundle it.
- `@juicesharp/rpiv-ask-user-question`, `@juicesharp/rpiv-todo` and `@plannotator/pi-extension` for extra UX.
- `pi-permission-system`, Gondolin or `pi-deltabox` when you need stronger isolation.

## Activate

Run `/forge` in the project session. The root is restricted to routing tools; all file work goes to subagents.

Useful checks:

```text
/forge:doctor
/forge:agents
/forge:models
/forge:runs
```

## Optional Forge receipts

The evidence bridge shells out to the `forge-ai` CLI when it is available. If it is not installed, evidence tools return a typed not-found error; the rest of the plugin still works.
