# Troubleshooting

## Contents

- [EAS build fails at "Install dependencies"](#eas-build-fails-at-install-dependencies)
- [Cannot find native module](#cannot-find-native-module)
- [Request failed (401)](#request-failed-401)
- [Can't reach Ollama or LM Studio](#cant-reach-ollama-or-lm-studio)
- [Reminders arrive late](#reminders-arrive-late)
- [Model replies without using tools](#model-replies-without-using-tools)
- [Request fails after attaching a photo](#request-fails-after-attaching-a-photo)
- [Voice typing doesn't work](#voice-typing-doesnt-work)
- [Spoken replies are silent or in the wrong voice](#spoken-replies-are-silent-or-in-the-wrong-voice)
- [The wake word doesn't respond](#the-wake-word-doesnt-respond)
- [Music finds no songs](#music-finds-no-songs)
- [A file's text can't be read](#a-files-text-cant-be-read)
- [Nova won't open after updating](#nova-wont-open-after-updating)
- [A backup won't restore](#a-backup-wont-restore)
- [A phone model is slow or won't load](#a-phone-model-is-slow-or-wont-load)
- [Known limitations](#known-limitations)

## EAS build fails at "Install dependencies"

The build log shows `npm ci` refusing to install because `package.json` and `package-lock.json` aren't in sync, often listing packages as "Missing … from lock file".

**Cause:** the lockfile was written by an older npm than the one EAS uses. Newer npm records peer dependencies of optional packages that older versions leave out.

**Fix:** use the npm version EAS uses (11.19, which comes with the Node 24.20 pinned in `eas.json`), then regenerate the lockfile:

```bash
npm install -g npm@11.19.0
npm install
```

## Cannot find native module

For example `Cannot find native module 'ExpoPushTokenManager'`, or Nova saying a feature "needs a newer build".

**Cause:** the development build on the phone predates a package with native code. JavaScript updates arrive through `npx expo start`, but native code only arrives with a new build.

**Fix:** make and install a new development build ([installation.md](installation.md#install-a-development-build-on-your-phone)). Until then:
- Reminders are unavailable.
- Private notes stay locked: they fail closed, not open.
- Attaching photos or voice typing says it needs a newer build.
- Music or Files says it needs a newer build, or PDF and Word files can't be read.

**Opened in Expo Go by mistake?** If the log says something is "unavailable in Expo Go", the phone opened Nova inside the Expo Go app. Nova needs its own development build: open the **Nova** app you installed from the EAS build page, and connect to the server from its launcher (or scan the QR code from inside it), not with Expo Go.

## Request failed (401)

The provider rejected the API key.
- Check the key in **Settings → Providers → Edit**: paste only the key itself, with no label in front.
- "API key expired": create a new key at the provider.

## Can't reach Ollama or LM Studio

- Use the computer's network address (e.g. `http://192.168.1.10:11434/v1`), not `localhost`; on the phone, `localhost` is the phone itself.
- The phone and the computer must be on the same Wi-Fi.
- The server must listen on the network, not only on localhost.

## Reminders arrive late

Android delays reminders without the "Alarms & reminders" permission. Turn on **Settings → Reminders and updates → Exact reminder times**.

## Model replies without using tools

Replies show "no tool support" under them: the model rejected tool calls, so Nova answered without tools for the rest of the session. Choose a model that supports tool calling for actions like notes and reminders.

## Request fails after attaching a photo

An error ending in "This model may not accept photos" means the chosen model can't read images. Switch to one that can (tap the model name in the chat header), such as GPT-4o, Claude or Gemini; for Ollama, a vision model like `llava` or `gemma3`.

## Voice typing doesn't work

- **"Nova needs the microphone"**: allow the microphone for Nova in the phone's Settings → Apps → Nova → Permissions.
- **"Speech recognition isn't available"**: Android's voice typing comes from Google's speech services. Check that the Google app is installed and enabled.
- **"Needs an internet connection"**: most phones recognise speech online unless an offline language pack is downloaded.
- **Wrong language**: Nova uses the phone's language. Change it in the phone's settings.

## Music finds no songs

- **Permission**: allow "Music and audio" for Nova in the phone's Settings → Apps → Nova → Permissions, then tap the refresh icon on the Music tab.
- **Only songs Android has indexed** are found: files the phone treats as music, not ringtones, notifications or voice recordings. Songs just copied to the phone may take a moment to appear.
- **Not on the phone at all?** Import the files with the download icon instead.

## A file's text can't be read

- **"No text found, even reading the page images"**: the scan or photo is too blurry, too small, or in a script Nova can't read yet (it reads English and Hindi, not Gujarati). Scan again in good light, flat and in focus.
- **"Reading text from scans needs Nova 0.6.0 or newer"**: install the latest build, then delete and import the file again.
- **"Password-protected"**: Nova can't open PDFs that need a password. Save an unlocked copy and import that.
- **Old Word files (.doc)** aren't supported, only .docx. Save the document as .docx first.
- **"No app on this phone can open…"**: install a PDF or Word viewer, or use Share to send the file to an app that can open it.

## Spoken replies are silent or in the wrong voice

- Turn up the media volume: spoken replies play at media volume, not ringer volume.
- Nova uses the phone's text-to-speech engine. If Hindi or Gujarati replies sound wrong or silent, install that language's voice: phone Settings → Accessibility (or System) → Text-to-speech output → Speech Services by Google → Install voice data.

## The wake word doesn't respond

- **"Picovoice refused this AccessKey"** or **"couldn't be checked"**: check the key in Settings → Wake word, and that the phone is online; Porcupine checks the key with Picovoice from time to time. Free accounts allow a limited number of devices.
- **Works for a while, then stops**: Android put Nova to sleep. On the same screen, turn battery optimisation off for Nova; on Xiaomi, Vivo, Oppo, Realme and Samsung also allow Autostart and set battery to No restrictions in Nova's app settings ([dontkillmyapp.com](https://dontkillmyapp.com/) has the steps per brand).
- **After a restart**: Android doesn't let apps start the microphone at boot. Tap the "Turn back on" notification, or just open Nova.
- **Nova doesn't come up over the lock screen**: on Android 14 and later, allow full-screen notifications for Nova (phone Settings → Apps → Nova → Notifications, or Special app access → Full-screen notifications). Otherwise tap the "Nova heard you" notification.
- **"This file is for iPhone" / "Porcupine 3" / "English"** when importing a wake word: download the file again from the Picovoice Console for English, Android and the latest Porcupine version.
- **"Unlock your phone to continue"**: the phone was locked, so Nova kept your notes, files, chats and memories hidden. Unlock with fingerprint, face or PIN when the prompt appears and Nova answers in full. If no prompt appears, tap **Unlock for full access**.
- **Voice ID doesn't recognise you**: tap **Test my voice** in Settings → Wake word → Your voice only. A low score usually means a noisy room or a short reply; speak a full sentence, or **Record my voice again** somewhere quiet, or set **Strictness** to Relaxed. If the screen says Voice ID needs Android 13, the phone can't save the speech it hears, so Nova can't check the voice.
- **"Picovoice refused this AccessKey" when setting up Voice ID**: Eagle (speaker recognition) may not be included in your Picovoice plan. Check the Picovoice Console.
- **Wakes up by mistake, or misses you**: change Sensitivity on the Wake word screen.
- **The listening notification is missing**: allow notifications for Nova; the wake word works without it, but you can't see or stop it from there.

## Nova won't open after updating

- **"This build of Nova can't encrypt its database"**: the build was made without SQLCipher (`useSQLCipher` in `app.json`). Nova refuses to store your data unencrypted, and your old data is kept. Install a build made from this version's `app.json`.
- **"Nova's database can't be opened with this phone's key"**: the key in the phone's secure storage no longer matches the database, for example after restoring the phone. The data can't be read without it; clearing Nova's storage starts again empty.

## A backup won't restore

- **"Wrong password, or this isn't a Nova backup"**: the password must be exactly the one used when the backup was made. There's no way to recover a forgotten one.
- **"Made by a newer Nova"**: update Nova on this phone first.
- After restoring, files and photos from the old phone show but don't open: backups hold their text, not the files. Import them again.

## A phone model is slow or won't load

- **Slow first reply**: the model is loading. Later replies in the same chat start faster. After 5 idle minutes, or after leaving Nova, it loads again.
- **Won't load or Nova closes**: the phone may be short of memory. Close other apps, or use Qwen3 1.7B instead of 4B.
- **Download stopped**: Android may have closed Nova; the download starts again from the beginning. Keep Nova open until it finishes.
- **Not enough space**: Nova keeps at least 500 MB free. Delete files or another model first.
- **Photos**: phone models can't see photos yet; switch to an online model for them.

## Known limitations

- **Android only for now.** iOS doesn't let third-party apps listen for their own wake word, which a later phase needs.
- **Recent-apps snapshot.** Android's recent-apps screen may show a snapshot of a private note that was open when you left Nova.
- **No screen lock, no protection.** On a phone without one, private notes open without a prompt.
- **Regenerate and edit re-run actions** in the replaced reply; regenerating a reply that set a reminder sets it again.
- **Web preview** isn't the real app; see [architecture.md](architecture.md#platform-differences).
