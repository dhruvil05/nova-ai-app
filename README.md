# Nova

A personal AI assistant for Android that works with your own data on the phone.

You talk to one assistant, and it does the work for you: it saves and finds your notes, reads your files, plays your music, remembers what matters to you, and sets reminders. Nova is built for a single user. There are no accounts and no server; your data stays on the phone in an encrypted database, and only the text needed for a request goes to the AI service you choose, with you deciding what it may see.

**Download:** the latest APK is on the [Releases page](https://github.com/dhruvil05/nova-ai-app/releases).

## Key features

- **AI chat** with any service: OpenAI, Anthropic, Gemini, OpenRouter, Groq, DeepSeek, Ollama, LM Studio or any OpenAI-compatible URL.
- **Offline AI**: download a model such as Qwen3 to the phone and chat with no internet; nothing leaves the phone. Nova can switch to it by itself when you go offline.
- **Actions through tools**: notes, files, music, chat search, memory and reminders, with a card for every action and a confirmation before anything is deleted.
- **Notes** with autosave and full-text search.
- **Private notes** the AI can never see, locked behind fingerprint, face or screen lock.
- **Long-term memory** and custom instructions that shape every reply.
- **Rich replies**: Markdown with tables and copyable code, reasoning models' thinking, regenerate and edit.
- **Files**: PDF, Word and text files and photos of documents kept in Nova. Their text is read on the phone, scans included (OCR in English and Hindi), so you can search them and ask the AI about them, even very long ones.
- **Music** from the phone's library and imported files, by song, artist or album, with lock-screen controls, shuffle and repeat.
- **Photos** in chat for models that can see images, **voice typing**, spoken, hands-free conversations in English, Hindi or Gujarati, and a wake word that works with the screen locked.
- **AI privacy**: choose what the AI can use, a private mode that sends nothing about you, account and card numbers hidden before anything is sent, and a log of every request.
- **Your data, protected**: an encrypted database, password-protected backups, automatic if you like, that you can restore on a new phone, and a check before any link in a reply opens.
- **Share to Nova** from any app: ask about a link, photo or document, or keep it as a note or file.
- **Web search** with your own free key, for news, weather, prices and other current facts.
- **Home-screen widget** to start talking to Nova or write a note in one tap.

## Technology

Expo SDK 58 (React Native 0.88, React 19) · TypeScript · Expo Router · SQLite (`expo-sqlite` with SQLCipher encryption and FTS5 search) · Zustand · ML Kit text recognition · llama.rn (llama.cpp) · Jest · EAS Build

## Screenshots

<table>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/chat-welcome.png" width="250" alt="A new chat: How can I help?, with starter cards for notes, a reminder, music and files" />
      <br /><sub><b>Chat</b> with starters to get going</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/chat-tools.png" width="250" alt="A chat where Nova remembers a fact about the user and searches past chats, with a card for each tool it used" />
      <br /><sub><b>Tools</b>: a card for every action</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/chat-markdown.png" width="250" alt="A reply with a comparison table, followed by a JavaScript code block with a Copy button" />
      <br /><sub><b>Tables and code</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="33%">
      <img src="docs/screenshots/notes-list.png" width="250" alt="The Notes tab as a grid of cards, with a green card saying one private note is hidden, with Unlock, and a tinted card for a note Nova wrote" />
      <br /><sub><b>Notes</b>, with private ones locked away</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/file-page.png" width="250" alt="A file page for a leave application written by Nova, with Open, Share, Rename, Hide from AI and Delete buttons above its text" />
      <br /><sub><b>Files</b> Nova can read and write</sub>
    </td>
    <td align="center" width="33%">
      <img src="docs/screenshots/ai-privacy.png" width="250" alt="AI privacy: Private mode, a switch for each part of Nova the AI can use, Hide sensitive numbers and Ask before sending my things" />
      <br /><sub><b>AI privacy</b>: you decide what it sees</sub>
    </td>
  </tr>
</table>

More in [docs/usage.md](docs/usage.md).

## Quick start

```bash
git clone https://github.com/dhruvil05/nova-ai-app.git
cd nova-ai-app
npm install
npx expo start
```

Nova runs in its own development build, not Expo Go. See [installation](docs/installation.md) to build and install it, then add an AI service in **Settings → Providers → Add provider**.

## Documentation

| Guide | Covers |
| --- | --- |
| [Installation](docs/installation.md) | Prerequisites, development build, first run |
| [Configuration](docs/configuration.md) | AI providers, in-app settings, `app.json`, `eas.json` |
| [Usage](docs/usage.md) | Chat, AI actions, notes, private notes, personalisation |
| [Architecture](docs/architecture.md) | Layers, request flow, data model, privacy rules |
| [Development](docs/development.md) | Commands, project structure, conventions, adding a tool |
| [Testing](docs/testing.md) | Jest setup, the privacy test, manual checks |
| [Deployment](docs/deployment.md) | Building APKs, signing, releasing |
| [Troubleshooting](docs/troubleshooting.md) | Common errors and known limitations |
| [Roadmap](docs/roadmap.md) | Build phases and what's next |

## License

The repository includes an MIT [LICENSE](LICENSE) file inherited from the Expo project template; its copyright line names 650 Industries, Inc. (Expo).
