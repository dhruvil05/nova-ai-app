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

## Coming next

- **Later**: offline AI, iOS.
