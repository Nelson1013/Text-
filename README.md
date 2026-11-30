# Read It Out (Android app)

Paste text and hear it read aloud, or speak and have it transcribed into the text box.

- **App voices:** the app has its own speech voices (the Kokoro model) that run on the phone, separate from the phone's built-in voices. Tap **Download app voices** once (about 110 MB, use Wi-Fi). After that they work without internet.
- **Phone voices:** still available as a second choice. Switch with the "Voices from" buttons.
- Voice choices: Any, Female, Male, Child, plus an accent list. App voices are 28 English voices (American and British). There is no Nigerian English voice and no true child voice. Child raises the pitch of a female voice.
- Reads by sentence, paragraph, line, or the whole text, with an adjustable pause between pieces.
- The text sits in a fixed-height scroll frame. While reading, the frame glides upward so the spoken line stays in view, and the current sentence and word are highlighted. Touching the frame pauses the glide for a few seconds. Tap any sentence to jump to it.
- Listen and transcribe: tap the microphone and your words are added to the text box.
- Background reading: keeps going with the screen off in the Android build.

## Build the Android app

You need Node 18 or newer, an internet connection for the first build, and Android Studio.

1. In this folder, run `npm install`. If it complains about peer dependencies, run `npm install --legacy-peer-deps`.
2. Run `npm run build`. This packs the app-voices engine into `www/` and copies its runtime files (about 25 to 60 MB, depending on the version installed). If this step fails, the app still works with phone voices.
3. Run `npx cap add android`, then `npx cap sync android`.
4. Open `android/app/src/main/AndroidManifest.xml` and add these inside `<manifest>`, outside `<application>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
<uses-permission android:name="android.permission.RECORD_AUDIO" />
<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />
<uses-permission android:name="android.permission.FOREGROUND_SERVICE" />
<uses-permission android:name="android.permission.WAKE_LOCK" />
<queries>
  <intent><action android:name="android.speech.RecognitionService" /></intent>
  <intent><action android:name="android.intent.action.TTS_SERVICE" /></intent>
</queries>
```

5. Run `npx cap open android`, then run the app on your phone from Android Studio.
6. In the app, open the Voice section and tap **Download app voices**. Wait for it to finish, then tap **Hear this voice**.
7. For background reading, set the app's battery usage to Unrestricted in the phone's app settings, and allow notifications when asked.

After changing `www/index.html` or `src/`, run `npm run sync`.

## Preview in a browser

Open `www/index.html` in Chrome. Phone voices, dictation, the scroll glide and the highlighting work there. App voices need the build step above, and a browser needs a local web server to run them (for example `npx serve www`), because the voice engine cannot load from a file path. Background reading does not work in a browser.

## Not tested on a phone yet

This project was written without network access, so it has not been built or run on a phone, and the voice engine and plugins have not been installed here. The page logic was tested in a desktop browser with a stand-in voice engine. The parts most likely to need a tweak on first run:

- **Speed of app voices.** Kokoro runs on the phone's processor. On a slow phone, a long piece can take longer to prepare than to play, which causes pauses. Reading by sentence keeps pieces short. The app prepares the next two pieces while the current one plays.
- **The build step** (`npm run build`). It bundles `kokoro-js` and `@huggingface/transformers`. If it reports a missing module or file, send me the error text.
- **Background reading with the screen off**, for both voice sources.
- **Stored voices.** Android can clear stored website data when the phone is low on space. If app voices stop working offline, tap Download app voices again.
- **Dictation restart behavior** on your phone's speech service.
- **Word-by-word highlighting.** App voices estimate word positions from the audio length, so the highlight can drift by a word. Sentence highlighting is exact.

If a plugin name or version does not install, search npm for the same plugin by name and install the version that matches your Capacitor version.
