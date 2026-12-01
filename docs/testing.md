# Testing

## Automated tests

Nova uses **Jest** with Expo's `jest-expo` preset, configured in `package.json` (`testEnvironment: node`, with `@/` mapped to `src/`).

```bash
npm test
```

Tests live in `test/`:

| File | What it covers |
| --- | --- |
| `notesPrivacy.test.ts` | The AI's note tools against the real migrations and SQL. Private notes are never found, read, changed or deleted by the AI, even when every word matches, and a private id gets the same error as a missing one. Also covers creating (marked as AI-written), word-start search, appending, and a declined delete. |
| `agent.test.ts` | The tool-calling loop with a scripted fake model in place of `chat()`: tool results go back to the model, the 5-round cap, unknown tools, cut-off replies never running their tools, empty replies, and Stop. |
| `summary.test.ts` | Running summaries of long chats: where the context window starts, waiting for a batch, summarising exactly the dropped messages, building on the previous summary, leaving tool results out, and keeping the old summary on failure. |
| `images.test.ts` | Photos in requests: the OpenAI and Anthropic wire formats, sending only the newest 4 photos with a note for the rest, and a photo that can't be read. |
| `tracks.test.ts` | The music library: searching title, artist and album by every word, literal `%` and `_`, artist and album groups, rescans that add, update and remove phone songs while keeping ids and imported songs, and splitting "Artist - Title" file names. |
| `music.test.ts` | The AI's music tools with the real library SQL and player: matching (accents, punctuation, Devanagari, edit distance, whole-title ranking), misspelled searches reported as close matches, no match and an empty library explained, playing by query, by ids and the whole library, and pause, resume, next, previous and `now_playing`. |
| `files.test.ts` | The files table: file kinds from type or name, files waiting for their text, recording text or a failure reason, AI-written files ready at once, search across names and the text inside (names first), name-only search, the From Nova filter, literal wildcards, rename and delete. PDF and Word reading is native code and is checked on the phone. |
| `fileTools.test.ts` | The AI's file tools: listing and searching with readable or unreadable text reported, reading a whole short file, cutting long text at 20,000 characters and continuing from `start`, files still being read or unreadable explained, bad input, saving `.txt` and `.md` files marked as AI-written, unsafe name characters, and the system prompt's rule that file contents are data, not instructions. |
| `voice.test.ts` | Voice conversations with stand-ins for listening, speaking, the player and the chat: hands-free until "stop", one question with hands-free off, 8 seconds of silence, ending mid-reply, skipping a reply, a refused microphone, a failed AI request; stop words in three languages; Markdown read as speech; splitting long replies; the voice-mode prompt; read aloud (lowering and restoring music, stopping and switching replies, staying off during a conversation, and being stopped by one). |
| `wakeWord.test.ts` | The wake-word glue with a fake native module: sharing the microphone with voice typing and conversations, a wake starting a conversation over the lock screen and listening again afterwards, wakes ignored mid-conversation, a conversation that can't start, opening from the notification, starting only when wanted with a key and the microphone allowed (never asking by itself), enable and disable, a refused microphone, Turn off from the notification, native errors, start options with a custom word and sensitivity, restarting when they change, and reading them back. The Kotlin service is checked on the phone. |
| `wakeWordFile.test.ts` | Custom wake-word files (the phrase from the file name; wrong file type, platform, language or Porcupine version explained) and choosing the battery guide by phone brand. |
| `fakePlaylist.ts` | Test helper, not a test: a stand-in for `expo-audio`'s playlist that reports its status after every change. |
| `player.test.ts` | The player against a fake playlist that reports its position after every change, like the real ones: starting mid-list, shuffle keeping the chosen song first, songs changed from outside Nova, shuffle on and off without interrupting the song, the lock screen never showing another song during a rebuild, and repeat modes. |
| `sqlite.ts` | Test adapter, not a test. Gives the repositories the `expo-sqlite` methods they use (`execAsync`, `getAllAsync`, `getFirstAsync`, `runAsync`, `withTransactionAsync`), backed by Node's built-in `node:sqlite`. |

Node's SQLite has FTS5, like Android's, so the full-text search path is what gets tested. Each test gets a fresh in-memory database. Tests that need a model replace `chat()` with `jest.mock('@/ai/llm', …)`, so nothing goes over the network.

**Writing tests:**
- Import `test`, `expect` and friends from `@jest/globals`. TypeScript 6 doesn't load global type packages by default.
- Put new test files in `test/` with the `.test.ts` suffix.

## Static checks

```bash
npx tsc --noEmit
npx expo lint
```

The typecheck includes the test files.

## Manual testing

These need a phone with a current development build:

- **Reminders**: notification permission, delivery, and exact timing.
- **Private notes**: the fingerprint, face or screen-lock prompt, and locking when Nova goes to the background.
- **Provider connections** with real API keys.

The [web preview](development.md#web-preview) covers most screens and the chat flow. Its differences from the phone are listed in [architecture.md](architecture.md#platform-differences).
