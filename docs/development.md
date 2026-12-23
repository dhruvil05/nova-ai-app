# Development

Working on Nova's code. For setup, see [installation.md](installation.md); for how the parts fit together, see [architecture.md](architecture.md).

## Contents

- [Commands](#commands)
- [Project structure](#project-structure)
- [Conventions](#conventions)
- [Adding a tool](#adding-a-tool)
- [Web preview](#web-preview)

## Commands

| Command | What it does |
| --- | --- |
| `npx expo start` | Start the dev server (`npm start`) |
| `npx expo start --web` | Start the [web preview](#web-preview) (`npm run web`) |
| `npx expo lint` | Lint (`npm run lint`) |
| `npx tsc --noEmit` | Typecheck |
| `npm test` | Unit tests; see [testing.md](testing.md) |
| `npx expo-doctor` | Check dependencies and config |
| `npx expo install <package>` | Add a package at the SDK-compatible version |
| `npx expo install --fix` | Fix incompatible package versions |

Run lint, the typecheck and the tests before calling a change done.

## Project structure

```
src/
├── app/                    # Screens; every file is a route (Expo Router)
│   ├── _layout.tsx         # Root: theme, SQLite, providers, confirm dialog, lock on background
│   ├── (tabs)/             # Tabs under the floating bar: index.tsx (AI chat), notes.tsx, music.tsx, files.tsx
│   ├── note/[id].tsx       # Note editor with autosave
│   ├── music/collection.tsx # An artist's or album's songs
│   ├── player.tsx          # Full player: seek, shuffle, repeat, up next
│   ├── file/[id].tsx       # A file: its text, open, share, rename, delete
│   ├── voices.tsx          # Choose the voice for spoken replies
│   ├── wake-word.tsx       # Wake word: on/off, Picovoice AccessKey, battery settings
│   ├── conversations.tsx   # Past chats and search
│   ├── settings.tsx        # The model in use, and a tile for each group of settings
│   ├── providers.tsx       # Saved AI providers and models on this phone
│   ├── about-you.tsx       # Custom instructions and memories
│   ├── instructions.tsx    # Edit custom instructions
│   ├── voice.tsx           # Voice language, spoken replies and speed
│   ├── reminders-updates.tsx # Exact reminder times, version, check for updates
│   ├── provider/[id].tsx   # Add or edit an AI provider
│   └── models.tsx          # Switch provider and model
├── ai/
│   ├── llm.ts              # chat() and listModels()
│   ├── providers/          # OpenAI-compatible and Anthropic adapters
│   ├── agent.ts            # Tool-calling loop
│   ├── tools/              # Tools, one file per group: notes, music, chats, memory, reminders
│   ├── prompt.ts           # System prompt
│   ├── title.ts            # Chat titles
│   ├── presets.ts          # Known services for the provider form
│   ├── sse.ts, think.ts    # Stream parsing, <think> tag splitting
│   └── types.ts            # Shared types
├── db/                     # migrate.ts and one repository per table
├── services/               # reminders, photo attachments, voice typing, music library, player, files
├── store/                  # Zustand: chat, providers, notes, privacy
├── components/             # ui.tsx (shared building blocks), Text.tsx (text in the app font), FloatingTabBar.tsx, message bubbles, tool cards, note cards, composer, dialogs, Markdown
├── hooks/                  # useHover, useTabBarSpace (room for the floating tab bar)
├── lib/                    # Secure keys, confirm, unlock, navigation, formatting
└── theme.ts                # Colours for light and dark, font, type scale, spacing, radii
modules/                    # Nova's own native modules (Kotlin): nova-media (songs, tags), nova-docs (PDF and Word text), wake-word (Porcupine service)
test/                       # Jest tests and the SQLite test adapter
docs/                       # This documentation and screenshots
```

## Conventions

- **Text and colours.** Use `Text` and `TextInput` from `src/components/Text.tsx`, not React Native's, so the app font applies, and take colours from `useColors()`. Tab screens leave room for the floating bar with `useTabBarSpace()`.
- **Expo SDK 58.** Expo changes between SDKs, so check the [versioned docs](https://docs.expo.dev/versions/v58.0.0/) before using an API, and add packages with `npx expo install`.
- **Expo Router** for navigation. Only routes go in `src/app/`; components, hooks and helpers live outside it.
- **Never edit `android/` or `ios/`.** They're generated. Configure native behaviour in `app.json` and config plugins.
- **Screens stay thin**: they call repositories and services, never raw SQL.
- **Migrations are append-only**: never edit one that has shipped.
- **Native modules load safely.** Code using a recently added native module checks for it with `requireOptionalNativeModule` and loads it lazily, so an older development build loses only that feature instead of failing to start (see `src/services/reminders.ts` and `src/lib/unlock.ts`).
- **TypeScript strict mode**, ESLint from `eslint-config-expo`, React Compiler on.
- **Commit after every working feature.** Release tags follow `vMAJOR.MINOR.PATCH`; see [deployment.md](deployment.md#releasing).

## Adding a tool

1. Add it to a file in `src/ai/tools/` (or a new file for a new group) as a `Tool`:
   - `name`, `description` and a JSON Schema `inputSchema`, which the model reads.
   - `icon` and `label(input, result)` for its card in the chat.
   - `run(input, context)`, which does the work and returns small JSON.
   - Optionally `confirm(input, context)`, for anything destructive.
2. Register it in `TOOLS` in `src/ai/tools/index.ts`.
3. Read inputs with `stringInput` and `integerInput`. Models send wrong or missing fields, so throw an `Error` with a message the model can act on.
4. Call repositories and services, never raw SQL, so the AI and the screens behave the same. Note tools must pass `includePrivate: false`.
5. Return what the model needs, not whole records. Cut long text and say it was cut.

In development, every tool call and its result is logged to the console.

## Web preview

`npx expo start --web` is useful for quick UI checks, but it isn't the real app. Its differences are listed in [architecture.md](architecture.md#platform-differences). The main ones:
- API keys are kept in `localStorage`.
- Reminders are unavailable.
- Fingerprint unlock is replaced by a dialog.
- Note search uses plain matching.
