# Usage

What you can do with Nova today. Nova has two tabs: **AI** (the assistant) and **Notes**. Setup is covered in [installation.md](installation.md) and [configuration.md](configuration.md).

## Contents

- [Chatting](#chatting)
- [What the AI can do for you](#what-the-ai-can-do-for-you)
- [Notes](#notes)
- [Private notes](#private-notes)
- [Music](#music)
- [Files](#files)
- [Personalising Nova](#personalising-nova)

## Chatting

- **Send a message** and the reply streams in. Tap **Stop** to end it early; the text so far is kept.
- **Talk to Nova**: the waveform button in the chat header starts a spoken conversation. Nova listens (your words appear as you speak), sends what you said, and reads the reply aloud with a short, spoken-style answer, lowering any music while it listens and speaks. With **Hands-free** on, it listens again after each reply; say "stop" (or "bas", "ruko", "बस", "બસ") or stay quiet for 8 seconds to end. With it off, Nova answers one question and stops. **Skip** stops a reply being read; the **×** ends the conversation. The whole conversation is saved in the chat like typed messages.
- **Wake word** (Android, Settings → Lock screen → Wake word): say "Jarvis" with the screen off and Nova chimes, comes up over the lock screen and starts a voice conversation; when it ends, Nova listens for the word again. Setup: create a free account at the [Picovoice Console](https://console.picovoice.ai/), paste your AccessKey, turn on **Listen for "Jarvis"**, and let Nova run without battery limits (the same screen has the shortcuts). A notification shows while it listens, with **Turn off**. Listening for the word happens on the phone; nothing is sent until you say it. After the phone restarts, tap the notification to turn it back on (Android doesn't let apps start the microphone by themselves at boot).
  - **Your own wake word**: in the Picovoice Console, open Porcupine, type a phrase such as "Hey Nova", choose English and Android, train it and download the `.ppn` file. On the same screen tap **Import your own wake word (.ppn)**; Nova takes the phrase from the file name and listens for it from then on. **Go back to "Jarvis"** removes it.
  - **Sensitivity**: Low (fewer accidental wake-ups), Medium, or High (hears you from further away, wakes by mistake more often).
  - **Keep Nova awake**: battery optimisation, Nova's app settings, and on Xiaomi, Samsung, OPPO/realme/OnePlus, vivo/iQOO and Huawei/Honor phones the extra steps for that brand.
- **Read aloud**: the speaker button under any reply reads it aloud (music is lowered meanwhile); tap it again to stop.
- **Voice typing**: with the message box empty, the round button is a microphone. Tap it and speak; your words appear in the box as you talk, pauses included, until you tap it again. Check the text, then send. Nova listens in the language set in Settings → Voice and asks for microphone permission the first time.
- **Photos**: tap the photo button in the message box to attach up to 4 photos, with or without text. They're shrunk to at most 1568 pixels on the long side before sending, and the model must be one that can see images (for example GPT-4o, Claude or Gemini). Nova resends only the newest 4 photos in a chat; older ones are mentioned but not sent again. Editing a message keeps its photos.
- **Markdown** replies render headings, lists, quotes, tables and code blocks. Code blocks have a **Copy** button and scroll sideways instead of wrapping.
- **Regenerate** the latest reply, or **edit** your last message and send it again, with the buttons under them. Both re-run any actions in that reply, so regenerating a reply that set a reminder sets it again.
- **Continue**: a reply that hit the length limit says so and offers to continue.
- **Reasoning models** show their thinking folded above the answer.
- **Switch provider or model** by tapping the model name in the chat header. Recent picks are one tap away.
- **Past chats** (the clock icon) get a short title written by the model after the first answer. Search them by title or message text.
- **Retry** appears when a request fails.
- **Long chats**: Nova sees the last 20 messages in full and keeps a short summary of older ones, so it still knows what was said earlier.

<p>
  <img src="screenshots/chat-reasoning.png" width="250" alt="A weekend trip plan from a local reasoning model, with its thought process shown above the answer" />
  <img src="screenshots/model-switcher.png" width="250" alt="The Choose model screen with recent models, provider chips and the model list of a local Ollama server" />
  <img src="screenshots/chats-search.png" width="250" alt="The Chats screen searching for car service, with matching chats and the text that matched" />
</p>

## What the AI can do for you

Nova acts through tools. Each action shows as a card in the chat; tap a card to see exactly what was sent and returned. Anything that deletes something asks you first.

| You might say | Tool |
| --- | --- |
| "Note that the electricity bill is due on the 15th" | `create_note` |
| "What did I note about the car service?" | `search_notes`, then `get_note` |
| "Add milk to my shopping list" | `update_note` (append) |
| "Delete the old Wi-Fi note" | `delete_note` (asks first) |
| "Play Arijit Singh" / "Play some music" | `play_music` (misspellings are fine; "some music" shuffles everything) |
| "Which Rahman songs do I have?" | `search_music` |
| "Pause" / "Next song" / "Go back" / "Resume" | `control_playback` |
| "What's playing?" | `now_playing` |
| "Summarise my resume" / "What does the electricity bill say is due?" | `list_files`, then `read_file` |
| "Write a leave application and save it" | `save_file` (appears in Files, marked **AI**) |
| "What did we talk about last week?" | `search_chats` |
| "Remember that I prefer short answers" | `remember` |
| "Forget that I live in Pune" | `forget` (asks first) |
| "Remind me to call Mom at 6 pm" | `set_reminder` |
| "What reminders do I have?" / "Cancel that reminder" | `list_reminders` / `cancel_reminder` (asks first) |

If a model doesn't support tools, Nova falls back to plain chat and shows "no tool support" under its replies.

## Notes

The **Notes** tab lists your notes, newest first.

- **Write**: tap **+**. The editor saves 500 ms after you stop typing, and again when you leave. A new note you leave empty isn't kept.
- **Search** finds notes containing every word you type; word starts count ("elec" finds "electricity").
- **Filter** by All, Public or Private.
- **Badges**: a lock marks private notes; **AI** marks notes Nova wrote.
- **Delete** from the editor's trash icon; it asks first.

## Private notes

Private notes are for things the AI must never see.

- **Make a note private** with the lock button in the editor. This asks for your fingerprint, face or screen lock first.
- **Hidden from the AI**: no AI tool can find, read, change or delete a private note. To the AI it looks like the note doesn't exist.
- **Locked by default**: until you unlock, private notes are left out of the list and search, and a row says how many are hidden. Choosing the Private filter or tapping **Unlock** asks for your fingerprint, face or screen lock.
- **Locks again** whenever Nova goes to the background, or when you tap the lock button in the Notes header. A private note that's open when Nova locks is hidden until you unlock again.

If the phone has no screen lock at all, there's nothing to check against, so private notes are reachable without a prompt.

<p>
  <img src="screenshots/notes-list.png" width="250" alt="The Notes tab with three notes, one written by Nova and marked AI, and a row saying one private note is hidden until unlocked" />
  <img src="screenshots/note-private.png" width="250" alt="A private note open in the editor, labelled Private · Nova can't see this note" />
</p>

## Music

The **Music** tab plays the songs on your phone and audio files you import.

- **Your songs**: the first time you open the tab, Nova asks for permission to read music and audio, then lists every song Android knows about, with its title, artist and album. Tap the refresh icon to look again after adding songs.
- **Import**: the download icon copies audio files into Nova, so they keep playing even if the original is moved. Nova reads their tags; a file without tags named like "Artist - Title.mp3" is split into artist and title. Long-press an imported song to remove it.
- **Browse** by Songs, Artists or Albums, and **search** by any words from the title, artist or album ("tum arijit" finds "Tum Hi Ho" by Arijit Singh).
- **Play**: tap a song to play from there through the list, or use **Shuffle**. An artist or album has **Play** and **Shuffle** buttons.
- **Mini player** at the bottom: previous, play/pause, next and a progress line. Previous goes back to the start of the song unless it has just begun. Tap the song to open the full player.
- **Full player**: drag or tap the bar to move through the song. **Shuffle** reorders the rest of the queue without stopping the song that's playing, and turning it off puts the original order back. **Repeat** cycles off, the whole queue, and this song. **Up next** lists what comes after; tap one to play it.
- **Screen off and other apps**: music keeps playing with the screen off. The lock screen and notification show the song with play/pause, previous, next and a seek bar, and headphone buttons work. A phone call pauses the music and it carries on afterwards. Unplugging headphones pauses it. Starting Nova's music stops other music apps.

Ask the AI too: "play Arijit Singh", "pause", "what's playing?". See [What the AI can do for you](#what-the-ai-can-do-for-you). The Music tab's search also allows for misspellings, and says when it's showing close spellings rather than exact matches.

## Files

The **Files** tab keeps PDF, Word (.docx) and text files inside Nova, and reads their text so the AI can use it.

- **Import** with the download icon. Files are copied into Nova, so they stay available if the original is moved or deleted. Nova reads each file's text in the background; the list shows "Reading text…" until it's done.
- **Search** by name or by words inside a file. Filter by All, Imported or From Nova (files the AI wrote, marked **AI**).
- **Open** a file to see the text Nova read from it (the first 20,000 characters of very long files). **Open** shows a PDF or Word file in the phone's own viewer; **Share**, **Rename** and **Delete** do what they say.
- **Scanned PDFs** are pictures of pages with no text inside, so Nova can't read them yet; the file says so. Reading text from images (OCR) is planned for a later version. Password-protected PDFs are reported too.

Ask the AI about your files ("summarise my resume") or to save one ("write a leave application and save it"); see [What the AI can do for you](#what-the-ai-can-do-for-you). For a long file, Nova reads 20,000 characters at a time and says if it read only part.

## Personalising Nova

- **Voice language** (Settings → Voice): English (India), Hindi or Gujarati, for both talking to Nova and voice typing. Spoken replies use the phone's own voices for that language.
- **Spoken replies** (Settings → Spoken replies): pick one of the phone's voices for the voice language (tap one to hear a sample; changing the language goes back to the default voice), and a speed: Slower, Normal or Faster.
- **Custom instructions** (Settings → Personalisation): tell Nova about yourself and how you like replies. They're sent with every message.
- **Memory** (Settings → Memory): facts Nova saved with `remember`. They're sent with every message; delete any you don't want.
- **Exact reminder times** (Settings → Reminders): without Android's "Alarms & reminders" permission, reminders may arrive a few minutes late.

<img src="screenshots/settings.png" width="250" alt="Settings with two AI providers, custom instructions and a remembered fact" />
