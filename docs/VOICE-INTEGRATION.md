# Voice Integration

This document describes the LiveKit voice integration for AI-assisted form filling.

## Overview

The voice integration enables users to interact with forms using natural speech. A voice AI agent (powered by LiveKit Agents SDK) listens to user speech, processes it through an LLM, and can execute form actions via RPC calls to the frontend.

## Current Status

**Infrastructure:**
- **LiveKit Server**: Using LiveKit Cloud (not self-hosted)
- **Voice Agent**: Runs locally during development (`livekit-service/`)
- **Production**: Agent will be deployed alongside formsurf (Upsun/Kubernetes)

**Why LiveKit Cloud?**
- Avoids running UDP/WebRTC infrastructure on GCP VMs
- Handles SSL, TURN servers, and global edge nodes automatically
- Agent connects to LiveKit Cloud from wherever it runs

## Design Philosophy

### Proxy Architecture

The voice agent does **not** run its own LLM inference. Instead, it **proxies** to formsurf's `/api/chat` endpoint:

```
User Speech → STT (Whisper) → Voice Agent → /api/chat → AI SDK → LLM
                                    ↑                              ↓
                                    └──── Tool Results ←───── Tool Calls
```

**Why proxy?**
1. **Single source of truth** - Same AI logic, tools, and prompts for text and voice
2. **Consistent behavior** - Both modes use the same system prompt, step limits, guardrails
3. **Easier maintenance** - Changes to AI behavior apply to both modes automatically

### Tool Result Loop

When the AI makes tool calls (e.g., "fill in my name as John"), the voice agent implements an iterative loop:

```
1. Call /api/chat → Get text + tool_calls
2. If client-side tool calls exist:
   a. Execute tools via RPC to frontend
   b. Collect results
   c. Resubmit to API with tool results (UIMessage format)
   d. Repeat until no more client-side tools
3. Stream all accumulated text to TTS
```

The loop terminates when:
- No more client-side tool calls are returned
- The AI SDK's `stepCountIs(5)` limit is reached (configured in formsurf)

## Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              Frontend (formsurf)                             │
├─────────────────────────────────────────────────────────────────────────────┤
│  ┌─────────────┐     ┌──────────────────┐     ┌─────────────────────────┐  │
│  │ ChatWidget  │────▶│ LiveKitProvider  │────▶│     VoiceSession        │  │
│  │ - voiceMode │     │ - Token gen      │     │ - useLiveKitTools       │  │
│  │ - messages  │     │ - Metadata pass  │     │   (RPC handlers)        │  │
│  └─────────────┘     └──────────────────┘     └─────────────────────────┘  │
│                                                          │                  │
│  ┌───────────────────────────────────────────────────────┼──────────────┐  │
│  │                    /api/chat                    ▼              │  │
│  │  ┌─────────────────┐     ┌─────────────────┐     ┌───────────────┐  │  │
│  │  │ Parse messages  │────▶│ convertToModel  │────▶│   streamText  │  │  │
│  │  │ (UIMessage fmt) │     │    Messages()   │     │   (AI SDK)    │  │  │
│  │  └─────────────────┘     └─────────────────┘     └───────────────┘  │  │
│  └──────────────────────────────────────────────────────────────────────┘  │
└─────────────────────────────────────────────────────────────────────────────┘
          │                              ▲
          │ WebSocket                    │ HTTP POST (NDJSON stream)
          ▼                              │
┌───────────────────────┐    ┌───────────────────────────────────────────────┐
│   LiveKit Cloud       │    │            Voice Agent (livekit-service)       │
│   - WebRTC            │    ├───────────────────────────────────────────────┤
│   - Audio routing     │◀──▶│  FormAssistant (llmNode override)             │
│   - RPC relay         │    │    ↓                                          │
└───────────────────────┘    │  ┌─────────────────────────────────────────┐  │
                             │  │  Tool Result Loop                       │  │
                             │  │  1. Call /api/chat                │  │
                             │  │  2. Collect text + tool_calls           │  │
                             │  │  3. Execute client tools via RPC        │  │
                             │  │  4. Resubmit with results → repeat      │  │
                             │  └─────────────────────────────────────────┘  │
                             │                                               │
                             │  Voice Pipeline: STT (Whisper) → TTS (11Labs) │
                             └───────────────────────────────────────────────┘
```

## Message Format: UIMessage vs ModelMessage

The AI SDK uses two message formats. Understanding this is critical:

| Format | Purpose | Roles | Tool Results |
|--------|---------|-------|--------------|
| **UIMessage** | UI state, storage, API input | `user`, `assistant`, `system` | `ToolUIPart`: `{ type: 'tool-editField', state, input, output }` |
| **ModelMessage** | LLM input (internal) | Includes `tool` | Array of content parts |

**Voice agent flow:**
1. Agent sends **UIMessage** format to `/api/chat`
2. API calls `convertToModelMessages(uiMessages)` → **ModelMessage**
3. `streamText()` sends to LLM
4. Response streamed back as NDJSON

## Message Sync

Voice transcriptions are synced to the AI SDK chat state for unified message history.

### How It Works

1. **LiveKit captures transcriptions** via `useSessionMessages()` hook
2. **useLiveKitMessageSync** converts LiveKit messages to AI SDK format
3. **Messages are prefixed** with `livekit-` for origin tracking
4. **Content updates** are detected and synced in real-time (streaming)

### Message ID Prefix

All voice messages use the `livekit-` prefix:

```typescript
// LiveKit message
{ id: "abc123", message: "Hello", from: { isLocal: true } }

// Converted to AI SDK message
{ id: "livekit-abc123", role: "user", parts: [{ type: "text", text: "Hello" }] }
```

This enables:
- **Deduplication** - Avoid syncing the same message twice
- **Origin tracking** - Identify voice vs text messages
- **Filtering** - UI can style/filter voice messages differently

### Streaming Updates

Voice transcriptions stream incrementally as the agent speaks. The sync hook:
- Tracks message content (not just IDs)
- Detects content changes for the same message ID
- Updates existing messages in-place

## Metadata Context

Form context is passed to the voice agent via participant metadata in the LiveKit token.

### Metadata Structure

```typescript
type ParticipantMetadata = {
  formId: string;           // Form being filled
  locale: string;           // User's locale (e.g., "en", "sv")
  availableFields: string[]; // Field names in the form
  systemPromptExtension?: string; // Additional instructions
};
```

### Flow

1. **Token Generation** (`formsurf/src/lib/livekit/actions.ts`)
   - Server Action generates LiveKit access token
   - Metadata is JSON-serialized and attached to token

2. **LiveKitProvider** passes metadata when requesting token:
   ```tsx
   <LiveKitProvider
     participantIdentity={participantIdentity}
     formId={formId}
     locale={locale}
     availableFields={availableFields}
   />
   ```
   
   Room name is derived from `formId` as `form-${formId}` in the token generation.

3. **Agent reads metadata** on participant connect:
   ```typescript
   const metadata = parseParticipantMetadata(participant.metadata);
   console.log('[FormAssistant] Form context:', metadata);
   ```

4. **Instructions are customized** based on metadata:
   ```
   FORM CONTEXT:
   - Form ID: user-registration
   - User locale: sv
   - Available fields: firstName, lastName, email, phone
   ```

## RPC Tool Execution

The voice agent executes form actions via LiveKit RPC, with an iterative loop for multi-step interactions.

### Available Tools

| Tool | Type | Description |
|------|------|-------------|
| `editField` | Client-side | Suggest a value for a field |
| `highlightField` | Client-side | Highlight a field visually |
| `navigateForm` | Client-side | Navigate multi-step forms |
| `getFormContext` | Client-side | Get current form state |
| `searchKnowledge` | Server-side | Query RAG knowledge base (no RPC needed) |

### Tool Result Loop

```
User: "Fill in my name as John"
         │
         ▼
┌─────────────────────────────────────────────────────────┐
│  Voice Agent calls /api/chat                      │
│  → AI returns: tool_call(editField, {name: "John"})     │
│  → No tool_result (client-side tool)                    │
└─────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────┐
│  Agent executes RPC: editField → Frontend               │
│  Frontend: suggestEdit("firstName", "John", "...")      │
│  Result: "Field updated successfully"                   │
└─────────────────────────────────────────────────────────┘
         │
         ▼
┌─────────────────────────────────────────────────────────┐
│  Agent resubmits to /api/chat with:               │
│  - Original user message                                │
│  - Assistant message with ToolUIPart (input + output)   │
│  → AI returns: "Done! I've filled in your name..."      │
└─────────────────────────────────────────────────────────┘
         │
         ▼
    TTS speaks response
```

### Frontend RPC Registration

```typescript
// useLiveKitTools hook registers handlers
room.registerRpcMethod("editField", editFieldHandler);
room.registerRpcMethod("highlightField", highlightFieldHandler);
room.registerRpcMethod("navigateForm", navigateFormHandler);
room.registerRpcMethod("getFormContext", getFormContextHandler);
room.registerRpcMethod("getFullFormContext", getFullFormContextHandler);
```

## Key Files

### Frontend (formsurf)

| File | Purpose |
|------|---------|
| `src/lib/livekit/actions.ts` | Token generation with metadata |
| `src/components/livekit/livekit-provider.tsx` | Session management |
| `src/components/livekit/voice-session.tsx` | Voice UI component |
| `src/hooks/use-livekit-message-sync.ts` | Message sync hook |
| `src/hooks/use-livekit-tools.tsx` | RPC handler registration |

### Voice Agent (livekit-service)

| File | Purpose |
|------|---------|
| `src/agent.ts` | FormAssistant, tools, metadata handling |

## Vision & Deployment

### Current State (Development)
- LiveKit Cloud handles signaling/media
- Voice agent runs locally (`pnpm dev` in livekit-service)
- formsurf runs locally with `/api/chat` endpoint

### Production Deployment
```
┌─────────────────────────────────────────────────────────────┐
│                     Upsun / Kubernetes                       │
│  ┌─────────────────────┐    ┌─────────────────────────────┐ │
│  │     formsurf        │    │      livekit-service        │ │
│  │   (Next.js app)     │◀──▶│     (Node.js agent)         │ │
│  │                     │    │                             │ │
│  │  /api/chat    │    │  Connects to LiveKit Cloud  │ │
│  └─────────────────────┘    └─────────────────────────────┘ │
└─────────────────────────────────────────────────────────────┘
                                        │
                                        ▼
                              ┌─────────────────────┐
                              │    LiveKit Cloud    │
                              │  (managed service)  │
                              └─────────────────────┘
```

**Why not self-host LiveKit?**
- WebRTC requires UDP, TURN servers, SSL certificates
- Complex firewall/networking on GCP VMs
- LiveKit Cloud abstracts all of this away

### Future Considerations
- **Scalability**: Agent can scale horizontally (one agent per room)
- **Latency**: Consider deploying agent closer to LiveKit Cloud region
- **Fallback**: Text chat always works if voice is unavailable

## Configuration

### Environment Variables

**formsurf/.env:**
```bash
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
```

**livekit-service/.env.local:**
```bash
LIVEKIT_URL=ws://localhost:7880
LIVEKIT_API_KEY=devkey
LIVEKIT_API_SECRET=secret
OPENAI_API_KEY=sk-...
ELEVEN_API_KEY=sk_...

# Optional — see "EU-Hosted STT Provider" below.
# Replace the placeholder host with your own Whisper-compatible endpoint.
# STT_BASE_URL=https://your-whisper-host.example.com/v1
# STT_MODEL=whisper-1
```

### EU-Hosted STT Provider

The OpenAI STT plugin is wire-compatible with any Whisper-style endpoint that
implements `POST /v1/audio/transcriptions`. To route speech recognition through
an EU-hosted provider (default for production data-residency reasons), set:

```bash
# livekit-service/.env.local
STT_BASE_URL=https://your-whisper-host.example.com/v1   # replace with your endpoint
STT_MODEL=whisper-1                # adjust to whatever model the endpoint serves
OPENAI_API_KEY=<token-the-endpoint-expects>
```

Behaviour:

- When `STT_BASE_URL` is set, the agent passes it to `new openai.STT({ baseURL })`
  and all transcription requests go to that host instead of `api.openai.com`.
  TTS (ElevenLabs) and the LLM proxy are unaffected.
- `OPENAI_API_KEY` is still required by the SDK — it sends a `Bearer` header on
  every request. Set it to whatever token the endpoint expects (or any non-empty
  string for an open endpoint).
- `STT_MODEL` defaults to `whisper-1`. If the EU endpoint exposes a different
  model name (e.g. `whisper-large-v3`), set `STT_MODEL` to match — otherwise the
  endpoint will return a 4xx.

Wiring is in `livekit-service/src/agent.ts` (`new openai.STT({ ..., baseURL })`).
There is no further configuration on the formsurf side; STT is fully owned by
the voice agent.

### Running Locally

1. Start LiveKit server:
   ```bash
   docker compose up livekit
   ```

2. Start the voice agent:
   ```bash
   cd livekit-service && pnpm dev
   ```

3. Start the frontend:
   ```bash
   cd formsurf && pnpm dev
   ```

4. Navigate to a form and click the microphone button to enable voice mode.

## Troubleshooting

### "Connecting to agent..." stuck

- Check that the voice agent is running (`pnpm dev` in livekit-service)
- Verify environment variables match between formsurf and livekit-service
- Check agent terminal for errors

### Messages not syncing

- Ensure `useSessionMessages()` is used (not `useChat()`)
- Check browser console for errors
- Verify the session is connected before syncing

### Agent not receiving metadata

- Check that metadata is passed to `generateLiveKitToken()`
- Verify `parseParticipantMetadata()` succeeds in agent logs
- Ensure participant is connected before agent starts

### RPC calls failing

- Check that `useLiveKitTools()` is called inside `VoiceSession`
- Verify `canPublishData: true` in token grants
- Check agent logs for RPC errors

### "Failed to convert messages to model messages"

This error occurs when tool results are not in the correct UIMessage format:
- Tool results must use `ToolUIPart` format: `{ type: 'tool-editField', state: 'output-available', input, output }`
- UIMessage roles can only be `user`, `assistant`, `system` (NOT `tool`)
- Check `appendToolResultsToMessages()` in agent.ts
