# Architecture

How Nova is put together: its layers, how a request flows through the AI, where data lives, and the rules that keep it private.

## Contents

- [Overview](#overview)
- [How a request works](#how-a-request-works)
- [AI provider layer](#ai-provider-layer)
- [Data](#data)
- [Music](#music)
- [Privacy and safety rules](#privacy-and-safety-rules)
- [Platform differences](#platform-differences)

## Overview

Nova runs entirely on the phone. There's no backend: the app talks directly to the AI provider you configure.

```mermaid
flowchart LR
  UI["Screens<br/>src/app"] --> Stores["Zustand stores<br/>src/store"]
  Stores --> Agent["Agent loop<br/>src/ai/agent.ts"]
  Agent --> LLM["chat()<br/>src/ai/llm.ts"]
  LLM --> Provider[("AI provider<br/>OpenAI-compatible or Anthropic")]
  Agent --> Tools["Tools<br/>src/ai/tools"]
  Tools --> Repos["Repositories<br/>src/db"]
  Tools --> Services["Device services<br/>src/services"]
  UI --> Repos
  Repos --> DB[("SQLite<br/>nova.db")]
```

| Layer | Location | Responsibility |
| --- | --- | --- |
| Screens | `src/app/` | Expo Router routes. Thin: they call stores, repositories and services, never raw SQL |
| Stores | `src/store/` | Chat state and streaming, providers, the private-notes lock, a notes change signal |
| AI | `src/ai/` | Provider adapters, the agent loop, tools, the system prompt |
| Repositories | `src/db/` | All SQL, one file per table, plus migrations |
| Services | `src/services/` | Device features: reminders (`expo-notifications`), photo attachments (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`), voice typing (`expo-speech-recognition`), music library and player (`expo-audio`, `expo-document-picker`) |
| Native module | `modules/nova-media/` | Nova's own Kotlin module: reads songs and tags from Android's MediaStore, and tags of imported files |
| Helpers | `src/lib/` | Secure keys, confirmation dialogs, device unlock, formatting |

The screens and the AI use the **same repositories**, so a note the AI creates is exactly like one you type.

## How a request works

The AI never touches data directly. It asks for a tool, the app runs it, and the result goes back to the model until it gives a final answer.

```mermaid
sequenceDiagram
    participant You
    participant Chat as Chat store
    participant Agent as Agent loop
    participant LLM as AI provider
    participant Tool as Tools and repositories
    You->>Chat: "Note that the bill is due on the 15th"
    Chat->>Agent: Recent messages, system prompt, memories, instructions
    Agent->>LLM: chat() with the tool list
    LLM-->>Agent: Call create_note
    Agent->>Tool: Run it (asks you first if destructive)
    Tool-->>Agent: Small JSON result
    Agent->>LLM: Send the result back
    LLM-->>Agent: "Saved a note: Electricity bill"
    Agent-->>You: Streamed reply and a tool card
```

- **Context**: the last 20 messages are sent, extended back to the start of the turn so a tool result is never separated from its call (`historyStart` in `src/ai/prompt.ts`).
- **Summaries**: older messages aren't lost. Once at least 4 un-summarised messages have dropped out of the window, a short background request (up to 400 tokens) folds them into the chat's running summary (`src/ai/summary.ts`), which goes into the system prompt. Tool results are left out. Until the next batch, up to 3 dropped messages are in neither the window nor the summary.
- **Photos**: attached photos are resized to at most 1568 px and saved as JPEG in the app's `attachments/` folder; the message stores only their paths. When a request is built (`src/ai/history.ts`), the newest 4 photos in the window are read as base64 and sent: `image_url` data URIs for OpenAI-format services, `image` blocks before the text for Anthropic. Older photos are replaced by a note. Photo files no chat uses any more are removed when the app starts.
- **Loop cap**: at most 5 rounds of tool calls per request.
- **Tools never throw**: failures return `{ error }` and declined actions `{ declined }`, so the model can explain what happened.
- **Saved as it goes**: each reply and tool result is stored as soon as it exists, so a chat reopens with its tool cards intact.
- **Titles**: after the first answer in a chat, a separate short request (up to 256 tokens) asks the model for a 2–6 word title.

## AI provider layer

`src/ai/llm.ts` exposes `chat()` and `listModels()`, the only ways to reach a provider. Two adapters in `src/ai/providers/` cover every service:

| Adapter | Used by |
| --- | --- |
| `openai.ts` | OpenAI and every OpenAI-compatible service (Gemini, OpenRouter, Groq, DeepSeek, Ollama, LM Studio, custom) |
| `anthropic.ts` | Anthropic's Messages API |

They stream Server-Sent Events (`sse.ts`) and handle tool calls that arrive in pieces. They also pick up reasoning from either a separate field or `<think>…</think>` tags (`think.ts`), and report when a reply hit the 4,096-token limit. If a model rejects tools, `chat()` retries without them and remembers that for the rest of the session.

## Data

Everything lives in one SQLite database, `nova.db`. Timestamps are Unix milliseconds.

| Table | Holds |
| --- | --- |
| `conversations` | Chats: title, created and updated times, running summary and the last message it covers |
| `messages` | User, assistant and tool messages. `content` is JSON: text, photo paths, model, reasoning, tool calls or results |
| `providers` | Saved AI services: name, format, base URL, model. No keys |
| `memories` | Facts the AI saved with `remember` |
| `notes` | Title, body, private flag, written by `user` or `ai` |
| `tracks` | Music library: content URI or file path, title, artist, album, length, `device` or `imported` |
| `notes_fts` | FTS5 full-text index of `notes`, kept in sync by triggers |
| `settings` | Key-value settings |

**Not in the database:**
- **API keys** live in `expo-secure-store`.
- **Reminders** live in the system's notification schedule; each carries its text and time in its data.

**Migrations** (`src/db/migrate.ts`) are numbered and applied in order using `PRAGMA user_version`, so updating the app never wipes data. Never edit a migration that has shipped; add a new one.

## Music

- **Library**: `src/services/musicLibrary.ts` reads the phone's songs through `modules/nova-media` (a query of Android's MediaStore, which has already read each file's tags) and syncs them into `tracks` (`syncDeviceTracks`: new songs added, tags updated, missing songs removed, ids kept). Imported files are copied into the app's `music/` folder and their tags read with Android's `MediaMetadataRetriever`. `expo-media-library` isn't used because it has no artist or album for audio.
- **Player**: `src/services/player.ts` keeps one `expo-audio` playlist for the whole app and a small Zustand store (`usePlayer`) for the screens. `playTracks(tracks, { startAt, shuffle })` replaces the queue; shuffle orders the queue in Nova, with the chosen song first. The Music screens use it now, and the AI music tools will too.
- **Background and lock screen**: `expo-audio`'s config plugin adds Android's media-playback foreground service. Each new queue calls `setActiveForLockScreen` with next and previous buttons; without it Android stops background audio after about three minutes. The lock-screen details are sent again whenever the song changes, including changes made from the lock screen or headphones.
- **Rebuilding the queue**: a new list is built around the chosen song (added first, the rest inserted before and after it), and shuffle on or off removes every other song and puts them back around the current one, so the song never stops. Nova records the new queue before the rebuild and ignores the playlist's reports until its song count matches, so the lock screen never flashes another song.
- **Matching** (`src/lib/musicMatch.ts`, spec §10.2): songs containing every word of the request (SQL `LIKE` over title, artist and album) are ranked: whole-title and whole-artist matches first, then word starts, then words inside other words, with the title weighted above the artist and the artist above the album. If no song contains every word, the whole library is ranked by edit distance instead, so "arjit sing" finds Arijit Singh; words under four letters must match exactly. Vowel signs in Indian scripts are kept, so Devanagari and Gujarati titles match too. Written in-house instead of adding Fuse.js.
- **AI tools** (`src/ai/tools/music.ts`): `search_music`, `play_music` (query, `track_ids` or nothing for the whole library shuffled; up to 500 songs), `control_playback` (pause, resume, next, previous) and `now_playing`. They use the same player as the Music tab, so whatever the AI starts appears in the mini player and on the lock screen. No match is reported plainly rather than playing something unrelated.
- **Audio focus**: `doNotMixPersistent`. Other music apps stop rather than resume over Nova; a phone call is a temporary loss, so Nova pauses and carries on afterwards. Unplugging headphones pauses it.

## Privacy and safety rules

These are enforced in code, not left to the prompt.

- **Private notes never reach the AI.** Every note query takes an explicit `includePrivate` choice. The note tools always pass `false`. The Notes list passes `true` only while notes are unlocked, and the editor hides a private note's text while locked. A private note looks to the AI exactly like a missing one. `test/notesPrivacy.test.ts` proves this; see [testing.md](testing.md).
- **Private notes need the owner.** Viewing them asks for fingerprint, face or screen lock (`src/lib/unlock.ts`), and they lock again when the app goes to the background (`src/store/privacyStore.ts`).
- **Only what's needed leaves the phone**: recent messages, memories, custom instructions and whatever a tool returns, never whole tables.
- **Destructive actions need confirmation.** `forget`, `cancel_reminder` and `delete_note` ask on screen first, and a "no" goes back to the model.
- **Tool output is data, not instructions.** The system prompt says so, and destructive actions still need confirmation, which limits prompt injection from stored content.
- **API keys** stay in secure storage and are sent only to their own provider.

## Platform differences

Files ending in `.web.ts` replace their native twin in the web preview:

| Module | Android | Web preview |
| --- | --- | --- |
| `lib/secrets` | `expo-secure-store` | `localStorage` |
| `lib/confirm` | System alert | Dialog drawn by the app |
| `lib/unlock` | Fingerprint, face or screen lock | Dialog stand-in (protects nothing) |
| `services/reminders` | `expo-notifications` | Unavailable |
| `services/dictation` | The phone's speech service (Google's on Android) | The browser's speech API, where it has one |
| `services/musicLibrary` | Phone's songs and imported files | No phone library; imported songs kept in the database as data URIs |
| `services/attachments` | Photo files in the app's storage | Photos kept inside the message as data URIs |

The web build's SQLite has no FTS5, so migration 3 skips `notes_fts` there and note search falls back to `LIKE`. Android always has FTS5.
