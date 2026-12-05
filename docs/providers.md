# Providers and subscriptions

Forge does not manage credentials. Pi owns provider login and renews stored credentials.

## Built-in Pi subscriptions

Use `/login` in Pi for the supported plans, including ChatGPT/Codex, GitHub Copilot, Kimi, Grok, Z.ai and others.

## Third-party providers

- `pi-nan-provider` adds NaN.builders via API key or `/login nan`; it is a credits/API-key provider, not a ChatGPT session.
- `@cortexkit/pi-openai-auth` exposes ChatGPT Plus/Pro through the Codex backend.
- `pi-claude-bridge` uses Claude Code as a model provider.

Review each provider's terms of service before using a subscription through a third-party bridge. Forge never stores or proxies provider secrets.
