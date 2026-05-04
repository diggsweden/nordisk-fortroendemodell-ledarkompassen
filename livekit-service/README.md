# LiveKit Voice Agent (Self-Hosted)

A voice AI agent for the AI-Core project, configured for **self-hosted LiveKit** deployment.

Based on the [LiveKit Agents Starter](https://github.com/livekit-examples/agent-starter-node), adapted to use model plugins instead of LiveKit Cloud Inference.

## Features

- Voice AI assistant with STT → LLM → TTS pipeline
- **Self-hosted compatible** - uses model plugins, not LiveKit Inference
- Integrated with project's docker-compose for local development
- [Silero VAD](https://docs.livekit.io/agents/build/turns/vad/) for voice activity detection
- Integrated [metrics and logging](https://docs.livekit.io/agents/build/metrics/)
- Dockerfile ready for [production deployment](https://docs.livekit.io/agents/ops/deployment/)

## Model Configuration

| Component | Provider   | Default Model     | Env Variable         | Plugin                              |
| --------- | ---------- | ----------------- | -------------------- | ----------------------------------- |
| **STT**   | OpenAI     | whisper-1         | `STT_MODEL`          | `@livekit/agents-plugin-openai`     |
| **LLM**   | OpenAI     | gpt-4o-mini       | `LLM_FALLBACK_MODEL` | `@livekit/agents-plugin-openai`     |
| **TTS**   | ElevenLabs | eleven_flash_v2_5 | `TTS_MODEL`          | `@livekit/agents-plugin-elevenlabs` |

Models can be configured via environment variables without code changes. You can also swap providers by modifying `src/agent.ts`. See [available plugins](https://docs.livekit.io/agents/models/#plugins).

This starter app is compatible with any [custom web/mobile frontend](https://docs.livekit.io/agents/start/frontend/) or [SIP-based telephony](https://docs.livekit.io/agents/start/telephony/).

## Coding agents and MCP

This project is designed to work with coding agents like [Cursor](https://www.cursor.com/) and [Claude Code](https://www.anthropic.com/claude-code).

To get the most out of these tools, install the [LiveKit Docs MCP server](https://docs.livekit.io/mcp).

For Cursor, use this link:

[![Install MCP Server](https://cursor.com/deeplink/mcp-install-light.svg)](https://cursor.com/en-US/install-mcp?name=livekit-docs&config=eyJ1cmwiOiJodHRwczovL2RvY3MubGl2ZWtpdC5pby9tY3AifQ%3D%3D)

For Claude Code, run this command:

```
claude mcp add --transport http livekit-docs https://docs.livekit.io/mcp
```

For Codex CLI, use this command to install the server:

```
codex mcp add --url https://docs.livekit.io/mcp livekit-docs
```

For Gemini CLI, use this command to install the server:

```
gemini mcp add --transport http livekit-docs https://docs.livekit.io/mcp
```

The project includes a complete [AGENTS.md](AGENTS.md) file for these assistants. You can modify this file to suit your needs. To learn more about this file, see [https://agents.md](https://agents.md).

## Dev Setup

This project uses [pnpm](https://pnpm.io/) as the package manager.

### 1. Install dependencies

```console
cd livekit-service
pnpm install
```

### 2. Start LiveKit server

From the project root, start the self-hosted LiveKit server:

```console
docker compose up livekit
```

### 3. Configure environment

Copy `.env.example` to `.env.local`:

```console
cp .env.example .env.local
```

Fill in the required API keys:

| Variable             | Required | Description                                                       |
| -------------------- | -------- | ----------------------------------------------------------------- |
| `LIVEKIT_URL`        | Yes      | Pre-configured for local: `ws://localhost:7880`                   |
| `LIVEKIT_API_KEY`    | Yes      | Pre-configured for local: `devkey`                                |
| `LIVEKIT_API_SECRET` | Yes      | Pre-configured for local: `secret`                                |
| `OPENAI_API_KEY`     | Yes      | For STT and LLM - [Get key](https://platform.openai.com/api-keys) |
| `ELEVEN_API_KEY`     | Yes      | For TTS - [Get key](https://elevenlabs.io/app/settings/api-keys)  |

## Run the agent

Before your first run, you must download certain models such as [Silero VAD](https://docs.livekit.io/agents/build/turns/vad/) and the [LiveKit turn detector](https://docs.livekit.io/agents/build/turns/turn-detector/):

```console
pnpm run download-files
```

To run the agent during development, use the `dev` command:

```console
pnpm run dev
```

In production, use the `start` command:

```console
pnpm run start
```

## Frontend & Telephony

Get started quickly with our pre-built frontend starter apps, or add telephony support:

| Platform         | Link                                                                                                                | Description                                        |
| ---------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **Web**          | [`livekit-examples/agent-starter-react`](https://github.com/livekit-examples/agent-starter-react)                   | Web voice AI assistant with React & Next.js        |
| **iOS/macOS**    | [`livekit-examples/agent-starter-swift`](https://github.com/livekit-examples/agent-starter-swift)                   | Native iOS, macOS, and visionOS voice AI assistant |
| **Flutter**      | [`livekit-examples/agent-starter-flutter`](https://github.com/livekit-examples/agent-starter-flutter)               | Cross-platform voice AI assistant app              |
| **React Native** | [`livekit-examples/voice-assistant-react-native`](https://github.com/livekit-examples/voice-assistant-react-native) | Native mobile app with React Native & Expo         |
| **Android**      | [`livekit-examples/agent-starter-android`](https://github.com/livekit-examples/agent-starter-android)               | Native Android app with Kotlin & Jetpack Compose   |
| **Web Embed**    | [`livekit-examples/agent-starter-embed`](https://github.com/livekit-examples/agent-starter-embed)                   | Voice AI widget for any website                    |
| **Telephony**    | [📚 Documentation](https://docs.livekit.io/agents/start/telephony/)                                                 | Add inbound or outbound calling to your agent      |

For advanced customization, see the [complete frontend guide](https://docs.livekit.io/agents/start/frontend/).

## Using this template repo for your own project

Once you've started your own project based on this repo, you should:

1. **Check in your `pnpm-lock.yaml`**: This file is currently untracked for the template, but you should commit it to your repository for reproducible builds and proper configuration management. (The same applies to `livekit.toml`, if you run your agents in LiveKit Cloud)

2. **Remove the git tracking test**: Delete the "Check files not tracked in git" step from `.github/workflows/tests.yml` since you'll now want this file to be tracked. These are just there for development purposes in the template repo itself.

## Deploying to Production (Upsun)

This project deploys to Upsun as a worker alongside the main formsurf application. The LiveKit media server runs separately (e.g. on a VM at `livekit.example.com`).

### Architecture

```
┌─────────────┐      WebRTC       ┌──────────────────────┐
│   Browser   │◄────────────────►│  LiveKit Server (VM) │
└─────────────┘                   │ livekit.example.com  │
                                  └──────────┬───────────┘
                                             │ WebSocket (TCP)
                                             ▼
                                  ┌──────────────────────┐
                                  │   Voice Agent        │
                                  │   (Upsun Worker)     │
                                  └──────────────────────┘
```

The agent connects to the LiveKit server via WebSocket—no UDP required.

### Configuration

The agent is defined in `.upsun/config.yaml` as a worker application. Non-secret environment variables are set there.

### Setting Variables

Set environment variables via Upsun CLI:

```bash
# LiveKit connection
upsun variable:create --name LIVEKIT_URL --value "wss://your-livekit-host.example.com"
upsun variable:create --name LIVEKIT_API_KEY --value "your-api-key"
upsun variable:create --name LIVEKIT_API_SECRET --value "your-secret" --sensitive true

# Model provider keys
upsun variable:create --name OPENAI_API_KEY --value "sk-..." --sensitive true
upsun variable:create --name ELEVEN_API_KEY --value "..." --sensitive true
```

### Deploying Updates

The agent deploys automatically when you push:

```bash
git push
```

### Viewing Logs

```bash
upsun log --worker agent -A livekit-agent
```

For general LiveKit deployment info, see the [deploying to production](https://docs.livekit.io/agents/ops/deployment/) guide.

## Self-hosted vs LiveKit Cloud

This project is configured for **self-hosted LiveKit**. Key differences from LiveKit Cloud:

| Feature            | Self-Hosted (current)           | LiveKit Cloud               |
| ------------------ | ------------------------------- | --------------------------- |
| Model access       | Via plugins + provider API keys | LiveKit Inference (unified) |
| Noise cancellation | Not available                   | Built-in                    |
| Turn detection     | Silero VAD only                 | Advanced multilingual       |
| Billing            | Pay providers directly          | Unified LiveKit billing     |

To switch to LiveKit Cloud, see the [original template](https://github.com/livekit-examples/agent-starter-node).

For production self-hosting with SSL/TLS, see the [self-hosting guide](https://docs.livekit.io/home/self-hosting/).

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
