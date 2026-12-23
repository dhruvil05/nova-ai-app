# Roadmap

Nova will have four tabs: **AI**, **Notes**, **Music** and **Files**. The AI tab is the hub; the assistant reaches the others only through tools. Build phases follow the product spec.

| Phase | Scope | Status |
| --- | --- | --- |
| 1. Skeleton and Notes | Tabs, database and migrations, Notes list, editor and search, private notes behind fingerprint unlock, Settings | Done |
| 2. Music | Device library and imports, player, background and lock-screen playback | Done |
| 3. Files | Import PDF, DOCX and TXT, extract their text for the AI | Done (OCR for scans and photos added in phase 7) |
| 4. AI chat with tools | Provider wrapper, agent loop, tool cards, confirmations | Done |
| 5. In-app voice | Speech to text, text to speech, hands-free mode | Done |
| 6. Lock-screen voice | "Hey Nova" wake word in a native foreground service | Done (needs your Picovoice AccessKey; train "Hey Nova" in the Picovoice Console) |
| 7. Polish | Database encryption, backups, RAG for large files, OCR, widgets | Done, for v0.6.0 (steps below) |

## AI leak protection

Added after phase 6, before phase 7.

| Step | Scope | Status |
| --- | --- | --- |
| 1. Lock-screen privacy | Locked screen over the app, locked mode for the AI, fingerprint unlock over the lock screen | Done (needs a new build) |
| 2. Voice ID | Picovoice Eagle checks the speaker, for full access while locked without touching the phone | Done (needs a new build; Eagle must be on your Picovoice plan) |
| 3. Link check | Confirm before opening links in AI replies | Done |
| 4. AI access controls | Per-area AI access, private files, hiding sensitive numbers, "ask before sending", private mode, "Sent to AI" log | Done (no new build needed) |

## Phase 7 steps (v0.6.0)

Everything here ships in v0.6.0 with the AI leak protection above. Expo patch updates are done.

| Step | Scope | Status |
| --- | --- | --- |
| 1. Database encryption | SQLCipher (`expo-sqlite` `useSQLCipher`), key made on the phone and kept in the secure store; the existing database is converted once | Done (needs a new build) |
| 2. Backups | Back up and restore the database to a file protected by a password you choose, saved or shared anywhere | Done (needs the step 1 build) |
| 3. OCR | Read scanned PDFs and photos of documents on the phone with ML Kit text recognition (Latin and Devanagari scripts) | Done (needs a new build) |
| 4. Large files | Split long files into passages and rank them by the words asked for, so the AI finds the right part instead of reading from the start; nothing leaves the phone | Done |
| 5. Widgets | Android home-screen widget: Talk to Nova and New note | Done (needs a new build) |
| Redesign | New look for every screen: violet gradient accent, raised cards, large tab titles, search pills, empty states and chat starters; same features | Done |

## Offline AI (v0.7.0)

A model that runs on the phone itself, through [llama.rn](https://github.com/mybigday/llama.rn) (llama.cpp): it works without internet and nothing leaves the phone. It appears as the **On this phone** provider, so tools, voice and chats work as with online models. Ships in v0.7.0.

| Step | Scope | Status |
| --- | --- | --- |
| 1. Engine and provider | llama.rn, the "On this phone" provider, import a `.gguf` model file, streaming, tool calls and Stop; the model is freed after 5 idle minutes or when Nova goes to the background | Done (needs a new build) |
| 2. Models screen | Settings → Providers → Models on this phone: download Qwen3 1.7B or Qwen3 4B from Hugging Face with progress, pause and resume, free-space and RAM checks; use, import or delete models | Done (needs the step 1 build; a download restarts if Android closes Nova) |
| 3. Speed | The prompt stays the same between messages (the time goes in the newest message), so llama.cpp reuses its reading of the prompt and tools; the model loads and reads them when you open a chat; no AI titles for phone chats; optional "use the phone model when offline" | Done (needs the step 1 build) |

Photos are not supported by phone models yet (they need a second vision model file). The GPU isn't used: llama.cpp's Android GPU backend (OpenCL, Adreno only) supports only Q4_0 and Q6_K files, not the Q4_K_M models offered here.

## Everyday improvements (v0.8.0)

| Step | Scope | Status |
| --- | --- | --- |
| Repeating reminders | Daily, weekly (on chosen days), monthly and yearly reminders by asking Nova; backups now include reminders | Done |
| Automatic backups | A password-protected backup every day or week to a folder you choose, made when Nova is opened; the last 5 are kept | Done |
| Share to Nova | Text, links, photos, PDF and Word files from any app's share sheet, into a chat, a note or Files | Done (needs a new build) |
| Web search | A `web_search` tool through Tavily with your own key; only the search words are sent | Done |
| Over-the-air updates | `expo-updates` with a channel per build profile; Settings → Reminders and updates → Check for updates | Done (needs a new build) |
| Redesign ("Pine") | New look for every screen: Figtree font, flat rounded cards, deep green with a lime accent, floating tab bar, notes as a grid. Settings is one short page of tiles, with its own pages for providers, about you, voice, and reminders and updates; wake word is a setup list. New app icon, splash screen and widget colours to match. Same features | Done (icon, splash and widget need a new build) |

## Coming next

- **Later**: iOS.
