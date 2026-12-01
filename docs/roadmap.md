# Roadmap

Nova will have four tabs: **AI**, **Notes**, **Music** and **Files**. The AI tab is the hub; the assistant reaches the others only through tools. Build phases follow the product spec.

| Phase | Scope | Status |
| --- | --- | --- |
| 1. Skeleton and Notes | Tabs, database and migrations, Notes list, editor and search, private notes behind fingerprint unlock, Settings | Done |
| 2. Music | Device library and imports, player, background and lock-screen playback | Done |
| 3. Files | Import PDF, DOCX and TXT, extract their text for the AI | Done (OCR for scanned PDFs comes in phase 7) |
| 4. AI chat with tools | Provider wrapper, agent loop, tool cards, confirmations | Done |
| 5. In-app voice | Speech to text, text to speech, hands-free mode | Done |
| 6. Lock-screen voice | "Hey Nova" wake word in a native foreground service | Done (needs your Picovoice AccessKey; train "Hey Nova" in the Picovoice Console) |
| 7. Polish | Database encryption, backups, RAG for large files, OCR, widgets | Not started |

## Coming next

- **Later**: database encryption, backups, RAG and OCR for large or scanned files, widgets, offline AI, iOS.
