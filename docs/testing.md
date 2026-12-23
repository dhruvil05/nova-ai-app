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
| `lockedMode.test.ts` | The phone locked, with a scripted fake model and the real chat store, tools and database: only the safe tools plus `ask_to_unlock` are offered, a call to a hidden tool is refused, the prompt has no memories, custom instructions or summary, locked requests start their own chat and can't continue the owner's, unlocking answers again with every tool and replaces the locked attempt, staying locked reads nothing private, unlocked Nova works as before, and with the voice recognised: the owner's chat, memories and every tool, reading without asking, changing only after an unlock, and back to locked mode when the trust runs out. |
| `voiceId.test.ts` | Voice ID with a fake Eagle module: trust lasting 2 minutes, ended by another voice or any lock change and kept when there was too little speech, the recording checked before the request is sent and always deleted, Normal and Strict thresholds, a failed check ending trust, and nothing recorded when Voice ID isn't set up or the phone is unlocked. Enrolment and real scores are checked on the phone. |
| `aiPrivacy.test.ts` | What the user keeps from the AI, with a scripted fake model and the real chat store: account, card, Aadhaar and PAN numbers masked while dates, amounts and OTPs stay, typed text left alone but transcripts masked, every request logged with its host and contents, areas turned off removing their tools and memories, private mode sending nothing personal, a no to "Send to AI?" meaning nothing is read, music never asking, and hidden files unlistable and unreadable. |
| `backup.test.ts` | Restoring real backup files with node's SQLite: everything replaced by the backup with chats, messages and settings intact and note search rebuilt, an older backup brought up to date first, and a non-Nova file or a backup from a newer Nova changing nothing. Making a backup needs SQLCipher and is checked on the phone. |
| `passages.test.ts` | Splitting long text into passages that cover it all and end at natural breaks, ranking more different words above one repeated word, Hindi, and empty queries. `fileTools.test.ts` also checks `search_file` on a long contract (the match comes back with its start, and `read_file` carries on from there), no match, and hidden files. |
| `ocr.test.ts` | Reading scans with a fake native module: a PDF with text skips OCR, a scanned PDF is read from its page images, a blurry scan or password-protected PDF says why, a photo is read with OCR, and an older build without OCR says a newer Nova is needed. ML Kit itself is checked on the phone. |
| `encryption.test.ts` | Database encryption against a fake SQLCipher database: a random key made once and kept in the secure store, the key set before anything is read, a build without SQLCipher refused, the old plain database copied with its version and then deleted, the old database kept if encryption isn't available, and nothing to convert on a new install. Real encryption is checked on the phone. |
| `openLink.test.ts` | Where a link in an AI reply really goes, shown before it opens: the real host even with a decoy before `@` or a port, email addresses and phone numbers, and other kinds of links (`intent:`, `file:`, `content:`, `javascript:`, app links) refused. |
| `wakeWordFile.test.ts` | Custom wake-word files (the phrase from the file name; wrong file type, platform, language or Porcupine version explained) and choosing the battery guide by phone brand. |
| `fakePlaylist.ts` | Test helper, not a test: a stand-in for `expo-audio`'s playlist that reports its status after every change. |
| `player.test.ts` | The player against a fake playlist that reports its position after every change, like the real ones: starting mid-list, shuffle keeping the chosen song first, songs changed from outside Nova, shuffle on and off without interrupting the song, the lock screen never showing another song during a rebuild, and repeat modes. |
| `icons.test.ts` | Every icon's character code against the list in expo-symbols, so a wrong code can't show a different icon. |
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
- **v0.6.0 on the phone** (native code only EAS compiles):
  - Updating over v0.5.0 keeps every chat and note (the database is encrypted once at first start); a fresh install starts empty.
  - Back up, then restore that file with its password; a wrong password is refused.
  - A scanned PDF and a photo of a document get their text (English and Hindi).
  - The home-screen widget: **Talk to Nova** opens Nova listening, **New note** opens an empty note.
  - Locked phone after the wake word: the locked screen, Unlock with fingerprint, and Voice ID setup, Test my voice and a recognised request.

- **v0.7.0 offline AI on the phone**:
  - Download Qwen3 1.7B with Pause and Resume, then **Use** it; a reply, a tool call ("make a note called Milk") and Stop work.
  - A second message starts faster than the first.
  - With an online provider active, **Use the phone model when offline** on and airplane mode on, a message gets a reply from the phone model.
  - A release (preview or production) APK chats with the phone model too.

- **v0.8.0 on the phone**:
  - "Remind me every weekday at 9" fires more than once, is listed once, and cancelling removes every day.
  - Automatic backups: turn on with a folder, see the file there, restart Nova and the folder still works; restore one of them, with reminders.
  - Share a link, a photo, several photos and a PDF to Nova, with Nova closed and with it open; try each button.
  - Web search with a real key answers a question about today, with links.
  - Publish an update to the preview channel, then Settings → Reminders and updates → Check for updates in a preview APK.

- **The redesign on the phone** (needs a new build):
  - The app icon in the launcher, also with Android's themed icons on; the splash screen in light and dark (use a preview build: development builds show their own); the widget's lime and dark green buttons.
  - The font, the floating tab bar and the round back button look right with gesture and with 3-button navigation, in light and dark, and with a large system font. Icons stay in the middle of their circles with the phone's text size at its smallest and largest.
  - Opening the keyboard hides the tab bar and the message box sits just above the keyboard.
  - The Wake word **Setup** list ticks each step as it's done, and its switch turns listening on and off.

The [web preview](development.md#web-preview) covers most screens and the chat flow. Its differences from the phone are listed in [architecture.md](architecture.md#platform-differences).
