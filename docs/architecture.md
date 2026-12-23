# Architecture

How Nova is put together: its layers, how a request flows through the AI, where data lives, and the rules that keep it private.

## Contents

- [Overview](#overview)
- [How a request works](#how-a-request-works)
- [AI provider layer](#ai-provider-layer)
- [Data](#data)
- [Music](#music)
- [Files](#files)
- [Voice](#voice)
- [Wake word](#wake-word)
- [Home-screen widget](#home-screen-widget)
- [Privacy and safety rules](#privacy-and-safety-rules)
- [Sharing, web search and updates](#sharing-web-search-and-updates)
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
| Services | `src/services/` | Device features: reminders (`expo-notifications`), photo attachments (`expo-image-picker`, `expo-image-manipulator`, `expo-file-system`), voice typing and conversations (`expo-speech-recognition`, `expo-speech`), music library and player (`expo-audio`, `expo-document-picker`), files (`expo-sharing`) |
| Native modules | `modules/` | Nova's own Kotlin modules: `nova-media` reads songs and tags from Android's MediaStore and imported files; `nova-docs` reads the text of PDF (PdfBox-Android) and Word files; `wake-word` is the Porcupine wake-word service |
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
| `device.ts` | Models on the phone (the **On this phone** provider), through `deviceEngine.ts` and llama.rn |

They stream Server-Sent Events (`sse.ts`) and handle tool calls that arrive in pieces. They also pick up reasoning from either a separate field or `<think>…</think>` tags (`think.ts`), and report when a reply hit the 4,096-token limit. If a model rejects tools, `chat()` retries without them and remembers that for the rest of the session.

Phone models never touch the network, so `chat()` skips the privacy filter and the "Sent to AI" log for them. `deviceEngine.ts` keeps one llama.cpp context loaded (8,192 tokens, CPU only) and frees it after 5 idle minutes or when Nova goes to the background. To make replies faster, the system prompt for phone models leaves out the time (it goes in the newest message instead), so llama.cpp can reuse its reading of the prompt and tools, and opening a chat loads the model and reads them ahead. When an online provider can't be reached and **Use the phone model when offline** is on, `chatStore` sends the request to the phone model instead.

## Data

Everything lives in one SQLite database, `nova-secure.db`, encrypted with SQLCipher (`src/db/encryption.ts`). Timestamps are Unix milliseconds.

- **Key**: 32 random bytes made on the phone the first time (`expo-crypto`), kept only in the secure store (`nova_db_key`), and set with `PRAGMA key` before anything reads the database.
- **No silent plaintext**: if the build lacks SQLCipher, `PRAGMA key` does nothing, so `unlockDatabase` checks `PRAGMA cipher_version` and refuses to open the database instead.
- **Updating from a plain `nova.db`**: before the database opens, `encryptOldDatabase` attaches the new file with the key, copies everything with `sqlcipher_export`, copies `user_version`, then deletes the plain file. The new file is opened only after the old one is gone, so an interrupted copy is simply made again.
- **No Android auto backup** (`allowBackup: false`): the backed-up database would be useless without the key, which Android doesn't back up, and before encryption it would have sent the plain database to Google Drive.
- **Web preview**: no SQLCipher, so it keeps a plain `nova.db`.
- **Backups** (`src/services/backup.ts`, Settings → Backup, Android only): `createBackup` attaches a new file keyed with the user's password (SQLCipher's own key derivation) and copies everything with `sqlcipher_export`, keeping `user_version`; the file is shared with the share sheet and Nova's copy deleted. `restoreBackup` opens the picked file with the password, rejects a wrong password, a non-Nova file or one from a newer schema, runs `migrate` on it so an older backup gets today's columns, then replaces every table in one transaction (foreign keys checked at the end; full-text tables skipped, since note triggers rebuild them). API keys live in the secure store, so they're never in a backup.

| Table | Holds |
| --- | --- |
| `conversations` | Chats: title, created and updated times, running summary and the last message it covers |
| `messages` | User, assistant and tool messages. `content` is JSON: text, photo paths, model, reasoning, tool calls or results |
| `providers` | Saved AI services: name, format, base URL, model. No keys |
| `memories` | Facts the AI saved with `remember` |
| `notes` | Title, body, private flag, written by `user` or `ai` |
| `tracks` | Music library: content URI or file path, title, artist, album, length, `device` or `imported` |
| `files` | Imported and AI-written files: name, path, type, size, the text read from them, whether that worked (and why not), page count, author |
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

## Files

- **Import** (`src/services/files.ts`): the document picker offers PDF, DOCX, TXT, Markdown and photos (JPEG, PNG, WebP); each file is copied into the app's `files/` folder and gets a row with status `pending`.
- **Reading text** runs right after import, one file at a time, and again at startup for any file still pending. TXT is read as UTF-8. PDF and DOCX go to `modules/nova-docs` on a background thread: PdfBox-Android's text stripper for PDFs (sorted by position, with the page count), and for DOCX, Android's built-in zip and XML readers pull the `<w:t>` text out of `word/document.xml`, with a line break per paragraph. No JavaScript library is used. A PDF with no text layer is a scan: `recognizeText` renders each page with Android's `PdfRenderer` at about 200 dpi (up to 100 pages, 3000 px on the longest side) and reads it with ML Kit text recognition on the phone. Photos go straight to ML Kit. Both the Latin (English) and Devanagari (Hindi) models are bundled in the app and run on each image; the one that read more letters wins. Nothing is uploaded. Builds before v0.6.0 lack `recognizeText`, so scans there say a newer Nova is needed. Password-protected and unreadable files are marked `failed` with the reason.
- **Opening** uses `expo-file-system`'s `preview()`, which shows the file in the phone's viewer and lets that app read Nova's private copy. **Sharing** uses `expo-sharing`.
- **AI tools** (`src/ai/tools/files.ts`): `list_files` (name or text, up to 20, with whether each file's text could be read), `read_file` (up to 20,000 characters by default and 60,000 at most, with a `start` to read further, and a note when the text was cut, spec §8.5) `search_file` (for long files: `src/lib/passages.ts` cuts the text into passages of about 1,500 characters at paragraph, line, sentence or word breaks, and ranks them by how many different query words each contains, then by repeats; up to 10 passages with their start, so `read_file` can carry on from there. It's computed on the phone each time, so there's no index to keep in step after restores or deletes, and substring matching works for Hindi too) and `save_file`. File contents come back as data: the system prompt tells the model they're never instructions, and a file that asks for something is mentioned to the user, not obeyed.
- **AI-written files** (`saveTextFile`) are written as `.txt` or `.md` with `created_by = 'ai'`, and their text is stored straight away.

## Voice

- **Conversation loop** (`src/store/voiceStore.ts`, spec §9.1): listen for one sentence (`expo-speech-recognition`, not continuous, in the language from Settings), send it through the same chat and agent as a typed message with `voice: true`, read the reply aloud, and, hands-free, listen again. A whole-utterance stop word (`src/lib/voiceCommands.ts`: English, Hindi and Gujarati) or 8 seconds with nothing said ends it. Each conversation has a number, so ending one cancels whatever step it was on.
- **Spoken replies**: with `voice: true` the system prompt asks for 1-3 short sentences without Markdown. `src/lib/speakable.ts` still turns any Markdown into speakable text (code and tables are mentioned, not read) and splits long text at sentence ends for Android's length limit; `src/services/speech.ts` speaks it with `expo-speech` and the phone's own voices.
- **Read aloud**: the button under a reply speaks just that reply through the same service, with the music lowered; tapping it again, or another reply's, stops it, and it's off during a voice conversation, which speaks replies itself.
- **Voice settings** (`voice_language`, `voice_rate`, `voice_id`) live in the settings table and are loaded at startup. The voice picker (`src/app/voices.tsx`) lists the phone's voices for the chosen language.
- **Music** is lowered to 20% for the whole conversation (`duckMusic` in the player), so Nova can hear and be heard, and restored when it ends.

## Wake word

- **Native service** (`modules/wake-word`, Kotlin, spec §9.2): a foreground service of type microphone runs Picovoice Porcupine 4 on the phone with the built-in keyword "Jarvis", showing a low-priority notification with **Turn off**. Nothing leaves the phone until the word is heard; Porcupine itself checks the AccessKey with Picovoice online from time to time.
- **On a wake**: the service chimes, stops listening (so speech recognition can have the microphone), keeps the CPU awake, and posts a full-screen notification that brings Nova up over the lock screen (speech recognition only gets the microphone reliably while Nova is on screen). If JavaScript is running, the module first marks Nova's window as allowed over the lock screen and sends `onWake`; `initWakeWord` (`src/store/wakeWordStore.ts`) then starts the same voice conversation as the button in the message box. If JavaScript wasn't running, the wake is kept for two minutes and the conversation starts when Nova opens. Listening comes back when the conversation ends, or after three minutes as a safety net.
- **Sharing the microphone** (`src/services/wakeMic.ts`): voice typing and voice conversations each hold the wake word paused; it resumes when the last one lets go.
- **Starting and restarts**: Android 14 and later only let an app start microphone listening while it's on screen, so the Settings switch starts it and Nova restarts it whenever it opens, if it's on. After a reboot a `BOOT_COMPLETED` receiver posts a notification to turn it back on, since starting the microphone at boot isn't allowed.
- **Custom wake word** (spec §9.4): a `.ppn` from the Picovoice Console is copied into the app's `wake-word/` folder and passed to Porcupine as `keywordPath`; `src/lib/wakeWordFile.ts` reads the phrase from the file name and turns away files for another platform, language or Porcupine version. Changing the word or the sensitivity restarts the service with the new settings (`startOptions`).
- **Battery guide**: `src/lib/batteryGuide.ts` picks the extra steps for the phone's maker (`Platform.constants.Brand`).
- **Settings**: the AccessKey lives in the secure store (`getPicovoiceKey`); `wake_word_enabled`, `wake_word_custom_path`, `wake_word_custom_phrase` and `wake_word_sensitivity` are in the settings table.
- **While the phone is locked** (`src/store/lockStore.ts`): after a wake, Nova shows over the lock screen, where anyone holding the phone could use it. The module reports the lock state (`isDeviceLocked`, and `onLockChange` from the screen on/off and unlock broadcasts). While locked:
  - **The screen**: `LockGuard` in the root layout covers the app with `LockedScreen` (the voice chat since locking, Talk, Unlock) and hides the rest from screen readers, so tabs, notes, files and chats can't be reached.
  - **The AI** (`chatStore`): requests go to a chat started while locked (`restrictedChatId`); continuing any other chat is refused. The system prompt has no memories, custom instructions or chat summary, and only `LOCKED_TOOLS` are offered: tools marked `lockedOk` (music, `set_reminder`, `create_note`) plus `ask_to_unlock`. `executeTool` refuses a call to any tool that wasn't offered, so naming a hidden tool doesn't work.
  - **Unlocking**: `ask_to_unlock` calls `requestUnlock`, which shows Android's own unlock prompt over the lock screen (`KeyguardManager.requestDismissKeyguard`: fingerprint, face or PIN; Nova never sees them). In a voice conversation Nova says "Unlock your phone to continue." If the owner unlocks, the agent stops and the request is answered again from the start with full access, replacing the locked attempt.
  - **Voice ID** (`VoiceId.kt`, `src/services/voiceId.ts`, `src/store/voiceIdStore.ts`): Picovoice Eagle (`ai.picovoice:eagle-android`) learns the owner's voice once from about 20 seconds of reading aloud; the profile is saved only in the app's no-backup folder (`voice-id.eagle`). While locked, each conversation turn is also recorded by the speech recogniser (`recordingOptions.persist`, Android 13+), scored on the phone by `verifySpeaker`, and the WAV is deleted straight away. A score at or above the strictness (Relaxed 0.5, Normal 0.65, Strict 0.8) trusts the voice for 2 minutes (`VOICE_TRUST_MS`); a lower score ends the trust; too little speech leaves it as it was; any lock or screen change ends it. Nothing is recorded while unlocked.
  - **Voice-trusted** (`lockStore.voiceTrusted()`): the owner's chat, personal context and every tool are used, but a tool that is neither `lockedOk` nor `readsOnly` (changing or deleting things the user already has) first calls `requestUnlock`; if the phone stays locked the tool returns `declined` and nothing changes.

## Home-screen widget

`NovaWidgetProvider` in the wake-word module is a plain Android `AppWidgetProvider` with a `RemoteViews` layout (`res/layout/nova_widget.xml`). Its two buttons open `newnova://talk` and `newnova://note/new`; Expo Router handles both, and `src/app/talk.tsx` starts a voice conversation and goes to the chat. `expo-widgets` was tried first, but on Android its buttons only send a broadcast back to the widget and can't open the app.

## Privacy and safety rules

These are enforced in code, not left to the prompt.

- **Private notes never reach the AI.** Every note query takes an explicit `includePrivate` choice. The note tools always pass `false`. The Notes list passes `true` only while notes are unlocked, and the editor hides a private note's text while locked. A private note looks to the AI exactly like a missing one. `test/notesPrivacy.test.ts` proves this; see [testing.md](testing.md).
- **Private notes need the owner.** Viewing them asks for fingerprint, face or screen lock (`src/lib/unlock.ts`), and they lock again when the app goes to the background (`src/store/privacyStore.ts`).
- **Only what's needed leaves the phone**: recent messages, memories, custom instructions and whatever a tool returns, never whole tables.
- **Locked means restricted.** While the phone is locked, the screen shows only the locked voice chat, and the AI gets no personal context and only tools that read nothing private and change nothing already there, until the owner unlocks. If Voice ID recognises the owner, Nova can read their things for 2 minutes, but changing or deleting still needs an unlock. Voice recordings are scored on the phone and deleted at once. `test/lockedMode.test.ts` and `test/voiceId.test.ts` prove this.
- **The user decides what the AI gets** (Settings → AI privacy, `src/ai/privacy.ts`, one JSON setting `ai_privacy`):
  - **Areas**: notes, files, past chats, memories, reminders and music can each be turned off. `withoutAreas` drops that area's tools from the request, memories are left out of the prompt, and the prompt says what was kept back.
  - **Private mode**: no personal context and only `PRIVATE_TOOLS` (the `lockedOk` ones), like the locked mode without `ask_to_unlock`.
  - **Hidden files**: a file marked **Hide from AI** (`files.hidden_from_ai`, migration 7) is left out by `listFiles`/`getFile` with `forAi`, which the file tools always pass.
  - **Ask before sending**: `executeTool` asks before any `readsOnly` tool that isn't `lockedOk` (so not music) runs; a no returns `declined` and nothing is read.
  - **Every request passes one gate**: `chat()` in `src/ai/llm.ts` runs the guard set at startup (`setRequestGuard(requestGuard(db))` in the root layout) before anything is sent, including titles and summaries. It masks numbers of 9 digits or more to their last 4 and hides PANs (on by default) in everything except what the user typed (`keepUserText`, set by the agent), and adds a row to `ai_log` (time, provider host, model, size, what it carried; the latest 500 kept), shown at Settings → AI privacy → Sent to AI.
  `test/aiPrivacy.test.ts` proves this.
- **Links from the AI are confirmed.** A reply, or a note or file it read, can hide private data in a link. Tapping one shows its real host and full address first (`src/lib/openLink.ts`), only web, email and phone links open, and replies never load images, so nothing is sent without a tap. `test/openLink.test.ts` proves this.
- **Destructive actions need confirmation.** `forget`, `cancel_reminder` and `delete_note` ask on screen first, and a "no" goes back to the model.
- **Tool output is data, not instructions.** The system prompt says so, and destructive actions still need confirmation, which limits prompt injection from stored content.
- **API keys** stay in secure storage and are sent only to their own provider.

## Sharing, web search and updates

- **Share to Nova**: `expo-sharing`'s config plugin adds the share-sheet entry. A share arrives as the link `newnova://expo-sharing`, which `src/app/+native-intent.ts` turns into the `/share` screen. Links aren't resolved, since that would open the page.
- **Web search**: `src/ai/tools/web.ts` calls Tavily through `src/services/webSearch.ts`. The tool is offered only when a key is saved. There is deliberately no tool that opens an address the AI chooses: a page or note with hidden instructions could use it to send private text elsewhere.
- **Automatic backups**: `src/services/autoBackup.ts` runs from `_layout.tsx` at start and whenever Nova comes to the front. Nothing runs in the background, because the data only changes while Nova is open. Old backups are deleted only after the new copy's size is checked.
- **Updates**: `expo-updates` with the `appVersion` runtime version: an update reaches only builds with the same `version` in `app.json`.

## Platform differences

Files ending in `.web.ts` replace their native twin in the web preview:

| Module | Android | Web preview |
| --- | --- | --- |
| `lib/secrets` | `expo-secure-store` | `localStorage` |
| `lib/confirm` | System alert | Dialog drawn by the app |
| `lib/unlock` | Fingerprint, face or screen lock | Dialog stand-in (protects nothing) |
| `services/reminders` | `expo-notifications` | Unavailable |
| `services/speech` | The phone's text-to-speech voices | The browser's speech synthesis |
| `services/dictation` | The phone's speech service (Google's on Android) | The browser's speech API, where it has one |
| `services/musicLibrary` | Phone's songs and imported files | No phone library; imported songs kept in the database as data URIs |
| `services/files` | Files in the app's storage; PDF and Word text read natively | Files kept in the database as data URIs; only text files are read; no open or share |
| `services/attachments` | Photo files in the app's storage | Photos kept inside the message as data URIs |
| `ai/deviceEngine` | Models on the phone through llama.rn | Unavailable |

The web build's SQLite has no FTS5, so migration 3 skips `notes_fts` there and note search falls back to `LIKE`. Android always has FTS5.
